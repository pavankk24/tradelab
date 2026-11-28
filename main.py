from pathlib import Path
import math
import re
from datetime import datetime, timezone, date, timedelta
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import yfinance as yf

ROOT = Path(__file__).parent
app = FastAPI(title="Trade Lab")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")

@app.get("/")
def home():
    return FileResponse(ROOT / "static" / "index.html")

INTERVAL_PERIODS = {
    "1m": {"1d", "5d"},
    "5m": {"1d", "5d", "1mo"},
    "15m": {"5d", "1mo"},
    "30m": {"5d", "1mo"},
    "1h": {"5d", "1mo", "3mo"},
    "1d": {"1mo", "3mo", "6mo", "1y", "2y", "5y", "10y"},
    "1wk": {"3mo", "6mo", "1y", "2y", "5y", "10y"},
    "1mo": {"1y", "2y", "5y", "10y"},
}
DEFAULT_PERIOD = {"1m": "5d", "5m": "1mo", "15m": "1mo", "30m": "1mo", "1h": "3mo", "1d": "1y", "1wk": "5y", "1mo": "10y"}

@app.get("/api/candles")
def candles(symbol: str = Query("AAPL", min_length=1, max_length=15),
            interval: str = Query("1d"), period: str = Query("1y"), start: date | None = None, end: date | None = None):
    symbol = symbol.upper().strip()
    if not re.fullmatch(r"[A-Z0-9.\-^=]+", symbol):
        raise HTTPException(400, "Invalid ticker symbol")
    if interval not in INTERVAL_PERIODS:
        raise HTTPException(400, "Unsupported interval")
    if (start is None) != (end is None):
        raise HTTPException(400, "Provide both start and end dates.")
    if start and (start > end or end > date.today()):
        raise HTTPException(400, "Choose an ordered historical date range ending today or earlier.")
    if not start and period not in INTERVAL_PERIODS[interval]:
        raise HTTPException(400, f"Unsupported period for {interval}. Choose: {', '.join(sorted(INTERVAL_PERIODS[interval]))}")
    try:
        options = {"start": start.isoformat(), "end": (end + timedelta(days=1)).isoformat()} if start else {"period": period}
        hist = yf.Ticker(symbol).history(**options, interval=interval, auto_adjust=True)
        if hist.empty:
            raise HTTPException(404, f"No historical candles for {symbol}. Check the symbol and selected timeframe.")
        hist = hist.dropna(subset=["Open", "High", "Low", "Close"])
        result = []
        for stamp, row in hist.iterrows():
            o, h, l, c = [float(row[x]) for x in ("Open", "High", "Low", "Close")]
            if not all(math.isfinite(v) and v > 0 for v in (o, h, l, c)):
                continue
            t = int(stamp.timestamp())
            result.append({"time": t, "open": round(o, 6), "high": round(h, 6),
                           "low": round(l, 6), "close": round(c, 6),
                           "volume": round(float(row.get("Volume", 0) or 0))})
        if not result:
            raise HTTPException(404, "No valid candles returned.")
        return {"symbol": symbol, "interval": interval, "period": "custom" if start else period, "start": start, "end": end,
                "candles": result, "updated": datetime.now(timezone.utc).isoformat()}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"Market data unavailable: {str(exc)[:240]}")
