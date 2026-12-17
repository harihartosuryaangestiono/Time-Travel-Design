BEGIN;

ALTER TABLE public.rab_items
  ADD COLUMN IF NOT EXISTS notes text;

COMMIT;

NOTIFY pgrst, 'reload schema';
