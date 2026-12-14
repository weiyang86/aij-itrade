-- Enterprise-scoped messaging channel connection credentials (Telegram / WhatsApp / WeCom).
-- Forward-compatible: additive table only; existing communication settings rows unchanged.
BEGIN;

CREATE TABLE public.ai_itrade_enterprise_channel_connection (
  id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  enterprise_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  public_config TEXT NOT NULL,
  secrets_cipher TEXT,
  secrets_iv TEXT,
  secrets_tag TEXT,
  status TEXT NOT NULL DEFAULT 'unconfigured',
  verified_at TIMESTAMP(3),
  version INTEGER NOT NULL DEFAULT 1,
  updated_by_member_id TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ai_itrade_enterprise_channel_connection_pkey PRIMARY KEY (id),
  CONSTRAINT ai_itrade_enterprise_channel_connection_channel_check CHECK (channel IN ('telegram', 'whatsapp', 'wecom')),
  CONSTRAINT ai_itrade_enterprise_channel_connection_status_check CHECK (status IN ('unconfigured', 'saved', 'connected')),
  CONSTRAINT ai_itrade_enterprise_channel_connection_version_check CHECK (version >= 1),
  CONSTRAINT ai_itrade_enterprise_channel_connection_verified_check CHECK (
    (status = 'connected' AND verified_at IS NOT NULL) OR (status <> 'connected' AND verified_at IS NULL)
  ),
  CONSTRAINT ai_itrade_enterprise_channel_connection_secrets_check CHECK (
    (secrets_cipher IS NULL AND secrets_iv IS NULL AND secrets_tag IS NULL)
    OR (secrets_cipher IS NOT NULL AND secrets_iv IS NOT NULL AND secrets_tag IS NOT NULL)
  ),
  CONSTRAINT ai_itrade_enterprise_channel_connection_project_fkey
    FOREIGN KEY (project_id) REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT ai_itrade_enterprise_channel_connection_enterprise_fkey
    FOREIGN KEY (project_id, enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT ai_itrade_enterprise_channel_connection_member_fkey
    FOREIGN KEY (updated_by_member_id) REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX ai_itrade_enterprise_channel_connection_scope_key
  ON public.ai_itrade_enterprise_channel_connection (project_id, enterprise_id, channel);

CREATE INDEX ai_itrade_enterprise_channel_connection_project_status_idx
  ON public.ai_itrade_enterprise_channel_connection (project_id, status);

COMMIT;
