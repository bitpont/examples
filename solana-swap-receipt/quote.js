import { SOL, USDC, format, readQuote, units } from './swap.js'

// The hosted solQuote schema fixes the rate and treasury authority for this pair.
// A quote cannot establish that the account actually received a fee.
const TREASURY = 'Dy1rNjNSqYNtdCj2YqKFLp4uytBXEUW712PGatynn74H'

const USDC_ACCOUNT = '3jxYbKdyyVvnucTBMnUEXGiK6BCJvFHuDUcJx9qUCptA'
const FEE_BPS = 40
const unavailable = ['degraded', 'partial', 'stale', 'expired', 'unavailable', 'error', 'pending']

function checkCurrent(item, now) {
  if (
    item.error != null || ('state' in item && item.state !== 'available') ||
    item.available === false || unavailable.includes(item.status) || unavailable.includes(item.freshness) ||
    ['stale', 'partial', 'isPartial', 'degraded', 'expired', 'submitted', 'executable'].some(key => item[key])
  ) throw new Error('Expected an available, unsubmitted quote')

  // Local policy for this live comparison. Allow for clock skew ahead of the client.
  const { servedAt, expiresAt } = item
  if (servedAt != null && (!Number.isSafeInteger(servedAt) || servedAt <= now - 20_000 || servedAt > now + 30_000)) {
    throw new Error('Invalid quote time')
  }
  if (expiresAt != null && (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.max(now, servedAt ?? 0))) {
    throw new Error('Expired quote')
  }
}

// One optional request for a public estimate. Never mix the result with the synthetic receipt.
export async function fetchQuote(request = fetch) {
  const response = await request('https://www.bitpont.com/api/v1/agent/swap/solana/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inputMint: SOL, outputMint: USDC, amount: '1000000000', slippageBps: 50 }),
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(10000),
  })
  if (
    response.status !== 200 ||
    !response.body ||
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')
  ) {
    await response.body?.cancel()
    throw new Error('Quote request failed (HTTP ' + response.status + ')')
  }

  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > 65536) throw new Error('Quote response too large')
    chunks.push(chunk)
  }
  const result = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (result?.state !== 'available' || typeof result.requestId !== 'string' || !result.requestId.trim()) {
    throw new Error('Expected an available quote with a request ID')
  }
  const { data } = result
  const now = Date.now()
  checkCurrent(result, now)
  if (data?.submitted !== false || data.slippageBps !== 50) {
    throw new Error('Expected an available, unsubmitted quote at 50 bps slippage')
  }

  checkCurrent(data, now)
  const { estimate, minimum } = readQuote(data)
  // Compare in base units, allowing a one-unit rounding down of the minimum.
  if (minimum < (estimate * 9950n) / 10000n) throw new Error('Minimum below the requested tolerance')
  const fee = data.fee
  const inputFee = fee?.side === 'input'
  if (
    (!inputFee && fee?.side !== 'output') ||
    fee.feeBps !== FEE_BPS || fee.bps !== FEE_BPS || fee.recipient !== TREASURY ||
    fee.mint !== (inputFee ? SOL : USDC) ||
    !['provider', `${fee.side}-estimate`].includes(fee.amountSource) ||
    !['ready', 'missing', 'invalid', 'unavailable'].includes(fee.collectionAccountState) ||
    (fee.account !== null && (typeof fee.account !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(fee.account))) ||
    (!inputFee && fee.account !== null && fee.account !== USDC_ACCOUNT) ||
    typeof data.feeReady !== 'boolean'
  ) {
    throw new Error('Invalid fee details')
  }
  const amount = units(fee.amount)
  const ready = fee.collectionAccountState === 'ready'
  if ((ready && !fee.account) || data.feeReady !== (ready && amount > 0n)) {
    throw new Error('Inconsistent fee collection status')
  }
  // outAmount is already net of the fee. Only output-side rounding can vary by one unit.
  const bps = BigInt(FEE_BPS)
  const expected = inputFee ? units(data.amount) * bps / 10000n : estimate * bps / (10000n - bps)
  const tolerance = inputFee ? 0n : 1n
  if (amount < expected - tolerance || amount > expected + tolerance) throw new Error('Invalid fee amount')
  const feeText = inputFee ? format(amount, 9) + ' SOL' : format(amount) + ' USDC'
  return { estimate, minimum, feeText, source: fee.amountSource, feeReady: data.feeReady }
}
