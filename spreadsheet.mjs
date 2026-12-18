// Input comes from the GMX step. Keep exact integer strings through export.
function cell(value) {
  const text = String(value);
  // Reject suspicious spreadsheet input instead of silently changing a market name.
  if (!/^[a-z0-9]/i.test(text) || /[\u0000-\u001f\u007f]/.test(text)) {
    throw new Error("Unsupported spreadsheet cell");
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

export function toCSV({ source, observedAt, rows }) {
  if (rows.length === 0) throw new Error("No available markets to export");
  const header = "source,observed_utc,network,address,symbol,long_raw,short_raw";
  const utc = new Date(observedAt).toISOString();
  const lines = rows.map(row => [
    source, utc, row.network, row.address, row.symbol, row.longInterest, row.shortInterest
  ].map(cell).join(","));
  return [header, ...lines, ""].join("\r\n");
}
