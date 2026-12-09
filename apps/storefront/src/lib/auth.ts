import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import {
  createRemoteJWKSet,
  EncryptJWT,
  jwtDecrypt,
  jwtVerify,
  type JWTPayload,
} from 'jose';

const SESSION_COOKIE = 'rah_session';
const TRANSACTION_COOKIE = 'rah_oidc_transaction';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const TRANSACTION_TTL_SECONDS = 10 * 60;

type OidcDiscovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  revocation_endpoint?: string;
};

type OidcTokens = {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  token_type?: string;
};

export type AuthSession = {
  accessToken: string;
  refreshToken?: string;
  accessTokenExpiresAt: number;
  subject: string;
  issuer: string;
  amr: string[];
  sessionExpiresAt: number;
};

export type OidcTransaction = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
};

function environment() {
  return {
    issuer: process.env.AUTH_OIDC_ISSUER,
    clientId: process.env.AUTH_OIDC_CLIENT_ID,
    clientSecret: process.env.AUTH_OIDC_CLIENT_SECRET,
    redirectUri: process.env.AUTH_OIDC_REDIRECT_URI,
    sessionSecret: process.env.AUTH_SESSION_SECRET,
    acrValues: process.env.AUTH_OIDC_ACR_VALUES,
    resource: process.env.AUTH_OIDC_RESOURCE,
    scope: process.env.AUTH_OIDC_SCOPE ?? 'openid profile email offline_access',
  };
}

export function authIsConfigured(): boolean {
  const env = environment();
  if (!env.issuer || !env.clientId || !env.clientSecret || !env.redirectUri
    || !env.sessionSecret || env.sessionSecret.length < 32) return false;
  try {
    const issuer = new URL(env.issuer);
    const redirect = new URL(env.redirectUri);
    if (process.env.NODE_ENV === 'production' && (issuer.protocol !== 'https:' || redirect.protocol !== 'https:')) return false;
    return true;
  } catch { return false; }
}

