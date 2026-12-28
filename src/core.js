// Pure domain logic for Bitcoin Time Machine (zero DOM dependencies)

export const GENESIS_TIMESTAMP = 1231006505; // 2009-01-03T18:15:05Z
export const GENESIS_DATE_ISO = "2009-01-03";
export const PRICE_HISTORY_START_TS = 1279411200; // 2010-07-18T00:00:00Z
export const MAX_PRICE_DRIFT_SECONDS = 7 * 86400; // 7 days max gap for historical price validity
export const SATS_PER_BTC = 100_000_000;

export const HALVINGS = [
  { epoch: 1, height: 0, date: "2009-01-03", timestamp: 1231006505, subsidyBtc: 50, label: "Genesis" },
  { epoch: 2, height: 210000, date: "2012-11-28", timestamp: 1354116278, subsidyBtc: 25, label: "1st Halving" },
  { epoch: 3, height: 420000, date: "2016-07-09", timestamp: 1468082773, subsidyBtc: 12.5, label: "2nd Halving" },
  { epoch: 4, height: 630000, date: "2020-05-11", timestamp: 1589225023, subsidyBtc: 6.25, label: "3rd Halving" },
  { epoch: 5, height: 840000, date: "2024-04-20", timestamp: 1713571767, subsidyBtc: 3.125, label: "4th Halving" },
];

export const HISTORIC_PRESETS = [
  { id: "genesis", label: "Genesis Day", date: "2009-01-03", timestamp: 1231006505, note: "Satoshi mines Block #0 with the Times bailout headline." },
  { id: "pizza", label: "Pizza Day", date: "2010-05-22", timestamp: 1274551200, note: "10,000 BTC traded for two Papa John's pizzas." },
  { id: "halving1", label: "First Halving", date: "2012-11-28", timestamp: 1354116278, note: "Block subsidy drops from 50 BTC to 25 BTC." },
  { id: "mtgox", label: "Mt. Gox Collapse", date: "2014-02-24", timestamp: 1393243200, note: "Mt. Gox halts trading and goes dark." },
  { id: "peak2017", label: "2017 Peak", date: "2017-12-17", timestamp: 1513512000, note: "Retail bull run nears $20,000." },
  { id: "covid", label: "COVID Crash", date: "2020-03-12", timestamp: 1584014400, note: "Global liquidity shock cuts BTC nearly in half in a day." },
  { id: "ath2021", label: "2021 ATH", date: "2021-11-10", timestamp: 1636545600, note: "Cycle peak near $69,000." },
  { id: "halving4", label: "2024 Halving", date: "2024-04-20", timestamp: 1713571767, note: "Block #840,000 cuts subsidy to 3.125 BTC." },
  { id: "today", label: "Today", date: null, timestamp: null, note: "Latest confirmed block on the Bitcoin network." },
];

export const INVESTMENT_OPTIONS = [
  { id: "usd10", label: "$10", kind: "usd", amount: 10 },
  { id: "usd100", label: "$100", kind: "usd", amount: 100 },
  { id: "usd1000", label: "$1,000", kind: "usd", amount: 1000 },
  { id: "btc1", label: "1 BTC", kind: "btc", amount: 1 },
];

/**
 * Clamp any Unix timestamp (seconds) into [GENESIS_TIMESTAMP, nowSec].
 */
export function clampTimestamp(tsSec, nowSec = Math.floor(Date.now() / 1000)) {
  const safeNow = Math.max(GENESIS_TIMESTAMP, Math.floor(Number(nowSec) || GENESIS_TIMESTAMP));
  const raw = Math.floor(Number(tsSec));
  if (!Number.isFinite(raw)) return safeNow;
  if (raw < GENESIS_TIMESTAMP) return GENESIS_TIMESTAMP;
  if (raw > safeNow) return safeNow;
  return raw;
}

/**
 * Convert YYYY-MM-DD date string to a clamped UTC Unix timestamp (12:00 UTC, or Genesis exact second for 2009-01-03).
 */
export function dateStringToTimestamp(dateStr, nowSec = Math.floor(Date.now() / 1000)) {
  if (!dateStr || typeof dateStr !== "string") return clampTimestamp(nowSec, nowSec);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return clampTimestamp(nowSec, nowSec);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year === 2009 && month === 1 && day === 3) {
    return GENESIS_TIMESTAMP;
  }
  const ms = Date.UTC(year, month - 1, day, 12, 0, 0);
  if (!Number.isFinite(ms)) return clampTimestamp(nowSec, nowSec);
  return clampTimestamp(Math.floor(ms / 1000), nowSec);
}

