import { SOL, USDC, format, readQuote, units } from './swap.js'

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
  const { data, state, error } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (error || state !== 'available' || data?.submitted !== false || data.slippageBps !== 50) {
    throw new Error('Expected an available, unsubmitted quote at 50 bps slippage')
  }

  const { estimate, minimum } = readQuote(data)
  // Compare in base units, allowing a one-unit rounding down of the minimum.
  if (minimum < (estimate * 9950n) / 10000n) throw new Error('Minimum below the requested tolerance')
  const fee = data.fee
  const inputFee = fee?.side === 'input'
  if (
    (!inputFee && fee?.side !== 'output') ||
    fee.mint !== (inputFee ? SOL : USDC) ||
    !['provider', `${fee.side}-estimate`].includes(fee.amountSource) ||
    typeof data.feeReady !== 'boolean'
  ) {
    throw new Error('Invalid fee details')
  }
  const amount = units(fee.amount)
  const feeText = inputFee ? format(amount, 9) + ' SOL' : format(amount) + ' USDC'
  return { estimate, minimum, feeText, source: fee.amountSource, feeReady: data.feeReady }
}
