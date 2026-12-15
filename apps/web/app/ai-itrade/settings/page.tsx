import { PersonalSettingsHost } from "../_host/personal-settings-host";
import type { RecordRouteProps } from "../_host/record-route";

export default async function Page({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <PersonalSettingsHost initialTab={query.tab === "billing" ? "billing" : undefined} />;
}
