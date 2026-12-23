# BulbaStore price band bot

A small example bot for the [BulbaStore](https://webstore.bulbastore.uk) API. It
buys one item below a price you set, and sells it above another.

It has no dependencies and starts in dry run mode, which only prints what it
would do.

## Try it

You need Node.js 20.6 or newer. A dry run needs no key.

```sh
git clone https://github.com/Vinciepincie/bulbastore-api-examples
cd bulbastore-api-examples/price-band-bot
cp .env.example .env    # set BULBA_USERNAME, BULBA_BANK, ITEM and your prices
npm start
```

`BULBA_BANK` must be a bank that exists. You can use any of yours for a dry run.

## Trade for real

1. **Make a bank for the bot**, in-game. The bot sells every `ITEM` it finds in
   its bank, so do not use a bank with items you want to keep.

   ```
   /msg BulbaStore createbank tradebot
   /msg BulbaStore usebank tradebot
   /msg BulbaStore deposit
   ```

   `usebank` also changes the bank your own commands use, so switch back after
   the deposit.
2. **Get a key.** Sign in on the website, open
   [My bots](https://webstore.bulbastore.uk/bots) and create a bot that may
   trade and may use only `tradebot`. The key is shown once.
3. **Edit `.env`.** Fill in `BULBA_API_KEY` and set `DRY_RUN=false`. Start with
   a small `ORDER_SIZE` and `MAX_POSITION`.
4. **Run `npm start`.**

Ctrl+C stops the bot, but its orders stay open until they fill or expire. To
remove them:

```sh
npm run cancel-all
```

This cancels every limit order of `ITEM` in the bot's bank.

## Settings

| Name | Meaning |
|------|---------|
| `BULBA_API_KEY` | Your key. Can stay empty in a dry run |
| `BULBA_USERNAME` | Your Minecraft name |
| `BULBA_BANK` | The bank only this bot uses |
| `ITEM` | Listing name, for example `emerald_block` |
| `BUY_BELOW` | The most you pay per item, fee included |
| `SELL_ABOVE` | The least you receive per item, fee included |
| `MAX_POSITION` | The most items to hold at once |
| `ORDER_SIZE` | The largest single buy order |
| `DRY_RUN` | `true` prints only, `false` trades |
| `ORDER_TTL_HOURS` | Orders expire after this many hours. Default 24 |
| `POLL_SECONDS` | Time between rounds. Default 30, at least 20 |
| `FEE_RATE` | Taker fee. Default 0.04 |
| `BULBA_API_BASE` | Only needed to use another server |

## How it works

Every round, the bot reads its bank and its open orders. Then it cancels its
orders at old prices, places a buy order if there is room for more items, and
puts any unsold items up for sale.

An order that matches right away pays a 4% fee. The bot leaves room for it, so
with `BUY_BELOW=0.50` and `SELL_ABOVE=0.60` it buys at 0.48 and sells at 0.625.

If an answer gets lost, the bot sends the same order again with the same
`clientOrderId`. The store then returns the first order instead of placing a
second one. Until that is clear, it places nothing new.

| File | What it does |
|------|--------------|
| `src/strategy.js` | Decides which orders to place or cancel. **Change this for your own strategy** |
| `src/prices.js` | Fees and price rounding |
| `src/bot.js` | One round: read, decide, act |
| `src/api.js` | The API calls |
| `src/config.js` | Reads and checks `.env` |

Run the tests with `npm test`.

## Before you use real diamonds

- Run one copy per bank. Two copies do not see each other's new orders in time
  and could together pass `MAX_POSITION`.
- The bot does not know what an item is worth. If the price drops below
  `BUY_BELOW` and stays there, you are left holding up to `MAX_POSITION` items.
- Anyone with the key can trade for you, so keep it private and never commit
  `.env`. Leaked it? Delete the bot on
  [My bots](https://webstore.bulbastore.uk/bots), or in-game with
  `/msg BulbaStore deletebot <botName>`.

API docs: [quick start](https://webstore.bulbastore.uk/docs/quickstart) and
[full reference](https://webstore.bulbastore.uk/docs/api).
