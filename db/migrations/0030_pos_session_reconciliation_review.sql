BEGIN;

ALTER TABLE public.pos_sessions
  ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS variance_reviewed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS variance_resolution_note text;

COMMENT ON COLUMN public.pos_sessions.closed_by IS
  'Staff actor who counted and closed the till session.';
COMMENT ON COLUMN public.pos_sessions.variance_reviewed_by IS
  'Independent staff actor who reviewed a non-zero cash variance.';
COMMENT ON COLUMN public.pos_sessions.variance_resolution_note IS
  'Audited resolution note for a cash variance; does not alter immutable cash movements.';

COMMIT;
