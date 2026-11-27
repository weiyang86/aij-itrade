import type {
  ITradeHostError, ITradeLoginFormProps, ITradeLoginInput, ITradeLoginMethod, ITradeLoginResult,
} from "@aij/contracts";

export type LoginFormOptions = ITradeLoginFormProps & {
  onMethodChange?: (method: ITradeLoginMethod) => void;
  onSubmit?: (input: ITradeLoginInput) => ITradeLoginResult | Promise<ITradeLoginResult>;
  /** UI constraint only; the authentication service remains the policy owner. */
  passwordMinLength?: number;
  passwordMaxLength?: number;
  /** Optional service-aligned input hints; never replaces server validation. */
  serverPolicy?: {
    emailMaxLength: number;
    lowercaseEmail: boolean;
    passwordMaxUtf8Bytes: number;
  };
  /** Only current, settled results; no callback for cancelled/invalid responses. */
  onResult?: (result: ITradeLoginResult) => void;
  /** Optional explanation for a host-disabled method, rendered in the card. */
  methodAvailabilityNote?: string;
};
export type LoginField = "identifier" | "dial" | "password";
export type LoginErrors = Partial<Record<LoginField, string>>;
export type LoginSnapshot = {
  method: ITradeLoginMethod; supportedMethods: ITradeLoginMethod[];
  identifier: string; dial: string; password: string; showPassword: boolean;
  pending: boolean; canSubmit: boolean; canSwitch: boolean;
  fieldErrors: LoginErrors; error: ITradeHostError | null; notice: string;
  focus: LoginField | "error" | null; focusVersion: number;
};

