ALTER TABLE public.trip_groups
  ADD COLUMN owner_user_id uuid,
  ADD COLUMN source_trip_id uuid,
  ADD COLUMN plan_ready boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX trip_groups_source_trip_id_key ON public.trip_groups (source_trip_id) WHERE source_trip_id IS NOT NULL;
CREATE INDEX trip_groups_owner_user_id_idx ON public.trip_groups (owner_user_id);

CREATE TABLE public.group_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  owner_user_id uuid,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  phone text CHECK (phone ~ '^\+1[0-9]{10}$'),
  covered boolean NOT NULL DEFAULT false,
  member_id uuid REFERENCES public.group_members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX group_guests_group_name_key ON public.group_guests (group_id, lower(btrim(name)));
CREATE UNIQUE INDEX group_guests_group_phone_key ON public.group_guests (group_id, phone) WHERE phone IS NOT NULL;
CREATE UNIQUE INDEX group_guests_member_id_key ON public.group_guests (member_id) WHERE member_id IS NOT NULL;
CREATE INDEX group_guests_owner_user_id_idx ON public.group_guests (owner_user_id);

GRANT SELECT ON public.group_guests TO authenticated;
GRANT ALL ON public.group_guests TO service_role;
ALTER TABLE public.group_guests ENABLE ROW LEVEL SECURITY;
CREATE POLICY group_guests_owner_read ON public.group_guests FOR SELECT TO authenticated
  USING (owner_user_id = (select auth.uid()));

CREATE TABLE public.guest_list_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('group', 'guest')),
  requested_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guest_list_requests_user_idx ON public.guest_list_requests (user_id, kind, requested_at DESC);
GRANT ALL ON public.guest_list_requests TO service_role;
ALTER TABLE public.guest_list_requests ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.clear_guest_phones_for_trip() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.group_guests SET phone = NULL
  WHERE phone IS NOT NULL AND group_id IN (SELECT id FROM public.trip_groups WHERE source_trip_id = OLD.id);
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.clear_guest_phones_for_trip() FROM public, anon, authenticated;
CREATE TRIGGER trips_clear_guest_phones BEFORE DELETE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.clear_guest_phones_for_trip();

CREATE FUNCTION public.clear_guest_phones_for_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.group_guests SET phone = NULL WHERE phone IS NOT NULL AND owner_user_id = OLD.id;
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.clear_guest_phones_for_owner() FROM public, anon, authenticated;
CREATE TRIGGER profiles_clear_guest_phones BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.clear_guest_phones_for_owner();