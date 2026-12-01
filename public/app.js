// Piyasa Takip - Frontend App (iPhone 13 mini PWA)

const DEFAULT_WATCHLIST = [
  "USDTRY",
  "EURTRY",
  "GR_ALTIN",
  "ATA_LIRA",
  "CEYREK_ALTIN",
  "CRYPTO_BTC",
  "CRYPTO_ETH",
  "STOCK_AAPL",
  "STOCK_NVDA",
  "STOCK_TSLA",
];

const TICKER_IDS = ["USDTRY", "EURTRY", "GR_ALTIN", "ATA_LIRA", "CRYPTO_BTC", "STOCK_NVDA"];

const TAB_TITLES = {
  watchlist: "İzleme Listesi",
  fx_gold: "Döviz & Altın",
  crypto: "Kripto (USD)",
  stocks: "ABD Borsası",
};

const CATEGORY_LABELS = {
  fx: "Döviz",
  gold: "Altın",
  crypto: "Kripto",
  stock: "ABD Borsa",
};

// State
const state = {
  activeTab: "watchlist",
  markets: { fx: [], gold: [], stocks: [], crypto: [] },
  byId: new Map(),
  watchlist: loadJSON("pt_watchlist", DEFAULT_WATCHLIST),
  extraStocks: loadJSON("pt_extra_stocks", []),
  updatedAt: null,
  ws: null,
  wsConnected: false,
  pollTimer: null,
  selectedAssetId: null,
  selectedRange: "1d",
  chartPoints: [],
  scrubIndex: null,
};

// DOM Elements
const els = {
  headerTitle: document.getElementById("headerTitle"),
  liveDot: document.getElementById("liveDot"),
  lastUpdated: document.getElementById("lastUpdated"),
  tickerStrip: document.getElementById("tickerStrip"),
  listContainer: document.getElementById("listContainer"),
  refreshBtn: document.getElementById("refreshBtn"),
  searchOpenBtn: document.getElementById("searchOpenBtn"),
  iosBanner: document.getElementById("iosInstallBanner"),
  iosBannerClose: document.getElementById("iosBannerClose"),
  tabItems: document.querySelectorAll(".tab-item"),

  // Detail Sheet
  detailBackdrop: document.getElementById("detailBackdrop"),
  detailCloseBtn: document.getElementById("detailCloseBtn"),
  detailCloseArea: document.getElementById("detailCloseArea"),
  detailSymbol: document.getElementById("detailSymbol"),
  detailCategory: document.getElementById("detailCategory"),
  detailName: document.getElementById("detailName"),
  detailStarBtn: document.getElementById("detailStarBtn"),
  detailPrice: document.getElementById("detailPrice"),
  detailChange: document.getElementById("detailChange"),
  detailScrubTime: document.getElementById("detailScrubTime"),
  detailChart: document.getElementById("detailChart"),
  chartWrapper: document.getElementById("chartWrapper"),
  chartLoading: document.getElementById("chartLoading"),
  rangePills: document.querySelectorAll(".range-pill"),
  statHigh: document.getElementById("statHigh"),
  statLow: document.getElementById("statLow"),
  statPrev: document.getElementById("statPrev"),
  statCurrency: document.getElementById("statCurrency"),

  // Search Sheet
  searchBackdrop: document.getElementById("searchBackdrop"),
  searchInput: document.getElementById("searchInput"),
  searchClearBtn: document.getElementById("searchClearBtn"),
  searchCloseBtn: document.getElementById("searchCloseBtn"),
  searchResults: document.getElementById("searchResults"),
};