function encryptionKey(): Uint8Array {
  const secret = environment().sessionSecret;
  if (!secret || secret.length < 32) throw new Error('AUTH_SESSION_SECRET must contain at least 32 characters');
  return createHash('sha256').update(secret).digest();
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export async function encryptCookiePayload(payload: Record<string, unknown>, ttlSeconds: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new EncryptJWT(payload as JWTPayload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .encrypt(encryptionKey());
}

export async function decryptCookiePayload<T>(token: string): Promise<T> {
  const { payload } = await jwtDecrypt(token, encryptionKey());
  return payload as T;
}

let discoveryPromise: Promise<OidcDiscovery> | undefined;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

export async function getOidcConfiguration(): Promise<OidcDiscovery> {
  const env = environment();
  if (!authIsConfigured() || !env.issuer) throw new Error('OIDC authentication is not configured');
  if (!discoveryPromise) {
    const discoveryUrl = new URL(`${env.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
    discoveryPromise = fetch(discoveryUrl, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('OIDC discovery failed');
      const value = await response.json() as Partial<OidcDiscovery>;
      if (value.issuer !== env.issuer || !value.authorization_endpoint || !value.token_endpoint || !value.jwks_uri) {
        throw new Error('OIDC discovery metadata is incomplete or issuer does not match');
      }
      return value as OidcDiscovery;
    }).catch((error: unknown) => {
      discoveryPromise = undefined;
      throw error;
    });
  }
  return discoveryPromise;
}

function randomUrlSafe(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export async function createLoginRedirect(returnTo: string): Promise<{ url: URL; transaction: OidcTransaction }> {
  const env = environment();
  if (!env.clientId || !env.redirectUri) throw new Error('OIDC client is not configured');
  const metadata = await getOidcConfiguration();
  const state = randomUrlSafe();
  const nonce = randomUrlSafe();
  const codeVerifier = randomUrlSafe(48);
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const url = new URL(metadata.authorization_endpoint);
  url.searchParams.set('client_id', env.clientId);
  url.searchParams.set('redirect_uri', env.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', env.scope);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (env.acrValues) url.searchParams.set('acr_values', env.acrValues);
  if (env.resource) url.searchParams.set('resource', env.resource);
  return { url, transaction: { state, nonce, codeVerifier, returnTo } };
}

async function tokenRequest(parameters: Record<string, string>): Promise<OidcTokens> {
  const env = environment();
  if (!env.clientId || !env.clientSecret) throw new Error('OIDC client credentials are not configured');
  const metadata = await getOidcConfiguration();
  const response = await fetch(metadata.token_endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${env.clientId}:${env.clientSecret}`).toString('base64')}`,
      Accept: 'application/json',
    },
    body: new URLSearchParams({ ...parameters, client_id: env.clientId, ...(env.resource ? { resource: env.resource } : {}) }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('OIDC token exchange failed');
  return await response.json() as OidcTokens;
}

export async function exchangeAuthorizationCode(callbackUrl: URL, transaction: OidcTransaction): Promise<AuthSession> {
  const env = environment();
  const code = callbackUrl.searchParams.get('code');
  const state = callbackUrl.searchParams.get('state');
  if (!code || state !== transaction.state) throw new Error('OIDC callback state or code is invalid');
  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.redirectUri!,
    code_verifier: transaction.codeVerifier,
  });
  if (!tokens.access_token || !tokens.id_token) throw new Error('OIDC provider did not return required tokens');
  const metadata = await getOidcConfiguration();
  if (!env.issuer || !env.clientId) throw new Error('OIDC issuer and client ID are not configured');
  remoteJwks ??= createRemoteJWKSet(new URL(metadata.jwks_uri));
  const verified = await jwtVerify(tokens.id_token, remoteJwks, {
    issuer: env.issuer,
    audience: env.clientId,
    algorithms: ['RS256', 'ES256', 'EdDSA'],
  });
  if (verified.payload.nonce !== transaction.nonce || typeof verified.payload.sub !== 'string') {
    throw new Error('OIDC ID token nonce or subject is invalid');
  }
  const amr = Array.isArray(verified.payload.amr)
    ? verified.payload.amr.filter((value): value is string => typeof value === 'string')
    : [];
  return {
    accessToken: tokens.access_token,
    ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
    accessTokenExpiresAt: Date.now() + (tokens.expires_in ?? 900) * 1000,
    subject: verified.payload.sub,
    issuer: env.issuer!,
    amr,
    sessionExpiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
}

export async function setAuthSession(session: AuthSession): Promise<void> {
  const store = await cookies();
  const ttl = Math.max(60, Math.floor((session.sessionExpiresAt - Date.now()) / 1000));
  const token = await encryptCookiePayload(session as unknown as Record<string, unknown>, ttl);
  store.set(SESSION_COOKIE, token, cookieOptions(ttl));
}

export async function clearAuthCookies(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
  store.set(TRANSACTION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}

export async function setOidcTransaction(transaction: OidcTransaction): Promise<void> {
  const store = await cookies();
  const token = await encryptCookiePayload(transaction as unknown as Record<string, unknown>, TRANSACTION_TTL_SECONDS);
  store.set(TRANSACTION_COOKIE, token, cookieOptions(TRANSACTION_TTL_SECONDS));
}

export async function getOidcTransaction(): Promise<OidcTransaction | null> {
  const store = await cookies();
  const token = store.get(TRANSACTION_COOKIE)?.value;
  if (!token) return null;
  try { return await decryptCookiePayload<OidcTransaction>(token); }
  catch { return null; }
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const session = await decryptCookiePayload<AuthSession>(token);
    if (session.sessionExpiresAt <= Date.now()) return null;
    return session;
  } catch { return null; }
}

export async function getFreshAuthSession(): Promise<AuthSession | null> {
  const session = await getAuthSession();
  if (!session) return null;
  if (session.accessTokenExpiresAt > Date.now() + 60_000) return session;
  if (!session.refreshToken) {
    await clearAuthCookies();
    return null;
  }
  try {
    const tokens = await tokenRequest({ grant_type: 'refresh_token', refresh_token: session.refreshToken });
    if (!tokens.access_token) throw new Error('OIDC refresh did not return an access token');
    const refreshed: AuthSession = {
      ...session,
      accessToken: tokens.access_token,
      ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
      accessTokenExpiresAt: Date.now() + (tokens.expires_in ?? 900) * 1000,
      sessionExpiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    };
    await setAuthSession(refreshed);
    return refreshed;
  } catch {
    await clearAuthCookies();
    return null;
  }
}

export async function clearOidcTransaction(): Promise<void> {
  const store = await cookies();
  store.set(TRANSACTION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}
