import type { ClientAccountStatusControlsProps, ClientAccountStatusMember, ClientAccountStatusResult } from "./types";

export function accountStatusTarget(member: ClientAccountStatusMember, canManage: boolean) {
  if (!canManage || !member.id) return null;
  if (member.status === "active") return "disabled" as const;
  if (member.status === "disabled" && member.emailVerified === true) return "active" as const;
  return null;
}

export function validAdministratorPassword(value: string) {
  return value.length >= 1 && value.length <= 72 && new TextEncoder().encode(value).length <= 72;
}

function checkedResult(value: unknown, memberId: string, target: "active" | "disabled"): ClientAccountStatusResult | null {
  if (!value || typeof value !== "object") return null;
  const result = value as Partial<ClientAccountStatusResult>;
  if (result.memberId !== memberId || result.status !== target || typeof result.changed !== "boolean"
    || !Number.isSafeInteger(result.revokedSessions) || (result.revokedSessions ?? -1) < 0
    || (target === "active" && result.revokedSessions !== 0)
    || (result.changed === false && result.revokedSessions !== 0)) return null;
  // Retain only the safe contract fields, even if the host supplied extra response data.
  return Object.freeze({ memberId, status: target, changed: result.changed, revokedSessions: result.revokedSessions! });
}

type Snapshot = Readonly<{ ready: boolean; password: string; pending: boolean; error: string | null; result: ClientAccountStatusResult | null }>;
const failed = "账号状态未能确认，请刷新账号并重新核验权限及当前管理员密码。";

/** One model per keyed member/status/permission context. No transport, identity or permission owner. */
export class AccountStatusModel {
  private state: Snapshot = { ready: false, password: "", pending: false, error: null, result: null };
  private listeners = new Set<() => void>();
  private generation = 0;
  private active = false;
  private options: ClientAccountStatusControlsProps;

  constructor(options: ClientAccountStatusControlsProps) { this.options = options; }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(next: Snapshot) { this.state = next; this.listeners.forEach(listener => listener()); }
  activate() { this.active = true; this.publish({ ...this.state, ready: true }); }
  configure(options: ClientAccountStatusControlsProps) {
    const previous = this.options;
    this.options = options;
    if (previous.member.id !== options.member.id || previous.member.status !== options.member.status
      || previous.member.emailVerified !== options.member.emailVerified || previous.canManage !== options.canManage) {
      this.generation++;
      this.publish({ ready: this.active, password: "", pending: false, error: null, result: null });
    }
  }
  dispose() {
    this.active = false;
    this.generation++;
    this.state = { ready: false, password: "", pending: false, error: null, result: null };
  }
  changePassword(password: string) {
    if (!this.active || this.state.pending || !accountStatusTarget(this.options.member, this.options.canManage)) return;
    this.publish({ ...this.state, password, error: null, result: null });
  }
  async submit() {
    const target = accountStatusTarget(this.options.member, this.options.canManage);
    if (!this.active || !target || this.state.pending || this.state.result) return;
    const currentPassword = this.state.password;
    if (!validAdministratorPassword(currentPassword)) {
      this.publish({ ...this.state, password: "", error: "请输入当前管理员密码，长度为 1–72 个字符且 UTF-8 不超过 72 字节。" });
      return;
    }
    const memberId = this.options.member.id;
    const generation = ++this.generation;
    const stillCurrent = () => this.active && generation === this.generation
      && this.options.member.id === memberId && accountStatusTarget(this.options.member, this.options.canManage) === target;
    this.publish({ ...this.state, password: "", pending: true, error: null, result: null });
    try {
      const raw = await this.options.onSubmit({ memberId, target, currentPassword });
      if (!stillCurrent()) return;
      const result = checkedResult(raw, memberId, target);
      if (!result) throw new Error("Invalid account status response");
      await this.options.onCompleted?.(result);
      if (!stillCurrent()) return;
      this.publish({ ...this.state, pending: false, password: "", result });
    } catch {
      if (stillCurrent()) this.publish({ ...this.state, password: "", pending: false, result: null, error: failed });
    }
  }
}
