from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone
import httpx
import asyncio
import random

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Alpha Vantage API
ALPHA_VANTAGE_KEY = os.environ.get('ALPHA_VANTAGE_KEY', '')
ALPHA_VANTAGE_BASE = 'https://www.alphavantage.co/query'

# Real-time forex APIs
TWELVE_DATA_API = 'https://api.twelvedata.com'
TWELVE_DATA_KEY = os.environ.get('TWELVE_DATA_KEY', 'demo')
FRANKFURTER_API = 'https://api.frankfurter.app'
EXCHANGE_RATE_API = 'https://open.er-api.com/v6/latest'
GOLD_PRICE_API = 'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD'

# Create the main app
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Simple in-memory cache for rate data
rate_cache = {}
indicators_cache = {}
CACHE_TTL = 30  # Cache for 30 seconds

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ============ Models ============

class ForexPair(BaseModel):
    model_config = ConfigDict(extra="ignore")
    symbol: str
    from_currency: str
    to_currency: str
    exchange_rate: float
    bid_price: float
    ask_price: float
    last_refreshed: str
    timestamp: str

class TechnicalIndicators(BaseModel):
    model_config = ConfigDict(extra="ignore")
    symbol: str
    rsi: Optional[float] = None
    macd: Optional[float] = None
    macd_signal: Optional[float] = None
    macd_histogram: Optional[float] = None
    sma_20: Optional[float] = None
    sma_50: Optional[float] = None
    ema_12: Optional[float] = None
    ema_26: Optional[float] = None
    upper_band: Optional[float] = None
    middle_band: Optional[float] = None
    lower_band: Optional[float] = None
    signal: str = "HOLD"
    signal_strength: int = 0
    timestamp: str

class TakeProfitStopLoss(BaseModel):
    model_config = ConfigDict(extra="ignore")
    symbol: str
    current_price: float
    signal: str
    # For BUY positions
    buy_entry: float
    buy_stop_loss: float
    buy_take_profit_1: float
    buy_take_profit_2: float
    buy_take_profit_3: float
    buy_risk_reward_1: float
    buy_risk_reward_2: float
    buy_risk_reward_3: float
    # For SELL positions
    sell_entry: float
    sell_stop_loss: float
    sell_take_profit_1: float
    sell_take_profit_2: float
    sell_take_profit_3: float
    sell_risk_reward_1: float
    sell_risk_reward_2: float
    sell_risk_reward_3: float
    # Support/Resistance levels
    support_1: float
    support_2: float
    resistance_1: float
    resistance_2: float
    atr: Optional[float] = None
    timestamp: str

class PositionCalculator(BaseModel):
    entry_price: float
    position_type: str  # "buy" or "sell"
    risk_percent: Optional[float] = 1.0
    account_balance: Optional[float] = 10000.0

