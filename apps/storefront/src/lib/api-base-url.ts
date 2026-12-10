/**
 * Resolve the private API origin used by server-side storefront proxies.
 * Production permits HTTPS origins and the single HTTP Docker service endpoint
 * used by the VPS Compose network; arbitrary clear-text network targets fail closed.
 */
export function resolveApiBaseUrl(configured: string | undefined, nodeEnv: string | undefined): string | null {
  const candidate = configured || (nodeEnv === 'production' ? undefined : 'http://localhost:4000');
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      const trustedDockerApi = url.protocol === 'http:' && url.hostname === 'api' && url.port === '4000';
      if (!trustedDockerApi) return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}
