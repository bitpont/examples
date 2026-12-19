// Compare the rows returned by the GMX Pipedream step. Keep raw amounts as strings.
function index(snapshot) {
  if (!Number.isSafeInteger(snapshot.observedAt) || snapshot.observedAt <= 0 ||
      !Array.isArray(snapshot.rows)) {
    throw new Error("Expected an observation time and market rows");
  }
  const markets = new Map();
  for (const row of snapshot.rows) {
    if (typeof row.network !== "string" || !row.network.trim() || row.network !== row.network.trim() ||
        typeof row.symbol !== "string" || !row.symbol.trim() ||
        typeof row.address !== "string" || !/^0x[0-9a-f]{40}$/i.test(row.address) ||
        ![row.longInterest, row.shortInterest].every(v => typeof v === "string" && /^\d+$/.test(v))) {
      throw new Error("Invalid market identity or raw interest");
    }
    const key = row.network + "/" + row.address.toLowerCase();
    if (markets.has(key)) throw new Error("Duplicate market in one snapshot");
    markets.set(key, row);
  }
  return markets;
}

export function compare(before, after) {
  const prior = index(before);
  const current = index(after);
  if (before.observedAt >= after.observedAt) throw new Error("Expected a later observation");
  const rows = [];
  for (const key of new Set([...prior.keys(), ...current.keys()])) {
    const a = prior.get(key);
    const b = current.get(key);
    const { network, address, symbol } = b ?? a;
    const delta = field => a && b ? (BigInt(b[field]) - BigInt(a[field])).toString() : null;
    rows.push({
      network, address, symbol,
      status: !a ? "missing-before" : !b ? "missing-after" : "matched",
      longDelta: delta("longInterest"),
      shortDelta: delta("shortInterest")
    });
  }
  return { beforeAt: before.observedAt, afterAt: after.observedAt, rows };
}

if (import.meta.main) {
  const { default: fixture } = await import("./fixtures/gmx.json", { with: { type: "json" } });
  const { network, markets } = fixture.data;
  const rows = markets.filter(m => m.available).map(m => ({ network, ...m }));
  const before = { observedAt: fixture.observedAt, rows };
  const after = {
    observedAt: before.observedAt + 60000,
    rows: [{ ...rows[0], longInterest: rows[0].shortInterest }]
  };
  console.log(JSON.stringify({ source: "synthetic", ...compare(before, after) }, null, 2));
}
