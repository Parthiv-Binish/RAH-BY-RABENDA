BEGIN;

DROP INDEX IF EXISTS public.pos_one_open_session_per_terminal_idx;
CREATE UNIQUE INDEX IF NOT EXISTS pos_one_pending_session_per_terminal_idx
  ON public.pos_sessions (terminal_id)
  WHERE status IN ('OPEN', 'RECONCILIATION_REQUIRED');

COMMIT;
