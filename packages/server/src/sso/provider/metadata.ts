import { secureUrl } from './ask.ts';
import { ProviderProblem } from './problem.ts';

/** What we need of what a provider says about itself (OpenID Connect Discovery). */
export interface Metadata {
  authorizationEndpoint: string; tokenEndpoint: string; keysAddress: string;
  /** How the client secret is sent. */ secretIn: 'header' | 'body';
  /** It says that each answer names it (RFC 9207), so one without a name is not from there. */ namesItself: boolean;
}

/** Where the metadata of an issuer stand. */
export const metadataAddress = (issuer: string): string => `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;

export function readMetadata(issuer: string, status: number, value: Record<string, unknown>): Metadata {
  if (status !== 200) throw new ProviderProblem('answer');
  // Exactly, sign by sign. Otherwise one customer of a provider could stand in for another.
  if (value['issuer'] !== issuer) throw new ProviderProblem('issuer');
  // Also those we don't use: a provider that offers one of its addresses in the clear is set up wrongly.
  for (const [name, address] of Object.entries(value)) if (/_(endpoint|uri)$/.test(name) && !secureUrl(address)) throw new ProviderProblem('address');
  const addressOf = (name: string): string => { const url = secureUrl(value[name]); if (!url) throw new ProviderProblem('answer'); return url.href; };
  return {
    authorizationEndpoint: addressOf('authorization_endpoint'), tokenEndpoint: addressOf('token_endpoint'), keysAddress: addressOf('jwks_uri'),
    secretIn: secretWay(value['token_endpoint_auth_methods_supported']), namesItself: value['authorization_response_iss_parameter_supported'] === true,
  };
}
/** Left out means the header, says the standard. */
function secretWay(methods: unknown): Metadata['secretIn'] {
  if (methods === undefined || (Array.isArray(methods) && methods.includes('client_secret_basic'))) return 'header';
  if (Array.isArray(methods) && methods.includes('client_secret_post')) return 'body';
  throw new ProviderProblem('method');
}
