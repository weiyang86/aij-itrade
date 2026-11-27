import { ITradeAdminHost } from "./project-host";

export default function ITradeAdminPage() { return <ITradeAdminHost allowPreview={process.env.APP_ENV === "test"} />; }
