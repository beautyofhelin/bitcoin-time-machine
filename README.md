# Bitcoin Time Machine

Pick your birthday — or any date since Satoshi mined the Genesis Block on **January 3, 2009** — and inspect the real Bitcoin block mined on that day.

## What It Does
- **Real Block Lookup by Any Date:** Queries the public [mempool.space](https://mempool.space) API to find the exact Bitcoin block mined on your chosen date, along with its real hash, mining pool, reward, fees, size, and weight.
- **Decoded Coinbase Inscriptions:** Extracts readable ASCII text embedded inside the block's coinbase `scriptSig` (such as Satoshi's famous *Times* headline in Block #0 or mining pool signatures).
- **Interactive Block Anatomy:** Visualizes the block's real on-chain transactions as a proportional interactive treemap (toggle between BTC value and virtual size, colored by real `sat/vB` fee rate). Click any tile to inspect its real transaction ID and open it on mempool.space.
- **Honest Historical Value Calculator:** Compares the historical USD price on that day against the live BTC price today (`$10`, `$100`, `$1,000`, or `1 BTC`). For dates before public exchange price history begins (July 18, 2010), it clearly states **No market price yet (pre-exchange era)** instead of inventing numbers.
- **1-Click X Share Card (1200×675 PNG):** Generates a crisp, high-resolution card of your chosen date's block, price comparison, and miniature transaction mosaic — ready to download and share on X.

## Run Locally
Zero build step and zero external CDN dependencies. Serve the folder with any static server:

```bash
npx serve .
# or
python3 -m http.server 4173
```

## Tests
```bash
npm test
```

## Data Source
All block headers, transactions, coinbase scripts, and prices are fetched live from the public `mempool.space` REST API.
