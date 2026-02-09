# PatrickForexSignal - Product Requirements Document

## Original Problem Statement
Build a comprehensive forex signal dashboard application with:
- Real-time candlestick charts for multiple currency pairs
- Technical indicators (RSI, MACD, Bollinger Bands, Stochastic)
- Live price feeds for all currency pairs including XAU/USD (Gold)
- Automated Signal Alerts system for high-probability BUY/SELL opportunities
- Precise signal filtering with confidence levels and reasoning
- Signal history tracking to monitor win/loss outcomes
- Performance analytics with win rate trends and optimal trading insights

## Tech Stack
- **Frontend**: React + Recharts + TailwindCSS + Shadcn/UI
- **Backend**: FastAPI + Motor (async MongoDB)
- **Database**: MongoDB
- **APIs**: ExchangeRate-API (Forex), metals.live (Gold)

## What's Been Implemented

### Core Features (Completed)
- [x] Professional TradingView-style candlestick chart (lightweight-charts v4)
- [x] Volume indicator histogram (color-coded green/red for buy/sell)
- [x] Drawing tools: Support lines, Resistance lines, Price levels
- [x] Active lines panel showing all drawn lines with remove buttons
- [x] **Price Alerts** - Automatic alerts when price hits support/resistance levels
  - Sound notifications (toggle on/off)
  - Visual popup notifications
  - Shows distance in pips from current price
  - Auto-checked every 5 seconds
- [x] Technical indicators: RSI, MACD, Bollinger Bands, Stochastic
- [x] Live price integration with multiple free APIs
- [x] Support for 9 currency pairs including XAU/USD
- [x] Dynamic current candle updates with live price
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
  - "Track This Signal" button

### Signal History Tracking (Completed - Feb 2025)
- [x] Backend endpoints for signal history:
  - `POST /api/signal-history/track` - Track a signal
  - `GET /api/signal-history` - Get signal history with filters
  - `GET /api/signal-history/stats` - Get win/loss statistics
  - `POST /api/signal-history/check-outcomes` - Check if signals hit targets
  - `DELETE /api/signal-history/{id}` - Delete a signal
- [x] Frontend Signal History panel with:
  - Stats summary (Total, Won, Lost, Active)
  - Win Rate display with progress bar
  - Total Pips tracking
  - Filter buttons (ALL, ACTIVE, WON, LOST, EXPIRED)
  - Signal cards showing entry, target, stop loss prices
  - Outcome indicators (checkmark for WON, X for LOST)
  - "Check Signal Outcomes" button
  - Auto-check every 30 seconds

### Performance Analytics (Completed - Feb 2025)
- [x] Backend endpoint `/api/signal-history/analytics` providing:
  - Win rate trends over time (daily/cumulative)
  - Performance breakdown by currency pair
  - Performance by hour (optimal trading hours)
  - Performance by day of week
  - Performance by confidence level (HIGH vs GOOD)
  - Performance by signal type (BUY/SELL/STRONG)
  - Best/worst trades identification
- [x] Frontend Performance Analytics panel with:
  - Overall Performance stats (Win Rate, Total Pips, Trades)
  - Best/Worst Trade cards with pips display
  - 🏆 Best Performing Pairs ranking (medals)
  - ⏰ Optimal Trading Hours (UTC) display
  - 📅 Performance by Day grid
  - 📊 Confidence Level Analysis comparison
  - 📈 Win Rate Trend line chart
  - Refresh Analytics button

## API Endpoints
- `GET /api/` - Health check
- `GET /api/pairs` - Available currency pairs
- `GET /api/data/{pair}/{timeframe}` - Historical candle data with indicators
- `GET /api/live-rates` - Batch live prices
- `GET /api/rate/{pair}` - Single pair live price
- `GET /api/signal-alerts` - Automated high-confidence signals
- `POST /api/signals` - Create manual signal
- `GET /api/signals` - List all signals
- `POST /api/signal-history/track` - Track signal for history
- `GET /api/signal-history` - Get tracked signals
- `GET /api/signal-history/stats` - Get statistics
- `POST /api/signal-history/check-outcomes` - Update signal outcomes
- `GET /api/signal-history/analytics` - Get comprehensive performance analytics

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

signal_history collection: {
  id: string,
  pair: string,
  signal_type: string,
  entry_price: float,
  strength: int,
  confidence: string,
  reasons: array,
  target_price: float,
  stop_loss_price: float,
  exit_price: float,
  outcome: string (ACTIVE/WON/LOST/EXPIRED),
  pips_result: float,
  created_at: datetime,
  closed_at: datetime
}
```

## Upcoming Tasks (P1)
- [ ] Test manual signal creation flow
- [ ] Add notifications/sounds when signals close

## Future/Backlog Tasks (P2-P3)
- [ ] User authentication
- [ ] Add XAG/USD (Silver), BTC/USD (Crypto)
- [ ] Customizable indicator settings
- [ ] Premium high-frequency data API integration
- [ ] Email/push notifications for new signals
- [ ] Export analytics to PDF/CSV

## Key Files
- `/app/backend/server.py` - All backend logic
- `/app/frontend/src/App.js` - Complete frontend application
- `/app/frontend/src/App.css` - Styles and animations

## Notes
- Live prices use free APIs (ExchangeRate-API, metals.live) - not exchange-grade tick data
- Signal outcomes are checked automatically every 30 seconds
- Signals expire after 24 hours if not closed
- Analytics require at least 1 closed signal to display data
