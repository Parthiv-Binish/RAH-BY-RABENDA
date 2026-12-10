INSERT INTO public.permissions (code,module,action,description)
VALUES
  ('finance.credit_note.create','finance.credit_note','create','Create and submit credit note drafts for tax review'),
  ('finance.credit_note.approve','finance.credit_note','approve','Independently approve and issue credit notes after refund settlement')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM public.roles r
JOIN public.permissions p ON p.code IN ('finance.credit_note.create','finance.credit_note.approve')
WHERE r.code='FINANCE'
ON CONFLICT DO NOTHING;
