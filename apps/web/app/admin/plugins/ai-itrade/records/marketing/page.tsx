import { AdminBusinessLedgerHost } from "../ledger-host";
export default function Page() { return <AdminBusinessLedgerHost kind="marketing" testMode={process.env.APP_ENV === "test"} />; }
