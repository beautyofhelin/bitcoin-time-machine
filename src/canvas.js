import { computeTreemapLayout, formatBtc, truncateHash } from "./core.js";

/**
 * Pick obsidian-and-gold palette colors based on transaction type & real fee rate (sat/vB).
 */
export function getTxPalette(tx) {
  if (tx.isCoinbase) {
    return {
      fillTop: "#644816",
      fillBottom: "#2C1E07",
      border: "#F5CF76",
      glow: "rgba(245, 207, 118, 0.48)",
      text: "#FFF6DB",
      subtext: "#E9C77B",
      badge: "COINBASE",
    };
  }
  const r = tx.feeRate || 0;
  if (r >= 100) {
    return {
      fillTop: "#63201C",
      fillBottom: "#280C0B",
      border: "#F87171",
      glow: "rgba(248, 113, 113, 0.36)",
      text: "#FEE2E2",
      subtext: "#FCA5A5",
      badge: "URGENT",
    };
  }
  if (r >= 30) {
    return {
      fillTop: "#5E3611",
      fillBottom: "#291606",
      border: "#F59E0B",
      glow: "rgba(245, 158, 11, 0.36)",
      text: "#FEF3C7",
      subtext: "#FCD34D",
      badge: "HIGH FEE",
    };
  }
  if (r >= 5) {
    return {
      fillTop: "#293F31",
      fillBottom: "#121C16",
      border: "#52B788",
      glow: "rgba(82, 183, 136, 0.32)",
      text: "#E6F7EE",
      subtext: "#95D5B2",
      badge: "STANDARD",
    };
  }
  return {
    fillTop: "#1D283B",
    fillBottom: "#0E141F",
    border: "#5C76A3",
    glow: "rgba(100, 130, 180, 0.3)",
    text: "#E2E8F0",
    subtext: "#94A3B8",
    badge: "LOW FEE",
  };
}

/**
 * Pick the most precise label that fully fits inside a tile's inner width.
 * Narrow tiles drop the " BTC" suffix and then reduce decimals, so text never
 * reaches a tile border. Returns null when even the shortest label cannot fit.
 */
export function fitTileLabel(ctx, candidates, maxWidth) {
  for (const c of candidates) {
    if (ctx.measureText(c).width <= maxWidth) return c;
  }
  return null;
}

