import assert from 'node:assert/strict'
import test from 'node:test'
import { destination, owner, quote, result } from './example.js'
import { fetchQuote } from './quote.js'
import { SOL, USDC, compareReceipt, format, readQuote, units } from './swap.js'

const check = (receipt) => compareReceipt(quote, receipt, destination, owner)

test('matches the destination by index despite reordering and another account for the same owner', () => {
  assert.deepEqual(check(result), { change: 99750000n, difference: -250000n, meetsMinimum: true })
  assert.equal(format(check(result).difference), '-0.250000')
})

test('accepts the exact minimum and flags one base unit below it, even above the safe integer range', () => {
  const tx = structuredClone(result)
  const before = 9007199254740993n
  tx.meta.preTokenBalances[1].uiTokenAmount.amount = String(before)
  const after = tx.meta.postTokenBalances[0].uiTokenAmount
  after.amount = String(before + 99500000n)
  assert.equal(check(tx).meetsMinimum, true)
  after.amount = String(BigInt(after.amount) - 1n)
  assert.equal(check(tx).meetsMinimum, false)
})

test('keeps negative changes signed', () => {
  const tx = structuredClone(result)
  tx.meta.postTokenBalances[0].uiTokenAmount.amount = '2499999'
  assert.deepEqual(check(tx), { change: -1n, difference: -100000001n, meetsMinimum: false })
})

test('rejects failed transactions and missing evidence instead of assuming zero', () => {
  assert.throws(() => check(null))
  for (const meta of [{ err: {} }, { err: undefined }, { preTokenBalances: [] }, { postTokenBalances: null }]) {
    assert.throws(() => check({ ...result, meta: { ...result.meta, ...meta } }))
  }
})

test('rejects missing and ambiguous account keys or balances', () => {
  const tx = structuredClone(result)
  tx.meta.preTokenBalances.push(tx.meta.preTokenBalances[1])
  assert.throws(() => check(tx), /ambiguous destination balance/)
  const another = structuredClone(result)
  another.transaction.message.accountKeys.push({ pubkey: destination })
  assert.throws(() => check(another), /ambiguous destination account/)
  assert.throws(() => compareReceipt(quote, result, 'absent', owner))
})

test('rejects owner, mint, program and decimal mismatches', () => {
  for (const field of [
    { owner: 'other' },
    { mint: SOL },
    { programId: 'other' },
    { uiTokenAmount: { amount: '1', decimals: 9 } },
  ]) {
    const tx = structuredClone(result)
    Object.assign(tx.meta.postTokenBalances[0], field)
    assert.throws(() => check(tx), /identity or decimals/)
  }
})

test('requires canonical unsigned amounts, the expected pair and a plausible minimum', () => {
  for (const value of [1, '-1', '00', '0.1', '1e6', '18446744073709551616']) assert.throws(() => units(value))
  for (const field of [
    { inputMint: USDC },
    { outputMint: SOL },
    { amount: '1' },
    { minOut: '0' },
    { minOut: '100000001' },
  ]) {
    assert.throws(() => readQuote({ ...quote, ...field }))
  }
})

const SOL_ACCOUNT = 'B3HiHN6tDz2frTVYCn29fcS8n1qV1jmR3Q27PPhvqrzh'
const sample = {
  ...quote,
  submitted: false,
  slippageBps: 50,
  feeReady: true,
  fee: {
    amountSource: 'provider', amount: '401606', side: 'output', mint: USDC,
    feeBps: 40, bps: 40, recipient: 'Dy1rNjNSqYNtdCj2YqKFLp4uytBXEUW712PGatynn74H',
    account: '3jxYbKdyyVvnucTBMnUEXGiK6BCJvFHuDUcJx9qUCptA', collectionAccountState: 'ready',
  },
}

test('the optional request sends only quote parameters and displays the fee in the right units', async () => {
  const response = await fetchQuote(async (url, options) => {
    assert.equal(url, 'https://www.bitpont.com/api/v1/agent/swap/solana/quote')
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    assert.deepEqual(JSON.parse(options.body), {
      inputMint: SOL,
      outputMint: USDC,
      amount: '1000000000',
      slippageBps: 50,
    })
    return Response.json({ requestId: 'test', state: 'available', data: sample })
  })
  assert.equal(response.feeText, '0.401606 USDC')
  const data = { ...sample, fee: { ...sample.fee, amount: '4000000', mint: SOL, side: 'input', account: SOL_ACCOUNT } }
  const inputFee = await fetchQuote(async () => Response.json({ requestId: 'test', state: 'available', data }))
  assert.equal(inputFee.feeText, '0.004000000 SOL')
})

