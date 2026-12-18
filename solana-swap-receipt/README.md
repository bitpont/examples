# Solana swap receipts

A quote estimates 100 USDC and specifies a minimum of 99.50 USDC. The recipient already has 2.50 USDC and ends with 102.25 USDC. Did the account receive enough?

## Run the offline example

Use Node.js 20 or newer. No packages, credentials, wallet or RPC connection are required.

```sh
node index.js
node --test
```

```text
Offline example · 1 SOL to USDC
Estimated output   100.000000 USDC
Minimum output     99.500000 USDC
Account change     99.750000 USDC
Change vs estimate -0.250000 USDC
Met minimum        yes
```

The example in [example.js](./example.js) uses synthetic data. Change the destination's post-balance from `102250000` to `101999999` and rerun the example. The account now receives one base unit less than the minimum.

## Adapt the comparison

[swap.js](./swap.js) accepts a saved quote and the `result` from Solana [getTransaction](https://solana.com/docs/rpc/http/gettransaction) with `encoding: "jsonParsed"`. Supply the intended destination token account and owner independently. The helper finds its index in the parsed account keys and joins the [token balance records](https://solana.com/docs/rpc/json-structures) by `accountIndex`. A wallet can have several token accounts for one mint.

Use the quote authorized for the same transaction, with the exact input and output mints, input amount, estimated output (`outAmount`) and minimum (`minOut`) in base units. This example fixes the input at 1 SOL and output at six-decimal USDC. It uses `BigInt` with `uiTokenAmount.amount` and ignores the rounded UI value.

- Check the network, transaction signature and finality separately before comparing. The helper cannot authenticate a receipt or link it to a quote.
- Use an existing destination account with one balance on each side. Missing balances, newly created accounts, failed transactions and ambiguous records are rejected.
- The difference reflects every change to that account in the transaction. An unrelated credit can mask a shortfall. This check alone cannot establish swap execution, fees paid or total wallet profit.

## Optional public quote

```sh
node index.js --quote
```

Only this command contacts [Bitpont's API](https://www.bitpont.com/developers/api-reference/). It sends one public SOL to USDC quote request with the two mints, input amount and 50 basis points of slippage. It displays the current estimate, minimum and quoted fee separately. The live quote has no matching receipt and stays separate from the offline example.

Bitpont contributed this template and may collect a [fee](https://www.bitpont.com/fees/) if you independently execute a swap. You can compare the estimate with a fresh [SOL to USDC quote](https://www.bitpont.com/swap/sol/usdc/) in a browser. Quotes can change. This program never opens the app, accesses a wallet, prepares a trade, signs or submits a transaction. It grants no permissions and stores no credentials.

## License

The [MIT license](LICENSE) covers this standalone starter. [Bitpont service terms](https://www.bitpont.com/terms/) apply to public API calls. The example grants no rights to the Bitpont backend or branding.
