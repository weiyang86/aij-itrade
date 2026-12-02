import { EmailLoginHost } from "../_host/email-login-host";
import { connection } from "next/server";

export default async function ITradeLoginPage() {
  // Build stages carry no live auth secrets. Read the actual runtime switch at
  // request time, rather than permanently prerendering a disabled login page.
  await connection();
  return <EmailLoginHost configured={process.env.CLIENT_AUTH_ENABLED === "true"} synthetic={process.env.APP_ENV === "test"} />;
}