class EconomicIndicator(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str
    country: str
    currency: str
    value: float
    previous: float
    change: float
    impact: str  # "high", "medium", "low"
    trend: str  # "bullish", "bearish", "neutral"
    updated: str

class EconomicEvent(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    title: str
    country: str
    currency: str
    date: str
    time: str
    impact: str
    forecast: Optional[str] = None
    previous: Optional[str] = None
    actual: Optional[str] = None

class FundamentalAnalysis(BaseModel):
    model_config = ConfigDict(extra="ignore")
    symbol: str
    base_currency: str
    quote_currency: str
    base_strength: float
    quote_strength: float
    fundamental_bias: str
    confidence: int
    factors: List[dict]
    timestamp: str

class PriceAlert(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    symbol: str
    condition: str  # "above" or "below"
    target_price: float
    is_active: bool = True
    is_triggered: bool = False
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    triggered_at: Optional[str] = None

class AlertCreate(BaseModel):
    symbol: str
    condition: str
    target_price: float

class HistoricalData(BaseModel):
    model_config = ConfigDict(extra="ignore")
    symbol: str
    data: List[dict]
    timestamp: str

# ============ Technical Indicator Calculations ============

def calculate_rsi(prices: List[float], period: int = 14) -> Optional[float]:
    if len(prices) < period + 1:
        return None
    
    deltas = [prices[i] - prices[i-1] for i in range(1, len(prices))]
    gains = [d if d > 0 else 0 for d in deltas]
    losses = [-d if d < 0 else 0 for d in deltas]
    
    avg_gain = sum(gains[-period:]) / period
    avg_loss = sum(losses[-period:]) / period
    
    if avg_loss == 0:
        return 100.0
    
    rs = avg_gain / avg_loss
    rsi = 100 - (100 / (1 + rs))
    return round(rsi, 2)

def calculate_sma(prices: List[float], period: int) -> Optional[float]:
    if len(prices) < period:
        return None
    return round(sum(prices[-period:]) / period, 5)

def calculate_ema(prices: List[float], period: int) -> Optional[float]:
    if len(prices) < period:
        return None
    
    multiplier = 2 / (period + 1)
    ema = prices[0]
    
    for price in prices[1:]:
        ema = (price - ema) * multiplier + ema
    
    return round(ema, 5)

def calculate_macd(prices: List[float]) -> dict:
    if len(prices) < 26:
        return {"macd": None, "signal": None, "histogram": None}
    
    ema_12 = calculate_ema(prices, 12)
    ema_26 = calculate_ema(prices, 26)
    
    if ema_12 is None or ema_26 is None:
        return {"macd": None, "signal": None, "histogram": None}
    
    macd_line = ema_12 - ema_26
    
    # Calculate signal line (9-period EMA of MACD)
    macd_values = []
    for i in range(26, len(prices)):
        e12 = calculate_ema(prices[:i+1], 12)
        e26 = calculate_ema(prices[:i+1], 26)
        if e12 and e26:
            macd_values.append(e12 - e26)
    
    signal_line = calculate_ema(macd_values, 9) if len(macd_values) >= 9 else macd_line
    histogram = macd_line - (signal_line or 0)
    
    return {
        "macd": round(macd_line, 5),
        "signal": round(signal_line, 5) if signal_line else None,
        "histogram": round(histogram, 5)
    }

def calculate_std(prices: List[float]) -> float:
    """Calculate standard deviation"""
    n = len(prices)
    if n == 0:
        return 0
    mean = sum(prices) / n
    variance = sum((x - mean) ** 2 for x in prices) / n
    return variance ** 0.5

def calculate_bollinger_bands(prices: List[float], period: int = 20, std_dev: int = 2) -> dict:
    if len(prices) < period:
        return {"upper": None, "middle": None, "lower": None}
    
    sma = sum(prices[-period:]) / period
    std = calculate_std(prices[-period:])
    
    return {
        "upper": round(sma + (std_dev * std), 5),
        "middle": round(sma, 5),
        "lower": round(sma - (std_dev * std), 5)
    }

def calculate_atr(highs: List[float], lows: List[float], closes: List[float], period: int = 14) -> Optional[float]:
    """Calculate Average True Range for volatility-based TP/SL"""
    if len(highs) < period + 1:
        return None
    
    true_ranges = []
    for i in range(1, len(highs)):
        high_low = highs[i] - lows[i]
        high_close = abs(highs[i] - closes[i-1])
        low_close = abs(lows[i] - closes[i-1])
        true_ranges.append(max(high_low, high_close, low_close))
    
    if len(true_ranges) < period:
        return None
    
    return round(sum(true_ranges[-period:]) / period, 5)

def find_support_resistance(prices: List[float], highs: List[float], lows: List[float]) -> dict:
    """Find key support and resistance levels"""
    if len(prices) < 20:
        return {"support_1": None, "support_2": None, "resistance_1": None, "resistance_2": None}
    
    # Recent lows for support
    recent_lows = sorted(lows[-30:])
    support_1 = recent_lows[2] if len(recent_lows) > 2 else min(lows[-20:])
    support_2 = recent_lows[5] if len(recent_lows) > 5 else support_1 * 0.998
    
    # Recent highs for resistance
    recent_highs = sorted(highs[-30:], reverse=True)
    resistance_1 = recent_highs[2] if len(recent_highs) > 2 else max(highs[-20:])
    resistance_2 = recent_highs[5] if len(recent_highs) > 5 else resistance_1 * 1.002
    
    return {
        "support_1": round(support_1, 5),
        "support_2": round(support_2, 5),
        "resistance_1": round(resistance_1, 5),
        "resistance_2": round(resistance_2, 5)
    }

def calculate_tp_sl(current_price: float, signal: str, atr: Optional[float], 
                    support_resistance: dict, bollinger: dict) -> dict:
    """Calculate Take Profit and Stop Loss levels"""
    
    # Use ATR for dynamic levels, fallback to percentage-based
    if atr and atr > 0:
        sl_distance = atr * 1.5
        tp1_distance = atr * 1.5
        tp2_distance = atr * 2.5
        tp3_distance = atr * 4.0
    else:
        # Fallback: percentage-based (0.3%, 0.5%, 0.8%, 1.2%)
        sl_distance = current_price * 0.003
        tp1_distance = current_price * 0.005
        tp2_distance = current_price * 0.008
        tp3_distance = current_price * 0.012
    
    # BUY position levels
    buy_entry = current_price
    buy_sl = current_price - sl_distance
    buy_tp1 = current_price + tp1_distance
    buy_tp2 = current_price + tp2_distance
    buy_tp3 = current_price + tp3_distance
    
    # Use support for stop loss if available and closer
    if support_resistance.get("support_1"):
        support_sl = support_resistance["support_1"] - (current_price * 0.0005)
        if support_sl < current_price and support_sl > buy_sl:
            buy_sl = support_sl
    
    # Use resistance for take profit if available
    if support_resistance.get("resistance_1"):
        if support_resistance["resistance_1"] > current_price:
            buy_tp1 = min(buy_tp1, support_resistance["resistance_1"])
    
    # SELL position levels
    sell_entry = current_price
    sell_sl = current_price + sl_distance
    sell_tp1 = current_price - tp1_distance
    sell_tp2 = current_price - tp2_distance
    sell_tp3 = current_price - tp3_distance
    
    # Use resistance for stop loss if available
    if support_resistance.get("resistance_1"):
        resistance_sl = support_resistance["resistance_1"] + (current_price * 0.0005)
        if resistance_sl > current_price and resistance_sl < sell_sl:
            sell_sl = resistance_sl
    
    # Use support for take profit if available
    if support_resistance.get("support_1"):
        if support_resistance["support_1"] < current_price:
            sell_tp1 = max(sell_tp1, support_resistance["support_1"])
    
    # Calculate risk/reward ratios
    buy_risk = buy_entry - buy_sl
    sell_risk = sell_sl - sell_entry
    
    return {
        "buy_entry": round(buy_entry, 5),
        "buy_stop_loss": round(buy_sl, 5),
        "buy_take_profit_1": round(buy_tp1, 5),
        "buy_take_profit_2": round(buy_tp2, 5),
        "buy_take_profit_3": round(buy_tp3, 5),
        "buy_risk_reward_1": round((buy_tp1 - buy_entry) / buy_risk, 2) if buy_risk > 0 else 0,
        "buy_risk_reward_2": round((buy_tp2 - buy_entry) / buy_risk, 2) if buy_risk > 0 else 0,
        "buy_risk_reward_3": round((buy_tp3 - buy_entry) / buy_risk, 2) if buy_risk > 0 else 0,
        "sell_entry": round(sell_entry, 5),
        "sell_stop_loss": round(sell_sl, 5),
        "sell_take_profit_1": round(sell_tp1, 5),
        "sell_take_profit_2": round(sell_tp2, 5),
        "sell_take_profit_3": round(sell_tp3, 5),
        "sell_risk_reward_1": round((sell_entry - sell_tp1) / sell_risk, 2) if sell_risk > 0 else 0,
        "sell_risk_reward_2": round((sell_entry - sell_tp2) / sell_risk, 2) if sell_risk > 0 else 0,
        "sell_risk_reward_3": round((sell_entry - sell_tp3) / sell_risk, 2) if sell_risk > 0 else 0,
    }

def generate_signal(indicators: dict) -> dict:
    signals = []
    signal_strength = 0
    
    # RSI signals
    if indicators.get("rsi"):
        rsi = indicators["rsi"]
        if rsi < 30:
            signals.append("BUY")
            signal_strength += 2
        elif rsi > 70:
            signals.append("SELL")
            signal_strength -= 2
        elif rsi < 40:
            signals.append("BUY")
            signal_strength += 1
        elif rsi > 60:
            signals.append("SELL")
            signal_strength -= 1
    
    # MACD signals
    if indicators.get("macd_histogram"):
        hist = indicators["macd_histogram"]
        if hist > 0:
            signals.append("BUY")
            signal_strength += 1
        else:
            signals.append("SELL")
            signal_strength -= 1
    
    # Moving Average signals
    sma_20 = indicators.get("sma_20")
    sma_50 = indicators.get("sma_50")
    if sma_20 and sma_50:
        if sma_20 > sma_50:
            signals.append("BUY")
            signal_strength += 1
        else:
            signals.append("SELL")
            signal_strength -= 1
    
    # Bollinger Band signals
    if indicators.get("upper_band") and indicators.get("lower_band"):
        current_price = indicators.get("current_price", 0)
        if current_price and current_price <= indicators["lower_band"]:
            signals.append("BUY")
            signal_strength += 2
        elif current_price and current_price >= indicators["upper_band"]:
            signals.append("SELL")
            signal_strength -= 2
    
    # Determine overall signal
    if signal_strength >= 3:
        overall_signal = "STRONG_BUY"
    elif signal_strength >= 1:
        overall_signal = "BUY"
    elif signal_strength <= -3:
        overall_signal = "STRONG_SELL"
    elif signal_strength <= -1:
        overall_signal = "SELL"
    else:
        overall_signal = "HOLD"
    
    return {"signal": overall_signal, "strength": signal_strength}

# ============ API Endpoints ============

@api_router.get("/")
async def root():
    return {"message": "Forex Trading Terminal API"}

@api_router.get("/forex/pairs")
async def get_forex_pairs():
    """Get list of supported forex pairs"""
    pairs = [
        {"symbol": "EUR/USD", "from": "EUR", "to": "USD", "name": "Euro/US Dollar"},
        {"symbol": "GBP/USD", "from": "GBP", "to": "USD", "name": "British Pound/US Dollar"},
        {"symbol": "USD/JPY", "from": "USD", "to": "JPY", "name": "US Dollar/Japanese Yen"},
        {"symbol": "XAU/USD", "from": "XAU", "to": "USD", "name": "Gold/US Dollar"},
    ]
    return pairs

@api_router.get("/forex/rate/{from_currency}/{to_currency}")
async def get_forex_rate(from_currency: str, to_currency: str):
    """Get real-time forex exchange rate from multiple sources with caching"""
    from_currency = from_currency.upper()
    to_currency = to_currency.upper()
    symbol = f"{from_currency}/{to_currency}"
    
    # Check cache first
    cache_key = f"rate_{symbol}"
    if cache_key in rate_cache:
        cached_data, cached_time = rate_cache[cache_key]
        if (datetime.now(timezone.utc) - cached_time).total_seconds() < CACHE_TTL:
            return cached_data
    
    rate_data = None
    
    # Special handling for Gold (XAU/USD)
    if from_currency == "XAU" and to_currency == "USD":
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(GOLD_PRICE_API, timeout=10.0)
                data = response.json()
                
                if isinstance(data, list) and len(data) > 0:
                    # Get the first platform's premium prices
                    spread_prices = data[0].get("spreadProfilePrices", [])
                    if spread_prices:
                        premium = spread_prices[0]
                        bid = premium.get("bid", 0)
                        ask = premium.get("ask", 0)
                        rate = (bid + ask) / 2
                        
                        if rate and rate > 0:
                            rate_data = {
                                "symbol": symbol,
                                "from_currency": from_currency,
                                "to_currency": to_currency,
                                "exchange_rate": round(rate, 2),
                                "bid_price": round(bid, 2),
                                "ask_price": round(ask, 2),
                                "last_refreshed": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                                "timestamp": datetime.now(timezone.utc).isoformat(),
                                "source": "Swissquote (Real-time)"
                            }
                            logger.info(f"Gold price from Swissquote: {rate}")
        except Exception as e:
            logger.warning(f"Swissquote Gold API failed: {e}")
        
        # Fallback to Twelve Data for Gold
        if not rate_data:
            try:
                async with httpx.AsyncClient() as client:
                    response = await client.get(
                        f"{TWELVE_DATA_API}/price",
                        params={"symbol": symbol, "apikey": TWELVE_DATA_KEY},
                        timeout=10.0
                    )
                    data = response.json()
                    
                    if "price" in data:
                        rate = float(data["price"])
                        spread = rate * 0.0003
                        rate_data = {
                            "symbol": symbol,
                            "from_currency": from_currency,
                            "to_currency": to_currency,
                            "exchange_rate": round(rate, 2),
                            "bid_price": round(rate - spread, 2),
                            "ask_price": round(rate + spread, 2),
                            "last_refreshed": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                            "timestamp": datetime.now(timezone.utc).isoformat(),
                            "source": "Twelve Data (Real-time)"
                        }
            except Exception as e:
                logger.warning(f"Twelve Data Gold failed: {e}")
        
        if not rate_data:
            rate_data = get_demo_rate(from_currency, to_currency)
        
        # Cache and return
        rate_cache[cache_key] = (rate_data, datetime.now(timezone.utc))
        return rate_data
    
    # Standard forex pairs below
    
    # Source 1: Twelve Data (real-time, most accurate)
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{TWELVE_DATA_API}/price",
                params={"symbol": symbol, "apikey": TWELVE_DATA_KEY},
                timeout=10.0
            )
            data = response.json()
            
            if "price" in data:
                rate = float(data["price"])
                # Get quote details for bid/ask
                quote_response = await client.get(
                    f"{TWELVE_DATA_API}/quote",
                    params={"symbol": symbol, "apikey": TWELVE_DATA_KEY},
                    timeout=10.0
                )
                quote_data = quote_response.json()
                
                bid = rate - 0.00010
                ask = rate + 0.00010
                
                # Use actual bid/ask if available
                if "open" in quote_data:
                    spread = abs(rate - float(quote_data.get("open", rate))) * 0.1
                    spread = max(0.00008, min(spread, 0.00020))
                    bid = rate - spread
                    ask = rate + spread
                
                rate_data = {
                    "symbol": symbol,
                    "from_currency": from_currency,
                    "to_currency": to_currency,
                    "exchange_rate": round(rate, 5),
                    "bid_price": round(bid, 5),
                    "ask_price": round(ask, 5),
                    "last_refreshed": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "source": "Twelve Data (Real-time)"
                }
                logger.info(f"Twelve Data rate for {symbol}: {rate}")
    except Exception as e:
        logger.warning(f"Twelve Data API failed: {e}")
    
    # Source 2: ExchangeRate-API (daily rates, reliable fallback)
    if not rate_data:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    f"{EXCHANGE_RATE_API}/{from_currency}",
                    timeout=10.0
                )
                data = response.json()
                
                if data.get("result") == "success" and to_currency in data.get("rates", {}):
                    rate = data["rates"][to_currency]
                    rate_data = {
                        "symbol": symbol,
                        "from_currency": from_currency,
                        "to_currency": to_currency,
                        "exchange_rate": round(rate, 5),
                        "bid_price": round(rate - 0.00015, 5),
                        "ask_price": round(rate + 0.00015, 5),
                        "last_refreshed": data.get("time_last_update_utc", ""),
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "source": "ExchangeRate-API (Daily)"
                    }
        except Exception as e:
            logger.warning(f"ExchangeRate-API failed: {e}")
    
    # Source 3: Frankfurter API (ECB rates)
    if not rate_data:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    f"{FRANKFURTER_API}/latest",
                    params={"from": from_currency, "to": to_currency},
                    timeout=10.0
                )
                data = response.json()
                
                if to_currency in data.get("rates", {}):
                    rate = data["rates"][to_currency]
                    rate_data = {
                        "symbol": symbol,
                        "from_currency": from_currency,
                        "to_currency": to_currency,
                        "exchange_rate": round(rate, 5),
                        "bid_price": round(rate - 0.00015, 5),
                        "ask_price": round(rate + 0.00015, 5),
                        "last_refreshed": data.get("date", ""),
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "source": "ECB/Frankfurter (Daily)"
                    }
        except Exception as e:
            logger.warning(f"Frankfurter API failed: {e}")
    
    # Fallback to demo data
    if not rate_data:
        logger.warning("All forex APIs failed, using demo data")
        return get_demo_rate(from_currency, to_currency)
    
    # Cache the result
    rate_cache[cache_key] = (rate_data, datetime.now(timezone.utc))
    
    return rate_data

