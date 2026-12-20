// Read-only Ethereum maturity calendar. Each page has its own observation time.
const endpoint = "https://www.bitpont.com/api/v1/read/pendle.markets";
const isAddress = value => typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value);

export async function maturities(request) {
  const rows = [];
  const addresses = new Set();
  const cursors = new Set();
  let total, cursor;
  for (let page = 1; page <= 10; page++) {
    const url = new URL(endpoint);
    url.searchParams.set("network", "ethereum");
    url.searchParams.set("expired", "0");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await request(url, { signal: AbortSignal.timeout(15000), redirect: "error" });
    if (response.status === 429) {
      throw new Error("Rate limited. Retry-After: " + (response.headers.get("Retry-After") ?? "unspecified"));
    }
    if (response.status !== 200) throw new Error("HTTP " + response.status);

    const { resource, state, freshness, observedAt, servedAt, data, pagination } = await response.json();
    if (resource !== "pendle.markets" || state !== "available" || freshness !== "observed" ||
        !Number.isSafeInteger(observedAt) || observedAt <= 0 ||
        !Number.isSafeInteger(servedAt) || servedAt < observedAt || servedAt > 8.64e15 ||
        data?.network !== "ethereum" || !Array.isArray(data.markets) || data.stale || data.isPartial ||
        !Number.isSafeInteger(data.total) || data.total < 0) {
      throw new Error("Incomplete or unexpected Pendle page");
    }
    total ??= data.total;
    if (total !== data.total) throw new Error("Market count changed during pagination");
    for (const market of data.markets) {
      const { address, underlyingAddress, expiry } = market;
      const time = Date.parse(expiry);
      if (!isAddress(address) || !isAddress(underlyingAddress) || market.stale || market.expired ||
          !Number.isFinite(time) || new Date(time).toISOString() !== expiry || time <= observedAt) {
        throw new Error("Invalid or expired market");
      }
      if (addresses.has(address.toLowerCase())) throw new Error("Repeated market address");
      addresses.add(address.toLowerCase());
      rows.push({ address, underlyingAddress, expiry, observed: new Date(observedAt).toISOString() });
    }
    cursor = data.nextCursor;
    if (pagination && (pagination.requestParameter !== "cursor" || pagination.next !== cursor)) {
      throw new Error("Inconsistent pagination");
    }
    if (cursor === null) {
      if (rows.length !== total) throw new Error("Missing markets");
      return rows.sort((a, b) => Date.parse(a.expiry) - Date.parse(b.expiry) || a.address.localeCompare(b.address));
    }
    if (typeof cursor !== "string" || !cursor.trim() || cursor.length > 300 ||
        cursors.has(cursor) || !data.markets.length || rows.length >= total) {
      throw new Error("Invalid or repeated cursor");
    }
    cursors.add(cursor);
  }
  throw new Error("Stopped after ten pages without a complete result");
}

function fixture(url) {
  const second = url.searchParams.has("cursor");
  const at = Date.UTC(2026, 0, 1);
  return Response.json({
    resource: "pendle.markets", state: "available", freshness: "observed", servedAt: at, observedAt: at,
    data: {
      network: "ethereum", total: 2, nextCursor: second ? null : "1",
      markets: [{
        address: "0x" + (second ? "2" : "1").repeat(40),
        underlyingAddress: "0x" + "3".repeat(40),
        expiry: second ? "2026-03-01T00:00:00.000Z" : "2026-06-01T00:00:00.000Z"
      }]
    }
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const live = args.length === 1 && args[0] === "--live";
  if (args.length && !live) {
    console.error("Usage: node pendle.mjs [--live]");
    process.exitCode = 2;
  } else {
    try {
      const rows = await maturities(live ? fetch : fixture);
      console.log(JSON.stringify({ source: live ? "bitpont" : "synthetic", network: "ethereum", rows }, null, 2));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