test('stale, submitted, mismatched and malformed quotes fail closed', async () => {
  for (const field of [
    { submitted: true },
    { amount: '1' },
    { slippageBps: 25 },
    { minOut: '99499999' },
    { fee: { ...sample.fee, amountSource: 'input-estimate' } },
    { fee: { ...sample.fee, mint: SOL } },
  ]) {
    await assert.rejects(fetchQuote(async () => Response.json({ requestId: 'test', state: 'available', data: { ...sample, ...field } })))
  }
  await assert.rejects(fetchQuote(async () => Response.json({ requestId: 'test', state: 'stale', data: sample })))
  await assert.rejects(
    fetchQuote(async () => Response.json({ requestId: 'test', state: 'available', data: sample }, { status: 206 })),
    /HTTP 206/,
  )
  await assert.rejects(
    fetchQuote(async () => Response.json({}, { status: 429 })),
    /429/,
  )
  await assert.rejects(
    fetchQuote(async () => Response.json('x'.repeat(65537))),
    /too large/,
  )
})

test('rejects explicit stale freshness even with an available state', async () => {
  await assert.rejects(fetchQuote(async () => Response.json({
    requestId: 'test', state: 'available', freshness: 'stale', data: sample,
  })), /available/)
})

test('rejects inconsistent fee terms and unsubstantiated collection readiness', async () => {
  for (const patch of [
    { feeBps: 0 }, { bps: 39 }, { feeBps: undefined }, { bps: undefined },
    { recipient: 'B'.repeat(44) }, { amount: '0' }, { account: null },
    { account: 'invalid' }, { account: 'B'.repeat(44) }, { amount: '400000' }, { account: undefined }, { collectionAccountState: 'missing' },
    { collectionAccountState: 'invalid' }, { collectionAccountState: 'unavailable' },
    { collectionAccountState: undefined },
  ]) {
    const data = { ...sample, fee: { ...sample.fee, ...patch } }
    await assert.rejects(fetchQuote(async () => Response.json({ requestId: 'test', state: 'available', data })), /fee/)
  }
})

test('an unavailable collection account remains explicitly not ready', async () => {
  const fee = { ...sample.fee, account: null, collectionAccountState: 'unavailable' }
  const data = { ...sample, fee, feeReady: false }
  const result = await fetchQuote(async () => Response.json({ requestId: 'test', state: 'available', freshness: 'unknown', data }))
  assert.equal(result.feeReady, false)
  assert.equal(result.feeText, '0.401606 USDC')
})

const checkResponse = (data, fields = {}) => fetchQuote(async () => Response.json({
  requestId: 'test', state: 'available', data, ...fields,
}))

test('a ready SOL fee cannot use a different collection account', async () => {
  for (const account of [sample.fee.account, 'A'.repeat(44)]) {
    const fee = { ...sample.fee, side: 'input', mint: SOL, amount: '4000000', account }
    await assert.rejects(checkResponse({ ...sample, fee }), /fee/)
  }
})

test('allows one base unit of rounding only on the net output fee', async () => {
  for (const amount of ['401605', '401607']) {
    await checkResponse({ ...sample, fee: { ...sample.fee, amount } })
  }
  for (const amount of ['401604', '401608']) {
    await assert.rejects(checkResponse({ ...sample, fee: { ...sample.fee, amount } }), /fee amount/)
  }
  const fee = { ...sample.fee, side: 'input', mint: SOL, account: SOL_ACCOUNT, amount: '3999999' }
  await assert.rejects(checkResponse({ ...sample, fee }), /fee amount/)
  await assert.rejects(checkResponse({ ...sample, feeReady: false }), /collection/)
})

test('requires a request ID and a complete matching quote request', async () => {
  for (const requestId of [undefined, '  ', 1]) await assert.rejects(checkResponse(sample, { requestId }))
  for (const key of ['amount', 'inputMint', 'outputMint', 'slippageBps', 'submitted', 'feeReady']) {
    await assert.rejects(checkResponse({ ...sample, [key]: undefined }))
  }
})

test('rejects adverse markers, errors and expired timestamps on the envelope or quote', async t => {
  const now = 1800000000000
  t.mock.method(Date, 'now', () => now)
  await checkResponse(sample, { servedAt: now - 19999, expiresAt: now + 1 })
  for (const flag of [
    { error: {} }, { error: '' }, { available: false }, { state: 'partial' }, { status: 'pending' },
    { freshness: 'expired' }, { partial: true }, { isPartial: true }, { degraded: true },
    { stale: true }, { expired: true }, { executable: true }, { submitted: true },
    { servedAt: now - 20000 }, { servedAt: now + 30001 }, { expiresAt: now },
    { servedAt: now + 100, expiresAt: now + 90 }, { expiresAt: 'unknown' },
  ]) {
    await assert.rejects(checkResponse(sample, flag))
    await assert.rejects(checkResponse({ ...sample, ...flag }))
  }
})
