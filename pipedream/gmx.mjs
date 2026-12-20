function incomplete(item) {
  const unavailable = ["stale", "partial", "degraded", "unavailable", "pending", "error", "expired"];
  return item.error != null || item.available === false ||
    item.stale || item.partial || item.isPartial || item.degraded || item.expired ||
    unavailable.includes(item.state) || unavailable.includes(item.status) ||
    unavailable.includes(item.freshness);
}

export default defineComponent({
  async run() {
    const response = await fetch("https://www.bitpont.com/api/v1/read/gmx.markets", {
      signal: AbortSignal.timeout(15000), redirect: "error"
    });
    if (response.status === 429) {
      const wait = response.headers.get("Retry-After") ?? "unspecified";
      throw new Error("Rate limited. Retry-After: " + wait);
    }
    if (response.status !== 200) throw new Error("HTTP " + response.status);

    const snapshot = await response.json();
    const { resource, state, freshness, observedAt, data } = snapshot;
    if (resource !== "gmx.markets" || state !== "available" || incomplete(snapshot) ||
        !Number.isSafeInteger(observedAt) || observedAt <= 0 ||
        typeof data?.network !== "string" || !data.network || !Array.isArray(data.markets) || incomplete(data)) {
      throw new Error("No usable GMX snapshot. State: " + state + ", freshness: " + freshness);
    }
    const rows = data.markets.filter(m => m.available === true).map(m => {
      if (incomplete(m)) throw new Error("No usable GMX snapshot. Incomplete market data.");
      const amounts = [m.longInterest, m.shortInterest];
      if (typeof m.address !== "string" || !/^0x[0-9a-f]{40}$/i.test(m.address) ||
          typeof m.symbol !== "string" || !m.symbol ||
          !amounts.every(v => typeof v === "string" && /^\d+$/.test(v))) {
        throw new Error("Missing market identity or invalid open interest");
      }
      return {
        network: data.network, address: m.address, symbol: m.symbol,
        longInterest: m.longInterest, shortInterest: m.shortInterest
      };
    });
    return { observedAt, rows };
  }
});