def get_demo_rate(from_currency: str, to_currency: str) -> dict:
    """Return demo/cached rates when API is unavailable"""
    demo_rates = {
        "EUR/USD": 1.0856,
        "GBP/USD": 1.2734,
        "USD/JPY": 149.85,
        "XAU/USD": 2650.50,
    }
    symbol = f"{from_currency}/{to_currency}"
    base_rate = demo_rates.get(symbol, 1.0)
    
    # Add small random variation
    variation = random.uniform(-0.002, 0.002)
    rate = base_rate * (1 + variation)
    
    return {
        "symbol": symbol,
        "from_currency": from_currency,
        "to_currency": to_currency,
        "exchange_rate": round(rate, 5),
        "bid_price": round(rate - 0.0002, 5),
        "ask_price": round(rate + 0.0002, 5),
        "last_refreshed": datetime.now(timezone.utc).isoformat(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "is_demo": True
    }

@api_router.get("/forex/historical/{from_currency}/{to_currency}")
async def get_historical_data(from_currency: str, to_currency: str, interval: str = "1day", outputsize: str = "100"):
    """Get historical forex data for charting with multiple timeframes"""
    from_currency = from_currency.upper()
    to_currency = to_currency.upper()
    symbol = f"{from_currency}/{to_currency}"
    
    # Map interval to Twelve Data format
    interval_map = {
        "5min": "5min",
        "15min": "15min",
        "30min": "30min",
        "1h": "1h",
        "4h": "4h",
        "1day": "1day",
        "1week": "1week"
    }
    td_interval = interval_map.get(interval, "1day")
    
    # Try Twelve Data first for real-time/intraday data
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{TWELVE_DATA_API}/time_series",
                params={
                    "symbol": symbol,
                    "interval": td_interval,
                    "outputsize": outputsize,
                    "apikey": TWELVE_DATA_KEY
                },
                timeout=30.0
            )
            data = response.json()
            
            if "values" in data:
                historical = []
                for item in data["values"]:
                    historical.append({
                        "date": item.get("datetime", "").split(" ")[0],
                        "time": item.get("datetime", "").split(" ")[1] if " " in item.get("datetime", "") else "00:00:00",
                        "open": float(item.get("open", 0)),
                        "high": float(item.get("high", 0)),
                        "low": float(item.get("low", 0)),
                        "close": float(item.get("close", 0)),
                    })
                
                return {
                    "symbol": symbol,
                    "interval": interval,
                    "data": list(reversed(historical)),
                    "source": "Twelve Data",
                    "timestamp": datetime.now(timezone.utc).isoformat()
                }
            elif "code" in data and data.get("code") == 429:
                logger.warning("Twelve Data rate limit hit")
            else:
                logger.warning(f"Twelve Data response: {data.get('message', 'Unknown error')}")
    except Exception as e:
        logger.warning(f"Twelve Data historical failed: {e}")
    
    # Fallback to Alpha Vantage for daily data
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                ALPHA_VANTAGE_BASE,
                params={
                    "function": "FX_DAILY",
                    "from_symbol": from_currency,
                    "to_symbol": to_currency,
                    "outputsize": "compact",
                    "apikey": ALPHA_VANTAGE_KEY
                },
                timeout=30.0
            )
            data = response.json()
            
            if "Time Series FX (Daily)" in data:
                time_series = data["Time Series FX (Daily)"]
                historical = []
                
                for date, values in sorted(time_series.items(), reverse=True)[:100]:
                    historical.append({
                        "date": date,
                        "time": "00:00:00",
                        "open": float(values["1. open"]),
                        "high": float(values["2. high"]),
                        "low": float(values["3. low"]),
                        "close": float(values["4. close"]),
                    })
                
                return {
                    "symbol": symbol,
                    "interval": "1day",
                    "data": list(reversed(historical)),
                    "source": "Alpha Vantage",
                    "timestamp": datetime.now(timezone.utc).isoformat()
                }
    except Exception as e:
        logger.warning(f"Alpha Vantage historical failed: {e}")
    
    # Final fallback to demo data
    return generate_demo_historical(from_currency, to_currency)

