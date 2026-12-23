import { setTimeout as sleep } from 'node:timers/promises'
import { ApiError, BulbaApi } from './api.js'
import { PriceBandBot } from './bot.js'
import { loadConfig } from './config.js'

const SETTLE_SECONDS = 30

const log = (message) => console.log(`${new Date().toISOString()} ${message}`)

/** Errors that stay wrong until a person fixes something. */
const isFatal = (error) => error instanceof ApiError && [400, 401, 403].includes(error.status)

async function main() {
  const config = loadConfig(process.env)
  const bot = new PriceBandBot(config, new BulbaApi(config), log)
  await bot.start()

  if (process.argv[2] === 'cancel-all') return bot.cancelAll()

  const stop = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort())

  // After a crash, the last order may still be on its way. Let it land, so the first look sees it.
  if (!config.dryRun) {
    log(`Starting in ${SETTLE_SECONDS}s`)
    await sleep(SETTLE_SECONDS * 1000, undefined, { signal: stop.signal }).catch(() => {})
  }

  while (!stop.signal.aborted) {
    let wait = config.pollSeconds
    try {
      await bot.tick()
    } catch (error) {
      if (isFatal(error)) throw error
      wait = Math.max(wait, error.retryAfter ?? 0)
      log(`This round failed: ${error.message}. Next try in ${wait}s.`)
    }
    await sleep(wait * 1000, undefined, { signal: stop.signal }).catch(() => {})
  }
  log('Stopped. Open orders stay until they fill or expire. "npm run cancel-all" removes them.')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
