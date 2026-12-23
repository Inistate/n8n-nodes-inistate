const assert = require('node:assert/strict');
const test = require('node:test');
const { Inistate } = require('../dist/nodes/Inistate/Inistate.node.js');

function execute(items, respond, authentication = 'apiKey', keepGoing = false) {
	const context = {
		getNode: () => ({
			name: 'Doc',
			type: 'n8n-nodes-inistate.inistate',
			parameters: { authentication },
		}),
		getCredentials: async () => ({ baseUrl: 'https://api.inistate.com' }),
		getInputData: () => items.map((json) => ({ json })),
		getNodeParameter: (name, i, fallback) =>
			({ operation: 'getDocument', workspaceId: '123', moduleId: '456', ...items[i] })[name] ??
			fallback,
		continueOnFail: () => keepGoing,
		helpers: {
			async httpRequestWithAuthentication(credential, options) {
				assert.equal(credential, authentication === 'oAuth2' ? 'inistateOAuth2Api' : 'inistateApi');
				assert.equal(options.headers.wsId, '123');
				if (
					authentication === 'oAuth2' &&
					options.url === 'https://api.inistate.com/v1/workspaces/123'
				) {
					return { modules: [{ id: '456', name: 'Quotes' }] };
				}
				assert.equal(options.url, 'https://api.inistate.com/v1/document');
				assert.equal(options.method, 'POST');
				assert.equal(options.body.module, authentication === 'oAuth2' ? 'Quotes' : '456');
				return respond(options.body, options.headers);
			},
			prepareBinaryData: async (bytes, fileName, mimeType) => ({
				data: bytes.toString('base64'),
				fileName,
				mimeType,
			}),
		},
	};
	return new Inistate().execute.call(context).then(([out]) => out);
}

function file(id, text = '***') {
	return {
		module: 'Quotes',
		entryId: String(id),
		documentNo: 'Q-' + id,
		document: { id: 'a', name: 'Public', renderer: 'source', private: 'hidden' },
		format: 'pdf',
		fileName: 'Q-' + id + '.pdf',
		contentType: 'application/pdf',
		size: Buffer.byteLength(text),
		contentBase64: Buffer.from(text).toString('base64'),
		link: '/doc/link/secret',
		expiresAt: 'later',
		data: { private: 'hidden' },
	};
}

for (const auth of ['apiKey', 'oAuth2']) {
	test(
		auth + ' keeps binary items isolated, paired and ordered across layouts and duplicates',
		async () => {
			const calls = [];
			const out = await execute(
				[1, 2, 1].map((entryId, i) => ({
					entryId,
					entryIdentifierType: 'entryId',
					documentOutput: 'file',
					binaryPropertyName: 'quote',
					document: i === 2 ? 'Second' : 'First',
					documentFormat: 'pdf',
					documentTimeZone: 'Asia/Kuala_Lumpur',
				})),
				(body, headers) => {
					assert.equal(headers.tz, 'Asia/Kuala_Lumpur');
					assert.equal(body.as, 'file');
					assert.equal(body.format, 'pdf');
					assert.equal(typeof body.entryId, 'number');
					calls.push([body.entryId, body.document]);
					return file(body.entryId, body.document + body.entryId);
				},
				auth,
			);
			assert.deepEqual(calls, [
				[1, 'First'],
				[2, 'First'],
				[1, 'Second'],
			]);
			assert.deepEqual(
				out.map((o) => o.pairedItem.item),
				[0, 1, 2],
			);
			assert.deepEqual(
				out.map((o) => Buffer.from(o.binary.quote.data, 'base64').toString()),
				['First1', 'First2', 'Second1'],
			);
			assert.doesNotMatch(JSON.stringify(out), /hidden|secret|contentBase64|expiresAt/);
		},
	);
	test(
		auth +
			' preserves server-masked bytes and omits extra fields and signed URLs in automatic file output',
		async () => {
			const [item] = await execute(
				[{ entryId: 'Q-1' }],
				(body) => {
					assert.equal(body.entry, 'Q-1');
					assert.equal(body.as, undefined);
					const result = file(1);
					delete result.link;
					return result;
				},
				auth,
			);
			assert.equal(Buffer.from(item.binary.data.data, 'base64').toString(), '***');
			assert.doesNotMatch(JSON.stringify(item), /hidden|secret|contentBase64/);
		},
	);
	test(auth + ' resolves relative links without echoing private response fields', async () => {
		const [item] = await execute(
			[{ entryId: 'Q-1', documentOutput: 'link' }],
			(body) => {
				assert.equal(body.as, 'link');
				return file(1);
			},
			auth,
		);
		assert.equal(item.json.link, 'https://api.inistate.com/doc/link/secret');
		assert.equal(item.json.expiresAt, 'later');
		assert.equal(item.binary, undefined);
		assert.doesNotMatch(JSON.stringify(item), /hidden|contentBase64/);
	});
	test(
		auth + ' isolates a denied middle item and never retries on a different channel',
		async () => {
			let count = 0;
			const out = await execute(
				[1, 2, 3].map((id) => ({ entryId: 'Q-' + id })),
				(body) => {
					count++;
					if (body.entry === 'Q-2') throw { statusCode: 403, message: 'Forbidden' };
					return file(Number(body.entry.slice(2)));
				},
				auth,
				true,
			);
			assert.equal(count, 3);
			assert.ok(out[1].json.error);
			assert.equal(out[1].binary, undefined);
			assert.deepEqual(
				out.map((o) => o.json.documentNo),
				['Q-1', undefined, 'Q-3'],
			);
		},
	);
}
test('rejects invalid or mismatched documents before emitting data', async () => {
	for (const [params, patch, pattern] of [
		[{}, { documentNo: 'Q-2' }, /does not match/],
		[{}, { size: 1234 }, /size/],
		[{}, { contentBase64: '%%%invalid' }, /encoding/],
		[{ documentOutput: 'file' }, { contentBase64: undefined }, /Missing document/],
		[
			{ documentOutput: 'link' },
			{ link: 'https://foreign.example/doc/link/secret' },
			/Unexpected document link/,
		],
		[{ documentOutput: 'link' }, { link: '/unrelated' }, /Unexpected document link/],
		[{ entryIdentifierType: 'entryId' }, {}, /positive numeric/],
		[{ documentTimeZone: 'Not/AZone' }, {}, /time zone/],
		[{ binaryPropertyName: '__proto__' }, {}, /binary field/],
		[{ documentFormat: 'docx' }, {}, /format/],
	])
		await assert.rejects(
			execute([{ entryId: 'Q-1', ...params }], () => ({ ...file(1), ...patch })),
			pattern,
		);
});
test('empty batch does not issue a request', async () =>
	assert.deepEqual(await execute([], assert.fail), []));
