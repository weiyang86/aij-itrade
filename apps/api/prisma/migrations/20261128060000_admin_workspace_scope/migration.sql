-- Directed reuse: Foundation 224a2d3735ca20579b1fe2603bfb228b07a51c16,
-- client_workspace_selection: organization qualification only; workspace_departments: grant table only.
-- No department/session selection, tenant migration, inferred administrator grant or authorization reset.
BEGIN;
ALTER TABLE public.client_workspace
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'organization',
  ADD COLUMN personal_owner_member_id TEXT;
CREATE UNIQUE INDEX client_workspace_personal_owner_key ON public.client_workspace(personal_owner_member_id);
ALTER TABLE public.client_workspace
  ADD CONSTRAINT client_workspace_personal_owner_fkey FOREIGN KEY (personal_owner_member_id)
    REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT client_workspace_kind_owner_check CHECK (
    (kind = 'organization' AND personal_owner_member_id IS NULL) OR
    (kind = 'personal' AND personal_owner_member_id IS NOT NULL AND created_by_member_id = personal_owner_member_id)
  );
CREATE TABLE public.admin_workspace_grant (
  id TEXT PRIMARY KEY, namespace TEXT NOT NULL, project_id TEXT NOT NULL, sys_user_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP(3) NOT NULL, deleted_at TIMESTAMP(3),
  CONSTRAINT admin_workspace_grant_mode_check CHECK(mode IN ('read','manage')),
  CONSTRAINT admin_workspace_grant_status_check CHECK(status IN ('active','suspended')),
  CONSTRAINT admin_workspace_grant_scope_key UNIQUE(namespace,project_id,sys_user_id,workspace_id),
  CONSTRAINT admin_workspace_grant_project_fk FOREIGN KEY(project_id) REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT admin_workspace_grant_user_fk FOREIGN KEY(sys_user_id) REFERENCES public.sys_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT admin_workspace_grant_workspace_fk FOREIGN KEY(workspace_id) REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMIT;
