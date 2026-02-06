# PatrickForexSignal - Product Requirements Document

## Original Problem Statement
Build a comprehensive forex signal dashboard application with:
- Real-time candlestick charts for multiple currency pairs
- Technical indicators (RSI, MACD, Bollinger Bands, Stochastic)
- Live price feeds for all currency pairs including XAU/USD (Gold)
- Automated Signal Alerts system for high-probability BUY/SELL opportunities
- Precise signal filtering with confidence levels and reasoning

## Tech Stack
- **Frontend**: React + Recharts + TailwindCSS + Shadcn/UI
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB
- **APIs**: ExchangeRate-API (Forex), metals.live (Gold)

## What's Been Implemented

### Core Features (Completed)
- [x] Custom candlestick chart using Recharts
- [x] Technical indicators: RSI, MACD, Bollinger Bands, Stochastic
- [x] Live price integration with multiple free APIs
- [x] Support for 9 currency pairs including XAU/USD
- [x] Dynamic current candle updates
- [x] Manual signal creation functionality

### Automated Signal Alerts (Completed - Feb 2025)
- [x] Backend `/api/signal-alerts` endpoint scanning all pairs
- [x] Confidence scoring system (65%+ threshold)
- [x] Signal strength calculation
- [x] Reason generation for each signal
- [x] Frontend UI displaying:
  - Confidence badges (HIGH/GOOD with color coding)
  - Visual confidence progress bar with scale markers
  - "Why This Signal?" reasons section
  - Color-coded technical stats (RSI, Stoch, BB, MACD)
  - Live updating prices
  - Click-to-populate signal creation

## API Endpoints
- `GET /api/` - Health check
- `GET /api/pairs` - Available currency pairs
- `GET /api/data/{pair}/{timeframe}` - Historical candle data with indicators
- `GET /api/live-rates` - Batch live prices
- `GET /api/rate/{pair}` - Single pair live price
- `GET /api/signal-alerts` - Automated high-confidence signals
- `POST /api/signals` - Create manual signal
- `GET /api/signals` - List all signals

## Database Schema
```
signals collection: {
  pair: string,
  type: string,
  entry_price: float,
  target_pips: int,
  stop_loss_pips: int,
  status: string,
  created_at: datetime
}
```

## Upcoming Tasks (P1)
- [ ] P&L (Profit/Loss) tracking for past signals
- [ ] Test signal creation flow

## Future/Backlog Tasks (P2-P3)
- [ ] User authentication
- [ ] Add XAG/USD (Silver), BTC/USD (Crypto)
- [ ] Customizable indicator settings
- [ ] Premium high-frequency data API integration

## Key Files
- `/app/backend/server.py` - All backend logic
- `/app/frontend/src/App.js` - Complete frontend application
- `/app/frontend/src/App.css` - Styles and animations

## Notes
- Live prices use free APIs (ExchangeRate-API, metals.live) - not exchange-grade tick data
- Twelve Data and Finnhub keys in .env but rate-limited
