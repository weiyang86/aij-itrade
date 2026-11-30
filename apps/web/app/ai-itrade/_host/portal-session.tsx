"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientApi } from "../../components/client-api.mjs";
import { deserializePluginSettings, serializePluginSettings, type PluginSettings } from "../../admin/plugins/ai-itrade/_components/plugin-settings/contract";
import { createPersonalPreferencesApi } from "../_components/personal-preferences/api";
import type { PortalMessageKey } from "../_components/personal-preferences/dictionary";
import type { PersonalPreferences, PersonalPreferencesApi, PreferenceIdentity } from "../_components/personal-preferences/types";
import { SideEffectFence } from "./side-effect-fence";
export type PortalContext = { projectId: string; memberId: string; projectName: string; displayName: string; sessionKey: string;
  portal: { settings: PluginSettings; version: number; source: "default" | "saved" } };
function context(value: unknown): PortalContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid portal context");
  const v = value as PortalContext;
  if (![v.projectId, v.memberId, v.projectName, v.displayName].every(x => typeof x === "string" && !!x) || !/^[a-f0-9]{64}$/.test(v.sessionKey) ||
    !v.portal || !Number.isInteger(v.portal.version) || v.portal.version < 0 || !["default", "saved"].includes(v.portal.source) || (v.portal.version === 0) !== (v.portal.source === "default")) throw new Error("Invalid portal context");
  return { ...v, portal: { ...v.portal, settings: deserializePluginSettings(serializePluginSettings(v.portal.settings)) } };
}
type Session = { context: PortalContext; identity: PreferenceIdentity; preferences: PersonalPreferences; api: PersonalPreferencesApi; binding: string };
/** Ephemeral UI only. All persistence and self identity remain on the original server owners. */
export function usePortalSession(expected?: PreferenceIdentity | null) {
  const binding = expected === null ? "disabled" : expected ? JSON.stringify([expected.projectId, expected.memberId, expected.sessionKey]) : "self";
  const expectedMemberId = expected?.memberId, expectedProjectId = expected?.projectId;
  const [session, setSession] = useState<Session | null>(null), [checking, setChecking] = useState(true), [error, setError] = useState<PortalMessageKey | "">("");
  const current = useRef<Session | null>(null), sequence = useRef({ value: 0 }), [fence] = useState(() => new SideEffectFence());
  const denied = useCallback(() => {
    sequence.current.value++; fence.invalidate(); current.current = null; setSession(null); setError("preferences.denied"); setChecking(false);
  }, [fence]);
  const reload = useCallback(async () => {
    const version = ++sequence.current.value; setChecking(true); setError("");
    // Same-session revalidation hides/inerts the form but preserves pending reads,
    // saves and their drafts. Only a rejected/changed identity invalidates receipts.
    if (binding === "disabled") { fence.invalidate(); current.current = null; setSession(null); setChecking(false); return; }
    try {
      const me = await clientApi<{ id: string }>("/client/auth/me"), portal = context(await clientApi<unknown>("/client/plugins/ai-itrade/portal-settings", { cache: "no-store" }));
      if (version !== sequence.current.value) return;
      if (me.id !== portal.memberId || expectedMemberId && (expectedMemberId !== portal.memberId || expectedProjectId !== portal.projectId)) throw new Error("Portal identity changed");
      const identity = { projectId: portal.projectId, memberId: portal.memberId, sessionKey: portal.sessionKey };
      const prior = current.current;
      const same = prior?.binding === binding && prior.identity.projectId === identity.projectId && prior.identity.memberId === identity.memberId && prior.identity.sessionKey === identity.sessionKey;
      if (!same) { fence.invalidate(); current.current = null; setSession(null); }
      fence.activate(); const api = same ? prior.api : createPersonalPreferencesApi(clientApi, identity, fence, denied);
      const preferences = await api.read();
      if (version !== sequence.current.value) return;
      api.deliver(preferences, value => {
        const latest = current.current;
        const preferences = latest?.identity.sessionKey === identity.sessionKey && latest.preferences.revision > value.revision ? latest.preferences : value;
        const next = { context: portal, identity, preferences, api, binding };
        current.current = next; setSession(next);
      });
    } catch (failure) {
      if (version !== sequence.current.value) return;
      if (failure && typeof failure === "object" && "status" in failure && [401, 403].includes(Number(failure.status))) denied();
      else setError("preferences.failed"); // Keep drafts mounted but hidden until a successful retry.
    } finally { if (version === sequence.current.value) setChecking(false); }
  }, [binding, expectedMemberId, expectedProjectId, fence, denied]);
  useEffect(() => {
    const control = sequence.current, initial = setTimeout(() => void reload(), 0), focused = () => void reload();
    window.addEventListener("focus", focused);
    return () => { clearTimeout(initial); control.value++; fence.invalidate(); window.removeEventListener("focus", focused); };
  }, [reload, fence]);
  const applied = useCallback((value: PersonalPreferences) => {
    const old = current.current;
    if (!old || old.binding !== binding || old.identity.projectId !== value.projectId || old.identity.memberId !== value.memberId || value.revision < old.preferences.revision) return;
    const next = { ...old, preferences: value }; current.current = next; setSession(next);
  }, [binding]);
  const clear = useCallback(() => { sequence.current.value++; fence.invalidate(); current.current = null; setSession(null); setError(""); }, [fence]);
  const visible = session?.binding === binding ? session : null;
  return { session: visible, checking, blocked: checking || !!error, error, locale: visible?.preferences.uiLocale ?? "zh", reload, applied, clear };
}
