-- B15 root-reviewed minimal self preference association; original identities unchanged.
BEGIN;
-- Existing ProjectProfile / MemberUser remain the sole identity owners.
CREATE TABLE public.ai_itrade_personal_preference (
  project_id TEXT NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ui_locale TEXT NOT NULL CHECK (ui_locale IN ('zh','en','id','th','vi')),
  default_business_language TEXT NOT NULL CHECK (default_business_language IN ('zh','en','id','th','vi')),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, member_id)
);

COMMIT;
