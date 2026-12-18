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

const sample = {
  ...quote,
  submitted: false,
  slippageBps: 50,
  feeReady: true,
  fee: { amountSource: 'provider', amount: '400000', side: 'output', mint: USDC },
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
    return Response.json({ state: 'available', data: sample })
  })
  assert.equal(response.feeText, '0.400000 USDC')
  const data = { ...sample, fee: { ...sample.fee, amount: '4000000', mint: SOL, side: 'input' } }
  const inputFee = await fetchQuote(async () => Response.json({ state: 'available', data }))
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
    await assert.rejects(fetchQuote(async () => Response.json({ state: 'available', data: { ...sample, ...field } })))
  }
  await assert.rejects(fetchQuote(async () => Response.json({ state: 'stale', data: sample })))
  await assert.rejects(
    fetchQuote(async () => Response.json({}, { status: 429 })),
    /429/,
  )
  await assert.rejects(
    fetchQuote(async () => Response.json('x'.repeat(65537))),
    /too large/,
  )
})
