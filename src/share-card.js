import {
  computeTreemapLayout,
  formatBtc,
  formatPct,
  formatUsd,
  formatUtcDateLong,
  truncateHash,
} from "./core.js";
import { getTxPalette, fitTileLabel, btcLabelCandidates } from "./canvas.js";

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function clipText(ctx, text, maxWidth) {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(out + "…").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + "…";
}

/**
 * Render a museum-grade 1200x675 X Share Card PNG directly onto the given canvas.
 */
export function renderShareCard(canvas, { snapshot, calc, metric = "value" }) {
  const W = 1200;
  const H = 675;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const { block, txs, coinbaseText, priceInfo, livePriceUsd, epochInfo } = snapshot;

  // 1. Obsidian vault background + warm gold radial spotlight
  ctx.fillStyle = "#06070A";
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(260, 120, 20, 260, 160, 620);
  glow1.addColorStop(0, "rgba(229, 181, 92, 0.16)");
  glow1.addColorStop(0.55, "rgba(229, 181, 92, 0.04)");
  glow1.addColorStop(1, "rgba(6, 7, 10, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(960, 520, 20, 960, 520, 440);
  glow2.addColorStop(0, "rgba(82, 183, 136, 0.09)");
  glow2.addColorStop(1, "rgba(6, 7, 10, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle cryptographic dot grid
  ctx.fillStyle = "rgba(229, 181, 92, 0.07)";
  for (let gx = 36; gx < W - 20; gx += 36) {
    for (let gy = 36; gy < H - 20; gy += 36) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Outer museum frame + engraved corner ticks
  roundRect(ctx, 22, 22, W - 44, H - 44, 18);
  ctx.strokeStyle = "rgba(229, 181, 92, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner hairline frame
  roundRect(ctx, 30, 30, W - 60, H - 60, 13);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 2. Top Header Bar
  const padX = 58;
  // Emblem circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(padX + 16, 74, 16, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(229, 181, 92, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "#E5B55C";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = "#F5D07B";
  ctx.font = '700 18px Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("₿", padX + 16, 75);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#E5B55C";
  ctx.font = '700 15px "Inter", -apple-system, sans-serif';
  ctx.fillText("BITCOIN TIME MACHINE", padX + 44, 74);

  // Date & Epoch pills on top right
  const dateLabel = formatUtcDateLong(block.timestamp).toUpperCase();
  ctx.font = '600 14px "JetBrains Mono", ui-monospace, monospace';
  const dateW = ctx.measureText(dateLabel).width + 32;
  const dateX = W - padX - dateW;
  roundRect(ctx, dateX, 57, dateW, 34, 17);
  ctx.fillStyle = "rgba(229, 181, 92, 0.13)";
  ctx.fill();
  ctx.strokeStyle = "rgba(229, 181, 92, 0.45)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#F5D07B";
  ctx.textAlign = "center";
  ctx.fillText(dateLabel, dateX + dateW / 2, 74);

  const epochText = epochInfo.label.toUpperCase();
  const epochW = ctx.measureText(epochText).width + 28;
  const epochX = dateX - epochW - 12;
  roundRect(ctx, epochX, 57, epochW, 34, 17);
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.stroke();
  ctx.fillStyle = "#B8C0CC";
  ctx.fillText(epochText, epochX + epochW / 2, 74);

  // Divider line
  ctx.beginPath();
  ctx.moveTo(padX, 110);
  ctx.lineTo(W - padX, 110);
  ctx.strokeStyle = "rgba(229, 181, 92, 0.18)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3. Left Column (Block Identity + Price Time Machine)
  const leftW = 635;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  ctx.fillStyle = "#8D95A5";
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
  const poolName = block?.extras?.pool?.name || "Unknown Miner";
  ctx.fillText(`MINED BY ${poolName.toUpperCase()}  ·  HASH ${truncateHash(block.id, 10, 8)}`, padX, 134);

  ctx.fillStyle = "#F7F4EC";
  ctx.font = '700 66px Georgia, "Palatino Linotype", serif';
  ctx.fillText(`Block #${Number(block.height).toLocaleString("en-US")}`, padX, 158);

  // Coinbase inscription plaque (if present)
  let nextY = 242;
  if (coinbaseText) {
    roundRect(ctx, padX, nextY, leftW, 56, 10);
    ctx.fillStyle = "rgba(229, 181, 92, 0.08)";
    ctx.fill();
    ctx.strokeStyle = "rgba(229, 181, 92, 0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#E5B55C";
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("COINBASE INSCRIPTION", padX + 16, nextY + 11);

    ctx.fillStyle = "#F4EFE4";
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText(clipText(ctx, `"${coinbaseText}"`, leftW - 32), padX + 16, nextY + 29);
    nextY += 74;
  }

  // Price & ROI Vault Card
  const cardH = coinbaseText ? 250 : 292;
  roundRect(ctx, padX, nextY, leftW, cardH, 16);
  const panelGrad = ctx.createLinearGradient(padX, nextY, padX, nextY + cardH);
  panelGrad.addColorStop(0, "rgba(22, 26, 36, 0.94)");
  panelGrad.addColorStop(1, "rgba(12, 15, 22, 0.96)");
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(229, 181, 92, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (priceInfo.available && calc && livePriceUsd) {
    const col1X = padX + 26;
    const col2X = padX + 330;
    const row1Y = nextY + 24;

    ctx.fillStyle = "#8D95A5";
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("BTC PRICE THAT DAY", col1X, row1Y);
    ctx.fillText("BTC PRICE TODAY (LIVE)", col2X, row1Y);

    ctx.fillStyle = "#F4F1EA";
    ctx.font = '700 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(formatUsd(priceInfo.priceUsd), col1X, row1Y + 22);
    ctx.fillStyle = "#E5B55C";
    ctx.fillText(formatUsd(livePriceUsd), col2X, row1Y + 22);

    // Inner divider
    ctx.beginPath();
    ctx.moveTo(col1X, row1Y + 72);
    ctx.lineTo(padX + leftW - 26, row1Y + 72);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.stroke();

    const roiY = row1Y + 90;
    ctx.fillStyle = "#9BA3B4";
    ctx.font = '600 13px "Inter", -apple-system, sans-serif';
    ctx.fillText(`${calc.label} invested that day (${formatBtc(calc.btcAmount)}) is worth today:`, col1X, roiY);

    const isPositive = calc.pctChange >= 0;
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 50px Georgia, serif';
    const bigVal = formatUsd(calc.valueTodayUsd);
    ctx.fillText(bigVal, col1X, roiY + 26);

    const bigValW = ctx.measureText(bigVal).width;
    const pctText = formatPct(calc.pctChange);
    ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
    const pillW = ctx.measureText(pctText).width + 26;
    const pillX = Math.min(padX + leftW - pillW - 26, col1X + bigValW + 18);
    const pillY = roiY + 42;
    roundRect(ctx, pillX, pillY, pillW, 34, 17);
    ctx.fillStyle = isPositive ? "rgba(34, 197, 94, 0.18)" : "rgba(239, 68, 68, 0.18)";
    ctx.fill();
    ctx.strokeStyle = isPositive ? "rgba(34, 197, 94, 0.55)" : "rgba(239, 68, 68, 0.55)";
    ctx.stroke();
    ctx.fillStyle = isPositive ? "#4ADE80" : "#F87171";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pctText, pillX + pillW / 2, pillY + 17);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // High-signal bottom telemetry line inside ROI vault card
    const feesBtc = (Number(block?.extras?.totalFees) || 0) / 1e8;
    const multStr = calc.multiple >= 100
      ? `${Math.round(calc.multiple).toLocaleString("en-US")}×`
      : `${calc.multiple.toFixed(2)}×`;
    ctx.fillStyle = "#8D95A5";
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`RETURN MULTIPLE: ${multStr}   ·   BLOCK FEES: ${formatBtc(feesBtc)}`, col1X, nextY + cardH - 30);
  } else {
    // Strict honest pre-exchange era state
    const cx = padX + 28;
    const cy = nextY + 34;
    ctx.fillStyle = "#E5B55C";
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("PRE-EXCHANGE ERA · BEFORE JULY 18, 2010", cx, cy);

    ctx.fillStyle = "#F7F4EC";
    ctx.font = '700 34px Georgia, serif';
    ctx.fillText("No market price yet.", cx, cy + 32);

    ctx.fillStyle = "#A3ACBC";
    ctx.font = '400 17px "Inter", -apple-system, sans-serif';
    ctx.fillText("Bitcoin existed purely as peer-to-peer code before public", cx, cy + 88);
    ctx.fillText("exchange price tracking began on July 18, 2010.", cx, cy + 114);

    if (livePriceUsd) {
      ctx.fillStyle = "#E5B55C";
      ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`Live BTC price today: ${formatUsd(livePriceUsd)}`, cx, cy + 162);
    }
  }

  // 4. Right Column — Miniature Block Transaction Mosaic + Telemetry
  const rightX = padX + leftW + 34;
  const rightW = W - padX - rightX;
  const mosaicY = 136;
  const mosaicH = 330;

  ctx.fillStyle = "#8D95A5";
  ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`BLOCK ANATOMY · ${txs.length} REAL TXS SAMPLED`, rightX, mosaicY);

  roundRect(ctx, rightX, mosaicY + 24, rightW, mosaicH, 14);
  ctx.fillStyle = "#090C12";
  ctx.fill();
  ctx.strokeStyle = "rgba(229, 181, 92, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const rects = computeTreemapLayout(
    txs,
    { x: rightX + 10, y: mosaicY + 34, w: rightW - 20, h: mosaicH - 20 },
    metric
  );
  for (const r of rects) {
    const pal = getTxPalette(r.item);
    const gx = r.x + 2;
    const gy = r.y + 2;
    const gw = Math.max(2, r.w - 4);
    const gh = Math.max(2, r.h - 4);
    roundRect(ctx, gx, gy, gw, gh, 5);
    const g = ctx.createLinearGradient(gx, gy, gx, gy + gh);
    g.addColorStop(0, pal.fillTop);
    g.addColorStop(1, pal.fillBottom);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (gw >= 40 && gh >= 20) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(gx + 3, gy + 3, Math.max(0, gw - 6), Math.max(0, gh - 6));
      ctx.clip();
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const innerW = gw - 16;
      if (gw >= 62 && gh >= 36 && r.item.isCoinbase) {
        ctx.fillStyle = "#F5D07B";
        ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
        const badge = fitTileLabel(ctx, ["★ COINBASE", "COINBASE"], innerW);
        if (badge) ctx.fillText(badge, gx + 8, gy + 8);
        ctx.fillStyle = pal.text;
        ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
        const amt = fitTileLabel(ctx, btcLabelCandidates(r.item.totalOutBtc, gw), innerW);
        if (amt) ctx.fillText(amt, gx + 8, gy + 23);
      } else if (gw >= 62 && gh >= 36) {
        ctx.fillStyle = pal.text;
        ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
        const amt = fitTileLabel(ctx, btcLabelCandidates(r.item.totalOutBtc, gw), innerW);
        if (amt) ctx.fillText(amt, gx + 8, gy + 8);
        if (gh >= 58) {
          ctx.fillStyle = pal.subtext;
          ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
          const fee = fitTileLabel(ctx, [`${r.item.feeRate.toFixed(0)} sat/vB`], innerW);
          if (fee) ctx.fillText(fee, gx + 8, gy + 24);
        }
      } else if (gw >= 40 && gh >= 20) {
        ctx.fillStyle = pal.text;
        ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
        const v = r.item.totalOutBtc;
        const compact = v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : v.toFixed(3);
        if (ctx.measureText(compact).width <= gw - 12) ctx.fillText(compact, gx + 6, gy + 4);
      }
      ctx.restore();
    }
  }

  // Compact telemetry tiles under mosaic
  const statsY = mosaicY + mosaicH + 40;
  const rewardBtc = (Number(block?.extras?.reward) || 0) / 1e8;
  const stats = [
    { k: "TRANSACTIONS", v: Number(block.tx_count).toLocaleString("en-US") },
    { k: "BLOCK REWARD", v: formatBtc(rewardBtc) },
  ];
  const tileW = (rightW - 14) / 2;
  stats.forEach((st, i) => {
    const txX = rightX + i * (tileW + 14);
    roundRect(ctx, txX, statsY, tileW, 74, 12);
    ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.stroke();
    ctx.fillStyle = "#8D95A5";
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(st.k, txX + 14, statsY + 14);
    ctx.fillStyle = "#F4F1EA";
    ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(clipText(ctx, st.v, tileW - 24), txX + 14, statsY + 38);
  });

  // 5. Footer Signature
  ctx.beginPath();
  ctx.moveTo(padX, H - 72);
  ctx.lineTo(W - padX, H - 72);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.fillStyle = "#7D8596";
  ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = "left";
  ctx.fillText("LIVE ON-CHAIN DATA VIA MEMPOOL.SPACE", padX, H - 48);

  ctx.fillStyle = "#E5B55C";
  ctx.textAlign = "right";
  ctx.fillText("beautyofhelin.github.io/bitcoin-time-machine", W - padX, H - 48);
}

export function downloadShareCard(canvas, blockHeight) {
  const link = document.createElement("a");
  link.download = `bitcoin-time-machine-block-${blockHeight}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}