/**
 * Format Unix timestamp (seconds) as YYYY-MM-DD in UTC.
 */
export function timestampToDateString(tsSec) {
  const d = new Date(clampTimestamp(tsSec, Math.max(tsSec, Math.floor(Date.now() / 1000))) * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * Determine the Bitcoin halving epoch and subsidy for a given block height.
 */
export function getEpochForHeight(height) {
  const h = Math.max(0, Math.floor(Number(height) || 0));
  const epochIndex = Math.floor(h / 210000);
  const subsidyBtc = 50 / Math.pow(2, epochIndex);
  return {
    epoch: epochIndex + 1,
    subsidyBtc,
    label: `Epoch ${epochIndex + 1} · ${subsidyBtc} BTC Subsidy`,
  };
}

/**
 * Decode readable ASCII/UTF-8 text from a hex coinbase scriptSig.
 * Returns cleaned readable runs or null if no meaningful text is present.
 */
export function decodeCoinbaseHex(hex) {
  if (!hex || typeof hex !== "string") return null;
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length < 4 || clean.length % 2 !== 0) return null;

  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }

  // Extract printable ASCII runs (length >= 3) while ignoring binary height/nonce prefixes
  const runs = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      current += String.fromCharCode(b);
    } else {
      if (current.trim().length >= 3) {
        runs.push(current.trim());
      }
      current = "";
    }
  }
  if (current.trim().length >= 3) {
    runs.push(current.trim());
  }

  if (runs.length === 0) return null;

  // Filter out binary nonce coincidences (short noisy runs with punctuation/tilde)
  const filtered = runs
    .map((r) => r.replace(/^[,.;:~\-]+|[,.;:~\-]+$/g, "").trim())
    .filter((r) => {
      if (r.length < 4) return false;
      const alnum = (r.match(/[A-Za-z0-9]/g) || []).length;
      if (alnum < 3) return false;
      // Reject short noisy chunks where >35% is random punctuation
      if (r.length <= 8 && alnum / r.length < 0.7) return false;
      return true;
    });
  if (filtered.length === 0) return null;

  // Strip leading single length-byte artifacts like "EThe Times..."
  const cleaned = filtered.map((run) => {
    if (/^[A-Za-z]The Times /.test(run)) {
      return run.slice(1);
    }
    return run;
  });

  const joined = cleaned.join(" · ").replace(/\s+/g, " ").trim();
  return joined.length >= 4 ? joined : null;
}

/**
 * Evaluate whether historical price data is genuinely available for a block timestamp.
 * Strictly honors the pre-exchange era (before 18 July 2010) and rejects 0/missing/stale prices.
 */
export function resolveHistoricalPrice(blockTimestampSec, apiResponse) {
  const ts = Math.floor(Number(blockTimestampSec) || 0);
  if (ts < PRICE_HISTORY_START_TS) {
    return {
      available: false,
      priceUsd: null,
      priceTime: null,
      reason: "No market price yet (pre-exchange era)",
    };
  }

  const list = apiResponse && Array.isArray(apiResponse.prices) ? apiResponse.prices : [];
  if (list.length === 0) {
    return {
      available: false,
      priceUsd: null,
      priceTime: null,
      reason: "Historical price unavailable for this timestamp",
    };
  }

  // Pick closest entry to blockTimestampSec
  let best = null;
  let bestDiff = Infinity;
  for (const item of list) {
    const p = Number(item?.USD);
    const t = Number(item?.time);
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(t)) continue;
    const diff = Math.abs(t - ts);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = { priceUsd: p, priceTime: t };
    }
  }

  if (!best || bestDiff > MAX_PRICE_DRIFT_SECONDS) {
    return {
      available: false,
      priceUsd: null,
      priceTime: null,
      reason: "No market price yet (pre-exchange era)",
    };
  }

  return {
    available: true,
    priceUsd: best.priceUsd,
    priceTime: best.priceTime,
    reason: null,
  };
}

/**
 * Calculate real investment outcome from historical price to live current price.
 */
