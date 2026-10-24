CREATE TABLE public.trip_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text NOT NULL,
  is_organizer boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.poll_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('stay','flight','activity')),
  ref_id text NOT NULL,
  label text NOT NULL,
  deadline timestamptz,
  anonymous boolean NOT NULL DEFAULT false,
  locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, kind, ref_id)
);
CREATE TABLE public.poll_votes (
  poll_item_id uuid NOT NULL REFERENCES public.poll_items(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('yes','maybe','no')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_item_id, member_id)
);
GRANT ALL ON public.trip_groups, public.group_members, public.poll_items, public.poll_votes TO service_role;
ALTER TABLE public.trip_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;