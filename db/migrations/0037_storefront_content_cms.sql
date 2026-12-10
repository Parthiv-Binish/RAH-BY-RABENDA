-- Versioned homepage CMS with independent author/publisher controls.
CREATE TABLE IF NOT EXISTS public.storefront_content (
  content_key text PRIMARY KEY CHECK (content_key IN ('HOMEPAGE')),
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL,
  published_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  published_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.storefront_content_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_key text NOT NULL CHECK (content_key IN ('HOMEPAGE')),
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  published_at timestamptz,
  UNIQUE(content_key,revision)
);
CREATE INDEX IF NOT EXISTS storefront_content_drafts_created_idx ON public.storefront_content_drafts(content_key,created_at DESC);
ALTER TABLE public.storefront_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_content_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_content,public.storefront_content_drafts FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON public.storefront_content,public.storefront_content_drafts FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON public.storefront_content,public.storefront_content_drafts FROM authenticated; END IF;
END $$;

INSERT INTO public.permissions(code,module,action,description) VALUES
 ('storefront.content.manage','storefront.content','manage','Create and review storefront content drafts'),
 ('storefront.content.publish','storefront.content','publish','Publish storefront content revisions')
ON CONFLICT(code) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code IN ('PLATFORM_ADMIN','MARKETING_MANAGER') AND p.code='storefront.content.manage'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='PLATFORM_ADMIN' AND p.code='storefront.content.publish'
ON CONFLICT DO NOTHING;
