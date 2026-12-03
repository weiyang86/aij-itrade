-- B31 public-news cache only. Original knowledge/question/file/Run owners unchanged.
CREATE TABLE IF NOT EXISTS public.ai_itrade_news_feed_state (
 project_id text PRIMARY KEY, provider text NOT NULL CHECK(provider IN ('wto','bocha')),
 lease_id text, lease_until timestamptz, last_attempt_at timestamptz, last_success_at timestamptz,
 status text NOT NULL CHECK(status IN ('running','succeeded','failed','disabled')), error_code text,
 item_count integer NOT NULL DEFAULT 0, config_version integer NOT NULL DEFAULT 0, runtime_job_id text
);
CREATE TABLE IF NOT EXISTS public.ai_itrade_news_feed_item (
 project_id text NOT NULL, id text NOT NULL, provider text NOT NULL CHECK(provider IN ('wto','bocha')),
 title text NOT NULL, url text NOT NULL, summary text NOT NULL, publisher text NOT NULL,
 published_at timestamptz, fetched_at timestamptz NOT NULL, content_digest text NOT NULL,
 PRIMARY KEY(project_id,id), CHECK(length(id)=64), CHECK(length(summary)<=1500)
);
CREATE INDEX IF NOT EXISTS ai_itrade_news_feed_item_recent ON public.ai_itrade_news_feed_item(project_id,provider,published_at DESC,fetched_at DESC,id);
CREATE TABLE IF NOT EXISTS public.ai_itrade_news_material (
 document_id text NOT NULL REFERENCES public.ai_knowledge_document(id), source_revision integer NOT NULL,
 project_id text NOT NULL, enterprise_id text NOT NULL, owner_member_id text NOT NULL,
 feed_item_id text NOT NULL, content_digest text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(document_id,source_revision)
);
