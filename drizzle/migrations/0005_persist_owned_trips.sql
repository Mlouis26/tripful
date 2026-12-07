ALTER TABLE public.trips
 ADD COLUMN owner_user_id uuid,
 ADD COLUMN guest_token text,
 ADD COLUMN name text NOT NULL DEFAULT 'Untitled trip',
 ADD COLUMN trip_type text NOT NULL DEFAULT 'group',
 ADD COLUMN destination text NOT NULL DEFAULT '',
 ADD COLUMN check_in text NOT NULL DEFAULT '',
 ADD COLUMN check_out text NOT NULL DEFAULT '',
 ADD COLUMN number_of_people integer NOT NULL DEFAULT 1,
 ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD COLUMN selected_stay_options jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD COLUMN selected_flights jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN selected_activities jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN itinerary_data jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD COLUMN status text NOT NULL DEFAULT 'draft',
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN is_shared boolean NOT NULL DEFAULT true;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;
GRANT ALL ON public.trips TO service_role;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY trips_owner_select ON public.trips FOR SELECT TO authenticated USING (owner_user_id = auth.uid() AND NOT is_shared);
CREATE POLICY trips_owner_insert ON public.trips FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid() AND guest_token IS NULL AND NOT is_shared);
CREATE POLICY trips_owner_update ON public.trips FOR UPDATE TO authenticated USING (owner_user_id = auth.uid() AND NOT is_shared) WITH CHECK (owner_user_id = auth.uid() AND guest_token IS NULL AND NOT is_shared);
CREATE POLICY trips_owner_delete ON public.trips FOR DELETE TO authenticated USING (owner_user_id = auth.uid() AND NOT is_shared);
ALTER TABLE public.trips ADD CONSTRAINT trips_status_valid CHECK (status IN ('draft', 'voting', 'finalized'));
CREATE INDEX trips_owner_updated ON public.trips(owner_user_id, updated_at DESC);
CREATE INDEX trips_guest_token ON public.trips(guest_token) WHERE owner_user_id IS NULL;
CREATE FUNCTION public.touch_trip_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER trips_updated_at BEFORE UPDATE ON public.trips FOR EACH ROW EXECUTE FUNCTION public.touch_trip_updated_at();