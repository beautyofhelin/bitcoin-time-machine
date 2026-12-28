import {
  GENESIS_DATE_ISO,
  GENESIS_TIMESTAMP,
  HALVINGS,
  HISTORIC_PRESETS,
  INVESTMENT_OPTIONS,
  SATS_PER_BTC,
  buildSharePostText,
  calculateTimeMachineReturn,
  clampTimestamp,
  dateStringToTimestamp,
  formatBtc,
  formatPct,
  formatUsd,
  formatUtcDateLong,
  formatUtcDateTime,
  timestampToDateString,
  truncateHash,
} from "./core.js";
import { fetchBlockSnapshotByTimestamp, fetchLivePrice } from "./api.js";
import { BlockAnatomyCanvas } from "./canvas.js";
import { downloadShareCard, renderShareCard } from "./share-card.js";

const state = {
  nowSec: Math.floor(Date.now() / 1000),
  activePresetId: "halving1",
  selectedOptionId: "usd100",
  metric: "value",
  snapshot: null,
  selectedTx: null,
  loading: false,
};

const el = {
  livePricePill: document.getElementById("live-price-pill"),
  dateInput: document.getElementById("date-input"),
  jumpBtn: document.getElementById("jump-btn"),
  randomBtn: document.getElementById("random-btn"),
  latestBtn: document.getElementById("latest-btn"),
  shareOpenBtn: document.getElementById("share-open-btn"),
  timelineRange: document.getElementById("timeline-range"),
  timelineProgress: document.getElementById("timeline-progress"),
  timelineMarkers: document.getElementById("timeline-markers"),
  timelineDateBadge: document.getElementById("timeline-date-badge"),
  presetStrip: document.getElementById("preset-strip"),
  statusBanner: document.getElementById("status-banner"),

  // Block identity
  blockHeight: document.getElementById("block-height"),
  blockDateTime: document.getElementById("block-datetime"),
  blockEpoch: document.getElementById("block-epoch"),
  blockPool: document.getElementById("block-pool"),
  blockHashLink: document.getElementById("block-hash-link"),
  coinbaseCard: document.getElementById("coinbase-card"),
  coinbaseText: document.getElementById("coinbase-text"),

  // Price & ROI
  amountPills: document.getElementById("amount-pills"),
  pricePricedView: document.getElementById("price-priced-view"),
  pricePreView: document.getElementById("price-pre-view"),
  priceThen: document.getElementById("price-then"),
  priceNow: document.getElementById("price-now"),
  roiSubtitle: document.getElementById("roi-subtitle"),
  roiBigValue: document.getElementById("roi-big-value"),
  roiPctBadge: document.getElementById("roi-pct-badge"),
  preEraReason: document.getElementById("pre-era-reason"),

  // Telemetry
  statTxCount: document.getElementById("stat-tx-count"),
  statReward: document.getElementById("stat-reward"),
  statFees: document.getElementById("stat-fees"),
  statSize: document.getElementById("stat-size"),
  statFullBar: document.getElementById("stat-full-bar"),

  // Canvas & Tx Inspector
  anatomyCanvas: document.getElementById("anatomy-canvas"),
  metricValueBtn: document.getElementById("metric-value-btn"),
  metricVsizeBtn: document.getElementById("metric-vsize-btn"),
  txSampleNote: document.getElementById("tx-sample-note"),
  inspectorBadge: document.getElementById("inspector-badge"),
  inspectorTxid: document.getElementById("inspector-txid"),
  inspectorBtc: document.getElementById("inspector-btc"),
  inspectorFee: document.getElementById("inspector-fee"),
  inspectorVsize: document.getElementById("inspector-vsize"),
  inspectorIo: document.getElementById("inspector-io"),
  txTableBody: document.getElementById("tx-table-body"),

  // Share Modal
  shareModal: document.getElementById("share-modal"),
  shareCloseBtn: document.getElementById("share-close-btn"),
  shareCanvas: document.getElementById("share-canvas"),
  shareDownloadBtn: document.getElementById("share-download-btn"),
  shareCopyBtn: document.getElementById("share-copy-btn"),
  sharePostPreview: document.getElementById("share-post-preview"),
};

const anatomy = new BlockAnatomyCanvas(el.anatomyCanvas, (tx) => {
  selectTransaction(tx);
});

function setBanner(message, tone = "info") {
  if (!message) {
    el.statusBanner.hidden = true;
    el.statusBanner.textContent = "";
    return;
  }
  el.statusBanner.hidden = false;
  el.statusBanner.dataset.tone = tone;
  el.statusBanner.textContent = message;
}

function getSelectedInvestmentOption() {
  return INVESTMENT_OPTIONS.find((o) => o.id === state.selectedOptionId) || INVESTMENT_OPTIONS[1];
}

