import { EnterpriseLedgerHost } from "./ledger-host";

export default function Page() {
  return <EnterpriseLedgerHost testMode={process.env.APP_ENV === "test"} />;
}
