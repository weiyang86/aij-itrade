import { notFound } from "next/navigation";
import { LoginPreviewHost } from "../../_host/login-preview-host";

export default function ITradeLoginPreviewPage() {
  if (process.env.APP_ENV !== "test") notFound();
  return <LoginPreviewHost />;
}
