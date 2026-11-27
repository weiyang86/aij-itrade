import { notFound } from "next/navigation";
import { ITradeAdminHost } from "../project-host";

export default function ITradeAdminPreviewPage() {
  if (process.env.APP_ENV !== "test") notFound();
  return <ITradeAdminHost preview allowPreview />;
}
