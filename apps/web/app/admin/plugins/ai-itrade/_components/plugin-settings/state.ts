import { parsePluginSettingsSnapshot, parseSavePluginSettings, serializePluginSettings, type PluginSettings } from "./contract";
import type { PluginSettingsApi, PluginSettingsState } from "./types";

export function settingsFailureStatus(error: unknown): number {
  return error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 503;
}
export function settingsFailureMessage(error: unknown) {
  const code = settingsFailureStatus(error);
  return code === 400 ? "输入无效（400），请检查显示名、业务语言和隐藏入口；输入已保留。"
    : code === 401 ? "登录已失效（401），请重新登录；当前身份下的输入暂时保留。"
    : code === 403 ? "没有配置管理权限或插件当前不可用（403）；输入已保留，请重新验证访问。"
    : code === 409 ? "配置已被其他操作更新（409）；输入已保留，请核对最新保存值后继续。"
    : "暂时无法读取或保存配置（503）；输入已保留，请重试并核对服务端版本。";
}
const copy = (settings: PluginSettings): PluginSettings => ({ ...settings, hiddenClientModules: [...settings.hiddenClientModules] });
const same = (a: PluginSettings, b: PluginSettings) => {
  try { return serializePluginSettings(a) === serializePluginSettings(b); } catch { return false; }
};
export function createPluginSettingsStore(initialApi: PluginSettingsApi | undefined, canManage: boolean) {
  let api = initialApi, alive = true, epoch = 0;
  const empty = (): PluginSettingsState => ({ snapshot: null, draft: null, loading: false, saving: false, dirty: false,
    conflict: false, conflictVersionReady: false, accessRejected: false, error: "", success: "" });
  let state = empty();
  const listeners = new Set<() => void>();
  const update = (patch: Partial<PluginSettingsState>) => { if (alive) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); } };
  const active = () => alive && canManage && !!api;
  const current = (sequence: number) => alive && sequence === epoch;
  const reject = (error: unknown) => update({ error: settingsFailureMessage(error), success: "",
    accessRejected: [401, 403].includes(settingsFailureStatus(error)) || state.accessRejected });
  async function read() {
    if (!active() || state.saving) return;
    const sequence = ++epoch;
    update({ loading: true, error: "", success: "" });
    try {
      const snapshot = parsePluginSettingsSnapshot(await api!.read());
      if (!current(sequence)) return;
      const changed = !!state.snapshot && state.snapshot.version !== snapshot.version;
      const draft = state.draft && state.dirty ? state.draft : copy(snapshot.settings);
      update({ snapshot, draft, dirty: !same(draft, snapshot.settings), accessRejected: false,
        conflict: state.dirty && (changed || state.conflict), conflictVersionReady: true });
    } catch (error) { if (current(sequence)) reject(error); }
    finally { if (current(sequence)) update({ loading: false }); }
  }
  async function save() {
    if (!active() || state.loading || state.saving || !state.snapshot?.canEdit || !state.draft || state.conflict || state.accessRejected) return;
    let input;
    try { input = parseSavePluginSettings({ ...state.draft, expectedVersion: state.snapshot.version }); }
    catch { reject({ status: 400 }); return; }
    const sequence = ++epoch;
    update({ saving: true, error: "", success: "" });
    try {
      const snapshot = parsePluginSettingsSnapshot(await api!.save(input));
      if (!current(sequence)) return;
      if (snapshot.version !== input.expectedVersion + 1 || !same(snapshot.settings, { projectDisplayName: input.projectDisplayName,
        defaultBusinessLanguage: input.defaultBusinessLanguage, hiddenClientModules: input.hiddenClientModules })) throw new Error("Invalid save response");
      update({ snapshot, draft: copy(snapshot.settings), dirty: false, conflict: false, accessRejected: false,
        success: `配置已保存，版本 v${snapshot.version}。重新读取或重新登录后从服务端获取保存值。` });
    } catch (error) {
      if (!current(sequence)) return;
      reject(error);
      if (settingsFailureStatus(error) === 409) {
        update({ conflict: true, conflictVersionReady: false });
        // Read latest version, keep the draft, and require explicit review before a retry.
        try {
          const snapshot = parsePluginSettingsSnapshot(await api!.read());
          if (current(sequence)) update({ snapshot, conflictVersionReady: true });
        } catch (readError) {
          if (current(sequence)) update({ error: settingsFailureMessage(error) + " 最新版本读取失败，请重新读取后再核对。",
            accessRejected: [401, 403].includes(settingsFailureStatus(readError)) || state.accessRejected });
        }
      }
    } finally { if (current(sequence)) update({ saving: false }); }
  }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => state,
    setApi(value: PluginSettingsApi | undefined) { api = value; },
    activate() { alive = true; }, read, save,
    edit(patch: Partial<PluginSettings>) {
      if (!active() || !state.draft || state.loading || state.saving || !state.snapshot?.canEdit || state.accessRejected) return;
      const draft = { ...state.draft, ...patch };
      update({ draft, dirty: !same(draft, state.snapshot.settings), success: "" });
    },
    restoreSaved() {
      if (!active() || !state.snapshot || state.loading || state.saving || state.conflict && !state.conflictVersionReady) return;
      update({ draft: copy(state.snapshot.settings), dirty: false, conflict: false, error: "", success: "" });
    },
    acceptLatest() {
      if (!state.snapshot || !state.conflictVersionReady || state.loading || state.saving || state.accessRejected) return;
      update({ conflict: false, error: "", success: "已保留输入，请检查后按最新版本保存。" });
    },
    accessFailed(error: unknown) { ++epoch; update({ loading: false, saving: false }); reject(error); },
    dispose() { alive = false; ++epoch; state = empty(); listeners.clear(); },
  };
}
export type PluginSettingsStore = ReturnType<typeof createPluginSettingsStore>;
