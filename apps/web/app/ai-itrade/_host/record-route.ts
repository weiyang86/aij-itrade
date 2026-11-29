/** URL values are navigation hints only; the original API reauthorizes every record. */
export function routeId(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
}
export type RecordRouteProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };
