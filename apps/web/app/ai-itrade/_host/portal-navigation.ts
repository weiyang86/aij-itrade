/** Same-project relative selectors only. The server still authorizes every request. */
export function portalNavigationUrl(href: string, enterpriseId: string): string {
  if (!/^\/ai-itrade(?:[/?#]|$)/.test(href) || href.includes("\\") || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(enterpriseId)) {
    throw new Error("Invalid portal navigation selector");
  }
  const url = new URL(href, "https://portal.invalid");
  if (url.origin !== "https://portal.invalid" || !/^\/ai-itrade(?:\/|$)/.test(url.pathname)
    || /%2f|%5c/i.test(url.pathname)) throw new Error("Invalid portal navigation target");
  url.searchParams.set("enterpriseId", enterpriseId);
  return `${url.pathname}${url.search}${url.hash}`;
}
