import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError } from '../src/api.js'
import { PriceBandBot } from '../src/bot.js'

const config = {
  item: 'emerald', bank: 'tradebot', dryRun: false, buyBelow: 0.52, sellAbove: 0.6,
  feeRate: 0.04, maxPosition: 64, orderSize: 64, orderTtlHours: 24,
}

/** A store that keeps orders by clientOrderId, like the real one. `answers` scripts each reply. */
function fakeStore(answers = []) {
  const orders = new Map()
  return {
    orders,
    sent: [],
    findListing: async () => ({ id: 7, variantId: 3, listingName: 'emerald' }),
    getBank: async () => ({ id: 1, itemsTotal: 0, itemsAvailable: 0, diamondsAvailable: 1000 }),
    getOpenOrders: async () =>
      [...orders.values()].map((o) => ({ id: 1, side: 'buy', limitPrice: o.price, remainingAmount: o.amount })),
    async placeOrder(_bankId, order) {
      this.sent.push(order)
      const answer = answers.shift() ?? 'ok'
      if (answer === 'ok' || answer === 'lost answer') orders.set(order.clientOrderId, order)
      if (answer === 'ok') return { success: true, limitOrderId: 1 }
      if (answer === 'internal error') return { success: false, error: 'Internal error', errorCode: 'internal_error' }
      if (answer === 'lost answer') throw new Error('timeout')
      throw answer
    },
  }
}

const botFor = async (store, overrides = {}) => {
  const bot = new PriceBandBot({ ...config, ...overrides }, store, () => {})
  await bot.start()
  return bot
}

test('an order whose answer got lost is sent again with the same id, not placed twice', async () => {
  const store = fakeStore(['lost answer'])
  const bot = await botFor(store)
  await bot.tick()
  await bot.tick()
  await bot.tick()
  assert.equal(store.sent.length, 2)
  assert.equal(store.sent[0].clientOrderId, store.sent[1].clientOrderId)
  assert.equal(store.orders.size, 1)
})

test('a refused key stops the bot instead of being retried', async () => {
  const bot = await botFor(fakeStore([new ApiError('Invalid API key', { status: 401 })]))
  await assert.rejects(bot.tick(), /Invalid API key/)
  assert.equal(bot.unconfirmed.length, 0)
})

test('a rate limit keeps the order for later and passes on how long to wait', async () => {
  const store = fakeStore([new ApiError('Too many requests', { status: 429, retryAfter: 40 })])
  const bot = await botFor(store)
  await assert.rejects(bot.tick(), (error) => error.retryAfter === 40)
  await bot.tick()
  assert.equal(store.sent[0].clientOrderId, store.sent[1].clientOrderId)
})

test('a buy that fills while the bot is looking does not lead to a second one', async () => {
  const store = fakeStore()
  const bot = await botFor(store)
  await bot.tick()

  // The order fills right after the first of the two reads.
  let filled = false
  const { getBank, getOpenOrders } = store
  store.getBank = async () => {
    const bank = filled ? { ...(await getBank()), itemsTotal: 64 } : await getBank()
    filled = true
    return bank
  }
  store.getOpenOrders = async () => {
    const orders = filled ? [] : await getOpenOrders()
    filled = true
    return orders
  }
  await bot.tick()
  assert.equal(store.sent.length, 1)
})

test('an unclear error inside the answer is retried with the same id', async () => {
  const store = fakeStore(['internal error'])
  const bot = await botFor(store)
  await bot.tick()
  await bot.tick()
  assert.equal(store.sent.length, 2)
  assert.equal(store.sent[0].clientOrderId, store.sent[1].clientOrderId)
})

test('a dry run sends nothing', async () => {
  const store = fakeStore()
  const bot = await botFor(store, { dryRun: true })
  await bot.tick()
  assert.equal(store.sent.length, 0)
})
