-- IT-B17-E / Linear865-260: candidate only; root must place in a NEW migration.
-- Source: a2cbb79cc172ebff418e3ecdb208d4d79c7db9c6,
-- prisma/migrations/20261201070000_ai_itrade_trade_pdf_import/migration.sql.
-- FileAsset.project_id is config.projectId; the business project is ProjectProfile.id.
-- Reuse the original ProjectProfile/OrganizationProfile truth and runtime code construction.
-- No FileAsset rewrite, suffix stripping, mapping table, trigger or FK replacement.
CREATE OR REPLACE FUNCTION public.ai_itrade_trade_pdf_import_guard() RETURNS trigger LANGUAGE plpgsql AS $b17$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Trade PDF source mapping is immutable' USING ERRCODE='55000';
  END IF;
  -- Composite record/enterprise/version FKs plus insert-time original file/scope qualification.
  -- This supplements, never replaces, root current session/member/grant and file audit checks.
  IF NOT EXISTS (
    SELECT 1 FROM public.ai_itrade_scoped_record r
      JOIN public.ai_itrade_enterprise e ON e.project_id=r.project_id AND e.id=r.enterprise_id
      JOIN public.ai_itrade_trade_document d ON d.record_id=r.id
      JOIN public.ai_itrade_trade_document_version v ON v.record_id=d.record_id AND v.revision=NEW.source_revision
      JOIN public.file_asset f ON f.id=d.file_asset_id
      JOIN public.project_profile p ON p.id=r.project_id
      JOIN public.organization_profile o ON o.id=p.organization_id
    WHERE r.id=NEW.record_id AND r.project_id=NEW.project_id AND r.enterprise_id=NEW.enterprise_id
      AND e.workspace_id=NEW.workspace_id AND e.status='active' AND e.synthetic=NEW.synthetic
      AND r.kind='trade-document' AND r.status='active' AND r.owner_member_id=NEW.member_id AND r.synthetic=NEW.synthetic
      AND d.source_mode='file' AND d.file_asset_id=NEW.file_asset_id
      AND p.code=(f.project_id || '-' || p.environment) AND p.status='active' AND p.deleted_at IS NULL
      AND o.status='active' AND o.deleted_at IS NULL
      AND f.owner_type='user' AND f.owner_id=NEW.member_id AND f.uploader_id=NEW.member_id
      AND f.workspace_id IS NULL AND f.plugin_code IS NULL AND f.status='active' AND f.deleted_at IS NULL
      AND f.mime_type='application/pdf' AND f.size BETWEEN 1 AND 5242880 AND f.checksum=NEW.checksum
      AND v.draft->>'documentType'=NEW.document_type AND jsonb_typeof(v.draft->'text')='string'
      AND length(btrim(v.draft->>'text'))>0 AND octet_length(v.draft->>'text')<=6000
  ) THEN RAISE EXCEPTION 'Invalid original trade PDF source mapping' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END; $b17$;
