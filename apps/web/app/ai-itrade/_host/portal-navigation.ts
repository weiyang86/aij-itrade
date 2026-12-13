/** Prisma cuid (default enterprise id) or UUID. Same-project relative selectors only; the server still authorizes every request. */
const PORTAL_ENTERPRISE_ID = /^(?:c[a-z0-9]{24}|[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})$/;

export function portalNavigationUrl(href: string, enterpriseId: string): string {
  if (!/^\/ai-itrade(?:[/?#]|$)/.test(href) || href.includes("\\") || !PORTAL_ENTERPRISE_ID.test(enterpriseId)) {
    throw new Error("Invalid portal navigation selector");
  }
  const url = new URL(href, "https://portal.invalid");
  if (url.origin !== "https://portal.invalid" || !/^\/ai-itrade(?:\/|$)/.test(url.pathname)
    || /%2f|%5c/i.test(url.pathname)) throw new Error("Invalid portal navigation target");
  url.searchParams.set("enterpriseId", enterpriseId);
  return `${url.pathname}${url.search}${url.hash}`;
}
