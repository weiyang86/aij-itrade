import { EmailLoginHost } from "../_host/email-login-host";

export default function ITradeLoginPage() {
  return <EmailLoginHost configured={process.env.CLIENT_AUTH_ENABLED === "true"} synthetic={process.env.APP_ENV === "test"} />;
}
