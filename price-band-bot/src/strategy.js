import { buyLimit, sellLimit } from './prices.js'

/**
 * Decide what to do from a fresh look at the bank. No network calls and no memory, so it is
 * easy to test, and a restarted bot simply carries on.
 *
 * @param config   the settings from config.js
 * @param state    { itemsTotal, itemsAvailable, diamondsAvailable, orders }
 *                 `orders` are the open orders for this item in the bot's bank
 * @returns        { cancel: Order[], place: { side, price, amount }[] }
 */
export function decide(config, state) {
  const prices = {
    buy: buyLimit(config.buyBelow, config.feeRate),
    sell: sellLimit(config.sellAbove, config.feeRate),
  }

  // Orders at another price are left over from older settings.
  const cancel = state.orders.filter((order) => order.limitPrice !== prices[order.side])
  // Cancelling frees diamonds and items. Place new orders next round, with the new balances.
  if (cancel.length) return { cancel, place: [] }

  const place = []
  const openBuys = state.orders.filter((order) => order.side === 'buy')
  const openSells = state.orders.filter((order) => order.side === 'sell')

  if (openBuys.length === 0) {
    const room = config.maxPosition - state.itemsTotal
    const affordable = state.diamondsAvailable / (prices.buy * (1 + config.feeRate))
    const amount = Math.floor(Math.min(config.orderSize, room, affordable))
    if (amount >= 1) place.push({ side: 'buy', price: prices.buy, amount })
  }

  // With a sell order already open, wait for a full batch instead of adding many tiny orders.
  const forSale = Math.floor(state.itemsAvailable)
  if (forSale >= (openSells.length === 0 ? 1 : config.orderSize)) {
    place.push({ side: 'sell', price: prices.sell, amount: forSale })
  }

  return { cancel, place }
}
