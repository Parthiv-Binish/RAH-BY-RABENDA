export function adminApiPath(path: readonly string[]): string {
  const encodedPath = path.map(encodeURIComponent).join('/');
  if (path[0] === 'shipments') {
    return `/api/v1/admin/shipments/${path.slice(1).map(encodeURIComponent).join('/')}`;
  }
  return `/api/v1/admin/${encodedPath}`;
}
