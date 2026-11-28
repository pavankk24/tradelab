# Trade Lab

Local click-to-trade stock chart simulator.

## Running (Windows PowerShell or CMD)

From `C:\Dev\investing`:

```cmd
uv run python -m uvicorn main:app --host 127.0.0.1 --port 8765
```

Open http://127.0.0.1:8765. A virtual environment and dependencies were already installed with uv. If reinstalling from scratch, run `uv venv .venv` then `uv pip install --python .venv -r requirements.txt`.

Stop a foreground server with Ctrl+C. If the server is already running on port 8765, do not launch a second instance.

## What it does

- Load ticker candles with yfinance (Yahoo Finance historical data), in intervals from 1 minute to 1 month.
- Click any candle to enter a long or short trade at its close.
- Calculates stop loss and take profit using stop percentage, target percentage and reward ratio.
- Starts checking exit conditions at the very next candle, using each candle's high and low.
- First level touched determines the outcome. If both levels occur in the same candle, conservatively mark a stop loss.
- Open trades are not counted in win rate or R-multiple.
- Snapshot each trade's risk settings at entry, then calculate compounded returns from closed trades in entry order as an estimate (no fees).
- Add, undo, delete, clear, or export trade results.

## Limitations

- For historical simulation only. It does not place orders.
- You can see future candles when clicking older entries, so this is not a blind backtest.
- A candle does not reveal whether the high or low occurred first; simultaneous stop and target hits are treated as a loss.
- Entries are simulated at the selected candle close; the app does not account for commissions, spread, slippage, liquidity, borrow fees, overnight gap fills, leverage, or margin.
- OHLC data is adjusted for corporate actions and prices are not trade-execution quotes.
- Changing ticker, interval or period clears trades because entry indices are associated with that specific dataset.
- 1-minute intraday history is limited by the data provider. External internet access is required both for market data and the chart library CDN.

The chart library is TradingView Lightweight Charts v5.0.8. Market data provided via yfinance.
