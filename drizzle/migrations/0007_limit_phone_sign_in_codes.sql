CREATE TABLE public.phone_code_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_hash TEXT NOT NULL CHECK (char_length(phone_hash) = 64),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT ALL ON public.phone_code_requests TO service_role;

ALTER TABLE public.phone_code_requests ENABLE ROW LEVEL SECURITY;

CREATE INDEX phone_code_requests_hash_time_idx
  ON public.phone_code_requests (phone_hash, requested_at DESC);

COMMENT ON TABLE public.phone_code_requests IS 'Server-only rolling SMS sign-in request counts; phone numbers are SHA-256 hashes.';