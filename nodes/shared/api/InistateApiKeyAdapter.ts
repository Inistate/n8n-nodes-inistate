import type { IHttpRequestOptions } from 'n8n-workflow';

import { findEntryByIdentifier, isRecord } from './response';
import {
	authenticatedRequest,
	type InistateRequestAdapter,
	type InistateRequestConfig,
	type InistateRequestFunctions,
} from './types';

const MCP_READ = /^\/api\/mcp\/(entry|list|history|form)$/i;

/**
 * SS06598: /api/mcp is Inistate's AI channel: a field set to "Mask for AI" or "No AI access" comes back masked or is
 * left out there, for every caller. /v1 is the integration API and answers the real values within the caller's own
 * rights (FETIAS r34245; ruled 2026-11-27 and 2026-12-02). An n8n workflow is not an AI, so the API-key credential's
 * reads go to the same routes on /v1, as the OAuth2 credential's already do. /v1 runs the same handlers and takes the
 * same body (the module by id with the wsId header). Writes keep /api/activity, which never masked.
 */
export function toV1Read(options: IHttpRequestOptions): IHttpRequestOptions {
	const read = MCP_READ.exec(options.url);
	return read ? { ...options, url: `/v1/${read[1].toLowerCase()}` } : options;
}

export class InistateApiKeyAdapter implements InistateRequestAdapter {
	constructor(
		private readonly context: InistateRequestFunctions,
		private readonly baseUrl: string,
	) {}

	async request(
		options: IHttpRequestOptions,
		requestConfig: InistateRequestConfig = {},
	): Promise<unknown> {
		const requestOptions = await this.resolveReadDocumentId(options, requestConfig);
		return await this.send(requestOptions);
	}

	private async send(options: IHttpRequestOptions): Promise<unknown> {
		return await authenticatedRequest(this.context, 'inistateApi', this.baseUrl, toV1Read(options));
	}

	private async resolveReadDocumentId(
		options: IHttpRequestOptions,
		requestConfig: InistateRequestConfig,
	): Promise<IHttpRequestOptions> {
		if (
			requestConfig.entryIdentifierType !== 'documentId' ||
			!/^\/api\/mcp\/(?:entry|history|form)$/i.test(options.url)
		) {
			return options;
		}

		const body = isRecord(options.body) ? options.body : {};
		if (body.entryId === undefined) {
			return options;
		}

		const moduleId = String(body.module ?? '').trim();
		const documentId = String(body.entryId).trim();
		if (!moduleId || !documentId) {
			throw new Error('Module and document ID are required to resolve the entry');
		}

		const response = await this.send({
			method: 'POST',
			url: '/api/mcp/list',
			headers: options.headers,
			body: {
				module: moduleId,
				search: documentId,
				currentPage: 0,
				pageSize: 10,
			},
		});
		const entry = findEntryByIdentifier(response, documentId);
		const entryId = isRecord(entry) ? (entry.entryId ?? entry.id) : undefined;
		if (typeof entryId === 'string' || typeof entryId === 'number') {
			return { ...options, body: { ...body, entryId } };
		}

		throw new Error(`No accessible entry was found with document ID "${documentId}"`);
	}
}
