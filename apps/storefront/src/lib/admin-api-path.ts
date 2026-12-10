export function adminApiPath(path: readonly string[]): string {
  const encodedPath = path.map(encodeURIComponent).join('/');
  if (path[0] === 'finance') {
    const suffix = path.slice(1).map(encodeURIComponent).join('/');
    return suffix ? `/api/v1/admin/finance/${suffix}` : '/api/v1/admin/finance';
  }
  if (path[0] === 'inventory') {
    const suffix = path.slice(1).map(encodeURIComponent).join('/');
    return suffix ? `/api/v1/admin/inventory/${suffix}` : '/api/v1/admin/inventory';
  }
  if (['purchase-orders', 'suppliers', 'purchase-order-variants', 'goods-receipts', 'transfers', 'cycle-counts'].includes(path[0] ?? '')) {
    return `/api/v1/admin/operations/${encodedPath}`;
  }
  if (path[0] === 'shipments') {
    const suffix = path.slice(1).map(encodeURIComponent).join('/');
    return suffix ? `/api/v1/admin/shipments/${suffix}` : '/api/v1/admin/shipments';
  }
  return `/api/v1/admin/${encodedPath}`;
}
