import test from "node:test";
import assert from "node:assert/strict";
import { maturities } from "../pendle.mjs";

const at = Date.UTC(2026, 0, 1);
function page(i = 0) {
  const next = i === 0 ? "opaque+/=" : null;
  return {
    resource: "pendle.markets", state: "available", freshness: "observed",
    servedAt: at + 100, observedAt: at + i,
    pagination: { requestParameter: "cursor", next },
    data: {
      network: "ethereum", total: 2, nextCursor: next,
      markets: [{
        address: "0x" + (i ? "b" : "a").repeat(40),
        underlyingAddress: "0x" + "c".repeat(40),
        expiry: i ? "2026-03-01T00:00:00.000Z" : "2026-09-01T00:00:00.000Z"
      }]
    }
  };
}

test("uses a fixed host, preserves opaque cursors and sorts across pages", async () => {
  const cursors = [];
  const rows = await maturities((url, options) => {
    assert.equal(url.origin + url.pathname, "https://www.bitpont.com/api/v1/read/pendle.markets");
    assert.equal(url.searchParams.get("network"), "ethereum");
    assert.equal(url.searchParams.get("expired"), "0");
    assert.equal(options.redirect, "error");
    cursors.push(url.searchParams.get("cursor"));
    return Response.json(page(cursors.length - 1));
  });
  assert.deepEqual(cursors, [null, "opaque+/="]);
  assert.deepEqual(rows.map(row => row.expiry), ["2026-03-01T00:00:00.000Z", "2026-09-01T00:00:00.000Z"]);
  assert.equal(rows[0].observed, new Date(at + 1).toISOString());
});

test("a missing or invalid second page cannot produce a partial calendar", async () => {
  for (const change of [
    p => p.state = "partial", p => p.freshness = "unknown", p => p.freshness = "stale",
    p => p.resource = "gmx.markets", p => p.data.network = "base",
    p => p.data.total++, p => p.data.markets = [], p => p.observedAt = null,
    p => p.data.markets[0].expiry = "invalid",
    p => p.data.markets[0].expiry = new Date(at).toISOString(),
    p => p.data.markets[0].address = "0x" + "A".repeat(40),
    p => p.data.markets[0].underlyingAddress = "unknown",
    p => p.pagination.next = "different"
  ]) {
    const last = page(1);
    change(last);
    const pages = [page(), last];
    await assert.rejects(maturities(() => Response.json(pages.shift())));
    assert.equal(pages.length, 0);
  }
});

test("rejects repeated pagination tokens without fetching a third page", async () => {
  let calls = 0;
  await assert.rejects(maturities(() => {
    const data = page(calls++);
    data.data.total = 3;
    data.pagination.next = data.data.nextCursor = "same";
    return Response.json(data);
  }), /repeated cursor/);
  assert.equal(calls, 2);
});

test("does not retry HTTP errors or process unexpected partial HTTP content", async () => {
  for (const status of [206, 429]) {
    let calls = 0;
    await assert.rejects(maturities(() => {
      calls++;
      return Response.json(page(), { status, headers: { "Retry-After": "30" } });
    }), status === 429 ? /Retry-After: 30/ : /HTTP 206/);
    assert.equal(calls, 1);
  }
});
