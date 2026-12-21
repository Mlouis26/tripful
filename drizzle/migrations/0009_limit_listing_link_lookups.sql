CREATE TABLE public.listing_link_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash TEXT NOT NULL CHECK (char_length(ip_hash) = 64),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON public.listing_link_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.listing_link_requests TO service_role;

ALTER TABLE public.listing_link_requests ENABLE ROW LEVEL SECURITY;

CREATE INDEX listing_link_requests_hash_time_idx
  ON public.listing_link_requests (ip_hash, requested_at DESC);
CREATE INDEX listing_link_requests_time_idx
  ON public.listing_link_requests (requested_at);

COMMENT ON TABLE public.listing_link_requests IS 'Server-only rolling counts of listing-link lookups; network addresses are keyed one-way hashes and pasted links are never stored.';