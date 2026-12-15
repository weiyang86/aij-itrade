import type { PluginSettings } from "../../admin/plugins/ai-itrade/_components/plugin-settings/contract";
const navigationId: Record<PluginSettings["hiddenClientModules"][number], string> = {
  "marketing-tasks": "marketing", "trade-documents": "trade", "enterprise-knowledge": "knowledge",
  "business-overview": "business-overview", "business-questions": "business-questions", "marketing-collaboration": "marketing-collaboration",
  "trade-collaboration": "trade-collaboration", campaigns: "campaigns", "trade-news": "trade-news", "knowledge-sharing": "knowledge-sharing",
  "shared-knowledge-questions": "shared-knowledge-questions", "pdf-knowledge": "pdf-knowledge", inbox: "inbox",
};
/** Presentation only. The original full authorized directory remains the route-admission input. */
export const hiddenPortalNavigationIds = (settings?: PluginSettings) => {
  const hidden = settings?.hiddenClientModules ?? [];
  return [...new Set([
    // PDF page provenance remains available to its original owners and old links.
    // The customer workflow uses the document/library entries instead of a second importer.
    "pdf-knowledge",
    ...hidden.flatMap(id => id === "marketing-tasks" ? [navigationId[id], "website-builder"]
      : id === "trade-documents" ? [navigationId[id], "trade-pdf"]
      : id === "enterprise-knowledge" ? [navigationId[id], "rag", "lakehouse"]
      : id === "campaigns" ? [navigationId[id], "communication"] : [navigationId[id]]),
    ...(hidden.includes("business-overview") && hidden.includes("business-questions") ? ["analysis"] : []),
  ])];
};
