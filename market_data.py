"""
Shared live market data providers and payload builders for Piyasa Takip.
Used by both local dev server (server.py) and Vercel Serverless Functions (api/*.py).
Zero external dependencies (Python 3 standard library only).
"""

import concurrent.futures
import json
import math
import ssl
import threading
import time
import urllib.parse
import urllib.request

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

SSL_CTX = ssl.create_default_context()
TROY_OZ_GRAMS = 31.1034768

_CACHE = {}
_CACHE_LOCK = threading.Lock()


def cache_get(key, max_age):
    with _CACHE_LOCK:
        entry = _CACHE.get(key)
        if entry and (time.time() - entry["ts"]) < max_age:
            return entry["data"]
    return None


def cache_set(key, data):
    with _CACHE_LOCK:
        _CACHE[key] = {"ts": time.time(), "data": data}


def http_json(url, timeout=8, data=None, headers=None):
    req_headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json,text/plain,*/*",
    }
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw)


def parse_tr_number(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace("%", "").replace("$", "").replace("₺", "").replace(" ", "")
    if not s:
        return None
    if "." in s and "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def downsample(values, target=24):
    clean = [v for v in values if v is not None and not math.isnan(v)]
    if len(clean) <= target:
        return clean
    step = (len(clean) - 1) / (target - 1)
    return [clean[round(i * step)] for i in range(target)]


# ---------------------------------------------------------------------------
# Catalog
# ---------------------------------------------------------------------------

FX_CONFIG = [
    {"id": "USDTRY", "tkey": "USD", "symbol": "USD/TL", "name": "Amerikan Doları", "currency": "TRY", "decimals": 4},
    {"id": "EURTRY", "tkey": "EUR", "symbol": "EUR/TL", "name": "Euro", "currency": "TRY", "decimals": 4},
    {"id": "GBPTRY", "tkey": "GBP", "symbol": "GBP/TL", "name": "İngiliz Sterlini", "currency": "TRY", "decimals": 4},
    {"id": "CHFTRY", "tkey": "CHF", "symbol": "CHF/TL", "name": "İsviçre Frangı", "currency": "TRY", "decimals": 4},
]

GOLD_CONFIG = [
    {"id": "GR_ALTIN", "tkey": "gram-altin", "symbol": "GR ALTIN", "name": "Gram Altın", "currency": "TRY", "decimals": 2},
    {"id": "ATA_LIRA", "tkey": "ata-altin", "symbol": "ATA LİRA", "name": "Ata Lira (Cumhuriyet)", "currency": "TRY", "decimals": 0},
    {"id": "CEYREK_ALTIN", "tkey": "ceyrek-altin", "symbol": "ÇEYREK", "name": "Çeyrek Altın", "currency": "TRY", "decimals": 0},
    {"id": "YARIM_ALTIN", "tkey": "yarim-altin", "symbol": "YARIM", "name": "Yarım Altın", "currency": "TRY", "decimals": 0},
    {"id": "TAM_ALTIN", "tkey": "tam-altin", "symbol": "TAM ALTIN", "name": "Tam Altın", "currency": "TRY", "decimals": 0},
    {"id": "ONS_ALTIN", "tkey": "ons", "symbol": "ONS ALTIN", "name": "Ons Altın (XAU/USD)", "currency": "USD", "decimals": 2},
    {"id": "GR_GUMUS", "tkey": "gumus", "symbol": "GR GÜMÜŞ", "name": "Gram Gümüş", "currency": "TRY", "decimals": 2},
]

DEFAULT_STOCKS = [
    "AAPL", "NVDA", "MSFT", "TSLA", "AMZN", "GOOGL", "META", "AMD", "NFLX", "SPY", "QQQ"
]

DEFAULT_CRYPTO = [
    {"symbol": "BTC", "pair": "BTCUSDT", "name": "Bitcoin"},
    {"symbol": "ETH", "pair": "ETHUSDT", "name": "Ethereum"},
    {"symbol": "SOL", "pair": "SOLUSDT", "name": "Solana"},
    {"symbol": "BNB", "pair": "BNBUSDT", "name": "BNB"},
    {"symbol": "XRP", "pair": "XRPUSDT", "name": "XRP"},
    {"symbol": "DOGE", "pair": "DOGEUSDT", "name": "Dogecoin"},
    {"symbol": "ADA", "pair": "ADAUSDT", "name": "Cardano"},
    {"symbol": "AVAX", "pair": "AVAXUSDT", "name": "Avalanche"},
    {"symbol": "LINK", "pair": "LINKUSDT", "name": "Chainlink"},
    {"symbol": "SUI", "pair": "SUIUSDT", "name": "Sui"},
]


# ---------------------------------------------------------------------------
# Providers
# ---------------------------------------------------------------------------

def fetch_truncgil():
    cached = cache_get("truncgil", 12)
    if cached is not None:
        return cached
    try:
        data = http_json("https://finans.truncgil.com/today.json", timeout=6)
        cache_set("truncgil", data)
        return data
    except Exception:
        return {}


def fetch_tradingview_stocks(symbols):
    sym_list = sorted(set(s.upper() for s in symbols if s))
    cache_key = "tv_stocks:" + ",".join(sym_list)
    cached = cache_get(cache_key, 10)
    if cached is not None:
        return cached

    payload = json.dumps({
        "filter": [{"left": "name", "operation": "in_range", "right": sym_list}],
        "options": {"lang": "en"},
        "markets": ["america"],
        "columns": ["name", "description", "close", "change", "change_abs", "high", "low", "open", "currency", "type"],
        "range": [0, max(50, len(sym_list) * 2)],
    }).encode("utf-8")

    try:
        resp = http_json(
            "https://scanner.tradingview.com/america/scan",
            timeout=7,
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        by_sym = {}
        for row in resp.get("data", []):
            d = row.get("d", [])
            if len(d) < 9:
                continue
            sym = str(d[0]).upper()
            exchange = (row.get("s") or "").split(":")[0]
            if sym in by_sym and exchange not in ("NASDAQ", "NYSE", "AMEX"):
                continue
            price = d[2]
            change_pct = d[3] if d[3] is not None else 0.0
            change_abs = d[4] if d[4] is not None else 0.0
            high = d[5] if d[5] is not None else price
            low = d[6] if d[6] is not None else price
            prev_close = (price - change_abs) if (price is not None and change_abs is not None) else price
            by_sym[sym] = {
                "symbol": sym,
                "name": d[1] or sym,
                "price": price,
                "changePct": change_pct,
                "change": change_abs,
                "high": high,
                "low": low,
                "prevClose": prev_close,
                "currency": "USD",
            }
        cache_set(cache_key, by_sym)
        return by_sym
    except Exception:
        return {}


def fetch_cnbc_chart(symbol, range_key="1d"):
    range_map = {
        "1d": "1D",
        "5d": "5D",
        "1mo": "1M",
        "3mo": "3M",
        "1y": "1Y",
    }
    cnbc_range = range_map.get(range_key, "1D")
    cache_key = f"cnbc_c:{symbol}:{cnbc_range}"
    cached = cache_get(cache_key, 30 if cnbc_range == "1D" else 180)
    if cached is not None:
        return cached

    url = f"https://ts-api.cnbc.com/harmony/app/charts/{cnbc_range}.json?symbol={urllib.parse.quote(symbol)}"
    try:
        data = http_json(url, timeout=7)
        bars = data.get("barData", {}).get("priceBars") or []
        points = []
        for b in bars:
            t = b.get("tradeTimeinMills")
            c = b.get("close")
            if t is not None and c is not None:
                try:
                    points.append({"t": int(t), "v": float(c)})
                except (ValueError, TypeError):
                    pass
        cache_set(cache_key, points)
        return points
    except Exception:
        return []


def fetch_binance_tickers(pairs):
    """Fetch 24hr stats from Binance (tries global + data-api mirror for US serverless regions)."""
    cache_key = "bn_24hr:" + ",".join(sorted(pairs))
    cached = cache_get(cache_key, 8)
    if cached is not None:
        return cached

    symbols_param = urllib.parse.quote(json.dumps(pairs, separators=(",", ":")))
    hosts = [
        "https://data-api.binance.vision",
        "https://api.binance.com",
    ]
    for host in hosts:
        url = f"{host}/api/v3/ticker/24hr?symbols={symbols_param}"
        try:
            rows = http_json(url, timeout=6)
            by_pair = {}
            for row in rows:
                pair = row.get("symbol")
                price = float(row.get("lastPrice", 0))
                open_price = float(row.get("openPrice", price))
                change = float(row.get("priceChange", 0))
                change_pct = float(row.get("priceChangePercent", 0))
                high = float(row.get("highPrice", price))
                low = float(row.get("lowPrice", price))
                by_pair[pair] = {
                    "price": price,
                    "prevClose": open_price,
                    "change": change,
                    "changePct": change_pct,
                    "high": high,
                    "low": low,
                }
            if by_pair:
                cache_set(cache_key, by_pair)
                return by_pair
        except Exception:
            continue
    return {}


def fetch_binance_klines(pair, range_key="1d"):
    """Fetch historical klines (uses data-api.binance.vision first so US Vercel regions never get 451 geo-blocked!)."""
    range_map = {
        "1d": ("15m", 96),
        "5d": ("1h", 120),
        "1mo": ("4h", 180),
        "3mo": ("1d", 90),
        "1y": ("1d", 365),
    }
    interval, limit = range_map.get(range_key, ("15m", 96))
    cache_key = f"bn_k:{pair}:{range_key}"
    cached = cache_get(cache_key, 25 if range_key == "1d" else 180)
    if cached is not None:
        return cached

    hosts = [
        "https://data-api.binance.vision",
        "https://api.binance.com",
    ]
    for host in hosts:
        try:
            url = f"{host}/api/v3/klines?symbol={pair}&interval={interval}&limit={limit}"
            rows = http_json(url, timeout=7)
            points = [{"t": int(r[0]), "v": float(r[4])} for r in rows]
            if points:
                cache_set(cache_key, points)
                return points
        except Exception:
            continue
    return []


def scale_series_to_price(points, target_price):
    if not points or not target_price:
        return points
    last_v = points[-1]["v"]
    if not last_v:
        return points
    factor = target_price / last_v
    return [{"t": p["t"], "v": p["v"] * factor} for p in points]


# ---------------------------------------------------------------------------
# Payload Builders
# ---------------------------------------------------------------------------

def build_markets_payload(extra_stocks=None):
    extra_clean = [
        s.strip().upper()
        for s in (extra_stocks or [])
        if s.strip() and s.strip().isalnum() and len(s.strip()) <= 8
    ]
    all_stock_syms = list(DEFAULT_STOCKS)
    for s in extra_clean:
        if s not in all_stock_syms:
            all_stock_syms.append(s)

    crypto_pairs = [c["pair"] for c in DEFAULT_CRYPTO]
    proxy_pairs = ["USDTTRY", "EURUSDT", "PAXGUSDT"]

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        f_truncgil = pool.submit(fetch_truncgil)
        f_stocks = pool.submit(fetch_tradingview_stocks, all_stock_syms)
        f_bn_tickers = pool.submit(fetch_binance_tickers, crypto_pairs)

        f_bn_sparks = {
            pool.submit(fetch_binance_klines, p, "1d"): p
            for p in (crypto_pairs + proxy_pairs)
        }
        f_stock_sparks = {
            pool.submit(fetch_cnbc_chart, sym, "1d"): sym
            for sym in all_stock_syms
        }

        truncgil = f_truncgil.result() or {}
        tv_stocks = f_stocks.result() or {}
        bn_tickers = f_bn_tickers.result() or {}

        bn_sparks = {}
        for fut, pair in f_bn_sparks.items():
            try:
                pts = fut.result() or []
                bn_sparks[pair] = downsample([p["v"] for p in pts], 24)
            except Exception:
                bn_sparks[pair] = []

        stock_sparks = {}
        for fut, sym in f_stock_sparks.items():
            try:
                pts = fut.result() or []
                stock_sparks[sym] = downsample([p["v"] for p in pts], 24)
            except Exception:
                stock_sparks[sym] = []

    usdtry_spark = bn_sparks.get("USDTTRY", [])
    eurusd_spark = bn_sparks.get("EURUSDT", [])
    paxg_spark = bn_sparks.get("PAXGUSDT", [])

    eurtry_spark = [
        usdtry_spark[i] * eurusd_spark[i]
        for i in range(min(len(usdtry_spark), len(eurusd_spark)))
    ]
    goldtry_spark = [
        (paxg_spark[i] / TROY_OZ_GRAMS) * usdtry_spark[i]
        for i in range(min(len(paxg_spark), len(usdtry_spark)))
    ]

    fx_list = []
    for fx in FX_CONFIG:
        row = truncgil.get(fx["tkey"])
        if not isinstance(row, dict):
            continue
        price = parse_tr_number(row.get("Satış")) or parse_tr_number(row.get("Alış"))
        if price is None:
            continue
        pct = parse_tr_number(row.get("Değişim")) or 0.0
        prev_close = price / (1.0 + pct / 100.0) if (1.0 + pct / 100.0) != 0 else price
        change = price - prev_close
        spark = usdtry_spark if fx["id"] == "USDTRY" else (eurtry_spark if fx["id"] == "EURTRY" else usdtry_spark)
        if spark and spark[-1]:
            scale = price / spark[-1]
            spark = [v * scale for v in spark]
        high = max(spark) if spark else price
        low = min(spark) if spark else price

        fx_list.append({
            "id": fx["id"],
            "symbol": fx["symbol"],
            "name": fx["name"],
            "category": "fx",
            "currency": fx["currency"],
            "decimals": fx["decimals"],
            "price": price,
            "prevClose": prev_close,
            "change": change,
            "changePct": pct,
            "high": max(high, price),
            "low": min(low, price),
            "sparkline": spark,
        })

    gold_list = []
    for g in GOLD_CONFIG:
        row = truncgil.get(g["tkey"])
        if not isinstance(row, dict):
            continue
        price = parse_tr_number(row.get("Satış")) or parse_tr_number(row.get("Alış"))
        if price is None:
            continue
        pct = parse_tr_number(row.get("Değişim")) or 0.0
        prev_close = price / (1.0 + pct / 100.0) if (1.0 + pct / 100.0) != 0 else price
        change = price - prev_close
        base_spark = paxg_spark if g["id"] == "ONS_ALTIN" else goldtry_spark
        spark = []
        if base_spark and base_spark[-1]:
            scale = price / base_spark[-1]
            spark = [v * scale for v in base_spark]
        high = max(spark) if spark else price
        low = min(spark) if spark else price

        gold_list.append({
            "id": g["id"],
            "symbol": g["symbol"],
            "name": g["name"],
            "category": "gold",
            "currency": g["currency"],
            "decimals": g["decimals"],
            "price": price,
            "prevClose": prev_close,
            "change": change,
            "changePct": pct,
            "high": max(high, price),
            "low": min(low, price),
            "sparkline": spark,
        })

    stock_list = []
    for sym in all_stock_syms:
        st = tv_stocks.get(sym)
        if not st or st["price"] is None:
            continue
        stock_list.append({
            "id": f"STOCK_{sym}",
            "symbol": sym,
            "name": st["name"],
            "category": "stock",
            "currency": "USD",
            "decimals": 2,
            "price": st["price"],
            "prevClose": st["prevClose"],
            "change": st["change"],
            "changePct": st["changePct"],
            "high": st["high"],
            "low": st["low"],
            "sparkline": stock_sparks.get(sym, []),
        })

    crypto_list = []
    for c in DEFAULT_CRYPTO:
        bt = bn_tickers.get(c["pair"])
        if not bt:
            continue
        price = bt["price"]
        decimals = 2 if price >= 10 else (4 if price >= 0.1 else 5)
        crypto_list.append({
            "id": f"CRYPTO_{c['symbol']}",
            "symbol": c["symbol"],
            "pair": c["pair"],
            "name": c["name"],
            "category": "crypto",
            "currency": "USD",
            "decimals": decimals,
            "price": price,
            "prevClose": bt["prevClose"],
            "change": bt["change"],
            "changePct": bt["changePct"],
            "high": bt["high"],
            "low": bt["low"],
            "sparkline": bn_sparks.get(c["pair"], []),
        })

    return {
        "updatedAt": int(time.time() * 1000),
        "fx": fx_list,
        "gold": gold_list,
        "stocks": stock_list,
        "crypto": crypto_list,
    }


def build_chart_payload(asset_id, category, range_key="1d"):
    if category == "crypto":
        sym = asset_id.replace("CRYPTO_", "")
        pts = fetch_binance_klines(f"{sym}USDT", range_key)
        return {"points": pts, "source": "binance"}

    if category == "stock":
        sym = asset_id.replace("STOCK_", "")
        pts = fetch_cnbc_chart(sym, range_key)
        return {"points": pts, "source": "cnbc"}

    if category == "fx":
        truncgil = fetch_truncgil()
        fx_cfg = next((f for f in FX_CONFIG if f["id"] == asset_id), None)
        target = None
        if fx_cfg and isinstance(truncgil.get(fx_cfg["tkey"]), dict):
            target = parse_tr_number(truncgil[fx_cfg["tkey"]].get("Satış"))

        if asset_id == "EURTRY":
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                f1 = pool.submit(fetch_binance_klines, "USDTTRY", range_key)
                f2 = pool.submit(fetch_binance_klines, "EURUSDT", range_key)
                p1, p2 = f1.result() or [], f2.result() or []
            n = min(len(p1), len(p2))
            pts = [{"t": p1[i]["t"], "v": p1[i]["v"] * p2[i]["v"]} for i in range(n)]
            return {"points": scale_series_to_price(pts, target), "source": "binance+truncgil"}

        pts = fetch_binance_klines("USDTTRY", range_key)
        return {"points": scale_series_to_price(pts, target), "source": "binance+truncgil"}

    if category == "gold":
        truncgil = fetch_truncgil()
        g_cfg = next((g for g in GOLD_CONFIG if g["id"] == asset_id), None)
        target = None
        if g_cfg and isinstance(truncgil.get(g_cfg["tkey"]), dict):
            target = parse_tr_number(truncgil[g_cfg["tkey"]].get("Satış"))

        if asset_id == "ONS_ALTIN":
            pts = fetch_binance_klines("PAXGUSDT", range_key)
            return {"points": scale_series_to_price(pts, target), "source": "binance+truncgil"}

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(fetch_binance_klines, "PAXGUSDT", range_key)
            f2 = pool.submit(fetch_binance_klines, "USDTTRY", range_key)
            p1, p2 = f1.result() or [], f2.result() or []
        n = min(len(p1), len(p2))
        pts = [{"t": p1[i]["t"], "v": (p1[i]["v"] / TROY_OZ_GRAMS) * p2[i]["v"]} for i in range(n)]
        return {"points": scale_series_to_price(pts, target), "source": "binance+truncgil"}

    return {"points": [], "source": "none"}


def search_assets(query):
    q = query.strip()
    if not q:
        return []
    q_low = q.lower()
    results = []

    for fx in FX_CONFIG:
        if q_low in fx["symbol"].lower() or q_low in fx["name"].lower():
            results.append({
                "id": fx["id"],
                "symbol": fx["symbol"],
                "name": fx["name"],
                "category": "fx",
                "exchange": "Döviz",
            })
    for g in GOLD_CONFIG:
        if q_low in g["symbol"].lower() or q_low in g["name"].lower():
            results.append({
                "id": g["id"],
                "symbol": g["symbol"],
                "name": g["name"],
                "category": "gold",
                "exchange": "Altın & Emtia",
            })
    for c in DEFAULT_CRYPTO:
        if q_low in c["symbol"].lower() or q_low in c["name"].lower():
            results.append({
                "id": f"CRYPTO_{c['symbol']}",
                "symbol": c["symbol"],
                "name": c["name"],
                "category": "crypto",
                "exchange": "Kripto (USD)",
            })

    try:
        payload = json.dumps({
            "filter": [
                {"left": "name,description", "operation": "match", "right": q},
                {"left": "type", "operation": "in_range", "right": ["stock", "fund"]},
            ],
            "options": {"lang": "en"},
            "markets": ["america"],
            "columns": ["name", "description", "exchange", "type"],
            "sort": {"sortBy": "market_cap_basic", "sortOrder": "desc"},
            "range": [0, 12],
        }).encode("utf-8")
        resp = http_json(
            "https://scanner.tradingview.com/america/scan",
            timeout=6,
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        for row in resp.get("data", []):
            d = row.get("d", [])
            if len(d) < 3:
                continue
            sym = str(d[0]).upper()
            if "." in sym or len(sym) > 8:
                continue
            results.append({
                "id": f"STOCK_{sym}",
                "symbol": sym,
                "name": d[1] or sym,
                "category": "stock",
                "exchange": d[2] or "ABD Borsa",
            })
    except Exception:
        pass

    seen = set()
    deduped = []
    for r in results:
        if r["id"] not in seen:
            seen.add(r["id"])
            deduped.append(r)
    return deduped[:15]