function updateTimelineVisual(tsSec) {
  const min = GENESIS_TIMESTAMP;
  const max = state.nowSec;
  const pct = Math.max(0, Math.min(100, ((tsSec - min) / (max - min)) * 100));
  el.timelineRange.min = String(min);
  el.timelineRange.max = String(max);
  el.timelineRange.value = String(clampTimestamp(tsSec, max));
  el.timelineProgress.style.width = pct + "%";
  const thumb = document.getElementById("timeline-thumb");
  if (thumb) thumb.style.left = pct + "%";
  el.timelineDateBadge.textContent = formatUtcDateLong(tsSec);
}

function renderTimelineMarkers() {
  const min = GENESIS_TIMESTAMP;
  const max = state.nowSec;
  el.timelineMarkers.innerHTML = "";
  for (const h of HALVINGS) {
    if (h.epoch === 1) continue; // Genesis is the left edge
    const pct = ((h.timestamp - min) / (max - min)) * 100;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "era-marker";
    btn.style.left = pct.toFixed(2) + "%";
    btn.title = `${h.label} (${h.date}) — Subsidy: ${h.subsidyBtc} BTC`;
    btn.innerHTML = `<span class="era-dot"></span><span class="era-label">H${h.epoch - 1} · ${h.date.slice(0, 4)}</span>`;
    btn.addEventListener("click", () => {
      state.activePresetId = h.epoch === 2 ? "halving1" : h.epoch === 5 ? "halving4" : null;
      loadTimestamp(h.timestamp);
    });
    el.timelineMarkers.appendChild(btn);
  }
}

function renderPresets() {
  el.presetStrip.innerHTML = "";
  for (const preset of HISTORIC_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-pill" + (state.activePresetId === preset.id ? " is-active" : "");
    btn.dataset.presetId = preset.id;
    btn.title = preset.note;
    btn.textContent = preset.label;
    btn.addEventListener("click", () => {
      state.activePresetId = preset.id;
      const targetTs = preset.timestamp ?? Math.floor(Date.now() / 1000);
      loadTimestamp(targetTs);
    });
    el.presetStrip.appendChild(btn);
  }
}

function renderAmountPills() {
  el.amountPills.innerHTML = "";
  for (const opt of INVESTMENT_OPTIONS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "amount-pill" + (state.selectedOptionId === opt.id ? " is-active" : "");
    btn.dataset.optionId = opt.id;
    btn.textContent = opt.label;
    btn.addEventListener("click", () => {
      state.selectedOptionId = opt.id;
      renderAmountPills();
      renderPriceSection();
    });
    el.amountPills.appendChild(btn);
  }
}

function selectTransaction(tx) {
  state.selectedTx = tx;
  anatomy.setSelectedTxid(tx?.txid || null);

  if (!tx) return;
  el.inspectorBadge.textContent = tx.isCoinbase ? "COINBASE REWARD" : `TX #${tx.index}`;
  el.inspectorBadge.className = "tx-badge" + (tx.isCoinbase ? " is-coinbase" : "");
  el.inspectorTxid.textContent = truncateHash(tx.txid, 12, 10);
  el.inspectorTxid.href = `https://mempool.space/tx/${tx.txid}`;
  el.inspectorBtc.textContent = formatBtc(tx.totalOutBtc);
  el.inspectorFee.textContent = tx.isCoinbase
    ? "0 sats (Coinbase)"
    : `${tx.feeSats.toLocaleString("en-US")} sats (${tx.feeRate.toFixed(1)} sat/vB)`;
  el.inspectorVsize.textContent = `${tx.vsize.toLocaleString("en-US")} vB`;
  el.inspectorIo.textContent = `${tx.inputCount} in → ${tx.outputCount} out`;

  // Highlight matching row in ledger
  for (const row of el.txTableBody.querySelectorAll("tr")) {
    row.classList.toggle("is-selected", row.dataset.txid === tx.txid);
  }
}

function renderPriceSection() {
  const snap = state.snapshot;
  if (!snap) return;

  const { priceInfo, livePriceUsd, block } = snap;
  if (priceInfo.available && livePriceUsd) {
    el.pricePricedView.hidden = false;
    el.pricePreView.hidden = true;

    const opt = getSelectedInvestmentOption();
    const calc = calculateTimeMachineReturn(priceInfo.priceUsd, livePriceUsd, opt);

    el.priceThen.textContent = formatUsd(priceInfo.priceUsd);
    el.priceNow.textContent = formatUsd(livePriceUsd);

    if (calc) {
      el.roiSubtitle.textContent = `${calc.label} on ${formatUtcDateLong(block.timestamp)} bought ${formatBtc(calc.btcAmount)} — worth today:`;
      el.roiBigValue.textContent = formatUsd(calc.valueTodayUsd);
      el.roiPctBadge.textContent = formatPct(calc.pctChange);
      el.roiPctBadge.className = "roi-pct-badge " + (calc.pctChange >= 0 ? "is-up" : "is-down");
    }
  } else {
    el.pricePricedView.hidden = true;
    el.pricePreView.hidden = false;
    el.preEraReason.textContent = priceInfo.reason || "No market price yet (pre-exchange era)";
  }
}

