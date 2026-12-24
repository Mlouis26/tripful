ALTER TABLE public.trip_groups ADD COLUMN status text NOT NULL DEFAULT 'voting';
ALTER TABLE public.trip_groups ADD COLUMN results_review jsonb;
ALTER TABLE public.poll_items ADD COLUMN not_picked boolean NOT NULL DEFAULT false;

UPDATE public.trip_groups AS g
SET status = COALESCE(
  (SELECT CASE WHEN t.status IN ('draft', 'voting', 'finalized') THEN t.status END FROM public.trips AS t WHERE t.id = g.source_trip_id),
  CASE WHEN g.plan_ready THEN 'voting' ELSE 'draft' END
);

ALTER TABLE public.trip_groups ADD CONSTRAINT trip_groups_status_check CHECK (status IN ('draft', 'voting', 'finalized'));
CREATE INDEX trip_groups_status_idx ON public.trip_groups (status);

CREATE OR REPLACE FUNCTION public.sync_group_trip(p_trip_id uuid, p_trip jsonb, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF p_trip_id IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.trips
  SET
    data = jsonb_set(data, '{trip}', p_trip, true),
    trip_type = COALESCE(p_trip->'input'->>'tripType', trip_type),
    destination = COALESCE(p_trip->'input'->>'destination', destination),
    check_in = COALESCE(p_trip->'input'->>'checkIn', check_in),
    check_out = COALESCE(p_trip->'input'->>'checkOut', check_out),
    number_of_people = GREATEST(1, COALESCE((p_trip->'input'->>'people')::integer, number_of_people)),
    preferences = jsonb_build_object(
      'budget', p_trip->'input'->'budget',
      'interests', COALESCE(p_trip->'input'->'interests', '[]'::jsonb),
      'pace', COALESCE(p_trip->'input'->>'pace', 'Balanced'),
      'vibe', COALESCE(p_trip->'input'->>'groupVibe', p_trip->'input'->>'vibe', ''),
      'notes', COALESCE(p_trip->'input'->>'notes', ''),
      'lodging', COALESCE(p_trip->'input'->>'lodging', 'both')
    ),
    selected_stay_options = jsonb_build_object(
      'selectedStayId', p_trip->'selectedStayId',
      'stayPicks', COALESCE(p_trip->'stayPicks', '{}'::jsonb)
    ),
    selected_flights = COALESCE(p_trip->'selectedFlights', '[]'::jsonb),
    selected_activities = COALESCE(p_trip->'selectedActivityIds', '[]'::jsonb),
    itinerary_data = COALESCE(p_trip->'itinerary', '{}'::jsonb),
    status = p_status
  WHERE id = p_trip_id AND is_shared = false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_group_results(
  p_group_id uuid,
  p_expected_trip jsonb,
  p_expected_polls jsonb,
  p_final_trip jsonb,
  p_selected_poll_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  g public.trip_groups%ROWTYPE;
  current_polls jsonb;
  selected_count integer;
  review jsonb;
BEGIN
  SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found.';
  END IF;
  IF NOT g.plan_ready THEN
    RAISE EXCEPTION 'Build the trip plan before locking results.';
  END IF;
  IF g.status = 'finalized' THEN
    RAISE EXCEPTION 'These results are already finalized.';
  END IF;
  IF g.trip IS DISTINCT FROM p_expected_trip THEN
    RAISE EXCEPTION 'The plan changed while you were reviewing. Refresh and try again.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'kind', p.kind,
    'refId', p.ref_id,
    'locked', p.locked,
    'notPicked', p.not_picked
  ) ORDER BY p.id), '[]'::jsonb)
  INTO current_polls
  FROM public.poll_items AS p
  WHERE p.group_id = p_group_id;

  IF current_polls IS DISTINCT FROM p_expected_polls THEN
    RAISE EXCEPTION 'The vote options changed while you were reviewing. Refresh and try again.';
  END IF;

  SELECT count(*) INTO selected_count
  FROM public.poll_items
  WHERE group_id = p_group_id AND id = ANY(p_selected_poll_ids);
  IF selected_count <> COALESCE(array_length(p_selected_poll_ids, 1), 0) THEN
    RAISE EXCEPTION 'One of the selected options is no longer available. Refresh and try again.';
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_selected_poll_ids) AS x) <> COALESCE(array_length(p_selected_poll_ids, 1), 0) THEN
    RAISE EXCEPTION 'Choose each option only once.';
  END IF;
  IF p_final_trip IS NULL OR jsonb_typeof(p_final_trip) <> 'object' THEN
    RAISE EXCEPTION 'The final plan is invalid.';
  END IF;

  review = jsonb_build_object(
    'previousTrip', g.trip,
    'previousPolls', current_polls,
    'selectedPollIds', to_jsonb(p_selected_poll_ids),
    'reviewedAt', now()
  );

  UPDATE public.poll_items
  SET
    locked = (id = ANY(p_selected_poll_ids)),
    not_picked = NOT (id = ANY(p_selected_poll_ids))
  WHERE group_id = p_group_id;

  UPDATE public.trip_groups
  SET trip = p_final_trip, status = 'finalized', results_review = review
  WHERE id = p_group_id;

  PERFORM public.sync_group_trip(g.source_trip_id, p_final_trip, 'finalized');
  RETURN jsonb_build_object('ok', true, 'status', 'finalized');
