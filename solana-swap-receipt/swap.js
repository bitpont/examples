// The example targets one pair. Both the offline and optional HTTP paths use these units.
export const SOL = 'So11111111111111111111111111111111111111112'
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

// SPL balances are unsigned 64-bit integers. Never round-trip them through uiAmount or Number.
export function units(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,19})$/.test(value) || BigInt(value) > 2n ** 64n - 1n) {
    throw new Error('Expected an unsigned 64-bit amount string')
  }
  return BigInt(value)
}

export function format(amount, decimals = 6) {
  const digits = (amount < 0n ? -amount : amount).toString().padStart(decimals + 1, '0')
  return (amount < 0n ? '-' : '') + digits.slice(0, -decimals) + '.' + digits.slice(-decimals)
}

export function readQuote(quote) {
  if (quote?.inputMint !== SOL || quote.outputMint !== USDC || quote.amount !== '1000000000') {
    throw new Error('Expected 1 SOL to USDC')
  }
  const estimate = units(quote.outAmount)
  const minimum = units(quote.minOut)
  if (minimum === 0n || minimum > estimate) throw new Error('Invalid minimum output')
  return { estimate, minimum }
}

function balance(rows, index, owner) {
  // Match by accountIndex. Array order can change and another USDC account can have the same owner.
  const matches = Array.isArray(rows) ? rows.filter((row) => row?.accountIndex === index) : []
  if (matches.length !== 1) throw new Error('Missing or ambiguous destination balance')
  const [row] = matches
  if (
    row.owner !== owner ||
    row.mint !== USDC ||
    row.programId !== TOKEN_PROGRAM ||
    row.uiTokenAmount?.decimals !== 6
  ) {
    throw new Error('Unexpected token account identity or decimals')
  }
  return units(row.uiTokenAmount.amount)
}

// Supply the result of getTransaction with encoding: 'jsonParsed' and an independently known destination.
export function compareReceipt(quote, result, destination, owner) {
  const { estimate, minimum } = readQuote(quote)
  if (result?.meta?.err !== null) throw new Error('Missing or failed transaction')
  const keys = result.transaction?.message?.accountKeys
  if (
    !Array.isArray(keys) ||
    typeof destination !== 'string' ||
    !destination.trim() ||
    typeof owner !== 'string' ||
    !owner.trim()
  ) {
    throw new Error('Expected parsed account keys, destination and owner')
  }
  const matches = keys.flatMap((key, index) => (key?.pubkey === destination ? [index] : []))
  if (matches.length !== 1 || matches[0] > 255) throw new Error('Missing or ambiguous destination account')
  const before = balance(result.meta.preTokenBalances, matches[0], owner)
  const after = balance(result.meta.postTokenBalances, matches[0], owner)
  const change = after - before
  return { change, difference: change - estimate, meetsMinimum: change >= minimum }
}
