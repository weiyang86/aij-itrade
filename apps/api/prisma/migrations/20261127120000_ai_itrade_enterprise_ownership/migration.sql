-- AI-iTrade B3: additive business ownership only; no copied authentication/grants.
-- Reviewed by coordinator. Composite foreign keys bind enterprise/record to project.
BEGIN;

-- CreateTable
CREATE TABLE "ai_itrade_enterprise" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "synthetic" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_itrade_enterprise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_itrade_member_home" (
    "project_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "home_enterprise_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_itrade_member_home_pkey" PRIMARY KEY ("project_id","member_id")
);

-- CreateTable
CREATE TABLE "ai_itrade_scoped_record" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "enterprise_id" TEXT NOT NULL,
    "source_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source_ref" TEXT NOT NULL,
    "owner_member_id" TEXT NOT NULL,
    "synthetic" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_itrade_scoped_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_itrade_record_assignment" (
    "project_id" TEXT NOT NULL,
    "enterprise_id" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_itrade_record_assignment_pkey" PRIMARY KEY ("record_id","member_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_itrade_enterprise_project_code_key" ON "ai_itrade_enterprise"("project_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ai_itrade_enterprise_project_workspace_key" ON "ai_itrade_enterprise"("project_id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_itrade_enterprise_project_id_key" ON "ai_itrade_enterprise"("project_id", "id");

-- CreateIndex
CREATE INDEX "ai_itrade_scoped_record_scope_status_idx" ON "ai_itrade_scoped_record"("project_id", "enterprise_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ai_itrade_scoped_record_project_source_key" ON "ai_itrade_scoped_record"("project_id", "source_key");

-- CreateIndex
CREATE UNIQUE INDEX "ai_itrade_scoped_record_scope_id_key" ON "ai_itrade_scoped_record"("project_id", "enterprise_id", "id");

-- AddForeignKey
ALTER TABLE "ai_itrade_enterprise" ADD CONSTRAINT "ai_itrade_enterprise_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_enterprise" ADD CONSTRAINT "ai_itrade_enterprise_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "client_workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_member_home" ADD CONSTRAINT "ai_itrade_member_home_project_id_home_enterprise_id_fkey" FOREIGN KEY ("project_id", "home_enterprise_id") REFERENCES "ai_itrade_enterprise"("project_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_member_home" ADD CONSTRAINT "ai_itrade_member_home_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_scoped_record" ADD CONSTRAINT "ai_itrade_scoped_record_project_id_enterprise_id_fkey" FOREIGN KEY ("project_id", "enterprise_id") REFERENCES "ai_itrade_enterprise"("project_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_scoped_record" ADD CONSTRAINT "ai_itrade_scoped_record_owner_member_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "member_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_record_assignment" ADD CONSTRAINT "ai_itrade_record_assignment_project_id_enterprise_id_recor_fkey" FOREIGN KEY ("project_id", "enterprise_id", "record_id") REFERENCES "ai_itrade_scoped_record"("project_id", "enterprise_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_itrade_record_assignment" ADD CONSTRAINT "ai_itrade_record_assignment_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;