function renderTransactionsLedger(txs) {
  el.txTableBody.innerHTML = "";
  for (const tx of txs) {
    const tr = document.createElement("tr");
    tr.dataset.txid = tx.txid;
    if (state.selectedTx && tx.txid === state.selectedTx.txid) {
      tr.classList.add("is-selected");
    }
    tr.innerHTML = `
      <td><span class="row-tag ${tx.isCoinbase ? "is-coinbase" : ""}">${tx.isCoinbase ? "COINBASE" : "#" + tx.index}</span></td>
      <td class="mono"><a href="https://mempool.space/tx/${tx.txid}" target="_blank" rel="noopener noreferrer" class="tx-link">${truncateHash(tx.txid, 10, 8)}</a></td>
      <td class="mono num">${formatBtc(tx.totalOutBtc)}</td>
      <td class="mono num">${tx.isCoinbase ? "—" : tx.feeRate.toFixed(1) + " sat/vB"}</td>
      <td class="mono num">${tx.vsize.toLocaleString("en-US")} vB</td>
    `;
    tr.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      selectTransaction(tx);
    });
    el.txTableBody.appendChild(tr);
  }
}

function renderSnapshot(snap) {
  state.snapshot = snap;
  const { block, txs, coinbaseText, epochInfo, livePriceUsd } = snap;

  if (livePriceUsd) {
    el.livePricePill.textContent = `BTC ${formatUsd(livePriceUsd)}`;
  }

  if (snap.offlineFallback && snap.offlineNotice) {
    setBanner(snap.offlineNotice, "warn");
  } else {
    setBanner("");
  }

  // Update date controls
  const blockDateStr = timestampToDateString(block.timestamp);
  el.dateInput.value = blockDateStr;
  updateTimelineVisual(block.timestamp);
  renderPresets();

  // Block identity
  el.blockHeight.textContent = `#${Number(block.height).toLocaleString("en-US")}`;
  el.blockDateTime.textContent = formatUtcDateTime(block.timestamp);
  el.blockEpoch.textContent = epochInfo.label;
  el.blockPool.textContent = block?.extras?.pool?.name || "Unknown Miner";
  el.blockHashLink.textContent = truncateHash(block.id, 12, 10);
  el.blockHashLink.href = `https://mempool.space/block/${block.id}`;

  // Decoded coinbase inscription
  if (coinbaseText) {
    el.coinbaseCard.hidden = false;
    el.coinbaseText.textContent = `"${coinbaseText}"`;
  } else {
    el.coinbaseCard.hidden = true;
  }

  // Price & ROI
  renderPriceSection();

  // Telemetry
  const rewardBtc = (Number(block?.extras?.reward) || 0) / SATS_PER_BTC;
  const totalFeesBtc = (Number(block?.extras?.totalFees) || 0) / SATS_PER_BTC;
  const medianFee = Number(block?.extras?.medianFee) || 0;
  const sizeKb = (Number(block.size) || 0) / 1000;
  const fullPct = Math.min(100, Math.round(((Number(block.weight) || 0) / 4_000_000) * 100));

  el.statTxCount.textContent = Number(block.tx_count).toLocaleString("en-US");
  el.statReward.textContent = formatBtc(rewardBtc);
  el.statFees.textContent = `${formatBtc(totalFeesBtc)} · ${medianFee.toFixed(0)} sat/vB med`;
  el.statSize.textContent = sizeKb >= 1000 ? `${(sizeKb / 1000).toFixed(2)} MB (${fullPct}% full)` : `${sizeKb.toFixed(1)} KB (${fullPct}% full)`;
  el.statFullBar.style.width = Math.max(2, fullPct) + "%";

  // Canvas & Transactions
  el.txSampleNote.textContent = `Showing ${txs.length} of ${Number(block.tx_count).toLocaleString("en-US")} real on-chain transactions`;
  const defaultTx = txs[0] || null;
  anatomy.setData(txs, state.metric, defaultTx?.txid || null, block);
  selectTransaction(defaultTx);
  renderTransactionsLedger(txs);
}

