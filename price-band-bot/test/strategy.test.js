import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from '../src/config.js'
import { buyLimit, sellLimit } from '../src/prices.js'
import { decide } from '../src/strategy.js'

const config = { buyBelow: 0.52, sellAbove: 0.6, feeRate: 0.04, maxPosition: 128, orderSize: 64 }
const empty = { itemsTotal: 0, itemsAvailable: 0, diamondsAvailable: 1000, orders: [] }
const BUY = 0.5
const SELL = 0.625

test('limits keep the promised price after the fee, with at most 3 significant figures', () => {
  for (let i = 1; i <= 5000; i++) {
    const target = i * 0.00737
    const buy = buyLimit(target, 0.04)
    const sell = sellLimit(target, 0.04)
    assert.ok(buy * 1.04 <= target + 1e-9, `buy ${buy} for ${target}`)
    assert.ok(sell * 0.96 >= target - 1e-9, `sell ${sell} for ${target}`)
    assert.equal(Number(buy.toPrecision(3)), buy)
    assert.equal(Number(sell.toPrecision(3)), sell)
  }
})

test('a price that is already valid is not moved by float dust', () => {
  assert.equal(buyLimit(0.52, 0.04), 0.5)
  assert.equal(sellLimit(0.6, 0.04), 0.625)
})

test('buys one order at a time', () => {
  assert.deepEqual(decide(config, empty).place, [{ side: 'buy', price: BUY, amount: 64 }])
  const open = { side: 'buy', limitPrice: BUY, remainingAmount: 10 }
  assert.deepEqual(decide(config, { ...empty, orders: [open] }).place, [])
})

test('never holds more than MAX_POSITION, counting items already in sell orders', () => {
  const orders = [{ side: 'sell', limitPrice: SELL, remainingAmount: 120 }]
  assert.deepEqual(decide(config, { ...empty, itemsTotal: 120, orders }).place, [{ side: 'buy', price: BUY, amount: 8 }])
  assert.deepEqual(decide(config, { ...empty, itemsTotal: 128, orders }).place, [])
})

test('buys only what the diamonds cover, fee included', () => {
  assert.equal(decide(config, { ...empty, diamondsAvailable: 5.2 }).place[0].amount, 10)
  assert.deepEqual(decide(config, { ...empty, diamondsAvailable: 0.1 }).place, [])
})

test('sells what is free, but adds to an open sell order only by the batch', () => {
  const full = { ...empty, itemsTotal: 128 }
  assert.deepEqual(decide(config, { ...full, itemsAvailable: 7 }).place, [{ side: 'sell', price: SELL, amount: 7 }])
  const orders = [{ side: 'sell', limitPrice: SELL, remainingAmount: 50 }]
  assert.deepEqual(decide(config, { ...full, itemsAvailable: 7, orders }).place, [])
  assert.equal(decide(config, { ...full, itemsAvailable: 64, orders }).place[0].amount, 64)
})

test('cancels orders from older settings before placing new ones', () => {
  const old = { id: 1, side: 'buy', limitPrice: 0.4, remainingAmount: 64 }
  assert.deepEqual(decide(config, { ...empty, orders: [old] }), { cancel: [old], place: [] })
})

test('settings: dry run by default, and a losing band is refused', () => {
  const env = { BULBA_USERNAME: 'a', BULBA_BANK: 'b', ITEM: 'emerald', BUY_BELOW: '1', SELL_ABOVE: '2', MAX_POSITION: '1', ORDER_SIZE: '1' }
  assert.equal(loadConfig(env).dryRun, true)
  assert.throws(() => loadConfig({ ...env, SELL_ABOVE: '1' }), /SELL_ABOVE must be higher/)
  assert.throws(() => loadConfig({ ...env, DRY_RUN: 'false' }), /BULBA_API_KEY is needed/)
  assert.throws(() => loadConfig({ ...env, DRY_RUN: 'no' }), /DRY_RUN must be/)
})
