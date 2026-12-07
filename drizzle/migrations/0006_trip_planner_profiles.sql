CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 display_name text NOT NULL DEFAULT '',
 avatar_url text,
 preferences jsonb NOT NULL DEFAULT '{}'::jsonb
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_read_own ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE FUNCTION public.create_tripful_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN
 INSERT INTO public.profiles(id, display_name, avatar_url) VALUES (NEW.id, coalesce(NEW.raw_user_meta_data->>'full_name', ''), NEW.raw_user_meta_data->>'avatar_url') ON CONFLICT (id) DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER tripful_profile_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_tripful_profile();
INSERT INTO public.profiles(id, display_name, avatar_url) SELECT id, coalesce(raw_user_meta_data->>'full_name', ''), raw_user_meta_data->>'avatar_url' FROM auth.users ON CONFLICT (id) DO NOTHING;