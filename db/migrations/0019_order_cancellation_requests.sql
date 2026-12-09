CREATE TABLE IF NOT EXISTS public.order_cancellation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  reason_code text NOT NULL CHECK (reason_code IN ('CHANGE_OF_MIND','WRONG_ITEM','DUPLICATE_ORDER','DELIVERY_TIMELINE','OTHER')),
  customer_note text,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','APPROVED','REJECTED','COMPLETED','WITHDRAWN')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  resolution_note text,
  completed_at timestamptz,
  CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS order_cancellation_active_request_idx
  ON public.order_cancellation_requests(order_id)
  WHERE status IN ('REQUESTED','APPROVED');
CREATE INDEX IF NOT EXISTS order_cancellation_customer_idx
  ON public.order_cancellation_requests(customer_id, requested_at DESC);

ALTER TABLE public.order_cancellation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_cancellation_requests FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.order_cancellation_requests FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.order_cancellation_requests FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.order_cancellation_requests IS 'Customer cancellation requests requiring staff review; payment reversal and stock release are separate controlled workflows.';
