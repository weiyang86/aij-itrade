import { EmailLoginHost } from "../_host/email-login-host";
import { connection } from "next/server";

export default async function ITradeLoginPage() {
  // Build stages carry no live auth secrets. Read the actual runtime switch at
  // request time, rather than permanently prerendering a disabled login page.
  await connection();
  const configuredUrl = process.env.AI_ITRADE_USER_AGREEMENT_URL?.trim() ?? "";
  const agreement = URL.canParse(configuredUrl) ? new URL(configuredUrl) : null;
  const agreementUrl = agreement?.protocol === "https:" && !agreement.username && !agreement.password ? agreement.href : null;
  return <EmailLoginHost configured={process.env.CLIENT_AUTH_ENABLED === "true"} agreementUrl={agreementUrl} />;
}
