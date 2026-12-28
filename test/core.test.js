import test from "node:test";
import assert from "node:assert/strict";
import {
  GENESIS_TIMESTAMP,
  PRICE_HISTORY_START_TS,
  clampTimestamp,
  dateStringToTimestamp,
  getEpochForHeight,
  decodeCoinbaseHex,
  resolveHistoricalPrice,
  calculateTimeMachineReturn,
  normalizeTransaction,
  computeTreemapLayout,
  buildSharePostText,
  INVESTMENT_OPTIONS,
} from "../src/core.js";

test("clampTimestamp enforces Genesis lower bound and now upper bound", () => {
  const now = 1750000000;
  assert.equal(clampTimestamp(1000000000, now), GENESIS_TIMESTAMP);
  assert.equal(clampTimestamp(now + 999999, now), now);
  assert.equal(clampTimestamp(1636545600, now), 1636545600);
  assert.equal(clampTimestamp("invalid", now), now);
});

test("dateStringToTimestamp maps 2009-01-03 to exact Genesis second and clamps earlier dates", () => {
  const now = 1750000000;
  assert.equal(dateStringToTimestamp("2009-01-03", now), GENESIS_TIMESTAMP);
  assert.equal(dateStringToTimestamp("1999-05-10", now), GENESIS_TIMESTAMP);
  assert.equal(dateStringToTimestamp("2021-11-10", now), Date.UTC(2021, 10, 10, 12, 0, 0) / 1000);
});

test("getEpochForHeight computes halving epochs and subsidies accurately", () => {
  assert.deepEqual(getEpochForHeight(0), { epoch: 1, subsidyBtc: 50, label: "Epoch 1 · 50 BTC Subsidy" });
  assert.deepEqual(getEpochForHeight(210000), { epoch: 2, subsidyBtc: 25, label: "Epoch 2 · 25 BTC Subsidy" });
  assert.deepEqual(getEpochForHeight(709067), { epoch: 4, subsidyBtc: 6.25, label: "Epoch 4 · 6.25 BTC Subsidy" });
  assert.deepEqual(getEpochForHeight(840000), { epoch: 5, subsidyBtc: 3.125, label: "Epoch 5 · 3.125 BTC Subsidy" });
});

test("decodeCoinbaseHex decodes Satoshi's Genesis headline and ViaBTC pool tag", () => {
  const genesisHex =
    "04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73";
  const decoded = decodeCoinbaseHex(genesisHex);
  assert.equal(decoded, "The Times 03/Jan/2009 Chancellor on brink of second bailout for banks");

  const viabtcHex = "03cbd10a192f5669614254432f4d696e65642062792061696e617231312f";
  const decodedVia = decodeCoinbaseHex(viabtcHex);
  assert.ok(decodedVia.includes("/ViaBTC/Mined by ainar11/"));

  assert.equal(decodeCoinbaseHex(""), null);
  assert.equal(decodeCoinbaseHex("00010203"), null);
  // Strips trailing binary nonce noise like ", mm~"
  const noisyHex = Buffer.from("/ViaBTC/Mined by yulinwen/").toString("hex") + "002c006d6d7e";
  assert.equal(decodeCoinbaseHex(noisyHex), "/ViaBTC/Mined by yulinwen/");
});

test("resolveHistoricalPrice enforces strict pre-July-2010 honesty rule and rejects zero/stale prices", () => {
  // Pizza day: before 2010-07-18 even if API returns a 2010-07-19 USD:0 entry
  const pizza = resolveHistoricalPrice(1274551200, { prices: [{ time: 1279497600, USD: 0 }] });
  assert.equal(pizza.available, false);
  assert.equal(pizza.priceUsd, null);
  assert.match(pizza.reason, /pre-exchange era/i);

  // Valid 2021 ATH price
  const ath = resolveHistoricalPrice(1636545600, { prices: [{ time: 1635984000, USD: 62938 }] });
  assert.equal(ath.available, true);
  assert.equal(ath.priceUsd, 62938);

  // Reject stale price (>7 days drift)
  const stale = resolveHistoricalPrice(PRICE_HISTORY_START_TS + 1000, {
    prices: [{ time: PRICE_HISTORY_START_TS + 20 * 86400, USD: 0.08 }],
  });
  assert.equal(stale.available, false);
});

test("calculateTimeMachineReturn computes exact USD and 1 BTC ROI math", () => {
  const res100 = calculateTimeMachineReturn(10000, 50000, INVESTMENT_OPTIONS[1]); // $100
  assert.equal(res100.btcAmount, 0.01);
  assert.equal(res100.valueTodayUsd, 500);
  assert.equal(res100.pctChange, 400);
  assert.equal(res100.multiple, 5);

  const res1btc = calculateTimeMachineReturn(60000, 48000, INVESTMENT_OPTIONS[3]); // 1 BTC
  assert.equal(res1btc.costThenUsd, 60000);
  assert.equal(res1btc.valueTodayUsd, 48000);
  assert.equal(res1btc.pctChange, -20);

  assert.equal(calculateTimeMachineReturn(0, 50000), null);
});

test("computeTreemapLayout keeps all transaction cells within bounds with positive area", () => {
  const txs = [
    normalizeTransaction({ txid: "a", vin: [{ is_coinbase: true }], vout: [{ value: 625000000 }], weight: 1000, fee: 0 }, 0),
    normalizeTransaction({ txid: "b", vin: [{}], vout: [{ value: 2500000000 }], weight: 800, fee: 5000 }, 1),
    normalizeTransaction({ txid: "c", vin: [{}], vout: [{ value: 1000000 }], weight: 600, fee: 1200 }, 2),
    normalizeTransaction({ txid: "d", vin: [{}, {}], vout: [{ value: 50000 }], weight: 1400, fee: 2800 }, 3),
  ];

  const bounds = { x: 0, y: 0, w: 600, h: 400 };
  const rects = computeTreemapLayout(txs, bounds, "value");
  assert.equal(rects.length, 4);

  let areaSum = 0;
  for (const r of rects) {
    assert.ok(r.x >= -0.01 && r.y >= -0.01);
    assert.ok(r.x + r.w <= bounds.w + 0.5);
    assert.ok(r.y + r.h <= bounds.h + 0.5);
    assert.ok(r.w > 0 && r.h > 0);
    areaSum += r.w * r.h;
  }
  assert.ok(Math.abs(areaSum - bounds.w * bounds.h) < 5, `Area sum ${areaSum} should match bounds area`);
});

test("buildSharePostText produces honest copy for both priced and pre-exchange blocks", () => {
  const priced = buildSharePostText({
    block: { height: 709067, timestamp: 1636545544, tx_count: 1718 },
    priceInfo: { available: true, priceUsd: 62938 },
    livePriceUsd: 48214,
    calc: calculateTimeMachineReturn(62938, 48214, INVESTMENT_OPTIONS[1]),
  });
  assert.match(priced, /#709,067/);
  assert.match(priced, /\$100 that day/);

  const pre = buildSharePostText({
    block: { height: 57041, timestamp: 1274551200, tx_count: 2 },
    priceInfo: { available: false, priceUsd: null },
    livePriceUsd: 48214,
    calc: null,
  });
  assert.match(pre, /Pre-exchange era/i);
});
