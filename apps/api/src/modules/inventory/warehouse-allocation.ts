import type { Pool } from 'pg';
import type { ReservationRequest } from './reservations.js';

export type CartDemand = { variantId: string; quantity: number; weightGrams: number | null };
export type WarehouseStock = { variantId: string; availableQuantity: number };
export type WarehouseCandidate = {
  warehouseId: string;
  pickupPostalCode: string;
  stock: WarehouseStock[];
};
export type WarehouseAllocation = {
  warehouseId: string;
  pickupPostalCode: string;
  reservations: ReservationRequest[];
  totalWeightGrams: number;
};

export function chooseSingleWarehouse(
  demand: readonly CartDemand[],
  candidates: readonly WarehouseCandidate[],
): WarehouseAllocation | null {
  if (demand.length === 0) return null;
  for (const line of demand) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10) throw new TypeError('Cart quantity is invalid');
    if (line.weightGrams === null || !Number.isSafeInteger(line.weightGrams) || line.weightGrams <= 0) return null;
  }
  for (const candidate of candidates) {
    const stockByVariant = new Map(candidate.stock.map((row) => [row.variantId, row.availableQuantity]));
    const hasAllStock = demand.every((line) => (stockByVariant.get(line.variantId) ?? 0) >= line.quantity);
    if (!hasAllStock) continue;
    const totalWeightGrams = demand.reduce((sum, line) => sum + (line.weightGrams as number) * line.quantity, 0);
    if (!Number.isSafeInteger(totalWeightGrams) || totalWeightGrams <= 0) throw new RangeError('Shipment weight is outside the supported range');
    return {
      warehouseId: candidate.warehouseId,
      pickupPostalCode: candidate.pickupPostalCode,
      reservations: demand.map((line) => ({ variantId: line.variantId, warehouseId: candidate.warehouseId, quantity: line.quantity })),
      totalWeightGrams,
    };
  }
  return null;
}

/** Read-only allocation preview. reserveStock rechecks and atomically locks quantities during order creation. */
export async function findWarehouseForCart(database: Pool, cartId: string): Promise<WarehouseAllocation | null> {
  const demandResult = await database.query<{ variantId: string; quantity: number; weightGrams: number | null }>(
    `SELECT ci.variant_id AS "variantId", ci.quantity, pv.weight_g AS "weightGrams"
     FROM public.cart_items ci
     JOIN public.product_variants pv ON pv.id = ci.variant_id
     WHERE ci.cart_id = $1 ORDER BY ci.variant_id`,
    [cartId],
  );
  const demand = demandResult.rows;
  if (demand.length === 0) return null;
  const warehouses = await database.query<{ warehouseId: string; pickupPostalCode: string }>(
    `SELECT w.id AS "warehouseId", pc.code AS "pickupPostalCode"
     FROM public.warehouses w
     JOIN public.warehouse_shipping_profiles wsp ON wsp.warehouse_id = w.id AND wsp.active = true
     JOIN public.post_offices po ON po.id = wsp.pickup_post_office_id AND po.active = true AND po.delivery_status = 'DELIVERY'
     JOIN public.postal_codes pc ON pc.id = po.postal_code_id AND pc.active = true
     JOIN public.countries c ON c.id = pc.country_id AND c.iso2 = 'IN' AND c.active = true
     WHERE w.active = true ORDER BY w.code`,
  );
  const candidates: WarehouseCandidate[] = [];
  for (const warehouse of warehouses.rows) {
    const balances = await database.query<{ variantId: string; availableQuantity: number }>(
      `SELECT variant_id AS "variantId", available_qty AS "availableQuantity"
       FROM public.stock_balances WHERE warehouse_id = $1 AND variant_id = ANY($2::uuid[])
       ORDER BY variant_id`,
      [warehouse.warehouseId, demand.map((line) => line.variantId)],
    );
    candidates.push({ ...warehouse, stock: balances.rows });
  }
  return chooseSingleWarehouse(demand, candidates);
}
