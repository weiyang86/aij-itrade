-- REVIEW ONLY. Root owns schema/guarded migration/DB execution. No knowledge body truth is copied.
CREATE TABLE public.ai_itrade_knowledge_index (
  id uuid PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  source_key varchar(64) NOT NULL CHECK (source_key ~ '^[a-f0-9]{64}$'),
  request_key varchar(128) NOT NULL CHECK (request_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  fingerprint varchar(64) NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  source_kind text NOT NULL CHECK (source_kind IN ('private','shared')),
  document_id text NOT NULL REFERENCES public.ai_knowledge_document(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  source_revision integer NOT NULL CHECK (source_revision>0),
  publication_id uuid REFERENCES public.ai_itrade_knowledge_share_publication(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  content_digest varchar(64) NOT NULL CHECK (content_digest ~ '^[a-f0-9]{64}$'),
  index_version integer NOT NULL CHECK (index_version>0),
  chunker_version text NOT NULL CHECK (chunker_version='itrade-utf16/v1'),
  state text NOT NULL CHECK (state IN ('building','ready','failed')),
  active boolean NOT NULL DEFAULT false,
  chunk_count integer NOT NULL DEFAULT 0 CHECK (chunk_count BETWEEN 0 AND 100),
  failure_code varchar(128),
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (document_id,source_revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE (project_id,enterprise_id,workspace_id,actor_member_id,request_key),
  UNIQUE (project_id,enterprise_id,workspace_id,source_key,index_version),
  CHECK ((source_kind='private' AND publication_id IS NULL) OR (source_kind='shared' AND publication_id IS NOT NULL)),
  CHECK ((state='ready' AND chunk_count>0 AND failure_code IS NULL)
    OR (state='building' AND NOT active AND chunk_count=0 AND failure_code IS NULL)
    OR (state='failed' AND NOT active AND chunk_count=0 AND failure_code IS NOT NULL AND failure_code ~ '^[A-Z_]+$'))
);
CREATE UNIQUE INDEX ai_itrade_knowledge_index_active_key ON public.ai_itrade_knowledge_index
  (project_id,enterprise_id,workspace_id,source_key) WHERE active;
CREATE INDEX ai_itrade_knowledge_index_scope_idx ON public.ai_itrade_knowledge_index (project_id,enterprise_id,workspace_id,created_at DESC,id DESC);
CREATE TABLE public.ai_itrade_knowledge_index_chunk (
  index_id uuid NOT NULL REFERENCES public.ai_itrade_knowledge_index(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 100),
  start_offset integer NOT NULL CHECK (start_offset>=0),
  end_offset integer NOT NULL CHECK (end_offset>start_offset AND end_offset-start_offset<=800 AND end_offset<=50000),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms)='array' AND jsonb_array_length(terms)<=800),
  pages jsonb NOT NULL CHECK (jsonb_typeof(pages)='array' AND jsonb_array_length(pages)<=20),
  paragraphs jsonb NOT NULL CHECK (jsonb_typeof(paragraphs)='array' AND jsonb_array_length(paragraphs)<=50000),
  PRIMARY KEY (index_id,id), UNIQUE (index_id,ordinal), UNIQUE (index_id,start_offset)
);
-- Chunks are immutable metadata; no edit/delete API. Rebuild appends a new attempt and new derived positions.
