"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClientApi } from "@aij/sdk";
import { SideEffectFence } from "../../../../ai-itrade/_host/side-effect-fence";
import { downloadTradeFile } from "../../../../ai-itrade/_host/trade-documents-api";
import { EnterpriseAuditExportToolbar, createEnterpriseAuditExportApi, exportFailure, exportQueryFromAuditQuery,
  type AuditExportDirectory } from "../../../../ai-itrade/_components/enterprise-audit-export";
import type { AuditDraft, AuditKind, AuditQuery } from "../../../../components/ai-itrade/enterprise-business-audit/types";
type Props = { request: ClientApi; kind: AuditKind | null; query: AuditQuery | null; draft: AuditDraft;
  ready: boolean; canExport: boolean; onDenied: () => void };

/** Parent keys this by identity, kind, draft and applied query. Old export bytes cannot escape it. */
export function AuditExportControls(p: Props) {
  const [fence] = useState(() => new SideEffectFence()), alive = useRef(false);
  const [directory, setDirectory] = useState<AuditExportDirectory | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const abort = useRef<AbortController | null>(null);
  const api = useMemo(() => createEnterpriseAuditExportApi(p.request, fence, value => downloadTradeFile({
    blob: new Blob([value.csv], { type: value.contentType }), originalName: value.filename,
  }), p.onDenied), [p.request, fence, p.onDenied]);
  useLayoutEffect(() => { alive.current = true; fence.activate(); return () => {
    alive.current = false; abort.current?.abort(); fence.invalidate();
  }; }, [fence]);
  useEffect(() => {
    if (!p.kind || !p.canExport) return;
    const a = new AbortController();
    void api.directory(p.kind, a.signal).then(value => { if (alive.current && !a.signal.aborted) setDirectory(value); })
      .catch(e => { if (alive.current && !a.signal.aborted) setError(exportFailure(e)); });
    return () => a.abort();
  }, [api, p.kind, p.canExport]);
  const applied = p.query && ["resourceId", "correlationId", "status", "from", "to"].every(k =>
    (p.draft[k as keyof AuditDraft] || "") === (p.query![k as keyof AuditQuery] || ""));
  const query = p.query && applied ? exportQueryFromAuditQuery(p.query) : null;
  async function perform() {
    if (!p.kind || !query || pending || !p.ready || !p.canExport) return;
    const a = new AbortController(); abort.current = a; setPending(true); setError(""); setNotice("");
    try {
      const value = await api.export(p.kind, query, a.signal);
      if (!alive.current || a.signal.aborted) return;
      api.deliver(value); setNotice(`已按当前筛选下载 ${value.total} 条脱敏审计记录。`);
    } catch (e) { if (alive.current && !a.signal.aborted) setError(exportFailure(e)); }
    finally { if (alive.current) setPending(false); }
  }
  return <EnterpriseAuditExportToolbar kind={p.kind} query={query} directory={directory}
    canExport={p.canExport && p.ready} pending={pending} error={error} notice={notice} onExport={() => void perform()} />;
}
