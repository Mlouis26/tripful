CREATE OR REPLACE FUNCTION public.cast_group_vote(p_group_id uuid, p_poll_id uuid, p_member_id uuid, p_choice text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  g public.trip_groups%ROWTYPE;
  p public.poll_items%ROWTYPE;
BEGIN
  IF p_choice NOT IN ('yes', 'maybe', 'no') THEN
    RAISE EXCEPTION 'Choose Yes, Maybe or No.';
  END IF;
  SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found.';
  END IF;
  IF g.status = 'finalized' THEN
    RAISE EXCEPTION 'Voting is closed. This is the final plan.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.group_members WHERE id = p_member_id AND group_id = p_group_id) THEN
    RAISE EXCEPTION 'Please rejoin this trip.';
  END IF;
  SELECT * INTO p FROM public.poll_items WHERE id = p_poll_id AND group_id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found.';
  END IF;
  IF p.locked THEN
    RAISE EXCEPTION 'This pick is already locked in.';
  END IF;
  IF p.not_picked THEN
    RAISE EXCEPTION 'This option was not picked.';
  END IF;
  IF p.deadline IS NOT NULL AND p.deadline <= now() THEN
    RAISE EXCEPTION 'Voting has closed.';
  END IF;
  INSERT INTO public.poll_votes (poll_item_id, member_id, choice, updated_at)
  VALUES (p_poll_id, p_member_id, p_choice, now())
  ON CONFLICT (poll_item_id, member_id)
  DO UPDATE SET choice = EXCLUDED.choice, updated_at = now();
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_activity_vote(p_group_id uuid, p_member_id uuid, p_ref_id text, p_label text, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  g public.trip_groups%ROWTYPE;
  p public.poll_items%ROWTYPE;
BEGIN
  SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found.';
  END IF;
  IF g.status = 'finalized' THEN
    RAISE EXCEPTION 'Voting is closed. This is the final plan.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.group_members WHERE id = p_member_id AND group_id = p_group_id) THEN
    RAISE EXCEPTION 'Please rejoin this trip.';
  END IF;
  IF p_on THEN
    INSERT INTO public.poll_items (group_id, kind, ref_id, label)
    VALUES (p_group_id, 'activity', p_ref_id, p_label)
    ON CONFLICT (group_id, kind, ref_id) DO NOTHING;
  END IF;
  SELECT * INTO p FROM public.poll_items WHERE group_id = p_group_id AND kind = 'activity' AND ref_id = p_ref_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true);
  END IF;
  IF p.locked THEN
    RAISE EXCEPTION 'This pick is already locked in.';
  END IF;
  IF p.not_picked THEN
    RAISE EXCEPTION 'This option was not picked.';
  END IF;
  IF p.deadline IS NOT NULL AND p.deadline <= now() THEN
    RAISE EXCEPTION 'Voting has closed.';
  END IF;
  IF p_on THEN
    INSERT INTO public.poll_votes (poll_item_id, member_id, choice, updated_at)
    VALUES (p.id, p_member_id, 'yes', now())
    ON CONFLICT (poll_item_id, member_id)
    DO UPDATE SET choice = 'yes', updated_at = now();
  ELSE
    DELETE FROM public.poll_votes WHERE poll_item_id = p.id AND member_id = p_member_id;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.cast_group_vote(uuid, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_activity_vote(uuid, uuid, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cast_group_vote(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_activity_vote(uuid, uuid, text, text, boolean) TO service_role;
