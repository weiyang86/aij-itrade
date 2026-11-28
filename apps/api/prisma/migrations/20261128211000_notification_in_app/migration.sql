-- B8 minimum original notification-owner inbox; delivery truth remains original RuntimeJob.
BEGIN;
CREATE TABLE public.notification_in_app_message (
  id uuid PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  recipient_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  message_id varchar(200) NOT NULL,
  idempotency_key varchar(200) NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz(3),
  CONSTRAINT notification_in_app_project_idempotency_uq UNIQUE(project_id, idempotency_key),
  CONSTRAINT notification_in_app_generic_content_ck CHECK (
    title = '任务状态已更新' AND body = '你的任务状态已更新，请返回任务页面查看。'
  )
);
CREATE INDEX notification_in_app_recipient_created_idx
  ON public.notification_in_app_message(project_id, recipient_id, created_at DESC, id DESC);
CREATE INDEX notification_in_app_unread_idx
  ON public.notification_in_app_message(project_id, recipient_id, created_at DESC, id DESC) WHERE read_at IS NULL;
COMMIT;
