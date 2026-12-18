// Standalone Node.js runner for the Pipedream step. Default to the offline fixture.
import { readFileSync } from "node:fs";
import { toCSV } from "./spreadsheet.mjs";

const args = process.argv.slice(2);
if (args.some(arg => !["--live", "--csv"].includes(arg)) ||
    args.length !== new Set(args).size) {
  console.error("Usage: node snapshot.mjs [--live] [--csv]");
  process.exit(2);
}
const live = args.includes("--live");

// Pipedream normally supplies this helper. The runner needs only the run method.
globalThis.defineComponent = component => component;
const { default: step } = await import("./pipedream/gmx.mjs");
delete globalThis.defineComponent;

if (!live) {
  const fixture = readFileSync(new URL("./fixtures/gmx.json", import.meta.url));
  globalThis.fetch = async () => new Response(fixture);
}

try {
  const result = await step.run();
  const snapshot = { source: live ? "bitpont" : "synthetic", ...result };
  const output = args.includes("--csv") ? toCSV(snapshot) : JSON.stringify(snapshot, null, 2) + "\n";
  process.stdout.write(output);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
