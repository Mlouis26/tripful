ALTER TABLE public.trip_groups ADD COLUMN payment_settings jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.group_members ADD COLUMN origin text;
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('venmo','zelle','cashapp','cash','other')),
  note text NOT NULL DEFAULT '',
  owed_at_record numeric(10,2) NOT NULL DEFAULT 0,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_group_idx ON public.payments(group_id);
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;