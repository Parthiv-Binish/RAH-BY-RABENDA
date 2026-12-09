INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('finance.invoice.read', 'finance.invoice', 'read', 'Read tax invoices and credit notes'),
  ('finance.invoice.issue', 'finance.invoice', 'issue', 'Issue invoices and credit notes'),
  ('finance.return.manage', 'finance.return', 'manage', 'Review and process customer returns'),
  ('finance.settlement.reconcile', 'finance.settlement', 'reconcile', 'Reconcile payment settlements'),
  ('finance.journal.post', 'finance.journal', 'post', 'Post balanced finance journals')
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'finance.invoice.read','finance.invoice.issue','finance.return.manage','finance.settlement.reconcile','finance.journal.post','finance.reconcile','orders.refund.approve','audit.read'
) WHERE r.code = 'FINANCE'
ON CONFLICT DO NOTHING;
