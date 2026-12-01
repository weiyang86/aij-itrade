-- REVIEW ONLY. Root owns schema/migration/application. This worker executed no SQL.
-- Original generation and plan IDs are TEXT (even when their values are UUIDs).
-- Source/task/workspace/project truth is derived from ORIGINAL generation/plan rows.
CREATE TABLE ai_itrade_marketing_generation_plan_binding (
  generation_id TEXT PRIMARY KEY REFERENCES ai_itrade_marketing_generation(id) ON DELETE RESTRICT,
  plan_id TEXT NOT NULL,
  plan_revision INTEGER NOT NULL CHECK (plan_revision BETWEEN 1 AND 1000),
  request_identity TEXT NOT NULL UNIQUE CHECK (request_identity ~ '^[a-f0-9]{64}$'),
  request_digest TEXT NOT NULL CHECK (request_digest ~ '^[a-f0-9]{64}$'),
  plan_version_digest TEXT NOT NULL CHECK (plan_version_digest ~ '^[a-f0-9]{64}$'),
  input_mode TEXT NOT NULL CHECK (input_mode = 'saved-plan-goal-json/v1'),
  bound_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (plan_id,plan_revision) REFERENCES ai_itrade_marketing_plan_version(plan_id,revision) ON DELETE RESTRICT
);
-- Root must add an INSERT trigger checking generation/plan SAME project, enterprise,
-- workspace, record_id and source_revision, plan succeeded/non-uncertain and exact
-- saved version digest. Never require author==current actor as an authorization substitute.
-- Root must forbid UPDATE/DELETE on binding (including rebinding an old unlinked row).
-- Binding insert and ORIGINAL generation insert occur atomically BEFORE runtime I/O.
-- No result/version/Run/cost/content/source truth tables are introduced here.
