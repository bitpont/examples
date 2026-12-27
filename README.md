# Bitpont examples

[Run a live API request on Bitpont.com](https://www.bitpont.com/help/ai-agents/#agent-try) without a local setup. Choose **Find USDC and ETH swap pairs on Base**, click **Run example** and follow the returned path to [the Base market](https://www.bitpont.com/swap/base/usdc/eth/).

For market data, [open Pendle maturities](https://www.bitpont.com/api/v1/read/pendle.markets?network=ethereum&expired=0), [view GMX markets](https://www.bitpont.com/api/v1/read/gmx.markets) or [schedule a GMX read in Pipedream](#schedule-a-pipedream-read). The examples below also cover a separate Solana receipt.

## Find the next Pendle maturities on Ethereum

The [first response](https://www.bitpont.com/api/v1/read/pendle.markets?network=ethereum&expired=0) may omit the nearest expiry. Run [pendle.mjs](pendle.mjs) with Node.js 24.2 or newer to follow the returned cursors and sort the combined results by expiry in UTC.

```sh
node pendle.mjs
node pendle.mjs --live
```

The first command uses two synthetic pages. The second reads up to ten pages from Bitpont without a key or wallet. It stops on stale, incomplete or inconsistent pages and never retries automatically. Check the [shared request limits](https://www.bitpont.com/developers/free-access/) before repeating it.

Use the market address to identify a row and the underlying address to group maturities. Each row keeps its own page observation time. Pages may have been collected at different times. Compare the addresses and dates in [Pendle markets on Bitpont](https://www.bitpont.com/earn/pendle/markets/ethereum/).

## Compare lending markets without a wallet

Choose **Base** in [Bitpont Earn](https://www.bitpont.com/earn/explore/) and [open five Base results from the API](https://www.bitpont.com/api/v1/read/earn.opportunities?network=base&limit=5). Check `state`, `freshness` and `data.stale`. Pick one current row from `data.rows` and match its protocol and token address before comparing rates. [Estimate the effect of entry and exit costs](https://www.bitpont.com/help/ai-agents/compare-earn-yield-and-costs/) over the same holding period.

## Did the swap reach its minimum?

For a Jupiter swap through Bitpont, open [Portfolio Activity](https://www.bitpont.com/portfolio/activity/) with the original workspace and execution ID. The [receipt guide](https://www.bitpont.com/help/ai-agents/verified-swap-receipts/) explains how to check the actual output and fee separately.

The [Solana starter](solana-swap-receipt) shows why the ending balance can be misleading. A token account that moves from 2.50 to 102.25 USDC received **99.75 USDC**. That is less than the 100 USDC estimate and more than a 99.50 USDC minimum.

Run the offline example and tests from the repository root with Node.js 20 or later.

```sh
node solana-swap-receipt/index.js
node --test solana-swap-receipt/swap.test.js
```

To inspect a separate live estimate, run `node solana-swap-receipt/index.js --quote`. This sends a public request for 1 SOL to USDC with 50 bps slippage. Review a new [SOL to USDC quote](https://www.bitpont.com/swap/sol/usdc/) and [fees](https://www.bitpont.com/fees/) before any wallet approval. The starter never prepares, signs or submits trades.

The [standalone starter](solana-swap-receipt/LICENSE) is available under MIT. The other examples keep their [integration license](LICENSE).

## GMX and Pipedream

Read GMX open interest in a Pipedream workflow or export a snapshot to a spreadsheet. Both paths use the same [Node.js step](pipedream/gmx.mjs). No wallet, key or dependencies are needed.

To request one current snapshot from Bitpont, run `node snapshot.mjs --live` from the repository root with Node.js 24. Check `observedAt` before using the values. The commands in the next section use a saved fixture.

To check a market in chat, [connect to Bitpont’s hosted MCP](https://www.bitpont.com/help/ai-agents/connect-bitpont-mcp/) over Streamable HTTP at `https://www.bitpont.com/api/v1/mcp?catalog=full`. Keep individual tool approvals enabled. Public discovery requires no API key or wallet.

Use `tools/list` and pass each `nextCursor` as the next request’s `params.cursor` until the cursor is absent. The full catalogue has 1,253 tools across 32 pages. Inspect `bitpont_read_gmx_markets` in the list. This public read takes no arguments. If you approve a live read, match the market address and observation time against the snapshot, then open [BTC](https://www.bitpont.com/perps/arbitrum/btc/) or [ETH](https://www.bitpont.com/perps/arbitrum/eth/) on Bitpont.

## See what rounding hides

Run these commands in the repository with Node.js 24.

```sh
node snapshot.mjs
node snapshot.mjs --csv
```

The [synthetic fixture](fixtures/gmx.json) contains two available markets and one unavailable market. The first pair of raw values differs by **one**.

```text
long   1000000000000000000000000000000000001
short  1000000000000000000000000000000000000
```

Converting both values to JavaScript `Number` makes them equal. Keep the digits as strings and use `BigInt` for integer arithmetic. These values have no unit conversion applied.

## Compare two GMX snapshots

Run `node compare.mjs` with Node.js 24.2 or newer. The [offline example](compare.mjs)
uses the fixture to build two synthetic snapshots one minute apart. The first
market's long interest falls by one raw unit (`"-1"`) and its short interest
stays unchanged (`"0"`). The second market is missing from the later snapshot,
so its status is `missing-after` and both changes are `null`.

Pass two saved Pipedream results to `compare(before, after)` in time order.
It matches by network and case-insensitive market address, keeps both
observation times and returns signed changes as decimal strings. Rows seen
only in the second snapshot have status `missing-before`.

## Schedule a Pipedream read

1. Add a schedule trigger and a [Node.js step](https://pipedream.com/docs/workflows/building-workflows/code/nodejs) named `gmx`.
2. Paste the entire [component](pipedream/gmx.mjs) and test the step. It makes one public GET to [gmx.markets](https://www.bitpont.com/api/v1/read/gmx.markets).
3. In the next step read `steps.gmx.$return_value.rows` and `steps.gmx.$return_value.observedAt`. Store the two interest columns as text. Use network, address and the observation time in milliseconds as the record key. Several markets can have the same symbol.

Keep the previous snapshot and its original timestamp when a step fails or returns no eligible rows. Only rows with `available: true` qualify. The step rejects partial and stale snapshots. HTTP 429 reports the server's `Retry-After` value. The component makes no retries. See [access limits](https://www.bitpont.com/developers/free-access/) and [response states](https://www.bitpont.com/developers/errors/).

## Import a live CSV

```sh
node snapshot.mjs --live --csv > gmx.csv
```

Choose a new file each time. Shell redirection can truncate an existing file even if the request fails. In your spreadsheet's CSV importer, disable automatic type detection and select **Text** for the address, `long_raw` and `short_raw` columns before loading. Quoting alone cannot prevent spreadsheet rounding. The [exporter](spreadsheet.mjs) converts `observedAt` to UTC and labels each row `bitpont` or `synthetic`.

Omit `--csv` for JSON. For the GMX example, only `--live` contacts Bitpont from the command line. The Pipedream step always requests live data.

## Test

```sh
node --test
```

The suite runs the component locally with a stand-in for Pipedream's `defineComponent` and simulated HTTP responses. The hosted Pipedream runtime is outside the test suite.

[First contribution](CONTRIBUTING.md#a-first-contribution) · [License](LICENSE) · [Security](SECURITY.md)
