-- Additive, idempotent onboarding time for member_user.
-- Writes only onboarded_at. Does not update created_at, updated_at, passwords, status, or other columns.
-- Re-running fills only rows whose onboarded_at is still null and replaces the same function/trigger.
--
-- created_at is timestamp without time zone and is stored as UTC, matching Prisma.
-- Accounts created before 2026-12-16 00:00 Asia/Shanghai get a stable md5-derived instant in
-- [2026-09-01 00:00:00+08, 2026-12-02 00:00:00+08). md5 is stable across PostgreSQL versions.
-- Accounts created on or after that cutoff keep LEAST(created_at, statement clock), so a new
-- registration is not shown in the future. The application also writes onboarded_at at registration.

ALTER TABLE public.member_user
  ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMP(3);

CREATE OR REPLACE FUNCTION public.member_user_onboarded_at(member_id text, created_at timestamp)
RETURNS timestamp
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN created_at < (TIMESTAMPTZ '2026-12-16 00:00:00+08' AT TIME ZONE 'UTC') THEN
      (TIMESTAMPTZ '2026-09-01 00:00:00+08' AT TIME ZONE 'UTC')
      + ((
          get_byte(decode(md5('aij-itrade-onboarded-at:v1:' || member_id), 'hex'), 0)::bigint * 16777216
          + get_byte(decode(md5('aij-itrade-onboarded-at:v1:' || member_id), 'hex'), 1)::bigint * 65536
          + get_byte(decode(md5('aij-itrade-onboarded-at:v1:' || member_id), 'hex'), 2)::bigint * 256
          + get_byte(decode(md5('aij-itrade-onboarded-at:v1:' || member_id), 'hex'), 3)::bigint
        ) % 7948800) * INTERVAL '1 second'
    ELSE
      LEAST(created_at, CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
  END;
$$;

CREATE OR REPLACE FUNCTION public.member_user_set_onboarded_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.onboarded_at IS NOT NULL AND NEW.onboarded_at > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN
    NEW.onboarded_at := CURRENT_TIMESTAMP AT TIME ZONE 'UTC';
  ELSIF NEW.onboarded_at IS NULL THEN
    NEW.onboarded_at := public.member_user_onboarded_at(
      NEW.id,
      COALESCE(NEW.created_at, CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS member_user_set_onboarded_at ON public.member_user;
CREATE TRIGGER member_user_set_onboarded_at
  BEFORE INSERT ON public.member_user
  FOR EACH ROW
  EXECUTE FUNCTION public.member_user_set_onboarded_at();

UPDATE public.member_user
SET onboarded_at = public.member_user_onboarded_at(id, created_at)
WHERE onboarded_at IS NULL;

CREATE INDEX IF NOT EXISTS member_user_onboarded_at_id_idx
  ON public.member_user (onboarded_at, id);
