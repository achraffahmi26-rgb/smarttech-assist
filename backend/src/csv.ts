/**
 * Minimal RFC 4180 CSV writer: proper quoting/escaping, CRLF rows and a
 * UTF-8 BOM so Excel opens accented French text correctly. Cells starting
 * with =, +, - or @ are prefixed with an apostrophe to neutralize
 * spreadsheet formula injection from user-controlled text.
 */

export function csvEscape(value: unknown): string {
  let text =
    value === null || value === undefined
      ? ""
      : value instanceof Date
        ? value.toISOString()
        : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: unknown[][], sep = ","): string {
  const esc = (v: unknown) => sep === ";" ? csvEscape(v).replace(/;/g, "；") : csvEscape(v);
  const lines = [headers, ...rows].map((row) => row.map(esc).join(sep));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
