import { INISTATE_BASE_URL, resolveInistateBaseUrl } from '../Inistate.contract';
import { InistateApiKeyAdapter } from './InistateApiKeyAdapter';
import { InistateOAuthAdapter } from './InistateOAuthAdapter';
import {
	type InistateRequestAdapter,
	type InistateRequestFunctions,
	usesOAuth,
} from './types';

export {
	type InistateRequestConfig,
	type InistateRequestFunctions,
	usesOAuth,
} from './types';
export {
	findEntryByIdentifier,
	isRecord,
	nestedCollection,
	workspaceModules,
	workspaceModuleStates,
} from './response';

export async function createInistateRequestAdapter(
	context: InistateRequestFunctions,
): Promise<InistateRequestAdapter> {
	const oauth = usesOAuth(context);
	const credentials = await context.getCredentials(oauth ? 'inistateOAuth2Api' : 'inistateApi');
	// An OAuth2 credential uses its API Base URL only while Use Custom Server is on, so a
	// URL left behind after switching it off can't redirect requests.
	const baseUrl =
		oauth && credentials.customServer !== true
			? INISTATE_BASE_URL
			: resolveInistateBaseUrl(credentials.baseUrl);

	return oauth
		? new InistateOAuthAdapter(context, baseUrl)
		: new InistateApiKeyAdapter(context, baseUrl);
}
