CREATE TABLE public.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.trips TO anon, authenticated;
GRANT ALL ON public.trips TO service_role;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read shared trips" ON public.trips FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can save trips" ON public.trips FOR INSERT TO anon, authenticated WITH CHECK (octet_length(data::text) < 200000);