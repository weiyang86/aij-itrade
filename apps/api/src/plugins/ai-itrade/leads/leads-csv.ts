/** Existing iTrade exports are JSON; this business CSV encoder adds RFC4180 quoting and spreadsheet formula neutralization. */
export function leadCsvCell(value: string | number): string {
  let text = String(value).replace(/\r\n?/g, "\n");
  if (/^\s*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export const leadCsv = (rows: readonly (readonly (string | number)[])[]) => "\ufeff" + rows.map(row => row.map(leadCsvCell).join(",")).join("\r\n") + "\r\n";
