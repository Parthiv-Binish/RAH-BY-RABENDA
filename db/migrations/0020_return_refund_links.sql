ALTER TABLE public.refund_requests
  ADD COLUMN IF NOT EXISTS return_request_id uuid REFERENCES public.return_requests(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_return_active_idx
  ON public.refund_requests(return_request_id)
  WHERE return_request_id IS NOT NULL AND status IN ('REQUESTED','APPROVED','PROCESSING','SUCCEEDED');

CREATE UNIQUE INDEX IF NOT EXISTS return_requests_one_per_order_idx ON public.return_requests(order_id);

CREATE UNIQUE INDEX IF NOT EXISTS return_inspections_one_final_per_item_idx
  ON public.return_inspections(return_item_id);
