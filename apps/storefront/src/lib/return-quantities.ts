export type ReturnQuantityRecord = {
  status: string;
  items?: Array<{ orderItemId: string; quantity: number }>;
};

/** Matches the server's rule: rejected/cancelled requests release their requested quantities. */
export function remainingReturnQuantity(
  orderItemId: string,
  orderedQuantity: number,
  returns: readonly ReturnQuantityRecord[],
): number {
  const alreadyRequested = returns
    .filter((request) => !['REJECTED', 'CANCELLED'].includes(request.status))
    .flatMap((request) => request.items ?? [])
    .filter((item) => item.orderItemId === orderItemId)
    .reduce((total, item) => total + item.quantity, 0);
  return Math.max(0, orderedQuantity - alreadyRequested);
}