// ---------------------------------------------------------------------------
// Helpers & Formatting
// ---------------------------------------------------------------------------

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function formatPrice(value, currency = "USD", decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return "--";
  const num = Number(value);
  let d = decimals;
  if (currency === "USD" && num < 1 && d < 4) d = 4;
  const formatted = num.toLocaleString("tr-TR", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
  if (currency === "TRY") return `${formatted} ₺`;
  if (currency === "USD") return `$${formatted}`;
  return formatted;
}

function formatPct(pct) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return "0,00%";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function formatChangeAbs(val, currency = "USD", decimals = 2) {
  if (val === null || val === undefined || Number.isNaN(val)) return "";
  const sign = val > 0 ? "+" : val < 0 ? "-" : "";
  const absStr = formatPrice(Math.abs(val), currency, decimals);
  return `${sign}${absStr}`;
}

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatChartDate(ts, range) {
  const d = new Date(ts);
  if (range === "1d") {
    return d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  }
  if (range === "5d") {
    return d.toLocaleString("tr-TR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: range === "1y" ? "numeric" : undefined,
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSparklineSVG(values, isUp) {
  if (!values || values.length < 2) {
    return `<svg width="62" height="26" viewBox="0 0 62 26"><line x1="2" y1="13" x2="60" y2="13" stroke="rgba(255,255,255,0.2)" stroke-width="1.4" stroke-dasharray="2 2"/></svg>`;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 62;
  const h = 24;
  const padY = 3;
  const coords = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2;
    const y = h - padY - ((v - min) / span) * (h - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const stroke = isUp ? "#22c55e" : "#ef4444";
  return `<svg width="${w}" height="26" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <polyline fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(" ")}"/>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Data Fetching & Binance Live WebSocket
// ---------------------------------------------------------------------------

async function fetchMarkets(showSpin = false) {
  if (showSpin) els.refreshBtn.classList.add("spinning");
  try {
    const extraParam = state.extraStocks.length
      ? `?extra=${encodeURIComponent(state.extraStocks.join(","))}`
      : "";
    const resp = await fetch(`/api/markets${extraParam}`, { cache: "no-store" });
    if (!resp.ok) throw new Error("API error");
    const data = await resp.json();

    state.markets = {
      fx: data.fx || [],
      gold: data.gold || [],
      stocks: data.stocks || [],
      crypto: data.crypto || [],
    };
    state.updatedAt = data.updatedAt || Date.now();

    const prevMap = state.byId;
    const nextMap = new Map();
    [...state.markets.fx, ...state.markets.gold, ...state.markets.stocks, ...state.markets.crypto].forEach(
      (item) => {
        // Preserve fresher WebSocket price for crypto if available
        if (item.category === "crypto" && state.wsConnected && prevMap.has(item.id)) {
          const old = prevMap.get(item.id);
          if (old._wsTs && Date.now() - old._wsTs < 5000) {
            item.price = old.price;
            item.change = old.change;
            item.changePct = old.changePct;
            item.high = old.high;
            item.low = old.low;
            item._wsTs = old._wsTs;
          }
        }
        nextMap.set(item.id, item);
      }
    );
    state.byId = nextMap;

    els.liveDot.classList.remove("offline");
    updateStatusText();
    renderTickerStrip();
    renderActiveTab();
    if (state.selectedAssetId && state.scrubIndex === null) {
      updateDetailLiveValues();
    }

    // Connect Binance WS once we have crypto pairs
    if (!state.ws && state.markets.crypto.length > 0) {
      connectBinanceWS();
    }
  } catch (err) {
    els.liveDot.classList.add("offline");
    els.lastUpdated.textContent = "Bağlantı hatası";
  } finally {
    if (showSpin) {
      setTimeout(() => els.refreshBtn.classList.remove("spinning"), 300);
    }
  }
}

function updateStatusText() {
  const t = state.updatedAt ? formatTime(state.updatedAt) : "--:--";
  els.lastUpdated.textContent = state.wsConnected ? `Canlı • ${t}` : `Güncellendi • ${t}`;
}

function connectBinanceWS() {
  const pairs = state.markets.crypto
    .map((c) => c.pair)
    .filter(Boolean)
    .map((p) => `${p.toLowerCase()}@miniTicker`);
  if (!pairs.length) return;

  const url = `wss://stream.binance.com:9443/stream?streams=${pairs.join("/")}`;
  try {
    const ws = new WebSocket(url);
    state.ws = ws;

    ws.onopen = () => {
      state.wsConnected = true;
      updateStatusText();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const d = msg.data;
        if (!d || !d.s) return;
        const pair = d.s;
        const sym = pair.replace(/USDT$/, "");
        const id = `CRYPTO_${sym}`;
        const asset = state.byId.get(id);
        if (!asset) return;

        const newPrice = parseFloat(d.c);
        const openPrice = parseFloat(d.o);
        const high = parseFloat(d.h);
        const low = parseFloat(d.l);
        if (Number.isNaN(newPrice)) return;

        const oldPrice = asset.price;
        asset.price = newPrice;
        asset.prevClose = openPrice;
        asset.change = newPrice - openPrice;
        asset.changePct = openPrice ? ((newPrice - openPrice) / openPrice) * 100 : 0;
        asset.high = high;
        asset.low = low;
        asset._wsTs = Date.now();

        updateAssetDOMInPlace(asset, oldPrice);
        if (state.selectedAssetId === id && state.scrubIndex === null) {
          updateDetailLiveValues();
        }
      } catch {}
    };

    ws.onclose = () => {
      state.wsConnected = false;
      state.ws = null;
      updateStatusText();
      setTimeout(() => {
        if (document.visibilityState === "visible") connectBinanceWS();
      }, 5000);
    };

    ws.onerror = () => {
      ws.close();
    };
  } catch {}
}

function updateAssetDOMInPlace(asset, oldPrice) {
  const dirClass =
    asset.price > oldPrice ? "flash-up" : asset.price < oldPrice ? "flash-down" : "";
  const formattedPrice = formatPrice(asset.price, asset.currency, asset.decimals);
  const formattedPct = formatPct(asset.changePct);
  const pctClass = asset.changePct > 0 ? "up" : asset.changePct < 0 ? "down" : "flat";

  // Update list row if visible
  const priceEl = document.querySelector(`[data-price-id="${asset.id}"]`);
  if (priceEl) {
    priceEl.textContent = formattedPrice;
    if (dirClass) {
      priceEl.classList.remove("flash-up", "flash-down");
      void priceEl.offsetWidth;
      priceEl.classList.add(dirClass);
      setTimeout(() => priceEl.classList.remove(dirClass), 450);
    }
  }
  const pctEl = document.querySelector(`[data-pct-id="${asset.id}"]`);
  if (pctEl) {
    pctEl.textContent = formattedPct;
    pctEl.className = `pct-pill ${pctClass}`;
  }

  // Update ticker chip if present
  const chipPrice = document.querySelector(`[data-chip-price="${asset.id}"]`);
  if (chipPrice) chipPrice.textContent = formattedPrice;
  const chipPct = document.querySelector(`[data-chip-pct="${asset.id}"]`);
  if (chipPct) {
    chipPct.textContent = formattedPct;
    chipPct.className = `ticker-chip-pct ${asset.changePct >= 0 ? "up" : "down"}`;
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderTickerStrip() {
  const chips = TICKER_IDS.map((id) => state.byId.get(id)).filter(Boolean);
  if (!chips.length) return;

  els.tickerStrip.innerHTML = chips
    .map((a) => {
      const cls = a.changePct >= 0 ? "up" : "down";
      return `
        <div class="ticker-chip" data-open-id="${a.id}">
          <div class="ticker-chip-top">
            <span>${escapeHtml(a.symbol)}</span>
            <span class="ticker-chip-pct ${cls}" data-chip-pct="${a.id}">${formatPct(a.changePct)}</span>
          </div>
          <div class="ticker-chip-price" data-chip-price="${a.id}">${formatPrice(a.price, a.currency, a.decimals)}</div>
        </div>
      `;
    })
    .join("");
}

function renderAssetRow(a, showTag = false) {
  const pctClass = a.changePct > 0 ? "up" : a.changePct < 0 ? "down" : "flat";
  const tagHtml = showTag
    ? `<span class="asset-tag ${a.category === "gold" ? "gold" : ""}">${CATEGORY_LABELS[a.category] || ""}</span>`
    : "";
  return `
    <div class="asset-row" data-open-id="${a.id}">
      <div class="asset-meta">
        <div class="asset-sym-line">
          <span class="asset-sym">${escapeHtml(a.symbol)}</span>
          ${tagHtml}
        </div>
        <div class="asset-name">${escapeHtml(a.name)}</div>
      </div>
      <div class="asset-spark">${buildSparklineSVG(a.sparkline, a.changePct >= 0)}</div>
      <div class="asset-price-col">
        <span class="asset-price" data-price-id="${a.id}">${formatPrice(a.price, a.currency, a.decimals)}</span>
        <span class="pct-pill ${pctClass}" data-pct-id="${a.id}">${formatPct(a.changePct)}</span>
      </div>
    </div>
  `;
}

function renderActiveTab() {
  els.headerTitle.textContent = TAB_TITLES[state.activeTab] || "Piyasa Takip";

  if (state.activeTab === "watchlist") {
    const items = state.watchlist.map((id) => state.byId.get(id)).filter(Boolean);
    if (!items.length) {
      els.listContainer.innerHTML = `
        <div class="empty-state">
          <p>İzleme listeniz boş. Arama butonundan hisse, kripto, döviz veya altın ekleyebilirsiniz.</p>
          <button class="primary-btn" id="emptySearchBtn">Varlık Ara ve Ekle</button>
        </div>
      `;
      document.getElementById("emptySearchBtn")?.addEventListener("click", openSearchSheet);
      return;
    }
    els.listContainer.innerHTML =
      `<div class="section-header"><span>Favorilerim (${items.length})</span><span class="section-badge">Canlı</span></div>` +
      items.map((a) => renderAssetRow(a, true)).join("");
    return;
  }

  if (state.activeTab === "fx_gold") {
    const fxHtml =
      `<div class="section-header"><span>Döviz Kurları</span></div>` +
      state.markets.fx.map((a) => renderAssetRow(a, false)).join("");
    const goldHtml =
      `<div class="section-header"><span>Altın &amp; Değerli Madenler</span></div>` +
      state.markets.gold.map((a) => renderAssetRow(a, false)).join("");
    els.listContainer.innerHTML = fxHtml + goldHtml;
    return;
  }

  if (state.activeTab === "crypto") {
    const badge = state.wsConnected ? `<span class="section-badge">WebSocket Canlı</span>` : "";
    els.listContainer.innerHTML =
      `<div class="section-header"><span>Kripto Paralar (USD)</span>${badge}</div>` +
      state.markets.crypto.map((a) => renderAssetRow(a, false)).join("");
    return;
  }

  if (state.activeTab === "stocks") {
    els.listContainer.innerHTML =
      `<div class="section-header"><span>Amerikan Borsaları (USD)</span></div>` +
      state.markets.stocks.map((a) => renderAssetRow(a, false)).join("");
  }
}

// ---------------------------------------------------------------------------
// Watchlist Management
// ---------------------------------------------------------------------------

function toggleWatchlist(assetId, symbolIfStock = null) {
  const idx = state.watchlist.indexOf(assetId);
  if (idx >= 0) {
    state.watchlist.splice(idx, 1);
  } else {
    state.watchlist.unshift(assetId);
    if (symbolIfStock && assetId.startsWith("STOCK_")) {
      const sym = symbolIfStock.toUpperCase();
      if (!state.extraStocks.includes(sym)) {
        state.extraStocks.push(sym);
        saveJSON("pt_extra_stocks", state.extraStocks);
        fetchMarkets(false);
      }
    }
  }
  saveJSON("pt_watchlist", state.watchlist);
  updateDetailStarUI();
  if (state.activeTab === "watchlist") renderActiveTab();
}

function updateDetailStarUI() {
  if (!state.selectedAssetId) return;
  const starred = state.watchlist.includes(state.selectedAssetId);
  els.detailStarBtn.classList.toggle("starred", starred);
}

// ---------------------------------------------------------------------------
// Detail Sheet & Interactive Touch Chart
// ---------------------------------------------------------------------------

function openDetailSheet(assetId) {
  const asset = state.byId.get(assetId);
  if (!asset) return;

  state.selectedAssetId = assetId;
  state.selectedRange = "1d";
  state.scrubIndex = null;

  els.detailSymbol.textContent = asset.symbol;
  els.detailCategory.textContent = CATEGORY_LABELS[asset.category] || "";
  els.detailName.textContent = asset.name;
  els.statCurrency.textContent = asset.currency === "TRY" ? "Türk Lirası (₺)" : "ABD Doları ($)";
  updateDetailStarUI();
  updateDetailLiveValues();

  els.rangePills.forEach((p) => p.classList.toggle("active", p.dataset.range === "1d"));
  els.detailBackdrop.classList.remove("hidden");

  loadDetailChart(asset, "1d");
}

function closeDetailSheet() {
  els.detailBackdrop.classList.add("hidden");
  state.selectedAssetId = null;
  state.chartPoints = [];
  state.scrubIndex = null;
}

function updateDetailLiveValues() {
  const asset = state.byId.get(state.selectedAssetId);
  if (!asset) return;

  els.detailPrice.textContent = formatPrice(asset.price, asset.currency, asset.decimals);
  const absCh = formatChangeAbs(asset.change, asset.currency, asset.decimals);
  const pctCh = formatPct(asset.changePct);
  els.detailChange.textContent = `${absCh} (${pctCh})`;
  els.detailChange.className = `detail-change ${asset.changePct >= 0 ? "up" : "down"}`;
  els.detailScrubTime.textContent = "Canlı";

  els.statHigh.textContent = formatPrice(asset.high, asset.currency, asset.decimals);
  els.statLow.textContent = formatPrice(asset.low, asset.currency, asset.decimals);
  els.statPrev.textContent = formatPrice(asset.prevClose, asset.currency, asset.decimals);
}

async function loadDetailChart(asset, rangeKey) {
  els.chartLoading.classList.remove("hidden");
  state.chartPoints = [];
  state.scrubIndex = null;
  try {
    const url = `/api/chart?id=${encodeURIComponent(asset.id)}&category=${encodeURIComponent(
      asset.category
    )}&range=${encodeURIComponent(rangeKey)}`;
    const resp = await fetch(url);
    const data = await resp.json();
    state.chartPoints = data.points || [];
    drawChart();
  } catch {
    state.chartPoints = [];
    drawChart();
  } finally {
    els.chartLoading.classList.add("hidden");
  }
}

function drawChart() {
  const canvas = els.detailChart;
  const rect = els.chartWrapper.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(280, Math.floor(rect.width));
  const h = Math.max(160, Math.floor(rect.height));

  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const pts = state.chartPoints;
  if (!pts || pts.length < 2) {
    ctx.fillStyle = "#8b93a5";
    ctx.font = "13px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Grafik verisi bulunamadı", w / 2, h / 2);
    return;
  }

  const values = pts.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const padL = 8;
  const padR = 8;
  const padT = 18;
  const padB = 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const firstVal = values[0];
  const lastVal = values[values.length - 1];
  const isUp = lastVal >= firstVal;
  const lineColor = isUp ? "#22c55e" : "#ef4444";

  const xOf = (i) => padL + (i / (pts.length - 1)) * plotW;
  const yOf = (v) => padT + plotH - ((v - min) / span) * plotH;

  // Baseline dashed line (first value)
  const baseY = yOf(firstVal);
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, baseY);
  ctx.lineTo(w - padR, baseY);
  ctx.stroke();
  ctx.restore();

  // Gradient fill
  const grad = ctx.createLinearGradient(0, padT, 0, h);
  grad.addColorStop(0, isUp ? "rgba(34,197,94,0.28)" : "rgba(239,68,68,0.28)");
  grad.addColorStop(1, "rgba(0,0,0,0)");

  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = xOf(i);
    const y = yOf(p.v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(pts.length - 1), h);
  ctx.lineTo(xOf(0), h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Main price line
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = xOf(i);
    const y = yOf(p.v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();

  // Crosshair if scrubbing
  if (state.scrubIndex !== null && pts[state.scrubIndex]) {
    const idx = state.scrubIndex;
    const cx = xOf(idx);
    const cy = yOf(pts[idx].v);

    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 6);
    ctx.lineTo(cx, h - 6);
    ctx.stroke();

    ctx.fillStyle = lineColor;
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function handleChartScrub(clientX) {
  const pts = state.chartPoints;
  const asset = state.byId.get(state.selectedAssetId);
  if (!pts || pts.length < 2 || !asset) return;

  const rect = els.chartWrapper.getBoundingClientRect();
  const rel = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const idx = Math.round(rel * (pts.length - 1));
  state.scrubIndex = idx;

  const pt = pts[idx];
  const base = pts[0].v;
  const diff = pt.v - base;
  const pct = base ? (diff / base) * 100 : 0;

  els.detailPrice.textContent = formatPrice(pt.v, asset.currency, asset.decimals);
  els.detailChange.textContent = `${formatChangeAbs(diff, asset.currency, asset.decimals)} (${formatPct(pct)})`;
  els.detailChange.className = `detail-change ${diff >= 0 ? "up" : "down"}`;
  els.detailScrubTime.textContent = formatChartDate(pt.t, state.selectedRange);

  drawChart();
}

function endChartScrub() {
  if (state.scrubIndex === null) return;
  state.scrubIndex = null;
  updateDetailLiveValues();
  drawChart();
}

// ---------------------------------------------------------------------------
// Search Sheet
// ---------------------------------------------------------------------------

let searchDebounce = null;

function openSearchSheet() {
  els.searchBackdrop.classList.remove("hidden");
  setTimeout(() => els.searchInput.focus(), 80);
}

function closeSearchSheet() {
  els.searchBackdrop.classList.add("hidden");
  els.searchInput.blur();
}

async function performSearch(query) {
  const q = query.trim();
  els.searchClearBtn.classList.toggle("hidden", !q);
  if (!q) {
    els.searchResults.innerHTML = `
      <div class="search-hint">
        ABD hisseleri (örn. <strong>NVDA</strong>, <strong>PLTR</strong>, <strong>COIN</strong>), kripto paralar, döviz veya altın arayarak izleme listenize ekleyebilirsiniz.
      </div>`;
    return;
  }

  els.searchResults.innerHTML = `<div class="search-hint">Aranıyor...</div>`;
  try {
    const resp = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await resp.json();
    const results = data.results || [];
    if (!results.length) {
      els.searchResults.innerHTML = `<div class="search-hint">"${escapeHtml(q)}" için sonuç bulunamadı.</div>`;
      return;
    }

    els.searchResults.innerHTML = results
      .map((r) => {
        const added = state.watchlist.includes(r.id);
        return `
          <div class="search-row">
            <div class="search-row-info" data-search-open="${r.id}" data-search-sym="${escapeHtml(r.symbol)}" data-search-cat="${r.category}">
              <div class="search-row-sym">${escapeHtml(r.symbol)}</div>
              <div class="search-row-sub">${escapeHtml(r.name)} • ${escapeHtml(r.exchange)}</div>
            </div>
            <button
              class="add-watch-btn ${added ? "added" : ""}"
              data-watch-toggle="${r.id}"
              data-watch-sym="${escapeHtml(r.symbol)}"
            >${added ? "★ Listede" : "+ Ekle"}</button>
          </div>
        `;
      })
      .join("");
  } catch {
    els.searchResults.innerHTML = `<div class="search-hint">Arama sırasında hata oluştu.</div>`;
  }
}

// ---------------------------------------------------------------------------
// Event Listeners & Init
// ---------------------------------------------------------------------------

function setupEvents() {
  // Bottom Tab switching
  els.tabItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab;
      els.tabItems.forEach((b) => {
        const active = b.dataset.tab === state.activeTab;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderActiveTab();
      document.getElementById("mainContent").scrollTop = 0;
    });
  });

  // Delegated click for opening detail sheet
  document.addEventListener("click", (e) => {
    const openEl = e.target.closest("[data-open-id]");
    if (openEl) {
      openDetailSheet(openEl.dataset.openId);
      return;
    }

    const toggleBtn = e.target.closest("[data-watch-toggle]");
    if (toggleBtn) {
      const id = toggleBtn.dataset.watchToggle;
      const sym = toggleBtn.dataset.watchSym;
      toggleWatchlist(id, sym);
      const added = state.watchlist.includes(id);
      toggleBtn.classList.toggle("added", added);
      toggleBtn.textContent = added ? "★ Listede" : "+ Ekle";
      return;
    }

    const searchOpen = e.target.closest("[data-search-open]");
    if (searchOpen) {
      const id = searchOpen.dataset.searchOpen;
      const sym = searchOpen.dataset.searchSym;
      closeSearchSheet();
      if (state.byId.has(id)) {
        openDetailSheet(id);
      } else if (id.startsWith("STOCK_")) {
        // Add to extra stocks, fetch immediately, then open
        if (!state.extraStocks.includes(sym)) {
          state.extraStocks.push(sym);
          saveJSON("pt_extra_stocks", state.extraStocks);
        }
        fetchMarkets(true).then(() => {
          if (state.byId.has(id)) openDetailSheet(id);
        });
      }
    }
  });

  // Header buttons
  els.refreshBtn.addEventListener("click", () => fetchMarkets(true));
  els.searchOpenBtn.addEventListener("click", openSearchSheet);

  // Detail Sheet controls
  els.detailCloseBtn.addEventListener("click", closeDetailSheet);
  els.detailCloseArea.addEventListener("click", closeDetailSheet);
  els.detailBackdrop.addEventListener("click", (e) => {
    if (e.target === els.detailBackdrop) closeDetailSheet();
  });
  els.detailStarBtn.addEventListener("click", () => {
    if (state.selectedAssetId) {
      const asset = state.byId.get(state.selectedAssetId);
      toggleWatchlist(state.selectedAssetId, asset?.symbol);
    }
  });

  els.rangePills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const range = pill.dataset.range;
      if (range === state.selectedRange) return;
      state.selectedRange = range;
      els.rangePills.forEach((p) => p.classList.toggle("active", p.dataset.range === range));
      const asset = state.byId.get(state.selectedAssetId);
      if (asset) loadDetailChart(asset, range);
    });
  });

  // Interactive Chart Touch & Pointer Scrubbing
  let scrubbing = false;
  els.chartWrapper.addEventListener("pointerdown", (e) => {
    scrubbing = true;
    els.chartWrapper.setPointerCapture(e.pointerId);
    handleChartScrub(e.clientX);
  });
  els.chartWrapper.addEventListener("pointermove", (e) => {
    if (scrubbing) handleChartScrub(e.clientX);
  });
  els.chartWrapper.addEventListener("pointerup", () => {
    scrubbing = false;
    endChartScrub();
  });
  els.chartWrapper.addEventListener("pointercancel", () => {
    scrubbing = false;
    endChartScrub();
  });

  // Search Sheet controls
  els.searchCloseBtn.addEventListener("click", closeSearchSheet);
  els.searchBackdrop.addEventListener("click", (e) => {
    if (e.target === els.searchBackdrop) closeSearchSheet();
  });
  els.searchClearBtn.addEventListener("click", () => {
    els.searchInput.value = "";
    performSearch("");
    els.searchInput.focus();
  });
  els.searchInput.addEventListener("input", (e) => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => performSearch(e.target.value), 260);
  });

  // iOS Safari Add-to-Home-Screen tip
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const dismissed = localStorage.getItem("pt_ios_tip_dismissed") === "1";
  if (isIOS && !isStandalone && !dismissed) {
    els.iosBanner.classList.remove("hidden");
  }
  els.iosBannerClose.addEventListener("click", () => {
    els.iosBanner.classList.add("hidden");
    localStorage.setItem("pt_ios_tip_dismissed", "1");
  });

  // Pause polling in background, refresh immediately on foreground
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchMarkets(false);
      if (!state.ws) connectBinanceWS();
    }
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

function start() {
  setupEvents();
  registerServiceWorker();
  fetchMarkets(false);
  state.pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") {
      fetchMarkets(false);
    }
  }, 10000);
}

start();
