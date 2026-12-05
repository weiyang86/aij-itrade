BEGIN;

INSERT INTO public.client_workspace_permission(id,code,name,status,created_at,updated_at)
VALUES ('itrade_campaign_publish','plugin.ai-itrade.campaign.publish','AI-iTrade 营销活动直接发布','active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT(code) DO NOTHING;

COMMIT;
