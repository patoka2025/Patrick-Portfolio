# Forex Trading Terminal - Product Requirements Document

## Original Problem Statement
Build a forex trading application to help users know when to buy or sell in forex trading.

## User Choices
- Real-time market data via Alpha Vantage API
- Technical indicators (RSI, MACD, Moving Averages, Bollinger Bands)
- Major pairs (EUR/USD, GBP/USD, USD/JPY)
- Price alerts/notifications
- Dark trading terminal style (like professional trading platforms)

## Architecture
- **Backend**: FastAPI (Python) with MongoDB
- **Frontend**: React with Tailwind CSS and Shadcn UI
- **Data Source**: Alpha Vantage API
- **Charts**: Recharts library

## User Personas
1. **Active Forex Trader**: Needs real-time signals and quick decision-making tools
2. **Technical Analyst**: Wants detailed indicator breakdowns
3. **Beginner Trader**: Needs clear buy/sell signals with explanations

## Core Requirements (Static)
- [x] Real-time forex exchange rates
- [x] Technical indicator calculations (RSI, MACD, MA, BB)
- [x] Buy/Sell signal generation
- [x] Historical price charts
- [x] Price alert system
- [x] Dark terminal UI theme

## What's Been Implemented (Jan 5, 2026)

### Backend
- FastAPI server with all forex endpoints
- Alpha Vantage API integration for real-time data
- Technical indicators: RSI, MACD, SMA/EMA, Bollinger Bands
- Signal generation algorithm combining multiple indicators
- MongoDB-based price alerts CRUD
- Demo data fallback for API rate limits

### Frontend
- Professional dark trading terminal UI
- Currency pair selector (EUR/USD, GBP/USD, USD/JPY)
- Real-time price display with bid/ask spread
- Interactive price chart with Recharts
- Technical indicators panel with visual status
- Trading signal card with breakdown
- Price alerts management system
- Auto-refresh every 60 seconds

## API Endpoints
- GET `/api/forex/pairs` - List supported pairs
- GET `/api/forex/rate/{from}/{to}` - Real-time rate
- GET `/api/forex/historical/{from}/{to}` - Historical data
- GET `/api/forex/indicators/{from}/{to}` - Technical indicators
- POST/GET/DELETE `/api/alerts` - Alert management

## Prioritized Backlog

### P0 (Critical) - ✅ DONE
- Real-time forex data
- Technical indicators
- Buy/Sell signals
- Price alerts

### P1 (High Priority)
- Email/push notifications for alerts
- More currency pairs
- Intraday data (hourly/15min charts)
- Historical signal accuracy tracking

### P2 (Medium Priority)
- User authentication
- Portfolio tracking
- Multiple timeframe analysis
- Custom indicator parameters
- Export data to CSV

### P3 (Nice to Have)
- Mobile responsive improvements
- Dark/Light theme toggle
- Social sharing of signals
- AI-powered analysis integration

## Next Tasks
1. Add email notifications for triggered alerts
2. Implement intraday charting
3. Add more currency pairs (AUD/USD, USD/CAD, etc.)
4. User authentication for personalized alerts
