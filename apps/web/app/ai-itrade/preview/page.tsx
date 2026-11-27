import { notFound } from "next/navigation";
import { ITradeClientHost } from "../_host/client-host";

export default function ITradeClientPreviewPage() {
  if (process.env.APP_ENV !== "test") notFound();
  return <ITradeClientHost preview allowPreview />;
}
