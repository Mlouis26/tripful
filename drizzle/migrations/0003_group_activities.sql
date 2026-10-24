ALTER TABLE public.trip_groups ADD COLUMN auto_vote_activities boolean NOT NULL DEFAULT true;
CREATE TABLE public.group_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.trip_groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Other',
  cost_per_person numeric(10,2),
  link text,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_activities_group_idx ON public.group_activities(group_id);
GRANT ALL ON public.group_activities TO service_role;
ALTER TABLE public.group_activities ENABLE ROW LEVEL SECURITY;