import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { integer, ownerId, sourceKey, uuid, validQuery, validateBuild, validateChunk, validateChunkSource, validateHit, validateIndex, validatePage, validateSelector, validateSelectableSource } from "./model";
import type { KnowledgeIndexApi } from "./types";

export const KNOWLEDGE_INDEX_PATH = "/client/plugins/ai-itrade/knowledge-index";
const aborted = () => Object.assign(new Error("Knowledge index request cancelled"), { name: "AbortError" });
/** Original clientApi owns authentication, CSRF convention, success/error envelope and CID handling. */
export function createKnowledgeIndexApi(request: ClientApi, fence: SideEffectFence, onDenied?: () => void): KnowledgeIndexApi {
  const query = (enterpriseId: string, page?: number, pageSize?: number) => {
    const p = new URLSearchParams({ enterpriseId: ownerId(enterpriseId) });
    if (page !== undefined) p.set("page", String(integer(page, 1, 10000)));
    if (pageSize !== undefined) p.set("pageSize", String(integer(pageSize, 1, 100)));
    return p;
  };
  async function call<T extends object>(path: string, parse: (v: unknown) => T, signal?: AbortSignal, body?: object): Promise<T> {
    if (signal?.aborted) throw aborted();
    const ticket = fence.begin();
    try {
      const raw = await request<unknown>(`${KNOWLEDGE_INDEX_PATH}${path}`, { method: body ? "POST" : "GET", signal, cache: "no-store", ...(body ? { body: JSON.stringify(body) } : {}) });
      if (signal?.aborted) throw aborted();
      fence.issue({}, ticket);
      return fence.issue(parse(raw), ticket);
    } catch (error) {
      // An old request must not invalidate a newer identity, including a late 401/403.
      fence.issue({}, ticket);
      if (signal?.aborted) throw aborted();
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    sources(enterpriseId, page, pageSize, purpose, signal) {
      if (purpose !== "query" && purpose !== "manage") throw new Error("Invalid source purpose");
      const p = query(enterpriseId, page, pageSize); p.set("purpose", purpose);
      return call(`/sources?${p}`, v => validatePage(v, page, pageSize, validateSelectableSource, s => sourceKey(s.source)), signal);
    },
    indexes(enterpriseId, page, pageSize, signal) { return call(`/indexes?${query(enterpriseId, page, pageSize)}`, v => validatePage(v, page, pageSize, x => validateIndex(x), x => x.id), signal); },
    build(enterpriseId, input, signal) {
      const source = validateSelector(input.source), expectedIndexVersion = input.expectedIndexVersion === null ? null : integer(input.expectedIndexVersion, 1, 2147483646);
      if (typeof input.requestKey !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/.test(input.requestKey)) throw new Error("Invalid request key");
      return call("/builds", validateBuild, signal, { enterpriseId: ownerId(enterpriseId), source, requestKey: input.requestKey, expectedIndexVersion });
    },
    read(enterpriseId, id, signal) { uuid(id); return call(`/indexes/${encodeURIComponent(id)}?${query(enterpriseId)}`, v => validateIndex(v, id), signal); },
    chunks(enterpriseId, id, page, pageSize, signal) { uuid(id); return call(`/indexes/${encodeURIComponent(id)}/chunks?${query(enterpriseId, page, pageSize)}`,
      v => validatePage(v, page, pageSize, x => { const c = validateChunk(x); if (c.indexId !== id) throw new Error("KNOWLEDGE_INDEX_CONTRACT_INVALID"); return c; }, x => x.id), signal); },
    search(enterpriseId, value, page, pageSize, signal) {
      if (!validQuery(value)) throw new Error("Invalid lexical query");
      const p = query(enterpriseId, page, pageSize); p.set("query", value.trim());
      return call(`/search?${p}`, v => validatePage(v, page, pageSize, validateHit, x => `${x.indexId}/${x.id}`), signal);
    },
    source(enterpriseId, id, chunkId, signal) { uuid(id); uuid(chunkId); return call(`/indexes/${encodeURIComponent(id)}/chunks/${encodeURIComponent(chunkId)}?${query(enterpriseId)}`,
      v => { const c = validateChunkSource(v); if (c.indexId !== id || c.id !== chunkId) throw new Error("KNOWLEDGE_INDEX_CONTRACT_INVALID"); return c; }, signal); },
  };
}
