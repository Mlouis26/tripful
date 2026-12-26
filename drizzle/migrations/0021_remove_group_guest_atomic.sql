CREATE OR REPLACE FUNCTION public.remove_group_guest(p_group_id uuid, p_guest_id uuid, p_new_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member uuid;
BEGIN
  PERFORM 1 FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  SELECT member_id INTO v_member FROM public.group_guests WHERE id = p_guest_id AND group_id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.group_guests WHERE id = p_guest_id AND group_id = p_group_id;
  IF v_member IS NULL THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.group_members WHERE id = v_member AND group_id = p_group_id AND is_organizer) THEN
    RAISE EXCEPTION 'The organizer cannot be removed';
  END IF;
  DELETE FROM public.group_members WHERE id = v_member AND group_id = p_group_id;
  UPDATE public.trip_groups SET invite_key = p_new_key WHERE id = p_group_id;
  RETURN p_new_key;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_group_guest(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_group_guest(uuid, uuid, text) TO service_role;