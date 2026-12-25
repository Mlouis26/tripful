CREATE TABLE public.booking_items (
 group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('stay','activity')),
 ref_id text NOT NULL CHECK (length(ref_id) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'not_booked' CHECK (status IN ('not_booked','booked')),
 booked_by_member_id uuid REFERENCES public.group_members(id) ON DELETE SET NULL,
 book_by date,
 price_per_person numeric CHECK (price_per_person >= 0 AND price_per_person <= 10000000),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (group_id,kind,ref_id)
);
GRANT ALL ON public.booking_items TO service_role;
REVOKE ALL ON public.booking_items FROM anon, authenticated;
ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX booking_items_assignee_idx ON public.booking_items(booked_by_member_id);
CREATE OR REPLACE FUNCTION public.save_group_booking(p_group_id uuid, p_actor_id uuid, p_kind text, p_ref_id text, p_status text, p_assignee_id uuid, p_book_by date, p_price numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE g public.trip_groups%ROWTYPE; actor public.group_members%ROWTYPE; old_row public.booking_items%ROWTYPE; org_id uuid; assigned uuid;
BEGIN
 SELECT * INTO g FROM public.trip_groups WHERE id = p_group_id FOR UPDATE;
 IF NOT FOUND OR g.status <> 'finalized' THEN RAISE EXCEPTION 'Results must be locked before changing bookings.'; END IF;
 SELECT * INTO actor FROM public.group_members WHERE id = p_actor_id AND group_id = p_group_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Please rejoin this trip.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.poll_items WHERE group_id=p_group_id AND kind=p_kind AND ref_id=p_ref_id AND locked AND NOT not_picked) THEN RAISE EXCEPTION 'This pick needs review. Lock it again before changing its booking.'; END IF;
 SELECT id INTO org_id FROM public.group_members WHERE group_id=p_group_id AND is_organizer ORDER BY joined_at LIMIT 1;
 SELECT * INTO old_row FROM public.booking_items WHERE group_id=p_group_id AND kind=p_kind AND ref_id=p_ref_id;
 assigned := COALESCE(old_row.booked_by_member_id,org_id);
 IF NOT actor.is_organizer AND (assigned IS DISTINCT FROM actor.id OR p_assignee_id IS DISTINCT FROM assigned) THEN RAISE EXCEPTION 'Only the organizer or assigned member can change this booking. Only the organizer can reassign it.'; END IF;
 IF p_assignee_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_assignee_id AND group_id=p_group_id) THEN RAISE EXCEPTION 'Choose a member who has joined this trip.'; END IF;
 INSERT INTO public.booking_items(group_id,kind,ref_id,status,booked_by_member_id,book_by,price_per_person)
 VALUES(p_group_id,p_kind,p_ref_id,p_status,p_assignee_id,p_book_by,p_price)
 ON CONFLICT(group_id,kind,ref_id) DO UPDATE SET status=EXCLUDED.status,booked_by_member_id=EXCLUDED.booked_by_member_id,book_by=EXCLUDED.book_by,price_per_person=EXCLUDED.price_per_person,updated_at=now();
END $fn$;
REVOKE ALL ON FUNCTION public.save_group_booking(uuid,uuid,text,text,text,uuid,date,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_group_booking(uuid,uuid,text,text,text,uuid,date,numeric) TO service_role;