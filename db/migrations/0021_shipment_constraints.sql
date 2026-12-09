-- One full shipment per order until split-shipment allocation is implemented.
CREATE UNIQUE INDEX IF NOT EXISTS shipments_one_per_order_idx ON public.shipments(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS shipment_events_provider_event_idx
  ON public.shipment_events(provider_event_id) WHERE provider_event_id IS NOT NULL;
