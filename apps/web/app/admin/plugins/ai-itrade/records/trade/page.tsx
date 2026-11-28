import { AdminBusinessLedgerHost } from "../ledger-host";
export default function Page() { return <AdminBusinessLedgerHost kind="trade" testMode={process.env.APP_ENV === "test"} />; }
