-- CRM, support, communication and consent-aware campaign operations.
CREATE TABLE IF NOT EXISTS public.customer_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  label text NOT NULL,
  color_token text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.customer_tag_map (
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  tag_id uuid NOT NULL REFERENCES public.customer_tags(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(customer_id, tag_id)
);
CREATE TABLE IF NOT EXISTS public.customer_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  definition jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.customer_segment_members (
  segment_id uuid NOT NULL REFERENCES public.customer_segments(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  evaluation_version integer NOT NULL,
  PRIMARY KEY(segment_id, customer_id)
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  subject text NOT NULL,
  category text,
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PENDING_CUSTOMER', 'PENDING_INTERNAL', 'RESOLVED', 'CLOSED')),
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  first_response_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_tickets_customer_idx ON public.support_tickets(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_queue_idx ON public.support_tickets(status, priority, created_at);
CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  sender_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  sender_type text NOT NULL CHECK (sender_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
  body text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  internal_note boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON public.support_messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS public.communication_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  locale text NOT NULL DEFAULT 'en-IN',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  subject text,
  body text NOT NULL,
  provider_template_id text,
  approval_status text NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'RETIRED')),
  active boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(code, channel, locale, version)
);
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  segment_id uuid REFERENCES public.customer_segments(id) ON DELETE RESTRICT,
  template_id uuid NOT NULL REFERENCES public.communication_templates(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'VALIDATION', 'PENDING_APPROVAL', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED')),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  scheduled_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  quiet_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  frequency_cap jsonb NOT NULL DEFAULT '{}'::jsonb,
  suppression_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS public.campaign_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE RESTRICT,
  reviewer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
  reason text,
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.campaign_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  consent_event_id uuid NOT NULL REFERENCES public.consent_events(id) ON DELETE RESTRICT,
  consent_policy_version text NOT NULL,
  status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SUPPRESSED', 'CANCELLED')),
  provider_message_id text,
  scheduled_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(campaign_id, customer_id, channel)
);
CREATE INDEX IF NOT EXISTS campaign_deliveries_queue_idx ON public.campaign_deliveries(status, scheduled_at);

CREATE TABLE IF NOT EXISTS public.communication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  direction text NOT NULL CHECK (direction IN ('INBOUND', 'OUTBOUND')),
  provider text NOT NULL,
  provider_event_id text,
  provider_message_id text,
  event_type text NOT NULL,
  status text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_event_id)
);
CREATE INDEX IF NOT EXISTS communication_events_customer_idx ON public.communication_events(customer_id, occurred_at DESC);
CREATE TABLE IF NOT EXISTS public.crm_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  note text NOT NULL,
  visibility text NOT NULL DEFAULT 'STAFF_ONLY' CHECK (visibility IN ('STAFF_ONLY', 'CUSTOMER_VISIBLE')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['customer_segments','support_tickets','marketing_campaigns'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

ALTER TABLE public.customer_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_tag_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_segment_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_tags, public.customer_tag_map, public.customer_segments, public.customer_segment_members,
  public.support_tickets, public.support_messages, public.communication_templates, public.marketing_campaigns,
  public.campaign_approvals, public.campaign_deliveries, public.communication_events, public.crm_notes FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.customer_tags, public.customer_tag_map, public.customer_segments, public.customer_segment_members, public.support_tickets, public.support_messages, public.communication_templates, public.marketing_campaigns, public.campaign_approvals, public.campaign_deliveries, public.communication_events, public.crm_notes FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.customer_tags, public.customer_tag_map, public.customer_segments, public.customer_segment_members, public.support_tickets, public.support_messages, public.communication_templates, public.marketing_campaigns, public.campaign_approvals, public.campaign_deliveries, public.communication_events, public.crm_notes FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.campaign_deliveries IS 'Each outbound campaign send records the exact consent event and policy version used for eligibility.';
COMMENT ON TABLE public.support_messages IS 'Internal notes must never be returned to customer-facing conversation APIs.';
