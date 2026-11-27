import { ITradeClientHost } from "./_host/client-host";

export default function ITradePage() { return <ITradeClientHost allowPreview={process.env.APP_ENV === "test"} />; }
