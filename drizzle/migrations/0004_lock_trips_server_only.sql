DROP POLICY IF EXISTS "Anyone can read shared trips" ON public.trips;
DROP POLICY IF EXISTS "Anyone can save trips" ON public.trips;
REVOKE ALL ON public.trips FROM anon, authenticated;
GRANT ALL ON public.trips TO service_role;