export function calculateTimeMachineReturn(thenPriceUsd, nowPriceUsd, option = INVESTMENT_OPTIONS[1]) {
  if (!Number.isFinite(thenPriceUsd) || thenPriceUsd <= 0 || !Number.isFinite(nowPriceUsd) || nowPriceUsd <= 0) {
    return null;
  }

  if (option.kind === "btc") {
    const btcAmount = option.amount;
    const costThenUsd = btcAmount * thenPriceUsd;
    const valueTodayUsd = btcAmount * nowPriceUsd;
    const deltaUsd = valueTodayUsd - costThenUsd;
    const pctChange = ((valueTodayUsd - costThenUsd) / costThenUsd) * 100;
    const multiple = valueTodayUsd / costThenUsd;
    return {
      kind: "btc",
      label: option.label,
      btcAmount,
      costThenUsd,
      valueTodayUsd,
      deltaUsd,
      pctChange,
      multiple,
    };
  }

  const costThenUsd = option.amount;
  const btcAmount = costThenUsd / thenPriceUsd;
  const valueTodayUsd = btcAmount * nowPriceUsd;
  const deltaUsd = valueTodayUsd - costThenUsd;
  const pctChange = ((valueTodayUsd - costThenUsd) / costThenUsd) * 100;
  const multiple = valueTodayUsd / costThenUsd;
  return {
    kind: "usd",
    label: option.label,
    btcAmount,
    costThenUsd,
    valueTodayUsd,
    deltaUsd,
    pctChange,
    multiple,
  };
}

/**
 * Normalize a raw mempool.space transaction object into a clean structure for UI & canvas.
 */
export function normalizeTransaction(tx, index = 0) {
  const isCoinbase = Boolean(tx?.vin?.[0]?.is_coinbase) || index === 0;
  const vout = Array.isArray(tx?.vout) ? tx.vout : [];
  const vin = Array.isArray(tx?.vin) ? tx.vin : [];
  const totalOutSats = vout.reduce((sum, o) => sum + (Number(o?.value) || 0), 0);
  const weight = Number(tx?.weight) || (Number(tx?.size) || 250) * 4;
  const vsize = Math.max(1, Math.ceil(weight / 4));
  const feeSats = isCoinbase ? 0 : Math.max(0, Number(tx?.fee) || 0);
  const feeRate = isCoinbase ? 0 : feeSats / vsize;

  return {
    index,
    txid: String(tx?.txid || ""),
    isCoinbase,
    inputCount: vin.length,
    outputCount: vout.length,
    totalOutSats,
    totalOutBtc: totalOutSats / SATS_PER_BTC,
    vsize,
    weight,
    feeSats,
    feeRate,
    coinbaseScriptHex: isCoinbase ? String(tx?.vin?.[0]?.scriptsig || "") : null,
  };
}

/**
 * Compute a squarified treemap layout inside { x, y, w, h } for normalized transactions.
 * Guaranteed: all rects stay within bounds, non-overlapping, positive area.
 */
