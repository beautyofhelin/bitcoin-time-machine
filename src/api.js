import {
  GENESIS_TIMESTAMP,
  clampTimestamp,
  decodeCoinbaseHex,
  getEpochForHeight,
  normalizeTransaction,
  resolveHistoricalPrice,
} from "./core.js";

const BASE = "https://mempool.space/api";

// Verified real Genesis Block #0 snapshot used ONLY if live mempool.space is unreachable
const OFFLINE_GENESIS_FALLBACK = {
  block: {
    id: "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
    height: 0,
    version: 1,
    timestamp: 1231006505,
    bits: 486604799,
    nonce: 2083236893,
    difficulty: 1,
    merkle_root: "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
    tx_count: 1,
    size: 285,
    weight: 1140,
    extras: {
      totalFees: 0,
      medianFee: 0,
      reward: 5000000000,
      pool: { id: 0, name: "Unknown", slug: "unknown" },
      avgFee: 0,
      avgFeeRate: 0,
      coinbaseRaw:
        "04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73",
    },
  },
  txs: [
    {
      txid: "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
      version: 1,
      locktime: 0,
      vin: [
        {
          is_coinbase: true,
          scriptsig:
            "04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73",
        },
      ],
      vout: [{ value: 5000000000 }],
      size: 204,
      weight: 816,
      fee: 0,
    },
  ],
};

const cache = new Map();
let cachedLivePrice = null;

async function fetchJson(url, timeoutMs = 15000, retries = 1) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from mempool.space`);
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

export async function fetchLivePrice() {
  if (cachedLivePrice && Date.now() - cachedLivePrice.fetchedAt < 60_000) {
    return cachedLivePrice;
  }
  const data = await fetchJson(`${BASE}/v1/prices`, 12000, 1);
  const usd = Number(data?.USD);
  if (!Number.isFinite(usd) || usd <= 0) {
    throw new Error("Invalid live price payload");
  }
  cachedLivePrice = {
    usd,
    eur: Number(data?.EUR) || null,
    time: Number(data?.time) || Math.floor(Date.now() / 1000),
    fetchedAt: Date.now(),
  };
  return cachedLivePrice;
}

export async function fetchBlockSnapshotByTimestamp(rawTsSec) {
  const ts = clampTimestamp(rawTsSec);
  const cacheKey = `ts:${Math.floor(ts / 600)}`;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  try {
    // Step 1: Resolve block hash + height for timestamp
    const lookup = await fetchJson(`${BASE}/v1/mining/blocks/timestamp/${ts}`, 15000, 1);
    const hash = lookup?.hash;
    if (!hash) {
      throw new Error("Block lookup returned no hash");
    }

    // Step 2: Fetch full block details, first 25 real txs, and historical price in parallel
    const [blockDetail, rawTxs, histRaw, livePrice] = await Promise.all([
      fetchJson(`${BASE}/v1/block/${hash}`, 15000, 1),
      fetchJson(`${BASE}/block/${hash}/txs/0`, 18000, 1),
      fetchJson(`${BASE}/v1/historical-price?currency=USD&timestamp=${ts}`, 15000, 1).catch(() => null),
      fetchLivePrice().catch(() => cachedLivePrice),
    ]);

    const txs = (Array.isArray(rawTxs) ? rawTxs : []).map((tx, idx) => normalizeTransaction(tx, idx));
    const coinbaseHex = blockDetail?.extras?.coinbaseRaw || txs[0]?.coinbaseScriptHex || "";
    const coinbaseText = decodeCoinbaseHex(coinbaseHex);
    const blockTs = Number(blockDetail?.timestamp) || ts;
    const priceInfo = resolveHistoricalPrice(blockTs, histRaw);
    const epochInfo = getEpochForHeight(blockDetail?.height);

    const snapshot = {
      offlineFallback: false,
      requestedTimestamp: ts,
      block: blockDetail,
      txs,
      coinbaseText,
      priceInfo,
      livePriceUsd: livePrice?.usd || null,
      epochInfo,
    };

    cache.set(cacheKey, snapshot);
    return snapshot;
  } catch (err) {
    // Graceful offline fallback ONLY for Genesis block
    if (ts <= GENESIS_TIMESTAMP + 86400) {
      const txs = OFFLINE_GENESIS_FALLBACK.txs.map((tx, idx) => normalizeTransaction(tx, idx));
      return {
        offlineFallback: true,
        offlineNotice: "Live mempool.space API was unreachable — showing cached Genesis Block #0 snapshot.",
        requestedTimestamp: GENESIS_TIMESTAMP,
        block: OFFLINE_GENESIS_FALLBACK.block,
        txs,
        coinbaseText: decodeCoinbaseHex(OFFLINE_GENESIS_FALLBACK.block.extras.coinbaseRaw),
        priceInfo: resolveHistoricalPrice(GENESIS_TIMESTAMP, null),
        livePriceUsd: cachedLivePrice?.usd || null,
        epochInfo: getEpochForHeight(0),
      };
    }
    throw err;
  }
}
