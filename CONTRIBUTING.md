# Contribute to examples

From a clean checkout with Node.js 24.2 or newer, run the offline suite.

```sh
node --test
```

## A first contribution

Use the [GMX comparison](compare.mjs) as a pattern when contributing a market example. Keep raw amounts as strings and include a synthetic case for missing rows.

Check existing issues before starting. Include the expected behavior, a minimal test and the command you used to verify it. Use fabricated identifiers and amounts. Keep live requests opt-in. Avoid committing private logs, credentials or account data. See [security reporting](SECURITY.md) for private issues.

## Release process

Review changes on the first Monday of each month. Skip a release when there are no user-facing changes. Ship urgent fixes as needed.

1. Update `VERSION` and [the changelog](CHANGELOG.md). Describe compatibility and any migration steps.
2. Run the tests and the documented example. Check the exact revision on the default branch.
3. Merge the reviewed version change into main. In the Bitpont repository, a change to `VERSION` in the latest commit triggers a tagged GitHub release after the tests pass. Verify the release links and archive contents.

Contributions are distributed under the [integration license](LICENSE).
