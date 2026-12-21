import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

const INISTATE_API_URL = 'https://api.inistate.com';
const INISTATE_MCP_URL = 'https://mcp.inistate.com/mcp';

export class InistateOAuth2Api implements ICredentialType {
	name = 'inistateOAuth2Api';

	extends = ['mcpOAuth2Api'];

	displayName = 'Inistate OAuth2 API';

	icon = {
		light: 'file:inistate.svg',
		dark: 'file:inistate.dark.svg',
	} as const;

	documentationUrl = 'https://github.com/Inistate/n8n-nodes-inistate#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Register New OAuth Client',
			name: 'useDynamicClientRegistration',
			type: 'boolean',
			default: true,
			description:
				'Turn off after n8n has registered this credential once to reuse the saved client and avoid registration rate limits',
		},
		{
			displayName: 'Use Custom Server',
			name: 'customServer',
			type: 'boolean',
			default: false,
			description:
				'Whether to connect to an Inistate server other than production. For internal testing only; leave off unless you have been given another host.',
		},
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'hidden',
			default: INISTATE_MCP_URL,
			displayOptions: { show: { customServer: [false] } },
		},
		{
			displayName: 'MCP Server URL',
			name: 'serverUrl',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. https://mcp.example.com/mcp',
			displayOptions: { show: { customServer: [true] } },
			description:
				'MCP endpoint of the Inistate server. n8n discovers its OAuth sign-in from this URL. Must start with https://.',
		},
		{
			displayName: 'Resource URL',
			name: 'resourceUrl',
			type: 'hidden',
			default: INISTATE_MCP_URL,
			displayOptions: { show: { customServer: [false] } },
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'hidden',
			default: INISTATE_API_URL,
			displayOptions: { show: { customServer: [false] } },
		},
		{
			displayName: 'API Base URL',
			name: 'baseUrl',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. https://api.example.com',
			displayOptions: { show: { customServer: [true] } },
			description:
				'API host of the same Inistate server, used for every node request. Must start with https://.',
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'hidden',
			typeOptions: {
				password: true,
			},
			default: '',
			required: false,
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.oauthTokenData.access_token}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: `={{ $credentials.customServer && String($credentials.baseUrl || "").trim().startsWith("https://") ? String($credentials.baseUrl).trim().replace(/\\/+$/, "") : "${INISTATE_API_URL}" }}`,
			url: '/v1/whoami',
			method: 'GET',
		},
	};
}
