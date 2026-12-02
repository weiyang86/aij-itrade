/** Compatibility for former system fixture labels, never an identity or authorization transform. */
export function portalBrandName(value?: string): string | undefined {
  if (!value || /^(?:AI-iTrade\s*)?(?:合成验收门户|合成验收平台|合成验收系统)$/i.test(value.trim())) return undefined;
  return value;
}
