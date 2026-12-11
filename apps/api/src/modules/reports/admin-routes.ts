import type {FastifyPluginAsync} from 'fastify';
import type {Pool} from 'pg';
import {z} from 'zod';
import {requirePermission} from '../access/guards.js';
type Options={database:Pool|null};
const globalScope=()=>({type:'GLOBAL' as const});
const validDate=(value:string)=>{const parsed=new Date(value+'T00:00:00.000Z');return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;};
const rangeSchema=z.strictObject({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(validDate).optional(),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(validDate).optional()}).refine(v=>!v.from||!v.to||v.from<=v.to,{message:'From date must not be after to date'});
export const reportingRoutes:FastifyPluginAsync<Options>=async(app,{database})=>{
 const guard=requirePermission(database,'reports.read',globalScope);
 app.get('/sales',{preHandler:guard},async(request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Sales reports are unavailable'}});
  const parsed=rangeSchema.safeParse(request.query);if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid report date range'}});
  const today=new Date().toISOString().slice(0,10);
  const defaultFrom=new Date(Date.now()-29*24*60*60*1000).toISOString().slice(0,10);
  const from=parsed.data.from??defaultFrom;
  const to=parsed.data.to??today;
  try{
   const [summary,daily,channels,topProducts,statuses]=await Promise.all([
    database.query(`SELECT count(*)::int AS "orderCount",count(*) FILTER(WHERE payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED'))::int AS "paidOrderCount",
     COALESCE(sum(grand_total_minor-COALESCE((SELECT sum(rr.amount_minor) FROM public.refund_requests rr WHERE rr.order_id=orders.id AND rr.status='SUCCEEDED'),0)) FILTER(WHERE payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')),0)::text AS "netCapturedOrderValueMinor",
     COALESCE(sum(tax_minor),0)::text AS "taxMinor",COALESCE(sum(discount_minor),0)::text AS "discountMinor",
     COALESCE(sum(shipping_minor),0)::text AS "shippingMinor",count(*) FILTER(WHERE payment_status='PENDING')::int AS "pendingPaymentCount",
     count(*) FILTER(WHERE payment_status='FAILED')::int AS "failedPaymentCount"
     FROM public.orders WHERE ($1::date IS NULL OR placed_at >= $1::date) AND ($2::date IS NULL OR placed_at < ($2::date + interval '1 day'))`,[from,to]),
    database.query(`SELECT date_trunc('day',placed_at)::date::text AS day,count(*)::int AS "orderCount",
     COALESCE(sum(grand_total_minor-COALESCE((SELECT sum(rr.amount_minor) FROM public.refund_requests rr WHERE rr.order_id=orders.id AND rr.status='SUCCEEDED'),0)) FILTER(WHERE payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')),0)::text AS "netCapturedOrderValueMinor"
     FROM public.orders WHERE ($1::date IS NULL OR placed_at >= $1::date) AND ($2::date IS NULL OR placed_at < ($2::date + interval '1 day'))
     GROUP BY 1 ORDER BY 1`,[from,to]),
    database.query(`SELECT channel,count(*)::int AS "orderCount",COALESCE(sum(grand_total_minor-COALESCE((SELECT sum(rr.amount_minor) FROM public.refund_requests rr WHERE rr.order_id=orders.id AND rr.status='SUCCEEDED'),0)) FILTER(WHERE payment_status IN('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')),0)::text AS "netCapturedOrderValueMinor"
     FROM public.orders WHERE ($1::date IS NULL OR placed_at >= $1::date) AND ($2::date IS NULL OR placed_at < ($2::date + interval '1 day')) GROUP BY channel ORDER BY 2 DESC`,[from,to]),
    database.query(`SELECT oi.product_name_snapshot AS "productName",oi.sku_snapshot AS sku,sum(oi.quantity)::int AS units,
     COALESCE(sum(oi.line_total_minor),0)::text AS "salesMinor" FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
     WHERE ($1::date IS NULL OR o.placed_at >= $1::date) AND ($2::date IS NULL OR o.placed_at < ($2::date + interval '1 day'))
     AND o.payment_status IN('CAPTURED','PARTIALLY_REFUNDED') GROUP BY oi.product_name_snapshot,oi.sku_snapshot ORDER BY sum(oi.line_total_minor) DESC LIMIT 10`,[from,to]),
    database.query(`SELECT order_status AS status,count(*)::int AS count FROM public.orders
     WHERE ($1::date IS NULL OR placed_at >= $1::date) AND ($2::date IS NULL OR placed_at < ($2::date + interval '1 day')) GROUP BY order_status ORDER BY count(*) DESC`,[from,to])
   ]);
   return reply.send({data:{range:{from,to},summary:summary.rows[0],daily:daily.rows,channels:channels.rows,topProducts:topProducts.rows,statuses:statuses.rows}});
  }catch(error){request.log.error({err:error},'Sales report query failed');return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Sales reports are unavailable'}});}
 });
 app.get('/inventory',{preHandler:guard},async(_request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Inventory reports are unavailable'}});
  try{
   const [summary,warehouses,lowStock,movements]=await Promise.all([
    database.query(`SELECT count(*)::int AS "skuWarehouseRows",COALESCE(sum(on_hand_qty),0)::bigint AS "onHandUnits",
     COALESCE(sum(reserved_qty),0)::bigint AS "reservedUnits",COALESCE(sum(available_qty),0)::bigint AS "availableUnits",
     count(*) FILTER(WHERE available_qty<=0)::int AS "outOfStockRows",
     count(*) FILTER(WHERE available_qty BETWEEN 1 AND 5)::int AS "lowStockRows"
     FROM public.stock_balances`),
    database.query(`SELECT w.id,w.code,w.name,count(sb.id)::int AS "skuCount",COALESCE(sum(sb.on_hand_qty),0)::bigint AS "onHandUnits",
     COALESCE(sum(sb.reserved_qty),0)::bigint AS "reservedUnits",COALESCE(sum(sb.available_qty),0)::bigint AS "availableUnits"
     FROM public.warehouses w LEFT JOIN public.stock_balances sb ON sb.warehouse_id=w.id GROUP BY w.id ORDER BY w.name`),
    database.query(`SELECT p.name AS "productName",pv.sku,w.name AS "warehouseName",sb.on_hand_qty AS "onHand",sb.reserved_qty AS reserved,sb.available_qty AS available
     FROM public.stock_balances sb JOIN public.product_variants pv ON pv.id=sb.variant_id JOIN public.products p ON p.id=pv.product_id
     JOIN public.warehouses w ON w.id=sb.warehouse_id WHERE sb.available_qty<=5 ORDER BY sb.available_qty,p.name LIMIT 100`),
    database.query(`SELECT movement_type AS type,count(*)::int AS count,COALESCE(sum(quantity_delta),0)::bigint AS "quantityDelta"
     FROM public.stock_ledger WHERE created_at>=now()-interval '30 days' GROUP BY movement_type ORDER BY count(*) DESC`)
   ]);
   return reply.send({data:{summary:summary.rows[0],warehouses:warehouses.rows,lowStock:lowStock.rows,recentMovements:movements.rows}});
  }catch(error){_request.log.error({err:error},'Inventory report query failed');return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Inventory reports are unavailable'}});}
 });
 app.get('/customers',{preHandler:guard},async(_request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Customer reports are unavailable'}});
  try{
   const [summary,monthly,repeat]=await Promise.all([
    database.query(`SELECT count(*)::int AS "totalCustomers",count(*) FILTER(WHERE created_at>=now()-interval '30 days')::int AS "newLast30Days",
     count(*) FILTER(WHERE status='ACTIVE')::int AS "activeCustomers" FROM public.app_users WHERE user_type='CUSTOMER'`),
    database.query(`SELECT date_trunc('month',created_at)::date::text AS month,count(*)::int AS "newCustomers"
     FROM public.app_users WHERE user_type='CUSTOMER' AND created_at>=now()-interval '12 months' GROUP BY 1 ORDER BY 1`),
    database.query(`SELECT count(*)::int AS "repeatCustomers" FROM (SELECT customer_id FROM public.orders WHERE customer_id IS NOT NULL
     AND payment_status IN('CAPTURED','PARTIALLY_REFUNDED') GROUP BY customer_id HAVING count(*)>1) repeat`)
   ]);
   return reply.send({data:{summary:summary.rows[0],monthly:monthly.rows,repeat:repeat.rows[0]}});
  }catch(error){_request.log.error({err:error},'Customer report query failed');return reply.code(503).send({error:{code:'REPORTS_UNAVAILABLE',message:'Customer reports are unavailable'}});}
 });
};