def generate_demo_historical(from_currency: str, to_currency: str) -> dict:
    """Generate demo historical data"""
    base_rates = {
        "EUR/USD": 1.0856,
        "GBP/USD": 1.2734,
        "USD/JPY": 149.85,
        "XAU/USD": 2650.50,
    }
    symbol = f"{from_currency}/{to_currency}"
    base_rate = base_rates.get(symbol, 1.0)
    
    historical = []
    current_rate = base_rate
    
    for i in range(100):
        date = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        date = date.replace(day=max(1, date.day - (99 - i)))
        
        # Random walk
        change = random.uniform(-0.005, 0.005)
        current_rate = current_rate * (1 + change)
        
        high = current_rate * (1 + abs(random.uniform(0, 0.003)))
        low = current_rate * (1 - abs(random.uniform(0, 0.003)))
        open_price = current_rate * (1 + random.uniform(-0.002, 0.002))
        
        historical.append({
            "date": date.strftime("%Y-%m-%d"),
            "open": round(open_price, 5),
            "high": round(high, 5),
            "low": round(low, 5),
            "close": round(current_rate, 5),
        })
    
    return {
        "symbol": symbol,
        "data": historical,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "is_demo": True
    }

@api_router.get("/forex/indicators/{from_currency}/{to_currency}")
async def get_technical_indicators(from_currency: str, to_currency: str):
    """Calculate technical indicators for a forex pair"""
    from_currency = from_currency.upper()
    to_currency = to_currency.upper()
    symbol = f"{from_currency}/{to_currency}"
    
    # Check cache first
    cache_key = f"indicators_{symbol}"
    if cache_key in indicators_cache:
        cached_data, cached_time = indicators_cache[cache_key]
        if (datetime.now(timezone.utc) - cached_time).total_seconds() < CACHE_TTL:
            return cached_data
    
    # Get current real-time price first
    current_rate = await get_forex_rate(from_currency, to_currency)
    current_price = current_rate.get("exchange_rate", 0)
    
    # Get historical data for indicator calculations
    historical = await get_historical_data(from_currency, to_currency, interval="1day", outputsize="100")
    
    if not historical.get("data"):
        raise HTTPException(status_code=404, detail="No historical data available")
    
    prices = [d["close"] for d in historical["data"]]
    
    # Use current real-time price as the latest price point
    if current_price and current_price > 0:
        prices = prices[:-1] + [current_price]  # Replace last price with real-time
    
    # Calculate indicators
    rsi = calculate_rsi(prices)
    macd_data = calculate_macd(prices)
    sma_20 = calculate_sma(prices, 20)
    sma_50 = calculate_sma(prices, 50)
    ema_12 = calculate_ema(prices, 12)
    ema_26 = calculate_ema(prices, 26)
    bollinger = calculate_bollinger_bands(prices)
    
    indicators = {
        "rsi": rsi,
        "macd": macd_data["macd"],
        "macd_signal": macd_data["signal"],
        "macd_histogram": macd_data["histogram"],
        "sma_20": sma_20,
        "sma_50": sma_50,
        "ema_12": ema_12,
        "ema_26": ema_26,
        "upper_band": bollinger["upper"],
        "middle_band": bollinger["middle"],
        "lower_band": bollinger["lower"],
        "current_price": current_price
    }
    
    signal_data = generate_signal(indicators)
    
    result = {
        "symbol": symbol,
        **indicators,
        "signal": signal_data["signal"],
        "signal_strength": signal_data["strength"],
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    
    # Cache the result
    indicators_cache[cache_key] = (result, datetime.now(timezone.utc))
    
    return result

# ============ Alerts Endpoints ============

@api_router.get("/forex/tpsl/{from_currency}/{to_currency}")
async def get_take_profit_stop_loss(from_currency: str, to_currency: str):
    """Calculate Take Profit and Stop Loss levels for a forex pair"""
    # Get historical data first
    historical = await get_historical_data(from_currency, to_currency)
    
    if not historical.get("data"):
        raise HTTPException(status_code=404, detail="No historical data available")
    
    prices = [d["close"] for d in historical["data"]]
    highs = [d["high"] for d in historical["data"]]
    lows = [d["low"] for d in historical["data"]]
    current_price = prices[-1] if prices else 0
    
    # Get indicators for signal
    indicators_data = await get_technical_indicators(from_currency, to_currency)
    signal = indicators_data.get("signal", "HOLD")
    
    # Calculate ATR
    atr = calculate_atr(highs, lows, prices)
    
    # Find support/resistance
    sr_levels = find_support_resistance(prices, highs, lows)
    
    # Calculate Bollinger bands
    bollinger = calculate_bollinger_bands(prices)
    
    # Calculate TP/SL levels
    tp_sl = calculate_tp_sl(current_price, signal, atr, sr_levels, bollinger)
    
    return {
        "symbol": f"{from_currency}/{to_currency}",
        "current_price": current_price,
        "signal": signal,
        **tp_sl,
        **sr_levels,
        "atr": atr,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@api_router.post("/forex/calculate-position")
async def calculate_position(calc: PositionCalculator, from_currency: str = "EUR", to_currency: str = "USD"):
    """Calculate position size and TP/SL based on user input"""
    # Get current market data
    historical = await get_historical_data(from_currency, to_currency)
    
    if not historical.get("data"):
        raise HTTPException(status_code=404, detail="No historical data available")
    
    prices = [d["close"] for d in historical["data"]]
    highs = [d["high"] for d in historical["data"]]
    lows = [d["low"] for d in historical["data"]]
    
    # Calculate ATR for dynamic levels
    atr = calculate_atr(highs, lows, prices)
    sr_levels = find_support_resistance(prices, highs, lows)
    bollinger = calculate_bollinger_bands(prices)
    
    entry = calc.entry_price
    
    if atr and atr > 0:
        sl_distance = atr * 1.5
        tp1_distance = atr * 1.5
        tp2_distance = atr * 2.5
        tp3_distance = atr * 4.0
    else:
        sl_distance = entry * 0.003
        tp1_distance = entry * 0.005
        tp2_distance = entry * 0.008
        tp3_distance = entry * 0.012
    
    if calc.position_type.lower() == "buy":
        stop_loss = entry - sl_distance
        take_profit_1 = entry + tp1_distance
        take_profit_2 = entry + tp2_distance
        take_profit_3 = entry + tp3_distance
        
        # Adjust with support/resistance
        if sr_levels.get("support_1") and sr_levels["support_1"] < entry:
            stop_loss = max(stop_loss, sr_levels["support_1"] - (entry * 0.0005))
        
        risk_pips = (entry - stop_loss) * 10000  # For 4-decimal pairs
        reward_1_pips = (take_profit_1 - entry) * 10000
        reward_2_pips = (take_profit_2 - entry) * 10000
        reward_3_pips = (take_profit_3 - entry) * 10000
    else:
        stop_loss = entry + sl_distance
        take_profit_1 = entry - tp1_distance
        take_profit_2 = entry - tp2_distance
        take_profit_3 = entry - tp3_distance
        
        # Adjust with support/resistance
        if sr_levels.get("resistance_1") and sr_levels["resistance_1"] > entry:
            stop_loss = min(stop_loss, sr_levels["resistance_1"] + (entry * 0.0005))
        
        risk_pips = (stop_loss - entry) * 10000
        reward_1_pips = (entry - take_profit_1) * 10000
        reward_2_pips = (entry - take_profit_2) * 10000
        reward_3_pips = (entry - take_profit_3) * 10000
    
    # Calculate position size based on risk
    risk_amount = calc.account_balance * (calc.risk_percent / 100)
    pip_value = 10  # Standard lot pip value for major pairs
    position_size = risk_amount / (risk_pips * pip_value) if risk_pips > 0 else 0
    
    return {
        "entry_price": round(entry, 5),
        "position_type": calc.position_type,
        "stop_loss": round(stop_loss, 5),
        "take_profit_1": round(take_profit_1, 5),
        "take_profit_2": round(take_profit_2, 5),
        "take_profit_3": round(take_profit_3, 5),
        "risk_pips": round(risk_pips, 1),
        "reward_1_pips": round(reward_1_pips, 1),
        "reward_2_pips": round(reward_2_pips, 1),
        "reward_3_pips": round(reward_3_pips, 1),
        "risk_reward_1": round(reward_1_pips / risk_pips, 2) if risk_pips > 0 else 0,
        "risk_reward_2": round(reward_2_pips / risk_pips, 2) if risk_pips > 0 else 0,
        "risk_reward_3": round(reward_3_pips / risk_pips, 2) if risk_pips > 0 else 0,
        "suggested_lot_size": round(position_size, 2),
        "risk_amount": round(risk_amount, 2),
        "atr": atr,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@api_router.get("/forex/combined-signal/{from_currency}/{to_currency}")
async def get_combined_signal(from_currency: str, to_currency: str):
    """Get combined signal from both technical and fundamental analysis"""
    from_currency = from_currency.upper()
    to_currency = to_currency.upper()
    
    # Get technical analysis
    technical = await get_technical_indicators(from_currency, to_currency)
    tech_signal = technical.get("signal", "HOLD")
    tech_strength = technical.get("signal_strength", 0)
    
    # Get fundamental analysis
    fundamental = await get_fundamental_analysis(from_currency, to_currency)
    fund_bias = fundamental.get("fundamental_bias", "NEUTRAL")
    fund_confidence = fundamental.get("confidence", 50)
    
    # Convert signals to numeric scores
    signal_scores = {
        "STRONG_BUY": 2,
        "BUY": 1,
        "HOLD": 0,
        "NEUTRAL": 0,
        "SELL": -1,
        "STRONG_SELL": -2
    }
    
    tech_score = signal_scores.get(tech_signal, 0)
    fund_score = signal_scores.get(fund_bias, 0)
    
    # Weight: Technical 60%, Fundamental 40%
    # (Technical is more relevant for short-term trading)
    combined_score = (tech_score * 0.6) + (fund_score * 0.4)
    
    # Determine combined signal
    if combined_score >= 1.5:
        combined_signal = "STRONG_BUY"
        action = "Strong buying opportunity - both technical and fundamental align bullish"
    elif combined_score >= 0.5:
        combined_signal = "BUY"
        action = "Buying opportunity - technical indicators favor upside"
    elif combined_score <= -1.5:
        combined_signal = "STRONG_SELL"
        action = "Strong selling opportunity - both technical and fundamental align bearish"
    elif combined_score <= -0.5:
        combined_signal = "SELL"
        action = "Selling opportunity - indicators favor downside"
    else:
        combined_signal = "HOLD"
        action = "Mixed signals - wait for clearer direction"
    
    # Check for conflict
    conflict = False
    conflict_note = ""
    if (tech_score > 0 and fund_score < 0) or (tech_score < 0 and fund_score > 0):
        conflict = True
        if tech_score > 0:
            conflict_note = "Technical bullish but fundamentals bearish - consider short-term long with tight stop"
        else:
            conflict_note = "Technical bearish but fundamentals bullish - consider waiting for technical confirmation"
    
    # ========== TRADE CONFIDENCE CALCULATION ==========
    trade_confidence = 0
    confidence_factors = []
    
    # Factor 1: Signal Alignment (0-40 points)
    if (tech_score > 0 and fund_score > 0) or (tech_score < 0 and fund_score < 0):
        # Signals agree
        alignment_score = 40
        confidence_factors.append({
            "factor": "Signal Alignment",
            "status": "aligned",
            "score": 40,
            "detail": "Technical and Fundamental signals agree"
        })
    elif tech_score == 0 or fund_score == 0:
        # One is neutral
        alignment_score = 20
        confidence_factors.append({
            "factor": "Signal Alignment",
            "status": "partial",
            "score": 20,
            "detail": "One signal is neutral"
        })
    else:
        # Signals conflict
        alignment_score = 0
        confidence_factors.append({
            "factor": "Signal Alignment",
            "status": "conflict",
            "score": 0,
            "detail": "Technical and Fundamental signals conflict"
        })
    trade_confidence += alignment_score
    
    # Factor 2: Technical Strength (0-25 points)
    tech_strength_abs = abs(tech_strength)
    if tech_strength_abs >= 3:
        tech_conf_score = 25
        tech_status = "strong"
    elif tech_strength_abs >= 2:
        tech_conf_score = 18
        tech_status = "moderate"
    elif tech_strength_abs >= 1:
        tech_conf_score = 10
        tech_status = "weak"
    else:
        tech_conf_score = 0
        tech_status = "neutral"
    
    confidence_factors.append({
        "factor": "Technical Strength",
        "status": tech_status,
        "score": tech_conf_score,
        "detail": f"Strength: {tech_strength}"
    })
    trade_confidence += tech_conf_score
    
    # Factor 3: Fundamental Confidence (0-25 points)
    if fund_confidence >= 80:
        fund_conf_score = 25
        fund_status = "high"
    elif fund_confidence >= 65:
        fund_conf_score = 18
        fund_status = "moderate"
    elif fund_confidence >= 50:
        fund_conf_score = 10
        fund_status = "low"
    else:
        fund_conf_score = 5
        fund_status = "very_low"
    
    confidence_factors.append({
        "factor": "Fundamental Confidence",
        "status": fund_status,
        "score": fund_conf_score,
        "detail": f"Confidence: {fund_confidence}%"
    })
    trade_confidence += fund_conf_score
    
    # Factor 4: Signal Clarity (0-10 points)
    if abs(combined_score) >= 1.5:
        clarity_score = 10
        clarity_status = "clear"
    elif abs(combined_score) >= 0.8:
        clarity_score = 6
        clarity_status = "moderate"
    elif abs(combined_score) >= 0.3:
        clarity_score = 3
        clarity_status = "weak"
    else:
        clarity_score = 0
        clarity_status = "unclear"
    
    confidence_factors.append({
        "factor": "Signal Clarity",
        "status": clarity_status,
        "score": clarity_score,
        "detail": f"Combined score: {combined_score:.2f}"
    })
    trade_confidence += clarity_score
    
    # Determine trade recommendation based on confidence
    if trade_confidence >= 80:
        trade_recommendation = "STRONG_ENTRY"
        trade_advice = "High confidence - Consider entering with standard position size"
        risk_level = "low"
    elif trade_confidence >= 60:
        trade_recommendation = "ENTRY"
        trade_advice = "Moderate confidence - Consider entering with reduced position size"
        risk_level = "moderate"
    elif trade_confidence >= 40:
        trade_recommendation = "CAUTION"
        trade_advice = "Low confidence - Wait for better setup or use minimal position"
        risk_level = "high"
    else:
        trade_recommendation = "NO_TRADE"
        trade_advice = "Very low confidence - Do not trade, wait for signal alignment"
        risk_level = "very_high"
    
    return {
        "symbol": f"{from_currency}/{to_currency}",
        "combined_signal": combined_signal,
        "combined_score": round(combined_score, 2),
        "action": action,
        "technical": {
            "signal": tech_signal,
            "strength": tech_strength,
            "weight": "60%"
        },
        "fundamental": {
            "signal": fund_bias,
            "confidence": fund_confidence,
            "weight": "40%"
        },
        "conflict": conflict,
        "conflict_note": conflict_note,
        "trade_confidence": {
            "score": trade_confidence,
            "recommendation": trade_recommendation,
            "advice": trade_advice,
            "risk_level": risk_level,
            "factors": confidence_factors
        },
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@api_router.post("/alerts", response_model=PriceAlert)
async def create_alert(alert_data: AlertCreate):
    """Create a new price alert"""
    alert = PriceAlert(
        symbol=alert_data.symbol,
        condition=alert_data.condition,
        target_price=alert_data.target_price
    )
    
    doc = alert.model_dump()
    await db.alerts.insert_one(doc)
    
    return alert

# ============ Fundamental Analysis Endpoints ============

# Economic indicators data (curated/updated periodically)
ECONOMIC_INDICATORS = {
    "USD": {
        "interest_rate": {"value": 5.50, "previous": 5.50, "name": "Federal Funds Rate", "impact": "high"},
        "gdp_growth": {"value": 2.8, "previous": 2.1, "name": "GDP Growth Rate", "impact": "high"},
        "inflation": {"value": 3.4, "previous": 3.5, "name": "CPI Inflation", "impact": "high"},
        "unemployment": {"value": 3.7, "previous": 3.8, "name": "Unemployment Rate", "impact": "high"},
        "trade_balance": {"value": -64.2, "previous": -61.5, "name": "Trade Balance (B)", "impact": "medium"},
        "consumer_confidence": {"value": 102.0, "previous": 99.1, "name": "Consumer Confidence", "impact": "medium"},
        "pmi_manufacturing": {"value": 49.2, "previous": 47.8, "name": "Manufacturing PMI", "impact": "medium"},
        "pmi_services": {"value": 52.3, "previous": 51.4, "name": "Services PMI", "impact": "medium"},
    },
    "EUR": {
        "interest_rate": {"value": 4.50, "previous": 4.50, "name": "ECB Main Rate", "impact": "high"},
        "gdp_growth": {"value": 0.1, "previous": -0.1, "name": "GDP Growth Rate", "impact": "high"},
        "inflation": {"value": 2.9, "previous": 2.8, "name": "CPI Inflation", "impact": "high"},
        "unemployment": {"value": 6.4, "previous": 6.5, "name": "Unemployment Rate", "impact": "high"},
        "trade_balance": {"value": 28.1, "previous": 21.4, "name": "Trade Balance (B)", "impact": "medium"},
        "consumer_confidence": {"value": -15.1, "previous": -16.1, "name": "Consumer Confidence", "impact": "medium"},
        "pmi_manufacturing": {"value": 45.8, "previous": 44.8, "name": "Manufacturing PMI", "impact": "medium"},
        "pmi_services": {"value": 48.4, "previous": 48.8, "name": "Services PMI", "impact": "medium"},
    },
    "GBP": {
        "interest_rate": {"value": 5.25, "previous": 5.25, "name": "BoE Bank Rate", "impact": "high"},
        "gdp_growth": {"value": 0.1, "previous": -0.3, "name": "GDP Growth Rate", "impact": "high"},
        "inflation": {"value": 4.0, "previous": 4.6, "name": "CPI Inflation", "impact": "high"},
        "unemployment": {"value": 4.2, "previous": 4.3, "name": "Unemployment Rate", "impact": "high"},
        "trade_balance": {"value": -4.8, "previous": -3.1, "name": "Trade Balance (B)", "impact": "medium"},
        "consumer_confidence": {"value": -19.0, "previous": -21.0, "name": "Consumer Confidence", "impact": "medium"},
        "pmi_manufacturing": {"value": 47.0, "previous": 46.2, "name": "Manufacturing PMI", "impact": "medium"},
        "pmi_services": {"value": 53.4, "previous": 53.8, "name": "Services PMI", "impact": "medium"},
    },
    "JPY": {
        "interest_rate": {"value": 0.10, "previous": -0.10, "name": "BoJ Policy Rate", "impact": "high"},
        "gdp_growth": {"value": 1.2, "previous": -2.9, "name": "GDP Growth Rate", "impact": "high"},
        "inflation": {"value": 2.8, "previous": 2.5, "name": "CPI Inflation", "impact": "high"},
        "unemployment": {"value": 2.4, "previous": 2.5, "name": "Unemployment Rate", "impact": "high"},
        "trade_balance": {"value": -0.66, "previous": -0.93, "name": "Trade Balance (T)", "impact": "medium"},
        "consumer_confidence": {"value": 38.1, "previous": 37.2, "name": "Consumer Confidence", "impact": "medium"},
        "pmi_manufacturing": {"value": 48.0, "previous": 47.9, "name": "Manufacturing PMI", "impact": "medium"},
        "pmi_services": {"value": 51.5, "previous": 51.5, "name": "Services PMI", "impact": "medium"},
    },
    "XAU": {
        "real_rates": {"value": 1.8, "previous": 2.1, "name": "US Real Interest Rates", "impact": "high"},
        "inflation_expectations": {"value": 2.4, "previous": 2.2, "name": "Inflation Expectations", "impact": "high"},
        "dxy_index": {"value": 104.5, "previous": 106.2, "name": "US Dollar Index", "impact": "high"},
        "central_bank_buying": {"value": 387, "previous": 290, "name": "Central Bank Gold Buying (tons)", "impact": "high"},
        "etf_flows": {"value": 12.5, "previous": -8.3, "name": "Gold ETF Flows (tons)", "impact": "medium"},
        "geopolitical_risk": {"value": 165, "previous": 142, "name": "Geopolitical Risk Index", "impact": "medium"},
        "mine_production": {"value": 3100, "previous": 3090, "name": "Annual Mine Production (tons)", "impact": "low"},
        "jewelry_demand": {"value": 2100, "previous": 2050, "name": "Jewelry Demand (tons)", "impact": "low"},
    },
}

# Economic calendar events
def get_economic_calendar():
    """Generate upcoming economic events"""
    from datetime import timedelta
    
    base_events = [
        {"title": "FOMC Meeting Minutes", "country": "US", "currency": "USD", "impact": "high", "time": "19:00"},
        {"title": "Non-Farm Payrolls", "country": "US", "currency": "USD", "impact": "high", "time": "13:30"},
        {"title": "CPI m/m", "country": "US", "currency": "USD", "impact": "high", "time": "13:30"},
        {"title": "Retail Sales m/m", "country": "US", "currency": "USD", "impact": "medium", "time": "13:30"},
        {"title": "ECB Interest Rate Decision", "country": "EU", "currency": "EUR", "impact": "high", "time": "13:15"},
        {"title": "German ZEW Economic Sentiment", "country": "DE", "currency": "EUR", "impact": "medium", "time": "10:00"},
        {"title": "EU CPI y/y", "country": "EU", "currency": "EUR", "impact": "high", "time": "10:00"},
        {"title": "BoE Interest Rate Decision", "country": "UK", "currency": "GBP", "impact": "high", "time": "12:00"},
        {"title": "UK CPI y/y", "country": "UK", "currency": "GBP", "impact": "high", "time": "07:00"},
        {"title": "UK GDP m/m", "country": "UK", "currency": "GBP", "impact": "high", "time": "07:00"},
        {"title": "BoJ Policy Rate", "country": "JP", "currency": "JPY", "impact": "high", "time": "03:00"},
        {"title": "Japan CPI y/y", "country": "JP", "currency": "JPY", "impact": "medium", "time": "00:30"},
        {"title": "Japan Trade Balance", "country": "JP", "currency": "JPY", "impact": "medium", "time": "00:50"},
    ]
    
    events = []
    now = datetime.now(timezone.utc)
    
    for i, event in enumerate(base_events):
        # Spread events over next 14 days
        event_date = now + timedelta(days=(i % 14) + 1)
        events.append({
            "id": str(uuid.uuid4()),
            "title": event["title"],
            "country": event["country"],
            "currency": event["currency"],
            "date": event_date.strftime("%Y-%m-%d"),
            "time": event["time"],
            "impact": event["impact"],
            "forecast": None,
            "previous": None,
            "actual": None
        })
    
    return sorted(events, key=lambda x: (x["date"], x["time"]))

def calculate_currency_strength(currency: str) -> dict:
    """Calculate currency strength based on fundamentals"""
    indicators = ECONOMIC_INDICATORS.get(currency, {})
    if not indicators:
        return {"strength": 50, "trend": "neutral", "factors": []}
    
    strength = 50  # Base strength
    factors = []
    
    # Special handling for Gold (XAU)
    if currency == "XAU":
        # Real rates (lower = better for gold)
        rr = indicators.get("real_rates", {})
        if rr:
            if rr["value"] < 1:
                strength += 15
                factors.append({"name": "Real Rates", "impact": "positive", "detail": f"Low real rates at {rr['value']}%"})
            elif rr["value"] > 2.5:
                strength -= 10
                factors.append({"name": "Real Rates", "impact": "negative", "detail": f"High real rates at {rr['value']}%"})
            elif rr["value"] < rr.get("previous", rr["value"]):
                strength += 8
                factors.append({"name": "Real Rates", "impact": "positive", "detail": f"Falling to {rr['value']}%"})
        
        # Inflation expectations (higher = better for gold)
        ie = indicators.get("inflation_expectations", {})
        if ie:
            if ie["value"] > 2.5:
                strength += 10
                factors.append({"name": "Inflation Expectations", "impact": "positive", "detail": f"High at {ie['value']}%"})
            elif ie["value"] > ie.get("previous", ie["value"]):
                strength += 5
                factors.append({"name": "Inflation Expectations", "impact": "positive", "detail": f"Rising to {ie['value']}%"})
        
        # DXY (lower = better for gold)
        dxy = indicators.get("dxy_index", {})
        if dxy:
            if dxy["value"] < 100:
                strength += 12
                factors.append({"name": "US Dollar Index", "impact": "positive", "detail": f"Weak dollar at {dxy['value']}"})
            elif dxy["value"] > 105:
                strength -= 8
                factors.append({"name": "US Dollar Index", "impact": "negative", "detail": f"Strong dollar at {dxy['value']}"})
            elif dxy["value"] < dxy.get("previous", dxy["value"]):
                strength += 5
                factors.append({"name": "US Dollar Index", "impact": "positive", "detail": f"Dollar weakening to {dxy['value']}"})
        
        # Central bank buying (higher = better for gold)
        cb = indicators.get("central_bank_buying", {})
        if cb:
            if cb["value"] > 300:
                strength += 10
                factors.append({"name": "Central Bank Buying", "impact": "positive", "detail": f"Strong at {cb['value']} tons"})
            elif cb["value"] > cb.get("previous", cb["value"]):
                strength += 5
                factors.append({"name": "Central Bank Buying", "impact": "positive", "detail": f"Increasing to {cb['value']} tons"})
        
        # ETF flows (positive = better for gold)
        etf = indicators.get("etf_flows", {})
        if etf:
            if etf["value"] > 0:
                strength += 8
                factors.append({"name": "ETF Flows", "impact": "positive", "detail": f"Inflows of {etf['value']} tons"})
            else:
                strength -= 5
                factors.append({"name": "ETF Flows", "impact": "negative", "detail": f"Outflows of {abs(etf['value'])} tons"})
        
        # Geopolitical risk (higher = better for gold as safe haven)
        geo = indicators.get("geopolitical_risk", {})
        if geo:
            if geo["value"] > 150:
                strength += 10
                factors.append({"name": "Geopolitical Risk", "impact": "positive", "detail": f"High risk index at {geo['value']}"})
            elif geo["value"] > geo.get("previous", geo["value"]):
                strength += 5
                factors.append({"name": "Geopolitical Risk", "impact": "positive", "detail": f"Rising to {geo['value']}"})
        
        # Normalize and return
        strength = max(0, min(100, strength))
        trend = "bullish" if strength > 60 else "bearish" if strength < 40 else "neutral"
        return {"strength": strength, "trend": trend, "factors": factors}
    
    # Standard currency handling below
    # Interest rate differential (higher = stronger)
    ir = indicators.get("interest_rate", {})
    if ir:
        if ir["value"] > 3:
            strength += 10
            factors.append({"name": "Interest Rate", "impact": "positive", "detail": f"High rate at {ir['value']}%"})
        elif ir["value"] < 1:
            strength -= 10
            factors.append({"name": "Interest Rate", "impact": "negative", "detail": f"Low rate at {ir['value']}%"})
        else:
            factors.append({"name": "Interest Rate", "impact": "neutral", "detail": f"Moderate at {ir['value']}%"})
    
    # GDP growth
    gdp = indicators.get("gdp_growth", {})
    if gdp:
        if gdp["value"] > 2:
            strength += 8
            factors.append({"name": "GDP Growth", "impact": "positive", "detail": f"Strong growth at {gdp['value']}%"})
        elif gdp["value"] < 0:
            strength -= 8
            factors.append({"name": "GDP Growth", "impact": "negative", "detail": f"Contraction at {gdp['value']}%"})
        elif gdp["value"] > gdp.get("previous", 0):
            strength += 3
            factors.append({"name": "GDP Growth", "impact": "positive", "detail": f"Improving to {gdp['value']}%"})
    
    # Inflation (moderate is good, too high or too low is bad)
    inf = indicators.get("inflation", {})
    if inf:
        if 1.5 <= inf["value"] <= 3:
            strength += 5
            factors.append({"name": "Inflation", "impact": "positive", "detail": f"Stable at {inf['value']}%"})
        elif inf["value"] > 5:
            strength -= 8
            factors.append({"name": "Inflation", "impact": "negative", "detail": f"High inflation at {inf['value']}%"})
        elif inf["value"] < inf.get("previous", inf["value"]):
            strength += 3
            factors.append({"name": "Inflation", "impact": "positive", "detail": f"Cooling to {inf['value']}%"})
    
    # Unemployment (lower = better)
    unemp = indicators.get("unemployment", {})
    if unemp:
        if unemp["value"] < 4:
            strength += 6
            factors.append({"name": "Employment", "impact": "positive", "detail": f"Strong at {unemp['value']}%"})
        elif unemp["value"] > 7:
            strength -= 6
            factors.append({"name": "Employment", "impact": "negative", "detail": f"Weak at {unemp['value']}%"})
    
    # PMI indicators
    pmi_mfg = indicators.get("pmi_manufacturing", {})
    pmi_svc = indicators.get("pmi_services", {})
    if pmi_mfg and pmi_svc:
        avg_pmi = (pmi_mfg["value"] + pmi_svc["value"]) / 2
        if avg_pmi > 52:
            strength += 5
            factors.append({"name": "PMI", "impact": "positive", "detail": f"Expansion at {avg_pmi:.1f}"})
        elif avg_pmi < 48:
            strength -= 5
            factors.append({"name": "PMI", "impact": "negative", "detail": f"Contraction at {avg_pmi:.1f}"})
    
    # Trade balance
    tb = indicators.get("trade_balance", {})
    if tb:
        if tb["value"] > 0:
            strength += 3
            factors.append({"name": "Trade Balance", "impact": "positive", "detail": f"Surplus"})
        elif tb["value"] < -50:
            strength -= 3
            factors.append({"name": "Trade Balance", "impact": "negative", "detail": f"Large deficit"})
    
    # Normalize strength to 0-100
    strength = max(0, min(100, strength))
    
    trend = "bullish" if strength > 60 else "bearish" if strength < 40 else "neutral"
    
    return {
        "strength": strength,
        "trend": trend,
        "factors": factors
    }

@api_router.get("/fundamental/indicators/{currency}")
async def get_economic_indicators(currency: str):
    """Get economic indicators for a currency"""
    currency = currency.upper()
    indicators = ECONOMIC_INDICATORS.get(currency, {})
    
    if not indicators:
        raise HTTPException(status_code=404, detail=f"No data for currency: {currency}")
    
    result = []
    for key, data in indicators.items():
        change = data["value"] - data["previous"]
        change_pct = (change / data["previous"] * 100) if data["previous"] != 0 else 0
        
        # Determine trend based on indicator type
        if key in ["unemployment", "inflation"]:
            trend = "bullish" if change < 0 else "bearish" if change > 0 else "neutral"
        else:
            trend = "bullish" if change > 0 else "bearish" if change < 0 else "neutral"
        
        result.append({
            "key": key,
            "name": data["name"],
            "country": currency,
            "currency": currency,
            "value": data["value"],
            "previous": data["previous"],
            "change": round(change, 2),
            "change_pct": round(change_pct, 2),
            "impact": data["impact"],
            "trend": trend,
            "updated": datetime.now(timezone.utc).isoformat()
        })
    
    return result

@api_router.get("/fundamental/calendar")
async def get_calendar():
    """Get economic calendar events"""
    return get_economic_calendar()

@api_router.get("/fundamental/strength/{currency}")
async def get_currency_strength(currency: str):
    """Get currency strength analysis"""
    currency = currency.upper()
    strength_data = calculate_currency_strength(currency)
    
    return {
        "currency": currency,
        **strength_data,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@api_router.get("/fundamental/analysis/{from_currency}/{to_currency}")
async def get_fundamental_analysis(from_currency: str, to_currency: str):
    """Get fundamental analysis for a forex pair"""
    from_currency = from_currency.upper()
    to_currency = to_currency.upper()
    
    base_strength = calculate_currency_strength(from_currency)
    quote_strength = calculate_currency_strength(to_currency)
    
    # Calculate fundamental bias
    strength_diff = base_strength["strength"] - quote_strength["strength"]
    
    if strength_diff > 15:
        bias = "STRONG_BUY"
        confidence = min(95, 70 + abs(strength_diff))
    elif strength_diff > 5:
        bias = "BUY"
        confidence = min(80, 55 + abs(strength_diff))
    elif strength_diff < -15:
        bias = "STRONG_SELL"
        confidence = min(95, 70 + abs(strength_diff))
    elif strength_diff < -5:
        bias = "SELL"
        confidence = min(80, 55 + abs(strength_diff))
    else:
        bias = "NEUTRAL"
        confidence = 50
    
    # Combine factors
    all_factors = []
    for f in base_strength["factors"]:
        all_factors.append({**f, "currency": from_currency})
    for f in quote_strength["factors"]:
        all_factors.append({**f, "currency": to_currency})
    
    return {
        "symbol": f"{from_currency}/{to_currency}",
        "base_currency": from_currency,
        "quote_currency": to_currency,
        "base_strength": base_strength["strength"],
        "base_trend": base_strength["trend"],
        "quote_strength": quote_strength["strength"],
        "quote_trend": quote_strength["trend"],
        "fundamental_bias": bias,
        "confidence": confidence,
        "strength_differential": round(strength_diff, 1),
        "factors": all_factors,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

@api_router.get("/alerts", response_model=List[PriceAlert])
async def get_alerts():
    """Get all price alerts"""
    alerts = await db.alerts.find({}, {"_id": 0}).to_list(100)
    return alerts

@api_router.delete("/alerts/{alert_id}")
async def delete_alert(alert_id: str):
    """Delete a price alert"""
    result = await db.alerts.delete_one({"id": alert_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Alert not found")
    return {"message": "Alert deleted successfully"}

@api_router.put("/alerts/{alert_id}/toggle")
async def toggle_alert(alert_id: str):
    """Toggle alert active status"""
    alert = await db.alerts.find_one({"id": alert_id}, {"_id": 0})
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    
    new_status = not alert.get("is_active", True)
    await db.alerts.update_one(
        {"id": alert_id},
        {"$set": {"is_active": new_status}}
    )
    
    return {"message": "Alert toggled", "is_active": new_status}

@api_router.post("/alerts/check")
async def check_alerts():
    """Check all active alerts against current prices"""
    alerts = await db.alerts.find({"is_active": True, "is_triggered": False}, {"_id": 0}).to_list(100)
    triggered = []
    
    for alert in alerts:
        symbol_parts = alert["symbol"].split("/")
        if len(symbol_parts) != 2:
            continue
            
        rate = await get_forex_rate(symbol_parts[0], symbol_parts[1])
        current_price = rate.get("exchange_rate", 0)
        
        should_trigger = False
        if alert["condition"] == "above" and current_price >= alert["target_price"]:
            should_trigger = True
        elif alert["condition"] == "below" and current_price <= alert["target_price"]:
            should_trigger = True
        
        if should_trigger:
            await db.alerts.update_one(
                {"id": alert["id"]},
                {"$set": {
                    "is_triggered": True,
                    "triggered_at": datetime.now(timezone.utc).isoformat()
                }}
            )
            triggered.append({
                **alert,
                "current_price": current_price,
                "triggered_at": datetime.now(timezone.utc).isoformat()
            })
    
    return {"triggered_alerts": triggered}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