export function computeTreemapLayout(items, bounds, metric = "value") {
  const { x = 0, y = 0, w = 100, h = 100 } = bounds;
  if (!Array.isArray(items) || items.length === 0 || w <= 0 || h <= 0) {
    return [];
  }

  // Assign positive weights (with log/sqrt damping on extreme whales so every tx remains clickable)
  const weighted = items.map((item) => {
    let raw = metric === "vsize" ? item.vsize : item.totalOutBtc;
    if (!Number.isFinite(raw) || raw <= 0) raw = 0.0001;
    // Use power 0.45 for BTC value so a 10,000 BTC whale doesn't crush 24 other txs to 0px
    const weight = metric === "vsize" ? Math.max(1, raw) : Math.max(0.05, Math.pow(raw, 0.45));
    return { item, weight };
  });

  // Sort descending by weight for clean squarification
  weighted.sort((a, b) => b.weight - a.weight);

  const totalWeight = weighted.reduce((s, d) => s + d.weight, 0);
  const totalArea = w * h;
  const scaled = weighted.map((d) => ({ ...d, area: (d.weight / totalWeight) * totalArea }));

  const rects = [];
  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;
  let idx = 0;

  function worstAspect(row, sideLen) {
    if (row.length === 0 || sideLen <= 0) return Infinity;
    const sum = row.reduce((s, r) => s + r.area, 0);
    let maxA = 0;
    let minA = Infinity;
    for (const r of row) {
      if (r.area > maxA) maxA = r.area;
      if (r.area < minA) minA = r.area;
    }
    const s2 = sum * sum;
    const w2 = sideLen * sideLen;
    return Math.max((w2 * maxA) / s2, s2 / (w2 * minA));
  }

  while (idx < scaled.length) {
    const horizontal = rw >= rh;
    const shortSide = Math.max(1, Math.min(rw, rh));
    const row = [scaled[idx++]];

    while (idx < scaled.length) {
      const candidate = [...row, scaled[idx]];
      if (worstAspect(candidate, shortSide) <= worstAspect(row, shortSide)) {
        row.push(scaled[idx++]);
      } else {
        break;
      }
    }

    const rowArea = row.reduce((s, r) => s + r.area, 0);
    if (horizontal) {
      const colW = Math.min(rw, rowArea / Math.max(1, rh));
      let cy = ry;
      for (const node of row) {
        const cellH = colW > 0 ? node.area / colW : 0;
        rects.push({
          item: node.item,
          x: rx,
          y: cy,
          w: Math.max(0, colW),
          h: Math.max(0, Math.min(ry + rh - cy, cellH)),
        });
        cy += cellH;
      }
      rx += colW;
      rw = Math.max(0, rw - colW);
    } else {
      const rowH = Math.min(rh, rowArea / Math.max(1, rw));
      let cx = rx;
      for (const node of row) {
        const cellW = rowH > 0 ? node.area / rowH : 0;
        rects.push({
          item: node.item,
          x: cx,
          y: ry,
          w: Math.max(0, Math.min(rx + rw - cx, cellW)),
          h: Math.max(0, rowH),
        });
        cx += cellW;
      }
      ry += rowH;
      rh = Math.max(0, rh - rowH);
    }
  }

  return rects;
}

/**
 * Formatters for crisp financial and cryptographic display.
 */
export function formatUsd(val) {
  if (!Number.isFinite(val)) return "—";
  if (val >= 1_000_000) {
    return "$" + val.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }
  if (val >= 100) {
    return "$" + val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (val >= 1) {
    return "$" + val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (val >= 0.01) {
    return "$" + val.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  }
  return "$" + val.toFixed(6);
}

export function formatBtc(val) {
  if (!Number.isFinite(val)) return "—";
  if (val >= 1000) return val.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " BTC";
  if (val >= 1) return val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + " BTC";
  if (val >= 0.001) return val.toFixed(5) + " BTC";
  return val.toFixed(8) + " BTC";
}

export function formatPct(pct) {
  if (!Number.isFinite(pct)) return "—";
  const sign = pct >= 0 ? "+" : "";
  if (Math.abs(pct) >= 1000) {
    return sign + Math.round(pct).toLocaleString("en-US") + "%";
  }
  return sign + pct.toFixed(1) + "%";
}

export function formatUtcDateLong(tsSec) {
  const d = new Date(tsSec * 1000);
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatUtcDateTime(tsSec) {
  const d = new Date(tsSec * 1000);
  const datePart = formatUtcDateLong(tsSec);
  const timePart = d.toISOString().slice(11, 19);
  return `${datePart} · ${timePart} UTC`;
}

export function truncateHash(hash, head = 10, tail = 8) {
  if (!hash || hash.length <= head + tail + 3) return hash || "";
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

/**
 * Generate natural, non-robotic English X post text for the current block & price comparison.
 */
export function buildSharePostText({ block, priceInfo, livePriceUsd, calc }) {
  const dateLabel = formatUtcDateLong(block.timestamp);
  const heightLabel = "#" + Number(block.height).toLocaleString("en-US");
  const lines = [
    `Traveled back to ${dateLabel} on Bitcoin Time Machine.`,
    `Block ${heightLabel} · ${Number(block.tx_count).toLocaleString("en-US")} transactions`,
  ];

  if (priceInfo.available && calc) {
    lines.push(
      `BTC was ${formatUsd(priceInfo.priceUsd)} then (now ${formatUsd(livePriceUsd)}) — ${calc.label} that day would be ${formatUsd(calc.valueTodayUsd)} today (${formatPct(calc.pctChange)}).`
    );
  } else {
    lines.push("Pre-exchange era — Bitcoin didn't even have a market price yet.");
  }

  lines.push("");
  lines.push("Check your own birthday or any date since 2009:");
  lines.push("https://beautyofhelin.github.io/bitcoin-time-machine");
  return lines.join("\n");
}
