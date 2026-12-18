import { SOL, USDC, TOKEN_PROGRAM } from './swap.js'

// Synthetic fragments. Names stand in for public keys. No real wallet or transaction is involved.
export const quote = {
  inputMint: SOL,
  outputMint: USDC,
  amount: '1000000000',
  outAmount: '100000000',
  minOut: '99500000',
}

export const destination = 'recipient-usdc-account'
export const owner = 'recipient'

function usdcBalance(accountIndex, amount) {
  return { accountIndex, owner, mint: USDC, programId: TOKEN_PROGRAM, uiTokenAmount: { amount, decimals: 6 } }
}

export const result = {
  transaction: {
    message: { accountKeys: [{ pubkey: owner }, { pubkey: 'other-usdc-account' }, { pubkey: destination }] },
  },
  meta: {
    err: null,
    preTokenBalances: [usdcBalance(1, '7000000'), usdcBalance(2, '2500000')],
    postTokenBalances: [usdcBalance(2, '102250000'), usdcBalance(1, '7000000')],
  },
}
