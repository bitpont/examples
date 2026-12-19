import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compare } from "../compare.mjs";

const address = "0x" + "ab".repeat(20);
const row = { network: "arbitrum", address, symbol: "ETH/USD", longInterest: "8", shortInterest: "0" };
const before = { observedAt: 1735689600000, rows: [row] };
const later = (...rows) => ({ observedAt: before.observedAt + 60000, rows });

test("the offline demo preserves a one-unit change and marks the absent market", () => {
  const script = fileURLToPath(new URL("../compare.mjs", import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [script], { encoding: "utf8" }));
  assert.equal(result.source, "synthetic");
  assert.equal(result.beforeAt, 1735689600000);
  assert.equal(result.afterAt, 1735689660000);
  assert.deepEqual(result.rows.map(r => [r.status, r.longDelta, r.shortDelta]), [
    ["matched", "-1", "0"], ["missing-after", null, null]
  ]);
});

test("repeated symbols and cross-network addresses remain distinct after reordering", () => {
  const second = { ...row, address: "0x" + "2".repeat(40) };
  const start = { ...before, rows: [row, second] };
  const end = later(
    { ...row, network: "avalanche" },
    { ...second, longInterest: "0" },
    { ...row, address: "0x" + "AB".repeat(20), shortInterest: "1" }
  );
  assert.deepEqual(compare(start, end).rows.map(r => [r.status, r.longDelta, r.shortDelta]), [
    ["matched", "0", "1"], ["matched", "-8", "0"], ["missing-before", null, null]
  ]);
});

test("reject ambiguous identities, rounded input and unordered times", () => {
  assert.throws(() => compare(before, later(row, row)), /Duplicate/);
  assert.throws(() => compare(before, later({ ...row, longInterest: 8 })), /Invalid/);
  assert.throws(() => compare(before, later({ ...row, address: "" })), /Invalid/);
  assert.throws(() => compare(before, later({ ...row, network: "arbitrum " })), /Invalid/);
  assert.throws(() => compare(before, later({ ...row, symbol: "" })), /Invalid/);
  assert.throws(() => compare(before, before), /later/);
});
