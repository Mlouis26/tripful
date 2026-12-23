CREATE FUNCTION public.enforce_guest_cap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM public.trip_groups WHERE id = NEW.group_id FOR UPDATE;
  IF (SELECT count(*) FROM public.group_guests WHERE group_id = NEW.group_id) >= 50 THEN
    RAISE EXCEPTION 'guest list is full' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.enforce_guest_cap() FROM public, anon, authenticated;
CREATE TRIGGER group_guests_cap BEFORE INSERT ON public.group_guests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_guest_cap();