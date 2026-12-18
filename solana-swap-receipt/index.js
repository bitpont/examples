import { destination, owner, quote, result } from './example.js'
import { fetchQuote } from './quote.js'
import { compareReceipt, format, readQuote } from './swap.js'

function showQuote({ estimate, minimum }) {
  console.log('Estimated output  ', format(estimate), 'USDC')
  console.log('Minimum output    ', format(minimum), 'USDC')
}

const args = process.argv.slice(2)
try {
  if (args.length === 0) {
    console.log('Offline example · 1 SOL to USDC')
    showQuote(readQuote(quote))
    const { change, difference, meetsMinimum } = compareReceipt(quote, result, destination, owner)
    console.log('Account change    ', format(change), 'USDC')
    console.log('Change vs estimate', format(difference), 'USDC')
    console.log('Met minimum       ', meetsMinimum ? 'yes' : 'no')
  } else if (args.length === 1 && args[0] === '--quote') {
    const live = await fetchQuote()
    console.log('Bitpont estimate · 1 SOL to USDC · 50 bps slippage')
    showQuote(live)
    console.log('Quoted fee        ', live.feeText, '(' + live.source + ')')
    console.log('Fee collection    ', live.feeReady ? 'ready' : 'not ready')
    console.log('Quote only. No transaction submitted or fee paid.')
    console.log('Review a fresh quote and fees manually at https://www.bitpont.com/swap/sol/usdc/')
  } else {
    throw new Error('Usage: node index.js [--quote]')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
