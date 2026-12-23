import { NodeOperationError } from 'n8n-workflow';
import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { inistateApiRequest } from '../../../shared/GenericFunctions';
import { buildApiHeaders, resolveInistateBaseUrl } from '../../../shared/Inistate.contract';
import { isRecord, usesOAuth } from '../../../shared/api';
import { entryIdentifierTypeProperty, entryIdProperty } from './properties';
import type { EntryActionContext } from './types';

const displayOptions = { show: { operation: ['getDocument'] } };
const properties: INodeProperties[] = [
	entryIdentifierTypeProperty('getDocument'),
	entryIdProperty('getDocument'),
	{
		displayName: 'Document Layout',
		name: 'document',
		type: 'string',
		default: '',
		displayOptions,
		description: 'Print layout name or ID. Leave blank when only one layout is available.',
	},
	{
		displayName: 'Output',
		name: 'documentOutput',
		type: 'options',
		default: 'auto',
		displayOptions,
		options: [
			{
				name: 'Automatic',
				value: 'auto',
				description: 'Use a link when available and a file for file-only layouts',
			},
			{ name: 'File', value: 'file' },
			{ name: 'Link', value: 'link' },
		],
	},
	{
		displayName: 'Format',
		name: 'documentFormat',
		type: 'options',
		default: '',
		displayOptions,
		options: [
			{ name: 'Layout Default', value: '' },
			...['CSV', 'DOCX', 'HTML', 'MHT', 'PDF', 'PNG', 'RTF', 'TXT', 'XLS', 'XLSX'].map((name) => ({
				name,
				value: name.toLowerCase(),
			})),
		],
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		displayOptions: { show: { operation: ['getDocument'], documentOutput: ['auto', 'file'] } },
		description: 'The name of the output binary field to put the file in',
	},
	{
		displayName: 'Time Zone',
		name: 'documentTimeZone',
		type: 'string',
		default: '',
		displayOptions,
		placeholder: 'e.g. Asia/Kuala_Lumpur',
		description: 'IANA time zone for printed dates. Leave blank for the workspace time zone.',
	},
];

export const getDocumentAction = {
	operation: 'getDocument' as const,
	option: {
		name: 'Get Document',
		value: 'getDocument',
		action: 'Get a document',
		description: 'Retrieve a printable document for each input entry',
	},
	properties,
	async executeDocument(
		this: IExecuteFunctions,
		{ itemIndex, workspaceId, moduleId }: EntryActionContext,
	): Promise<INodeExecutionData> {
		const param = (name: string, fallback = '') =>
			String(this.getNodeParameter(name, itemIndex, fallback) ?? '').trim();
		const id = param('entryId');
		const byId = param('entryIdentifierType', 'documentId') === 'entryId';
		if (!workspaceId || !moduleId || !id)
			throw new NodeOperationError(
				this.getNode(),
				'Workspace, module and entry identifier are required',
			);
		if (byId && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))
			throw new NodeOperationError(this.getNode(), 'Enter a positive numeric Entry ID');
		const body: IDataObject = {
			module: moduleId,
			...(byId ? { entryId: Number(id) } : { entry: id }),
		};
		const output = param('documentOutput', 'auto');
		if (output !== 'auto') body.as = output;
		const layout = param('document');
		const format = param('documentFormat');
		if (layout) body.document = layout;
		if (format) body.format = format;
		const headers = buildApiHeaders(workspaceId, false);
		const zone = param('documentTimeZone');
		if (zone) {
			try {
				new Intl.DateTimeFormat('en', { timeZone: zone });
			} catch {
				throw new NodeOperationError(this.getNode(), 'Enter a valid IANA time zone');
			}
			headers.tz = zone;
		}
		const result = await inistateApiRequest(this, {
			method: 'POST',
			url: '/v1/document',
			headers,
			body,
		});
		if (!isRecord(result) || String(byId ? result.entryId : result.documentNo) !== id)
			throw new NodeOperationError(
				this.getNode(),
				'Returned document does not match the requested entry',
			);
		const {
			entryId,
			documentNo,
			module,
			document,
			format: actualFormat,
			fileName,
			contentBase64,
			contentType,
			size,
			link,
			expiresAt,
		} = result;
		if (format && actualFormat !== format)
			throw new NodeOperationError(this.getNode(), 'Unexpected document format');
		const json: IDataObject = {
			entryId: String(entryId),
			documentNo: String(documentNo),
			module: String(module),
			format: String(actualFormat),
			fileName: String(fileName).replace(/[\\/:*?"<>|\p{Cc}]/gu, '_'),
		};
		if (isRecord(document))
			json.document = {
				id: String(document.id),
				name: String(document.name),
				renderer: String(document.renderer),
			};
		if (output === 'file' || (output === 'auto' && contentBase64 !== undefined)) {
			const field = param('binaryPropertyName', 'data');
			if (!field || ['__proto__', 'constructor', 'prototype'].includes(field))
				throw new NodeOperationError(this.getNode(), 'Enter a valid binary field name');
			if (
				typeof contentBase64 !== 'string' ||
				!contentBase64 ||
				typeof contentType !== 'string' ||
				!/^[\w.+-]+\/[\w.+-]+(?:;.*)?$/.test(contentType)
			)
				throw new NodeOperationError(
					this.getNode(),
					'Missing document file or invalid content type',
				);
			const bytes = Buffer.from(contentBase64, 'base64');
			if (
				!bytes.length ||
				bytes.toString('base64') !== contentBase64 ||
				(size !== undefined && size !== bytes.length)
			)
				throw new NodeOperationError(this.getNode(), 'Invalid document encoding or size');
			json.size = bytes.length;
			json.contentType = contentType;
			const binary = await this.helpers.prepareBinaryData(
				bytes,
				String(json.fileName),
				contentType,
			);
			return { json, binary: { [field]: binary } };
		}
		const credentials = await this.getCredentials(
			usesOAuth(this) ? 'inistateOAuth2Api' : 'inistateApi',
		);
		const base = resolveInistateBaseUrl(credentials.baseUrl);
		if (typeof link !== 'string' || !link)
			throw new NodeOperationError(this.getNode(), 'Missing document link');
		const url = new URL(link, base);
		if (
			url.origin !== new URL(base).origin ||
			url.username ||
			url.password ||
			!url.pathname.startsWith('/doc/link/')
		)
			throw new NodeOperationError(this.getNode(), 'Unexpected document link');
		json.link = url.href;
		if (typeof expiresAt === 'string') json.expiresAt = expiresAt;
		return { json };
	},
};