async function loadTimestamp(tsSec) {
  const safeTs = clampTimestamp(tsSec, Math.floor(Date.now() / 1000));
  state.loading = true;
  document.body.classList.add("is-loading");
  setBanner("Querying live Bitcoin blockchain via mempool.space…", "info");

  try {
    const snap = await fetchBlockSnapshotByTimestamp(safeTs);
    renderSnapshot(snap);
  } catch (err) {
    setBanner(`Could not reach mempool.space right now (${err.message}). Try again in a moment.`, "error");
  } finally {
    state.loading = false;
    document.body.classList.remove("is-loading");
  }
}

function openShareModal() {
  if (!state.snapshot) return;
  const opt = getSelectedInvestmentOption();
  const calc = state.snapshot.priceInfo.available
    ? calculateTimeMachineReturn(state.snapshot.priceInfo.priceUsd, state.snapshot.livePriceUsd, opt)
    : null;

  renderShareCard(el.shareCanvas, {
    snapshot: state.snapshot,
    calc,
    metric: state.metric,
  });

  const postText = buildSharePostText({
    block: state.snapshot.block,
    priceInfo: state.snapshot.priceInfo,
    livePriceUsd: state.snapshot.livePriceUsd,
    calc,
  });
  el.sharePostPreview.value = postText;
  el.shareModal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeShareModal() {
  el.shareModal.hidden = true;
  document.body.style.overflow = "";
}

function init() {
  const todayIso = timestampToDateString(state.nowSec);
  el.dateInput.min = GENESIS_DATE_ISO;
  el.dateInput.max = todayIso;

  renderTimelineMarkers();
  renderPresets();
  renderAmountPills();

  // Fetch live price in background immediately
  fetchLivePrice()
    .then((p) => {
      el.livePricePill.textContent = `BTC ${formatUsd(p.usd)}`;
    })
    .catch(() => {});

  // Event wiring
  el.jumpBtn.addEventListener("click", () => {
    state.activePresetId = null;
    loadTimestamp(dateStringToTimestamp(el.dateInput.value, Math.floor(Date.now() / 1000)));
  });

  el.dateInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      state.activePresetId = null;
      loadTimestamp(dateStringToTimestamp(el.dateInput.value, Math.floor(Date.now() / 1000)));
    }
  });

  el.randomBtn.addEventListener("click", () => {
    state.activePresetId = null;
    const now = Math.floor(Date.now() / 1000);
    const randTs = GENESIS_TIMESTAMP + Math.floor(Math.random() * (now - GENESIS_TIMESTAMP));
    loadTimestamp(randTs);
  });

  el.latestBtn.addEventListener("click", () => {
    state.activePresetId = "today";
    loadTimestamp(Math.floor(Date.now() / 1000));
  });

  el.timelineRange.addEventListener("input", () => {
    const ts = Number(el.timelineRange.value);
    updateTimelineVisual(ts);
  });

  el.timelineRange.addEventListener("change", () => {
    state.activePresetId = null;
    loadTimestamp(Number(el.timelineRange.value));
  });

  el.metricValueBtn.addEventListener("click", () => {
    state.metric = "value";
    el.metricValueBtn.classList.add("is-active");
    el.metricVsizeBtn.classList.remove("is-active");
    anatomy.setMetric("value");
  });

  el.metricVsizeBtn.addEventListener("click", () => {
    state.metric = "vsize";
    el.metricVsizeBtn.classList.add("is-active");
    el.metricValueBtn.classList.remove("is-active");
    anatomy.setMetric("vsize");
  });

  el.shareOpenBtn.addEventListener("click", openShareModal);
  el.shareCloseBtn.addEventListener("click", closeShareModal);
  el.shareModal.addEventListener("click", (e) => {
    if (e.target === el.shareModal) closeShareModal();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.shareModal.hidden) closeShareModal();
  });

  el.shareDownloadBtn.addEventListener("click", () => {
    if (!state.snapshot) return;
    downloadShareCard(el.shareCanvas, state.snapshot.block.height);
  });

  el.shareCopyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(el.sharePostPreview.value);
      const orig = el.shareCopyBtn.textContent;
      el.shareCopyBtn.textContent = "Copied X Post!";
      setTimeout(() => {
        el.shareCopyBtn.textContent = orig;
      }, 1800);
    } catch {
      el.sharePostPreview.select();
      document.execCommand("copy");
    }
  });

  window.addEventListener("resize", () => {
    anatomy.resizeAndRender();
  });

  // Check URL ?date=YYYY-MM-DD or load First Halving (2012-11-28) by default for instant wow
  const params = new URLSearchParams(window.location.search);
  const urlDate = params.get("date");
  if (urlDate) {
    state.activePresetId = null;
    loadTimestamp(dateStringToTimestamp(urlDate, state.nowSec));
  } else {
    const initial = HISTORIC_PRESETS.find((p) => p.id === "peak2017") || HISTORIC_PRESETS[0];
    state.activePresetId = initial.id;
    loadTimestamp(initial.timestamp);
  }
}

init();
