import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fixture from "../fixtures/gmx.json" with { type: "json" };
import { toCSV } from "../spreadsheet.mjs";

globalThis.defineComponent = component => component;
const { default: step } = await import("../pipedream/gmx.mjs");
delete globalThis.defineComponent;

function mockAPI(t, body = fixture, status = 200) {
  return t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://www.bitpont.com/api/v1/read/gmx.markets");
    assert.equal(opts.method ?? "GET", "GET");
    assert.equal(opts.headers, undefined);
    assert.equal(opts.redirect, "error");
    return Response.json(body, { status, headers: { "Retry-After": "45" } });
  });
}

test("one request preserves time, addresses and exact integer strings", async t => {
  const request = mockAPI(t);
  const { observedAt, rows } = await step.run();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(observedAt, fixture.observedAt);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].address, fixture.data.markets[0].address);
  assert.equal(rows[0].network, "arbitrum");
  assert.equal(BigInt(rows[0].longInterest) - BigInt(rows[0].shortInterest), 1n);
});

test("markets sharing a symbol stay distinct, zero is a value", async t => {
  const copy = structuredClone(fixture);
  copy.data.markets[1].symbol = copy.data.markets[0].symbol;
  copy.data.markets[1].longInterest = "0";
  mockAPI(t, copy);
  const { rows } = await step.run();
  assert.equal(rows[1].longInterest, "0");
  assert.notEqual(rows[1].address, rows[0].address);
});

for (const state of ["partial", "stale", "unavailable"]) {
  test("reject " + state + " data even on HTTP 200", async t => {
    mockAPI(t, { ...fixture, state });
    await assert.rejects(step.run(), /No usable GMX snapshot/);
  });
}

test("stale source data cannot become an available snapshot", async t => {
  const request = mockAPI(t, { ...fixture, freshness: "stale" });
  await assert.rejects(step.run(), /No usable GMX snapshot/);
  assert.equal(request.mock.callCount(), 1);
});

for (const [layer, select] of [
  ["response", s => s], ["data", s => s.data], ["eligible market", s => s.data.markets[0]]
]) {
  test("reject contradictory markers on the " + layer, async t => {
    for (const patch of [
      { error: {} }, { status: "degraded" }, { freshness: "stale" }, { state: "partial" },
      { stale: true }, { partial: true }, { isPartial: true }, { degraded: true }, { expired: true }
    ]) {
      const copy = structuredClone(fixture);
      Object.assign(select(copy), patch);
      const request = mockAPI(t, copy);
      await assert.rejects(step.run(), /No usable GMX snapshot/, JSON.stringify(patch));
      request.mock.restore();
    }
  });
}

for (const bad of [null, 1, "1e9", "-1", ""]) {
  test("reject invalid raw interest " + JSON.stringify(bad), async t => {
    const copy = structuredClone(fixture);
    copy.data.markets[0].longInterest = bad;
    mockAPI(t, copy);
    await assert.rejects(step.run(), /invalid open interest/);
  });
}

for (const [status, message] of [[206, /HTTP 206/], [429, /Retry-After: 45/], [502, /HTTP 502/]]) {
  test("report HTTP " + status + " without retry", async t => {
    const request = mockAPI(t, fixture, status);
    await assert.rejects(step.run(), message);
    assert.equal(request.mock.callCount(), 1);
  });
}

test("no eligible rows cannot produce a misleading export", async t => {
  const copy = structuredClone(fixture);
  copy.data.markets = [];
  mockAPI(t, copy);
  const result = await step.run();
  assert.deepEqual(result.rows, []);
  assert.throws(() => toCSV(result), /No available markets/);
});

test("quote CSV fields and refuse unsafe cell prefixes", async t => {
  mockAPI(t);
  const result = { source: "synthetic", ...await step.run() };
  result.rows[0].symbol = 'A, "B"';
  assert.ok(toCSV(result).includes('"A, ""B"""'));
  for (const symbol of ["=1+1", "\t=1", " +1", "@test", "-2", "A\n=1"]) {
    result.rows[0].symbol = symbol;
    assert.throws(() => toCSV(result), /Unsupported spreadsheet/);
  }
});

test("offline runner emits a labeled CSV with exact amounts and UTC time", () => {
  const script = fileURLToPath(new URL("../snapshot.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "--csv"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('"synthetic","2025-01-01T00:00:00.000Z"'));
  assert.ok(lines[1].endsWith('"1000000000000000000000000000000000001","1000000000000000000000000000000000000"'));
});
