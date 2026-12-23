import { randomUUID } from 'node:crypto'
import { ApiError } from './api.js'
import { decide } from './strategy.js'

/** With these errors the order may still have been placed. */
const UNCLEAR = ['internal_error', 'system_busy']

export class PriceBandBot {
  constructor(config, api, log = console.log) {
    this.config = config
    this.api = api
    this.log = log
    /**
     * Orders we sent without getting a clear answer. They are sent again with the same
     * clientOrderId, which makes the store return the first order instead of placing two.
     */
    this.unconfirmed = []
  }

  async start() {
    this.listing = await this.api.findListing(this.config.item)
    this.bankId = (await this.api.getBank(this.config.bank, this.listing.variantId)).id
    this.log(`Trading ${this.listing.listingName} (listing ${this.listing.id})${this.config.dryRun ? ' as a DRY RUN' : ''}`)
  }

  async readState() {
    // Orders first, then the bank. The other way around, a buy that fills in between would
    // show up in neither, and the bot would buy again and pass MAX_POSITION.
    const orders = await this.api.getOpenOrders(this.listing.id, this.bankId)
    const bank = await this.api.getBank(this.config.bank, this.listing.variantId)
    return { ...bank, orders }
  }

  /** One round: settle what is unclear, look at the bank, act. */
  async tick() {
    if (this.unconfirmed.length) {
      for (const entry of [...this.unconfirmed]) await this.send(entry)
      // Decide nothing new in this round: an order may still be unclear, or too new to be read back.
      return
    }

    const state = await this.readState()
    const { cancel, place } = decide(this.config, state)

    if (!cancel.length && !place.length) {
      this.log(`Holding ${state.itemsTotal} items, ${state.diamondsAvailable} free diamonds, ${state.orders.length} open order(s), nothing to do`)
      return
    }
    for (const order of cancel) await this.cancel(order)
    for (const wanted of place) {
      if (this.config.dryRun) {
        this.log(`Would ${wanted.side} ${wanted.amount} at ${wanted.price}`)
        continue
      }
      const entry = {
        bankId: state.id,
        order: {
          type: wanted.side === 'buy' ? 'limit_buy' : 'limit_sell',
          listingId: this.listing.id,
          amount: wanted.amount,
          price: wanted.price,
          // Take a good offer that is already there. The price leaves room for the fee.
          cancelIfTaker: false,
          expiresAt: new Date(Date.now() + this.config.orderTtlHours * 3_600_000).toISOString(),
          clientOrderId: randomUUID(),
        },
      }
      this.unconfirmed.push(entry)
      await this.send(entry)
    }
  }

  async send(entry) {
    const { order } = entry
    const label = `${order.type} ${order.amount} at ${order.price}`
    let result
    try {
      result = await this.api.placeOrder(entry.bankId, order)
    } catch (error) {
      // A 4xx means the store refused the request. 429 is different: it was never looked at.
      const refused = error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429
      if (refused) {
        this.settle(entry)
        throw error
      }
      this.log(`No clear answer for ${label}: ${error.message}. Trying again next round.`)
      if (error.retryAfter) throw error
      return
    }

    if (UNCLEAR.includes(result.errorCode)) {
      this.log(`No clear answer for ${label}: ${result.error}. Trying again next round.`)
      return
    }
    this.settle(entry)
    if (result.success) {
      const filled = result.filledAmount ?? 0
      this.log(`Placed ${label} (order ${result.limitOrderId}, ${filled} filled right away)`)
    } else {
      this.log(`Refused ${label}: ${result.error}`)
    }
  }

  settle(entry) {
    this.unconfirmed = this.unconfirmed.filter((other) => other !== entry)
  }

  async cancel(order) {
    const label = `${order.side} order ${order.id} (${order.remainingAmount} at ${order.limitPrice})`
    if (this.config.dryRun) return void this.log(`Would cancel ${label}`)
    try {
      await this.api.cancelOrder(order.id)
      this.log(`Cancelled ${label}`)
    } catch (error) {
      // 404 and 409: it was filled, expired or is in a trade right now. The next round sees it.
      if (!(error instanceof ApiError) || ![404, 409].includes(error.status)) throw error
      this.log(`Could not cancel ${label}: ${error.message}`)
    }
  }

  async cancelAll() {
    const { orders } = await this.readState()
    for (const order of orders) await this.cancel(order)
    if (!orders.length) this.log('No open orders')
  }
}
