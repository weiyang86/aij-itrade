"use client";

import { isPreferenceLanguage, type PreferenceLanguage } from "../personal-preferences/types";

export const LOGIN_LOCALE_STORAGE_KEY = "ai-itrade.login.uiLocale";

export function readLoginLocale(): PreferenceLanguage {
  if (typeof window === "undefined") return "zh";
  try {
    const value = window.sessionStorage.getItem(LOGIN_LOCALE_STORAGE_KEY);
    return isPreferenceLanguage(value) ? value : "zh";
  } catch {
    return "zh";
  }
}

export function writeLoginLocale(locale: PreferenceLanguage): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LOGIN_LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore quota / private mode */
  }
}

export function loginHtmlLang(locale: PreferenceLanguage): string {
  return ({ zh: "zh-CN", en: "en", id: "id", th: "th", vi: "vi" } as const)[locale];
}
