const DEFAULT_BASE = 'https://webstore.bulbastore.uk/upstream/api/v1'

/** Read and check the settings. Throws one message listing every problem. */
export function loadConfig(env) {
  const problems = []

  const text = (name) => {
    const value = (env[name] ?? '').trim()
    if (!value) problems.push(`${name} is missing`)
    return value
  }
  const number = (name, { fallback, integer = false, min = 0 } = {}) => {
    const raw = (env[name] ?? '').trim()
    const value = raw === '' ? fallback : Number(raw)
    if (!Number.isFinite(value) || value <= 0 || value < min || (integer && !Number.isInteger(value))) {
      problems.push(`${name} must be a ${integer ? 'whole ' : ''}number ${min ? `of at least ${min}` : 'above 0'}`)
    }
    return value
  }

  const dryRunText = (env.DRY_RUN ?? 'true').trim().toLowerCase()
  if (!['true', 'false'].includes(dryRunText)) problems.push('DRY_RUN must be true or false')

  const config = {
    apiBase: (env.BULBA_API_BASE || DEFAULT_BASE).replace(/\/+$/, ''),
    apiKey: (env.BULBA_API_KEY ?? '').trim(),
    dryRun: dryRunText !== 'false',
    username: text('BULBA_USERNAME'),
    bank: text('BULBA_BANK'),
    item: text('ITEM'),
    buyBelow: number('BUY_BELOW'),
    sellAbove: number('SELL_ABOVE'),
    maxPosition: number('MAX_POSITION', { integer: true }),
    orderSize: number('ORDER_SIZE', { integer: true }),
    feeRate: number('FEE_RATE', { fallback: 0.04 }),
    orderTtlHours: number('ORDER_TTL_HOURS', { fallback: 24 }),
    // Reads can be up to 15 seconds old, so a faster loop could act twice on old data.
    pollSeconds: number('POLL_SECONDS', { fallback: 30, min: 20 }),
  }

  if (config.sellAbove <= config.buyBelow) problems.push('SELL_ABOVE must be higher than BUY_BELOW')
  if (config.feeRate >= 1) problems.push('FEE_RATE is a fraction, for example 0.04 for 4%')
  if (!config.dryRun && !config.apiKey) problems.push('BULBA_API_KEY is needed when DRY_RUN=false')
  if (config.item.toLowerCase() === 'diamond') problems.push('ITEM cannot be diamond, that is the currency')

  if (problems.length) throw new Error(`Check your .env:\n- ${problems.join('\n- ')}`)
  return config
}