export function btcLabelCandidates(val, tileW) {
  if (!Number.isFinite(val)) return ["—"];
  const full = formatBtc(val);
  const bare = full.replace(/ BTC$/, "");
  const short = [];
  if (val >= 1000) {
    short.push(val.toLocaleString("en-US", { maximumFractionDigits: 1 }));
    short.push(Math.round(val).toLocaleString("en-US"));
    short.push((val / 1000).toFixed(1) + "k");
  } else if (val >= 1) {
    short.push(val.toFixed(3), val.toFixed(2), val.toFixed(1));
  } else if (val >= 0.001) {
    short.push(val.toFixed(4), val.toFixed(3), val.toFixed(2));
  } else {
    short.push(val.toFixed(6), val.toFixed(5), val.toFixed(4), val.toFixed(3));
  }
  const withUnit = short.map((s) => s + " BTC");
  return tileW < 95 ? [bare, ...short] : [full, ...withUnit, bare, ...short];
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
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

export class BlockAnatomyCanvas {
  constructor(canvas, onSelectTx) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSelectTx = onSelectTx;
    this.txs = [];
    this.blockMeta = null;
    this.metric = "value";
    this.rects = [];
    this.selectedTxid = null;
    this.hoveredTxid = null;
    this.logicalW = 600;
    this.logicalH = 278;

    this._bindEvents();
  }

  _bindEvents() {
    const getPoint = (e) => {
      const box = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - box.left,
        y: e.clientY - box.top,
      };
    };

    this.canvas.addEventListener("mousemove", (e) => {
      const pt = getPoint(e);
      const hit = this.hitTest(pt.x, pt.y);
      const nextId = hit ? hit.item.txid : null;
      if (nextId !== this.hoveredTxid) {
        this.hoveredTxid = nextId;
        this.canvas.style.cursor = nextId ? "pointer" : "default";
        this.render();
      }
    });

    this.canvas.addEventListener("mouseleave", () => {
      if (this.hoveredTxid !== null) {
        this.hoveredTxid = null;
        this.canvas.style.cursor = "default";
        this.render();
      }
    });

    this.canvas.addEventListener("click", (e) => {
      const pt = getPoint(e);
      const hit = this.hitTest(pt.x, pt.y);
      if (hit) {
        this.selectedTxid = hit.item.txid;
        this.render();
        if (this.onSelectTx) this.onSelectTx(hit.item);
      }
    });
  }

  setData(txs, metric = this.metric, selectedTxid = null, blockMeta = null) {
    this.txs = Array.isArray(txs) ? txs : [];
    this.metric = metric;
    this.blockMeta = blockMeta;
    this.selectedTxid = selectedTxid || this.txs[0]?.txid || null;
    this.resizeAndRender();
  }

  setMetric(metric) {
    this.metric = metric;
    this.resizeAndRender();
  }

  setSelectedTxid(txid) {
    this.selectedTxid = txid;
    this.render();
  }

  hitTest(x, y) {
    for (let i = this.rects.length - 1; i >= 0; i--) {
      const r = this.rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  resizeAndRender() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(260, Math.floor(parent.clientWidth));
    const h = Math.max(220, Math.floor(parent.clientHeight || 278));
    this.logicalW = w;
    this.logicalH = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 10;
    this.rects = computeTreemapLayout(
      this.txs,
      { x: pad, y: pad, w: w - pad * 2, h: h - pad * 2 },
      this.metric
    );
    this.render();
  }

  _renderSingleBullionEngraving(ctx, cx, cy, cw, ch, tx) {
    const midX = cx + cw / 2;
    const midY = cy + ch / 2;

    // Concentric horological vault rings
    ctx.save();
    ctx.strokeStyle = "rgba(245, 208, 123, 0.14)";
    ctx.lineWidth = 1;
    for (const radius of [54, 86, 118]) {
      ctx.beginPath();
      ctx.arc(midX, midY, Math.min(radius, Math.min(cw, ch) * 0.44), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle corner engraving ticks
    const tick = 14;
    ctx.strokeStyle = "rgba(245, 208, 123, 0.32)";
    ctx.lineWidth = 1.2;
    const corners = [
      [cx + 14, cy + 14, 1, 1],
      [cx + cw - 14, cy + 14, -1, 1],
      [cx + 14, cy + ch - 14, 1, -1],
      [cx + cw - 14, cy + ch - 14, -1, -1],
    ];
    for (const [x0, y0, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x0, y0 + dy * tick);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + dx * tick, y0);
      ctx.stroke();
    }

    // Centered archival bullion plaque
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F5D07B";
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
    const heightTag = this.blockMeta ? `BLOCK #${Number(this.blockMeta.height).toLocaleString("en-US")} · SOLO COINBASE` : "★ SOLO COINBASE BLOCK";
    ctx.fillText(heightTag, midX, midY - 34);

    ctx.fillStyle = "#FFF8E7";
    ctx.font = '700 34px Georgia, "Palatino Linotype", serif';
    ctx.fillText(formatBtc(tx.totalOutBtc), midX, midY + 2);

    ctx.fillStyle = "rgba(245, 208, 123, 0.78)";
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`TXID ${truncateHash(tx.txid, 12, 10)} · ${tx.vsize} vB`, midX, midY + 36);
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.clearRect(0, 0, w, h);
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.2, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bgGrad.addColorStop(0, "#141926");
    bgGrad.addColorStop(1, "#07090E");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (this.rects.length === 0) {
      ctx.fillStyle = "#8D95A5";
      ctx.font = '500 13px "Inter", -apple-system, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("Loading block transactions…", w / 2, h / 2);
      return;
    }

    const gap = 4;
    const isSoloBlock = this.rects.length === 1;

    for (const r of this.rects) {
      const tx = r.item;
      const pal = getTxPalette(tx);
      const isSelected = tx.txid === this.selectedTxid;
      const isHovered = tx.txid === this.hoveredTxid;

      const cx = r.x + gap / 2;
      const cy = r.y + gap / 2;
      const cw = Math.max(2, r.w - gap);
      const ch = Math.max(2, r.h - gap);

      ctx.save();

      if (isSelected || isHovered) {
        ctx.shadowColor = isSelected ? "rgba(245, 208, 123, 0.55)" : pal.glow;
        ctx.shadowBlur = isSelected ? 16 : 10;
      }

      roundRectPath(ctx, cx, cy, cw, ch, 8);
      const grad = ctx.createLinearGradient(cx, cy, cx, cy + ch);
      grad.addColorStop(0, pal.fillTop);
      grad.addColorStop(1, pal.fillBottom);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle diagonal micro-hatch on Coinbase tile
      if (tx.isCoinbase && cw > 30 && ch > 30) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = "rgba(245, 208, 123, 0.09)";
        ctx.lineWidth = 1;
        for (let d = -ch; d < cw + ch; d += 12) {
          ctx.beginPath();
          ctx.moveTo(cx + d, cy);
          ctx.lineTo(cx + d - ch, cy + ch);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Crisp border
      roundRectPath(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 8);
      ctx.lineWidth = isSelected ? 2.2 : isHovered ? 1.5 : 1;
      ctx.strokeStyle = isSelected ? "#F7D98B" : isHovered ? "#E5B55C" : pal.border;
      ctx.globalAlpha = isSelected ? 1 : isHovered ? 0.95 : 0.62;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Top inner specular highlight
      if (cw > 18 && ch > 18) {
        ctx.beginPath();
        ctx.moveTo(cx + 8, cy + 1.5);
        ctx.lineTo(cx + cw - 8, cy + 1.5);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (isSoloBlock && cw > 220 && ch > 150) {
        this._renderSingleBullionEngraving(ctx, cx, cy, cw, ch, tx);
      } else if (cw >= 34 && ch >= 18) {
        // Hard clip to the tile interior so no glyph can ever touch a border.
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx + 3, cy + 3, Math.max(0, cw - 6), Math.max(0, ch - 6));
        ctx.clip();

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        const padX = cw >= 62 ? 9 : 5;
        const padY = ch >= 36 ? 8 : 4;
        const innerW = cw - padX - Math.max(padX, 6);

        if (cw >= 62 && ch >= 36 && tx.isCoinbase && ch >= 56) {
          ctx.fillStyle = "#F5D07B";
          ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
          const badge = fitTileLabel(ctx, ["★ COINBASE", "COINBASE"], innerW);
          if (badge) ctx.fillText(badge, cx + padX, cy + padY);

          ctx.fillStyle = pal.text;
          ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
          const amt = fitTileLabel(ctx, btcLabelCandidates(tx.totalOutBtc, cw), innerW);
          if (amt) ctx.fillText(amt, cx + padX, cy + padY + 15);
        } else if (cw >= 62 && ch >= 36) {
          ctx.fillStyle = pal.text;
          const fontSize = cw >= 115 && ch >= 56 ? 12.5 : 10.5;
          ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
          const candidates =
            this.metric === "vsize"
              ? [`${tx.vsize.toLocaleString("en-US")} vB`, tx.vsize.toLocaleString("en-US")]
              : btcLabelCandidates(tx.totalOutBtc, cw);
          const primary = fitTileLabel(ctx, candidates, innerW);
          if (primary) ctx.fillText(primary, cx + padX, cy + padY);

          if (ch >= 46) {
            ctx.fillStyle = pal.subtext;
            ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
            const secondary = tx.isCoinbase
              ? fitTileLabel(ctx, ["Block Reward", "Reward"], innerW)
              : fitTileLabel(
                  ctx,
                  [`${tx.feeRate.toFixed(1)} sat/vB`, `${tx.feeRate.toFixed(0)} sat/vB`],
                  innerW
                );
            if (secondary) ctx.fillText(secondary, cx + padX, cy + padY + fontSize + 5);
          }
        } else if (cw >= 40 && ch >= 20) {
          // Small tiles: one compact, unit-free number if it fits cleanly.
          ctx.fillStyle = pal.text;
          ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
          const compact =
            this.metric === "vsize"
              ? tx.vsize.toLocaleString("en-US")
              : tx.totalOutBtc >= 1
                ? tx.totalOutBtc.toFixed(1)
                : tx.totalOutBtc >= 0.01
                  ? tx.totalOutBtc.toFixed(2)
                  : tx.totalOutBtc.toFixed(3);
          if (ctx.measureText(compact).width <= innerW && ch - padY >= 12) {
            ctx.fillText(compact, cx + padX, cy + padY);
          }
        }
        ctx.restore();
      }

      ctx.restore();
    }
  }
}
