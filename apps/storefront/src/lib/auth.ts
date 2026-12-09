import 'server-only';
import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { EncryptJWT, jwtDecrypt, decodeJwt, type JWTPayload } from 'jose';
import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  discovery,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
  refreshTokenGrant,
} from 'openid-client';

const SESSION_COOKIE = 'rah_session';
const TRANSACTION_COOKIE = 'rah_oidc_transaction';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const TRANSACTION_TTL_SECONDS = 10 * 60;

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

let configurationPromise: ReturnType<typeof discovery> | undefined;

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

export async function getOidcConfiguration() {
  const env = environment();
  if (!authIsConfigured() || !env.issuer || !env.clientId || !env.clientSecret) {
    throw new Error('OIDC authentication is not configured');
  }
  if (!configurationPromise) {
    configurationPromise = discovery(new URL(env.issuer), env.clientId, env.clientSecret)
      .catch((error: unknown) => {
        configurationPromise = undefined;
        throw error;
      });
  }
  return configurationPromise;
}

export async function createLoginRedirect(returnTo: string): Promise<{ url: URL; transaction: OidcTransaction }> {
  const env = environment();
  if (!env.redirectUri) throw new Error('AUTH_OIDC_REDIRECT_URI is not configured');
  const configuration = await getOidcConfiguration();
  const state = randomState();
  const nonce = randomNonce();
  const codeVerifier = randomPKCECodeVerifier();
  const codeChallenge = await calculatePKCECodeChallenge(codeVerifier);
  const parameters: Record<string, string> = {
    redirect_uri: env.redirectUri,
    scope: env.scope,
    response_type: 'code',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'login',
  };
  if (env.acrValues) parameters.acr_values = env.acrValues;
  if (env.resource) parameters.resource = env.resource;
  return {
    url: buildAuthorizationUrl(configuration, parameters),
    transaction: { state, nonce, codeVerifier, returnTo },
  };
}

export async function exchangeAuthorizationCode(
  callbackUrl: URL,
  transaction: OidcTransaction,
): Promise<AuthSession> {
  const env = environment();
  const configuration = await getOidcConfiguration();
  const tokens = await authorizationCodeGrant(configuration, callbackUrl, {
    pkceCodeVerifier: transaction.codeVerifier,
    expectedState: transaction.state,
    expectedNonce: transaction.nonce,
    idTokenExpected: true,
  }, env.resource ? { resource: env.resource } : undefined);
  if (!tokens.access_token || !tokens.id_token) throw new Error('OIDC provider did not return required tokens');
  const claims = decodeJwt(tokens.id_token);
  if (typeof claims.sub !== 'string' || typeof claims.iss !== 'string' || claims.iss !== env.issuer) {
    throw new Error('OIDC identity claims are invalid');
  }
  const amr = Array.isArray(claims.amr) ? claims.amr.filter((item): item is string => typeof item === 'string') : [];
  const accessTokenExpiresAt = Date.now() + (typeof tokens.expires_in === 'number' ? tokens.expires_in : 3600) * 1000;
  return {
    accessToken: tokens.access_token,
    ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
    accessTokenExpiresAt,
    subject: claims.sub,
    issuer: claims.iss,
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
  try { return await decryptCookiePayload<AuthSession>(token); }
  catch { return null; }
}

function envResourceParameter(): Record<string, string> | undefined {
  const resource = process.env.AUTH_OIDC_RESOURCE;
  return resource ? { resource } : undefined;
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
    const configuration = await getOidcConfiguration();
    const tokens = await refreshTokenGrant(configuration, session.refreshToken, envResourceParameter());
    if (!tokens.access_token) throw new Error('OIDC refresh did not return an access token');
    const refreshed: AuthSession = {
      ...session,
      accessToken: tokens.access_token,
      ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
      accessTokenExpiresAt: Date.now() + (typeof tokens.expires_in === 'number' ? tokens.expires_in : 3600) * 1000,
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