END;
$function$;

CREATE OR REPLACE FUNCTION public.reopen_group_results(p_group_id uuid, p_status text DEFAULT 'voting')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  g public.trip_groups%ROWTYPE;
  previous_trip jsonb;
  previous_polls jsonb;
BEGIN
  IF p_status NOT IN ('voting', 'draft') THEN
    RAISE EXCEPTION 'Choose Voting or Draft when reopening.';
  END IF;
  SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found.';
  END IF;
  IF g.status <> 'finalized' OR g.results_review IS NULL THEN
    RAISE EXCEPTION 'There are no locked results to reopen.';
  END IF;
  previous_trip = g.results_review->'previousTrip';
  previous_polls = g.results_review->'previousPolls';
  IF previous_trip IS NULL OR previous_trip = 'null'::jsonb OR previous_polls IS NULL THEN
    RAISE EXCEPTION 'The earlier plan could not be restored.';
  END IF;

  UPDATE public.poll_items AS p
  SET
    locked = COALESCE((prev.value->>'locked')::boolean, false),
    not_picked = COALESCE((prev.value->>'notPicked')::boolean, false)
  FROM jsonb_array_elements(previous_polls) AS prev
  WHERE p.group_id = p_group_id AND p.id = (prev.value->>'id')::uuid;

  UPDATE public.trip_groups
  SET trip = previous_trip, status = p_status, results_review = NULL
  WHERE id = p_group_id;

  PERFORM public.sync_group_trip(g.source_trip_id, previous_trip, p_status);
  RETURN jsonb_build_object('ok', true, 'status', p_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_group_status(p_group_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  g public.trip_groups%ROWTYPE;
BEGIN
  IF p_status NOT IN ('draft', 'voting', 'finalized') THEN
    RAISE EXCEPTION 'Choose a valid trip status.';
  END IF;
  SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found.';
  END IF;
  IF p_status = 'finalized' AND NOT g.plan_ready THEN
    RAISE EXCEPTION 'Build the trip plan before finalizing.';
  END IF;
  IF g.status = 'finalized' AND p_status <> 'finalized' AND g.results_review IS NOT NULL THEN
    RAISE EXCEPTION 'Reopen the locked results before changing this status.';
  END IF;
  UPDATE public.trip_groups SET status = p_status WHERE id = p_group_id;
  IF g.source_trip_id IS NOT NULL THEN
    UPDATE public.trips SET status = p_status WHERE id = g.source_trip_id AND is_shared = false;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', p_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_group_trip(uuid, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finalize_group_results(uuid, jsonb, jsonb, jsonb, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reopen_group_results(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_group_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_group_trip(uuid, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_group_results(uuid, jsonb, jsonb, jsonb, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.reopen_group_results(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_group_status(uuid, text) TO service_role;
