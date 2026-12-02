import { parseClientCommunicationSettings, type BusinessLanguage, type ClientCommunicationSettings } from "./contract";
import type { CommunicationSettingsApi } from "./api";
export function replyLanguage(settings: ClientCommunicationSettings, personal?: BusinessLanguage): BusinessLanguage {
  return settings.replyMode === "personal-default" && personal ? personal : settings.projectDefaultLanguage;
}
export function createCommunicationSettingsStore(api: CommunicationSettingsApi, enterpriseId: string) {
  let state = { value: null as ClientCommunicationSettings | null, loading: false, error: "", denied: false };
  let alive = true, sequence = 0, abort: AbortController | null = null; const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => { if (!alive) return; state = { ...state, ...patch }; for (const listener of listeners) listener(); };
  return { getSnapshot: () => state, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, resume() { alive = true; },
    async read() { if (!alive || state.denied) return; abort?.abort(); abort = new AbortController(); const turn = ++sequence; publish({ loading: true, value: null, error: "" });
      try { const value = parseClientCommunicationSettings(await api.read(enterpriseId, abort.signal)); if (alive && turn === sequence) publish({ value }); }
      catch (error) { if (!alive || turn !== sequence) return; const denied = !!error && typeof error === "object" && "status" in error && [401,403].includes(Number(error.status)); publish({ value: null, denied, error: denied ? "沟通配置访问资格已失效，请重新核验当前企业。" : "沟通配置未能读取，请重试；询盘继续按原权限处理。" }); }
      finally { if (alive && turn === sequence) publish({ loading: false }); }
    }, dispose() { alive = false; sequence++; abort?.abort(); listeners.clear(); },
  };
}
export type CommunicationSettingsStore = ReturnType<typeof createCommunicationSettingsStore>;
