const TIMEOUT_MS = 20_000

export class ApiError extends Error {
  constructor(message, { status, code, retryAfter } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

export class BulbaApi {
  constructor({ apiBase, apiKey, username }, fetchFn = fetch) {
    this.apiBase = apiBase
    this.apiKey = apiKey
    this.username = username
    this.fetch = fetchFn
  }

  async request(method, path, body) {
    const headers = { accept: 'application/json' }
    if (body) headers['content-type'] = 'application/json'
    if (method !== 'GET') headers['x-api-key'] = this.apiKey

    const response = await this.fetch(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const json = await response.json().catch(() => null)
    if (!response.ok || !json) {
      throw new ApiError(json?.error?.message ?? `HTTP ${response.status}`, {
        status: response.status,
        code: json?.error?.code,
        retryAfter: Number(response.headers.get('retry-after')) || undefined,
      })
    }
    return json
  }

  /** The active listing with this name, e.g. "emerald_block" or "diamond_pickaxe:maxsilk". */
  async findListing(name) {
    const { data } = await this.request('GET', '/listings')
    const wanted = name.toLowerCase()
    const listing = data.find((row) => row.isActive && row.listingName?.toLowerCase() === wanted)
    if (!listing) throw new Error(`There is no active listing called "${name}"`)
    return listing
  }

  /** What the bot's bank holds: the item, the diamonds, and the bank's own id. */
  async getBank(bankName, variantId) {
    const { data } = await this.request('GET', `/players/${encodeURIComponent(this.username)}`)
    const bank = data.bankAccounts.find((row) => row.name.toLowerCase() === bankName.toLowerCase())
    if (!bank) throw new Error(`${this.username} has no bank called "${bankName}"`)
    const item = bank.balances.find((row) => row.variantId === variantId)
    const diamonds = bank.balances.find((row) => row.itemName === 'diamond' && !row.variantName)
    return {
      id: bank.id,
      itemsTotal: item?.total ?? 0,
      itemsAvailable: item?.available ?? 0,
      diamondsAvailable: diamonds?.available ?? 0,
    }
  }

  /** Every open order for one listing in one bank. */
  async getOpenOrders(listingId, bankId) {
    const orders = []
    let before
    do {
      const query = new URLSearchParams({ username: this.username, listingId, limit: 200 })
      if (before) query.set('before', before)
      const { data, meta } = await this.request('GET', `/orders?${query}`)
      orders.push(...data)
      before = meta?.nextBefore
    } while (before)
    return orders.filter((order) => order.bankAccount?.id === bankId)
  }

  /** Place one order. Returns its result, which can be a refusal: check `success`. */
  async placeOrder(bankId, order) {
    const { data } = await this.request('POST', '/orders', {
      username: this.username,
      bankAccountId: bankId,
      orders: [order],
    })
    return data.results[0]
  }

  async cancelOrder(id) {
    const { data } = await this.request('DELETE', `/orders/${id}`, { username: this.username })
    return data
  }
}
