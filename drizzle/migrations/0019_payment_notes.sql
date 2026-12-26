CREATE TABLE public.payment_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL CHECK (amount > 0 AND amount <= 1000000),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 140),
  method text CHECK (method IS NULL OR method IN ('venmo','zelle','cashapp','cash','other')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','cancelled')),
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
GRANT ALL ON public.payment_notes TO service_role;
REVOKE ALL ON public.payment_notes FROM anon, authenticated;
ALTER TABLE public.payment_notes ENABLE ROW LEVEL SECURITY;
CREATE INDEX payment_notes_group_idx ON public.payment_notes(group_id, status);
CREATE INDEX payment_notes_member_idx ON public.payment_notes(member_id, created_at DESC);
CREATE INDEX payment_notes_payment_idx ON public.payment_notes(payment_id);
CREATE UNIQUE INDEX payment_notes_one_pending_idx ON public.payment_notes(member_id) WHERE status = 'pending';

CREATE FUNCTION public.send_payment_note(p_group_id uuid, p_member_id uuid, p_amount numeric, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE m public.group_members%ROWTYPE; new_id uuid;
BEGIN
  -- The member-row lock makes the count below safe against two taps at once.
  SELECT * INTO m FROM public.group_members WHERE id = p_member_id AND group_id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Please rejoin this trip.'; END IF;
  IF m.is_organizer THEN RAISE EXCEPTION 'You collect the money, so there is nothing to send.'; END IF;
  IF EXISTS (SELECT 1 FROM public.group_guests WHERE group_id = p_group_id AND member_id = p_member_id AND covered) THEN
    RAISE EXCEPTION 'Your share is covered by the group, so there is nothing to send.';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Enter an amount.'; END IF;
  IF EXISTS (SELECT 1 FROM public.payment_notes WHERE member_id = p_member_id AND status = 'pending') THEN
    RAISE EXCEPTION 'You already have a note waiting for the organizer.';
  END IF;
  IF (SELECT count(*) FROM public.payment_notes WHERE member_id = p_member_id AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'You have sent a few notes today. Please try again tomorrow.';
  END IF;
  INSERT INTO public.payment_notes(group_id, member_id, amount, note)
  VALUES (p_group_id, p_member_id, round(p_amount, 2), left(btrim(coalesce(p_note, '')), 140))
  RETURNING id INTO new_id;
  RETURN new_id;
END $fn$;
REVOKE ALL ON FUNCTION public.send_payment_note(uuid,uuid,numeric,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_payment_note(uuid,uuid,numeric,text) TO service_role;

CREATE FUNCTION public.resolve_payment_note(p_group_id uuid, p_actor_id uuid, p_note_id uuid, p_confirm boolean, p_method text, p_owed numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE n public.payment_notes%ROWTYPE; pay_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.group_members WHERE id = p_actor_id AND group_id = p_group_id AND is_organizer) THEN
    RAISE EXCEPTION 'Only the organizer can do that.';
  END IF;
  SELECT * INTO n FROM public.payment_notes WHERE id = p_note_id AND group_id = p_group_id FOR UPDATE;
  IF NOT FOUND OR n.status <> 'pending' THEN RAISE EXCEPTION 'This note is no longer waiting.'; END IF;
  IF NOT p_confirm THEN
    UPDATE public.payment_notes SET status = 'declined', resolved_at = now() WHERE id = n.id;
    RETURN;
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('venmo','zelle','cashapp','cash','other') THEN RAISE EXCEPTION 'Choose how it was paid.'; END IF;
  IF EXISTS (SELECT 1 FROM public.group_members WHERE id = n.member_id AND is_organizer) THEN
    RAISE EXCEPTION 'You collect the money, so you can''t mark your own share as received.';
  END IF;
  INSERT INTO public.payments(group_id, member_id, amount, method, note, owed_at_record)
  VALUES (n.group_id, n.member_id, n.amount, p_method, n.note, greatest(coalesce(p_owed, 0), 0))
  RETURNING id INTO pay_id;
  UPDATE public.payment_notes SET status = 'confirmed', method = p_method, payment_id = pay_id, resolved_at = now() WHERE id = n.id;
END $fn$;
REVOKE ALL ON FUNCTION public.resolve_payment_note(uuid,uuid,uuid,boolean,text,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_payment_note(uuid,uuid,uuid,boolean,text,numeric) TO service_role;