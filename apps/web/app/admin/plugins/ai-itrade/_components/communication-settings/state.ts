import { parseCommunicationSettings, parseCommunicationSettingsSnapshot, parseSaveCommunicationSettings, type CommunicationSettings, type CommunicationSettingsSnapshot, type SaveCommunicationSettings } from "./contract";
export interface CommunicationAdminApi { read(): Promise<CommunicationSettingsSnapshot>; save(input: SaveCommunicationSettings): Promise<CommunicationSettingsSnapshot> }
export function createCommunicationAdminStore(api: CommunicationAdminApi, allowed: boolean) {
  let state = { snapshot: null as CommunicationSettingsSnapshot | null, draft: null as CommunicationSettings | null, loading: false, saving: false, dirty: false, conflict: false, latestLoaded: false, denied: !allowed, error: "", notice: "" };
  let alive = true, sequence = 0; const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => { if (!alive) return; state = { ...state, ...patch }; for (const listener of listeners) listener(); };
  const reject = (error: unknown) => {
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : null;
    if (status === 401 || status === 403) publish({ snapshot: null, draft: null, denied: true, dirty: false, conflict: false, error: "当前访问资格已失效，请重新登录或核验配置权限。" });
    else publish({ error: status === 409 ? "配置版本冲突，输入已保留。请重读保存值并明确核对。" : "配置请求未完成，输入已保留；请重新读取核对服务器结果。", conflict: status === 409 || state.conflict, latestLoaded: false });
  };
  const read = async () => { if (!alive || state.denied || state.saving) return; const turn = ++sequence; publish({ loading: true, error: "", notice: "" });
    try { const snapshot = parseCommunicationSettingsSnapshot(await api.read()); if (!alive || turn !== sequence) return;
      publish({ snapshot, draft: state.dirty ? state.draft : structuredClone(snapshot.settings), latestLoaded: state.conflict, notice: state.dirty ? "已重读保存值，未保存输入保持原样。" : "已读取当前项目配置。" });
    } catch (error) { if (alive && turn === sequence) reject(error); } finally { if (alive && turn === sequence) publish({ loading: false }); }
  };
  return {
    getSnapshot: () => state, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, read, resume() { alive = true; },
    edit(settings: CommunicationSettings) { if (state.denied || state.loading || state.saving || !state.snapshot?.canEdit) return; publish({ draft: structuredClone(settings), dirty: true, notice: "", error: "" }); },
    async save() { if (!alive || state.denied || state.loading || state.saving || state.conflict || !state.draft || !state.snapshot?.canEdit) return;
      let input; try { input = parseSaveCommunicationSettings({ settings: state.draft, expectedVersion: state.snapshot.version }); } catch { publish({ error: "请检查账号标识、站内回调路径和模板长度；配置中不能填写密钥。" }); return; }
      const turn = ++sequence; publish({ saving: true, error: "", notice: "" });
      try { const snapshot = parseCommunicationSettingsSnapshot(await api.save(input)); if (!alive || turn !== sequence) return;
        publish({ snapshot, draft: structuredClone(snapshot.settings), dirty: false, conflict: false, latestLoaded: false, notice: "配置已保存。客户端重新读取后应用；这不代表外部渠道已连接。" });
      } catch (error) { if (alive && turn === sequence) reject(error); } finally { if (alive && turn === sequence) publish({ saving: false }); }
    },
    acceptLatest() { if (!state.denied && !state.loading && !state.saving && state.conflict && state.latestLoaded) publish({ conflict: false, latestLoaded: false, notice: "已明确核对最新保存版本，保留输入继续编辑。" }); },
    restore() { if (!state.denied && !state.loading && !state.saving && state.snapshot && (!state.conflict || state.latestLoaded)) publish({ draft: parseCommunicationSettings(state.snapshot.settings), dirty: false, conflict: false, latestLoaded: false, error: "", notice: "已恢复当前已读取的保存值。" }); },
    dispose() { alive = false; sequence++; listeners.clear(); },
  };
}
export type CommunicationAdminStore = ReturnType<typeof createCommunicationAdminStore>;
