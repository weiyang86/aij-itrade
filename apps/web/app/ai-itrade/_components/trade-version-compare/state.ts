import type { SavedTradeVersion } from "../trade-workbench/documents-types";
import type { TradeVersionCompareProps } from "./types";

/** Exact saved bytes + scope + gates. No client-supplied URL/body is read here. */
export function comparisonBinding(props: TradeVersionCompareProps): string {
  return JSON.stringify([props.sessionKey, props.enterpriseId, props.current,
    [...props.versions].sort((a, b) => a.revision - b.revision), props.permissions.view,
    props.permissions.operate, props.busy, props.dirty, props.conflict]);
}
const copyVersion = (version: SavedTradeVersion): SavedTradeVersion => ({ ...version,
  draft: { ...version.draft, fields: version.draft.fields.map(field => ({ ...field })) } });
export type LoadConfirmation = Readonly<{ binding: string; enterpriseId: string; documentId: string; currentRevision: number; source: SavedTradeVersion }>;
export type ComparisonState = Readonly<{ left: number | null; right: number | null; confirmation: LoadConfirmation | null; feedback: "loaded" | "rejected" | null }>;

export function comparisonReasons(props: TradeVersionCompareProps): string[] {
  if (!props.permissions.view) return ["当前账号没有贸易文档查看权限。"];
  if (!props.sessionKey || !props.current || props.current.enterpriseId !== props.enterpriseId) return ["请先读取当前授权企业的一份已保存贸易文档。"];
  const reasons: string[] = [];
  if (props.busy) reasons.push("正在加载或处理文档，版本选择与载入暂不可用。");
  if (!props.permissions.operate) reasons.push("当前为只读权限，可以比较，不能载入人工草稿。");
  if (props.dirty) reasons.push("存在未保存输入，请先在原编辑区保存或明确放弃；载入不会覆盖已有输入。");
  if (props.conflict) reasons.push("存在版本冲突，请先在原面板重新读取最新版本。");
  if (!props.versions.length) reasons.push("暂无历史版本，请使用原面板的“读取历史版本”。");
  else if (props.versions.length === 1) reasons.push("当前只有一个已保存版本，尚不能比较两个版本或载入旧版。");
  if (props.versions.some(version => version.revision > props.current!.revision)) reasons.push("历史中已有更新版本，请先在原面板读取最新文档。");
  if (new Set(props.versions.map(version => version.revision)).size !== props.versions.length) reasons.push("历史版本编号重复，请重新读取历史版本。");
  return reasons;
}

/** UI state only: no network, editor, save or AI state owner. */
export function createTradeVersionCompareController(initial: TradeVersionCompareProps) {
  let props = initial, binding = comparisonBinding(initial), disposed = false;
  const listeners = new Set<() => void>();
  const consumed = new WeakSet<LoadConfirmation>();
  const selection = (value: TradeVersionCompareProps): ComparisonState => {
    if (!value.permissions.view || !value.sessionKey || !value.current || value.current.enterpriseId !== value.enterpriseId) {
      return { left: null, right: null, confirmation: null, feedback: null };
    }
    const revisions = value.versions.map(version => version.revision).sort((a, b) => a - b);
    return { left: revisions.at(-2) ?? revisions[0] ?? null, right: revisions.at(-1) ?? null, confirmation: null, feedback: null };
  };
  let state = selection(initial);
  const publish = (next: ComparisonState) => { state = next; listeners.forEach(listener => listener()); };
  const canLoad = () => !disposed && comparisonReasons(props).length === 0;
  return {
    activate() { if (disposed) { disposed = false; publish(selection(props)); } },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => state,
    isCurrent: (next: TradeVersionCompareProps) => !disposed && comparisonBinding(next) === binding,
    update(next: TradeVersionCompareProps) {
      if (disposed) return;
      const changed = comparisonBinding(next) !== binding;
      props = next;
      if (changed) { binding = comparisonBinding(next); publish(selection(next)); }
    },
    select(side: "left" | "right", revision: number) {
      if (disposed || !props.permissions.view || props.busy || state.confirmation || props.versions.length < 2
        || !props.versions.some(version => version.revision === revision)) return;
      publish({ ...state, [side]: revision, feedback: null });
    },
    requestLoad() {
      const source = props.versions.find(version => version.revision === state.left);
      if (!canLoad() || state.confirmation || !source || source.revision >= props.current!.revision) return;
      publish({ ...state, feedback: null, confirmation: { binding, enterpriseId: props.enterpriseId, documentId: props.current!.id,
        currentRevision: props.current!.revision, source: copyVersion(source) } });
    },
    cancel(token?: LoadConfirmation) {
      if (!disposed && state.confirmation && (!token || token === state.confirmation)) publish({ ...state, confirmation: null });
    },
    confirm(token: LoadConfirmation) {
      if (!canLoad() || consumed.has(token) || state.confirmation !== token || binding !== token.binding
        || comparisonBinding(props) !== token.binding || props.current!.revision !== token.currentRevision) return;
      const source = props.versions.find(version => version.revision === token.source.revision);
      if (!source || JSON.stringify(source) !== JSON.stringify(token.source)) return;
      // Consume before callback: double clicks, retained handlers and synchronous rerenders are harmless.
      consumed.add(token);
      let accepted = false;
      try { accepted = props.onLoadDraft(copyVersion(token.source)) === true; } catch { /* Host refusal stays explicit; no unsaved success claim. */ }
      if (!disposed && state.confirmation === token && binding === token.binding) {
        publish({ ...state, confirmation: accepted ? null : token, feedback: accepted ? "loaded" : "rejected" });
      }
    },
    dispose() { disposed = true; state = { left: null, right: null, confirmation: null, feedback: null }; listeners.clear(); },
  };
}
export type TradeVersionCompareController = ReturnType<typeof createTradeVersionCompareController>;
