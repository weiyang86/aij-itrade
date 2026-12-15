BEGIN;

CREATE TABLE public.ai_itrade_member_billing_account (
  project_id TEXT NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 1000000000),
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'plus', 'pro')),
  tier_until TIMESTAMPTZ,
  applications JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(applications) = 'object'),
  PRIMARY KEY (project_id, member_id),
  CHECK ((tier = 'free') = (tier_until IS NULL))
);

CREATE TABLE public.ai_itrade_member_billing_request (
  id UUID PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  offer TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor > 0),
  credit_points INTEGER NOT NULL DEFAULT 0 CHECK (credit_points >= 0),
  duration_days INTEGER NOT NULL DEFAULT 0 CHECK (duration_days BETWEEN 0 AND 365),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  settlement TEXT CHECK (settlement IN ('offline', 'points')),
  handled_by TEXT,
  handled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((status = 'completed') = (settlement IS NOT NULL AND handled_by IS NOT NULL AND handled_at IS NOT NULL)),
  CHECK ((credit_points > 0) <> (duration_days > 0))
);

CREATE UNIQUE INDEX ai_itrade_member_billing_request_pending_offer
  ON public.ai_itrade_member_billing_request (project_id, member_id, offer) WHERE status = 'pending';

CREATE INDEX ai_itrade_member_billing_request_member_history
  ON public.ai_itrade_member_billing_request (project_id, member_id, created_at DESC);

CREATE INDEX ai_itrade_member_billing_request_queue
  ON public.ai_itrade_member_billing_request (project_id, status, created_at DESC);

COMMIT;