const METHODS: ITradeLoginMethod[] = ["email", "phone"];
export const callingCodes = [
  ["+86", "中国大陆"], ["+1", "美国 / 加拿大"], ["+44", "英国"],
  ["+65", "新加坡"], ["+62", "印度尼西亚"], ["+66", "泰国"], ["+84", "越南"],
] as const;
export function supportedLoginMethods(methods: readonly ITradeLoginMethod[]): ITradeLoginMethod[] {
  return METHODS.filter(method => methods.includes(method));
}
export function nextLoginMethod(key: string, current: ITradeLoginMethod, methods: readonly ITradeLoginMethod[]) {
  const enabled = supportedLoginMethods(methods);
  if (!enabled.length || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return null;
  if (key === "Home") return enabled[0];
  if (key === "End") return enabled[enabled.length - 1];
  const index = enabled.indexOf(current);
  return enabled[(index + (key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length];
}
export function passwordLimits(options: Pick<LoginFormOptions, "passwordMinLength" | "passwordMaxLength">) {
  const max = Number.isInteger(options.passwordMaxLength)
    ? Math.min(128, Math.max(1, options.passwordMaxLength!)) : 128;
  const min = Number.isInteger(options.passwordMinLength)
    ? Math.min(max, Math.max(1, options.passwordMinLength!)) : Math.min(8, max);
  return { min, max };
}
export function emailMaxLength(options: Pick<LoginFormOptions, "serverPolicy">) {
  const max = options.serverPolicy?.emailMaxLength;
  return Number.isInteger(max) ? Math.min(254, Math.max(1, max!)) : 120;
}

/** Format validation only: no ownership, deliverability or numbering-plan claim. */
export function validateLogin(options: LoginFormOptions, draft: Pick<LoginSnapshot, "identifier" | "dial" | "password">):
  { input: ITradeLoginInput | null; fields: LoginErrors; message: string } {
  const fields: LoginErrors = {};
  if (!supportedLoginMethods(options.supportedMethods).includes(options.method)) {
    return { input: null, fields, message: "当前登录方式尚未开放，请选择可用方式。" };
  }
  let identifier = draft.identifier.trim();
  if (options.method === "email") {
    const max = emailMaxLength(options);
    if (options.serverPolicy?.lowercaseEmail) identifier = identifier.toLowerCase();
    if (!identifier || identifier.length > max || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(identifier)) {
      fields.identifier = `请输入有效邮箱地址（最多 ${max} 个字符）。`;
    }
    // The default preserves the local part; an explicit server policy may fold it.
    const at = identifier.lastIndexOf("@");
    if (!options.serverPolicy?.lowercaseEmail && at > 0) identifier = identifier.slice(0, at + 1) + identifier.slice(at + 1).toLowerCase();
  } else {
    const compact = identifier.replace(/[\s().-]/g, "").replace(/^00/, "+");
    if (!compact.startsWith("+") && !/^\+[1-9]\d{0,2}$/.test(draft.dial.trim())) {
      fields.dial = "请输入 + 开头的 1–3 位国家或地区区号。";
    }
    identifier = compact.startsWith("+") ? compact : draft.dial.trim() + compact;
    if (!compact || draft.identifier.length > 40 || !/^\+[1-9]\d{6,14}$/.test(identifier)) {
      fields.identifier = "请输入国际号码，含区号共 7–15 位数字；不含本地拨号前缀。";
    }
  }
  const { min, max } = passwordLimits(options);
  if (draft.password.length < min || draft.password.length > max) fields.password = `密码须为 ${min}–${max} 个字符，空格会原样保留。`;
  const maxBytes = options.serverPolicy?.passwordMaxUtf8Bytes;
  if (Number.isInteger(maxBytes) && maxBytes! > 0 && new TextEncoder().encode(draft.password).length > maxBytes!) {
    fields.password = `密码的 UTF-8 编码不能超过 ${maxBytes} 字节，空格会原样保留。`;
  }
  return {
    input: Object.keys(fields).length ? null : { method: options.method, identifier, password: draft.password },
    fields, message: "",
  };
}

const GENERIC_ERROR = "登录未完成，请核对账号信息后重试。";
/** Never render arbitrary service/exception text (it may contain credentials). */
export function safeLoginError(error: ITradeHostError, secrets: string[] = []): ITradeHostError {
  const messages: Record<string, string> = {
    CLIENT_AUTH_NOT_CONFIGURED: "登录服务尚未配置，请联系管理员。",
    LOGIN_METHOD_NOT_CONFIGURED: "此登录方式尚未开放，请选择其他方式。",
    RATE_LIMITED: "请求较多，请稍后再试。",
    LOGIN_CALLBACK_FAILED: "登录服务暂时无法响应，请重试。",
  };
  const correlationId = typeof error.correlationId === "string" && /^[a-zA-Z0-9_:-]{1,128}$/.test(error.correlationId)
    && !secrets.some(secret => secret && error.correlationId!.includes(secret)) ? error.correlationId : null;
  const known = Object.hasOwn(messages, error.code);
  return { code: known ? error.code : "LOGIN_REJECTED", message: known ? messages[error.code] : GENERIC_ERROR, correlationId };
}
const fingerprint = (error: ITradeHostError | null) => error ? `${error.code}:${error.correlationId ?? ""}` : "";

/** Per-mounted-form volatile state. No transport, storage or session ownership. */
export class LoginFormModel {
  private options: LoginFormOptions;
  private listeners = new Set<() => void>();
  private generation = 0;
  private inFlight = false;
  private ignoredHostError = "";
  private lastHostError = "";
  private state: LoginSnapshot;

  constructor(options: LoginFormOptions) {
    this.options = options;
    this.lastHostError = fingerprint(options.error);
    this.state = {
      method: options.method, supportedMethods: supportedLoginMethods(options.supportedMethods),
      identifier: "", dial: "+86", password: "", showPassword: false,
      pending: options.pending, canSubmit: false, canSwitch: !!options.onMethodChange,
      fieldErrors: {}, error: options.error ? safeLoginError(options.error) : null,
      notice: "", focus: options.error ? "error" : null, focusVersion: options.error ? 1 : 0,
    };
    this.refresh({});
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private refresh(patch: Partial<LoginSnapshot>) {
    const pending = this.options.pending || this.inFlight;
    this.state = {
      ...this.state, ...patch, pending,
      canSubmit: !pending && !!this.options.onSubmit && supportedLoginMethods(this.options.supportedMethods).includes(this.options.method),
      canSwitch: !!this.options.onMethodChange,
    };
    for (const listener of this.listeners) listener();
  }
  configure(options: LoginFormOptions) {
    const changed = options.method !== this.options.method
      || supportedLoginMethods(options.supportedMethods).join() !== this.state.supportedMethods.join();
    const replaced = options.onSubmit !== this.options.onSubmit || options.onResult !== this.options.onResult
      || options.serverPolicy !== this.options.serverPolicy
      || options.passwordMinLength !== this.options.passwordMinLength || options.passwordMaxLength !== this.options.passwordMaxLength;
    const cancelled = replaced && this.inFlight;
    const hostError = fingerprint(options.error);
    this.options = options;
    if (changed) {
      this.generation++; this.inFlight = false; this.ignoredHostError = hostError;
      this.refresh({ method: options.method, supportedMethods: supportedLoginMethods(options.supportedMethods),
        identifier: "", dial: "+86", password: "", showPassword: false, error: null, fieldErrors: {}, notice: "", focus: null });
    } else {
      const newError = hostError && hostError !== this.lastHostError && hostError !== this.ignoredHostError;
      if (cancelled || newError) { this.generation++; this.inFlight = false; }
      this.refresh(newError && options.error
        ? { error: safeLoginError(options.error, [this.state.password, this.state.identifier]), password: "", showPassword: false,
          notice: "", focus: "error", focusVersion: this.state.focusVersion + 1 }
        : cancelled ? { password: "", showPassword: false, fieldErrors: {}, notice: "", error: options.error ? safeLoginError(options.error, [this.state.password, this.state.identifier]) : null }
          : !hostError && this.lastHostError ? { error: null } : {});
    }
    this.lastHostError = hostError;
  }
  changeField(field: LoginField, value: string) {
    if (this.state.pending) return;
    this.refresh({ [field]: value, fieldErrors: { ...this.state.fieldErrors, [field]: undefined }, error: null, notice: "" });
  }
  showPassword(showPassword: boolean) { this.refresh({ showPassword }); }
  chooseMethod(method: ITradeLoginMethod) {
    if (!this.options.onMethodChange || method === this.state.method || !this.state.supportedMethods.includes(method)) return;
    this.generation++; this.inFlight = false; this.ignoredHostError = fingerprint(this.options.error);
    this.refresh({ password: "", showPassword: false, error: null, fieldErrors: {}, notice: "", focus: null });
    try { this.options.onMethodChange(method); }
    catch {
      this.refresh({ error: safeLoginError({ code: "LOGIN_CALLBACK_FAILED", message: "", correlationId: null }),
        focus: "error", focusVersion: this.state.focusVersion + 1 });
    }
  }
  async submit() {
    if (this.state.pending) return;
    const checked = validateLogin(this.options, this.state);
    if (!checked.input) {
      const focus = (["identifier", "dial", "password"] as const).find(field => checked.fields[field]);
      this.refresh({ fieldErrors: checked.fields, error: checked.message ? { code: "LOGIN_METHOD_NOT_CONFIGURED", message: checked.message, correlationId: null } : null,
        focus: focus ?? "error", focusVersion: this.state.focusVersion + 1 });
      return;
    }
    const submit = this.options.onSubmit;
    const onResult = this.options.onResult;
    if (!submit) return;
    const generation = ++this.generation;
    this.inFlight = true; this.ignoredHostError = fingerprint(this.options.error);
    this.refresh({ error: null, fieldErrors: {}, notice: "", focus: null });
    try {
      // Exactly one call. Only the host can establish a session from a result.
      const result = await submit(checked.input);
      if (generation !== this.generation) return;
      this.inFlight = false;
      const error = result?.authenticated === false ? safeLoginError(result.error, [checked.input.password, checked.input.identifier])
        : result?.authenticated === true ? null : safeLoginError({ code: "LOGIN_CALLBACK_FAILED", message: "", correlationId: null });
      this.refresh({ password: "", showPassword: false, error, notice: error ? "" : "登录请求已处理。",
        focus: error ? "error" : null, focusVersion: this.state.focusVersion + (error ? 1 : 0) });
      if (!this.options.pending && generation === this.generation) {
        if (result?.authenticated === true) onResult?.({ authenticated: true });
        else if (result?.authenticated === false && error) onResult?.({ authenticated: false, error });
      }
    } catch {
      if (generation !== this.generation) return;
      this.inFlight = false;
      this.refresh({ password: "", showPassword: false, error: safeLoginError({ code: "LOGIN_CALLBACK_FAILED", message: "", correlationId: null }),
        focus: "error", focusVersion: this.state.focusVersion + 1 });
    }
  }
  /** Ignore late promises and release volatile drafts when the component unmounts. */
  dispose() {
    this.generation++; this.inFlight = false;
    this.state = { ...this.state, identifier: "", password: "", error: null, showPassword: false };
  }
}
