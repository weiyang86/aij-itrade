"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { businessText, type BusinessMessages, type MessageValues } from "./text";

const BusinessLocale = createContext<PreferenceLanguage>("zh");
export function BusinessLocaleProvider({ locale, children }: { locale: PreferenceLanguage; children: ReactNode }) {
  return <BusinessLocale.Provider value={locale}>{children}</BusinessLocale.Provider>;
}
export function useBusinessLocale(): PreferenceLanguage { return useContext(BusinessLocale); }
export function useBusinessText(messages: BusinessMessages) {
  const locale = useBusinessLocale();
  return useMemo(() => (source: string, values?: MessageValues) => businessText(locale, messages, source, values), [locale, messages]);
}
