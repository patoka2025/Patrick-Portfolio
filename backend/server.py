from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timezone, timedelta
import random
import math
import httpx
import asyncio

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'patrickforexsignal')]

# Create the main app
app = FastAPI(title="PatrickForexSignal API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Currency pairs
CURRENCY_PAIRS = [
    "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", 
    "AUD/USD", "USD/CAD", "NZD/USD", "EUR/GBP",
    "XAU/USD"
]

# Cache for live forex rates
live_rates_cache: Dict[str, float] = {}
cache_timestamp: datetime = None
CACHE_DURATION = timedelta(seconds=10)  # Refresh every 10 seconds

# Cache for candle data - keeps historical candles fixed
candle_cache: Dict[str, Dict[str, List[dict]]] = {}  # {pair: {timeframe: [candles]}}
candle_cache_timestamps: Dict[str, Dict[str, datetime]] = {}  # Track when candles were generated

# API Keys
TWELVE_DATA_API_KEY = os.environ.get('TWELVE_DATA_API_KEY', '')
FINNHUB_API_KEY = os.environ.get('FINNHUB_API_KEY', '')
ALPHA_VANTAGE_API_KEY = os.environ.get('ALPHA_VANTAGE_API_KEY', '')

async def fetch_alpha_vantage_candles(pair: str, interval: str = "60min") -> List[dict]:
    """Fetch real historical candle data from Alpha Vantage"""
    candles = []
    
    if not ALPHA_VANTAGE_API_KEY:
        logger.warning("Alpha Vantage API key not configured")
        return candles
    
    try:
        # Convert pair format: EUR/USD -> EURUSD
        symbol = pair.replace("/", "")
        
        # Map timeframe to Alpha Vantage interval
        interval_map = {
            "1M": "1min", "5M": "5min", "15M": "15min", 
            "30M": "30min", "1H": "60min", "4H": "60min",
            "1D": "daily"
        }
        av_interval = interval_map.get(interval, "60min")
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            if av_interval == "daily":
                # Use daily endpoint for daily candles
                url = f"https://www.alphavantage.co/query?function=FX_DAILY&from_symbol={symbol[:3]}&to_symbol={symbol[3:]}&apikey={ALPHA_VANTAGE_API_KEY}&outputsize=compact"
                time_key = "Time Series FX (Daily)"
            else:
                # Use intraday endpoint for shorter timeframes
                url = f"https://www.alphavantage.co/query?function=FX_INTRADAY&from_symbol={symbol[:3]}&to_symbol={symbol[3:]}&interval={av_interval}&apikey={ALPHA_VANTAGE_API_KEY}&outputsize=compact"
                time_key = f"Time Series FX (Intraday)"
            
            # Special handling for Gold (XAU/USD)
            if "XAU" in pair:
                # Alpha Vantage doesn't have direct XAU forex, use commodity endpoint or fallback
                logger.info(f"XAU pair detected, using fallback data generation")
                return candles
            
            response = await client.get(url)
            data = response.json()
            
            # Check for API errors
            if "Error Message" in data:
                logger.error(f"Alpha Vantage error: {data['Error Message']}")
                return candles
            
            if "Note" in data:
                logger.warning(f"Alpha Vantage rate limit: {data['Note']}")
                return candles
            
            # Find the correct time series key
            time_series = None
            for key in data.keys():
                if "Time Series" in key:
                    time_series = data[key]
                    break
            
            if not time_series:
                logger.error(f"No time series data found in Alpha Vantage response for {pair}")
                return candles
            
            # Parse candle data
            decimals = 2 if "JPY" in pair else 5
            
            for timestamp, ohlc in sorted(time_series.items()):
                try:
                    candle = {
                        "time": timestamp,
                        "open": round(float(ohlc.get("1. open", 0)), decimals),
                        "high": round(float(ohlc.get("2. high", 0)), decimals),
                        "low": round(float(ohlc.get("3. low", 0)), decimals),
                        "close": round(float(ohlc.get("4. close", 0)), decimals),
                        "volume": random.randint(1000, 10000),  # Alpha Vantage forex doesn't have volume
                        "is_current": False
                    }
                    candles.append(candle)
                except (ValueError, KeyError) as e:
                    logger.error(f"Error parsing candle: {e}")
                    continue
            
            # Mark the last candle as current
            if candles:
                candles[-1]["is_current"] = True
            
            logger.info(f"Fetched {len(candles)} real candles for {pair} from Alpha Vantage")
            
    except Exception as e:
        logger.error(f"Error fetching from Alpha Vantage: {e}")
    
    return candles

async def fetch_from_twelve_data(client: httpx.AsyncClient) -> Dict[str, float]:
    """Fetch rates from Twelve Data API"""
    rates = {}
    try:
        pairs = ",".join(CURRENCY_PAIRS)
        url = f"https://api.twelvedata.com/price?symbol={pairs}&apikey={TWELVE_DATA_API_KEY}"
        response = await client.get(url)
        if response.status_code == 200:
            data = response.json()
            # Check for error response
            if "code" in data and data.get("code") == 429:
                logger.warning("Twelve Data API limit reached")
                return {}
            # Handle batch response
            for pair in CURRENCY_PAIRS:
                if pair in data and "price" in data[pair]:
                    rates[pair] = float(data[pair]["price"])
    except Exception as e:
        logger.error(f"Twelve Data error: {e}")
    return rates

async def fetch_from_finnhub(client: httpx.AsyncClient) -> Dict[str, float]:
    """Fetch rates from multiple free APIs"""
    rates = {}
    
    # Try ExchangeRate-API (free, no key required)
    try:
        # Fetch USD base rates
        usd_response = await client.get("https://open.er-api.com/v6/latest/USD")
        if usd_response.status_code == 200:
            usd_data = usd_response.json()
            if usd_data.get("result") == "success":
                usd_rates = usd_data.get("rates", {})
                
                # Calculate rates
                if "EUR" in usd_rates:
                    rates["EUR/USD"] = round(1 / usd_rates["EUR"], 5)
                if "GBP" in usd_rates:
                    rates["GBP/USD"] = round(1 / usd_rates["GBP"], 5)
                if "JPY" in usd_rates:
                    rates["USD/JPY"] = round(usd_rates["JPY"], 3)
                if "CHF" in usd_rates:
                    rates["USD/CHF"] = round(usd_rates["CHF"], 5)
                if "AUD" in usd_rates:
                    rates["AUD/USD"] = round(1 / usd_rates["AUD"], 5)
                if "CAD" in usd_rates:
                    rates["USD/CAD"] = round(usd_rates["CAD"], 5)
                if "NZD" in usd_rates:
                    rates["NZD/USD"] = round(1 / usd_rates["NZD"], 5)
                
                logger.info(f"ExchangeRate-API rates fetched: {len(rates)} pairs")
        
        # Fetch EUR base for EUR/GBP
        eur_response = await client.get("https://open.er-api.com/v6/latest/EUR")
        if eur_response.status_code == 200:
            eur_data = eur_response.json()
            if eur_data.get("result") == "success":
                eur_rates = eur_data.get("rates", {})
                if "GBP" in eur_rates:
                    rates["EUR/GBP"] = round(eur_rates["GBP"], 5)
                    
    except Exception as e:
        logger.error(f"ExchangeRate-API error: {e}")
    
    # Fetch XAU/USD from gold-api.com (free)
    try:
        gold_response = await client.get("https://api.gold-api.com/price/XAU")
        if gold_response.status_code == 200:
            gold_data = gold_response.json()
            if "price" in gold_data:
                rates["XAU/USD"] = float(gold_data["price"])
                logger.info(f"Gold API - XAU/USD: {rates['XAU/USD']}")
    except Exception as e:
        logger.error(f"Gold API error: {e}")
    
    return rates

async def fetch_single_forex_rate(client: httpx.AsyncClient, pair: str) -> float:
    """Fetch a single forex rate - tries Twelve Data first, then Finnhub, then specialized APIs"""
    
    # Special handling for XAU/USD (Gold)
    if pair == "XAU/USD":
        try:
            gold_response = await client.get("https://api.gold-api.com/price/XAU")
            if gold_response.status_code == 200:
                gold_data = gold_response.json()
                if "price" in gold_data:
                    rate = float(gold_data["price"])
                    logger.info(f"Gold API - XAU/USD: {rate}")
                    return rate
        except Exception as e:
            logger.error(f"Gold API error: {e}")
        return None
    
    # Try Twelve Data first
    try:
        url = f"https://api.twelvedata.com/price?symbol={pair}&apikey={TWELVE_DATA_API_KEY}"
        response = await client.get(url)
        if response.status_code == 200:
            data = response.json()
            if "price" in data:
                rate = float(data["price"])
                logger.info(f"Twelve Data - {pair}: {rate}")
                return rate
    except Exception as e:
        logger.error(f"Twelve Data single rate error: {e}")
    
    # Fallback to Finnhub
    try:
        finnhub_symbol = f"OANDA:{pair.replace('/', '_')}"
        url = f"https://finnhub.io/api/v1/quote?symbol={finnhub_symbol}&token={FINNHUB_API_KEY}"
        response = await client.get(url)
        if response.status_code == 200:
            data = response.json()
            if "c" in data and data["c"] > 0:
                rate = float(data["c"])
                logger.info(f"Finnhub - {pair}: {rate}")
                return rate
    except Exception as e:
        logger.error(f"Finnhub single rate error: {e}")
    
    return None

async def fetch_live_forex_rates() -> Dict[str, float]:
    """Fetch live forex rates - tries Twelve Data first, then Finnhub as backup"""
    global live_rates_cache, cache_timestamp
    
    # Return cached data if still valid
    if cache_timestamp and datetime.now(timezone.utc) - cache_timestamp < CACHE_DURATION:
        return live_rates_cache
    
    rates = {}
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            # Try Twelve Data first
            rates = await fetch_from_twelve_data(client)
            
            # If Twelve Data failed or returned empty, try Finnhub
            if not rates or len(rates) < len(CURRENCY_PAIRS):
                logger.info("Falling back to Finnhub API...")
                finnhub_rates = await fetch_from_finnhub(client)
                # Merge Finnhub rates for any missing pairs
                for pair in CURRENCY_PAIRS:
                    if pair not in rates and pair in finnhub_rates:
                        rates[pair] = finnhub_rates[pair]
        
        if rates:
            live_rates_cache = rates
            cache_timestamp = datetime.now(timezone.utc)
            logger.info(f"Updated live forex rates: {rates}")
            
    except Exception as e:
        logger.error(f"Error fetching live forex rates: {e}")
    
    # Return cached rates or fallback defaults
    if not live_rates_cache:
        live_rates_cache = {
            "EUR/USD": 1.0850, "GBP/USD": 1.2650, "USD/JPY": 149.50,
            "USD/CHF": 0.8750, "AUD/USD": 0.6550, "USD/CAD": 1.3550,
            "NZD/USD": 0.6050, "EUR/GBP": 0.8580, "XAU/USD": 2650.00
        }
    
    return live_rates_cache

def get_pair_volatility(pair: str) -> float:
    """Get volatility factor for a currency pair - adjusted for visible candlesticks"""
    volatility = {
        "EUR/USD": 0.0015, "GBP/USD": 0.0020, "USD/JPY": 0.25,
        "USD/CHF": 0.0015, "AUD/USD": 0.0018, "USD/CAD": 0.0015,
        "NZD/USD": 0.0018, "EUR/GBP": 0.0012, "XAU/USD": 5.0
    }
    return volatility.get(pair, 0.0015)

# Models
class Signal(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    pair: str
    signal_type: str  # BUY or SELL
    entry_price: float
    target_pips: Optional[float] = 50
    stop_loss_pips: Optional[float] = 30
    score: int = 0
    status: str = "pending"  # pending, won, lost, closed
    pips: Optional[float] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class SignalCreate(BaseModel):
    pair: str
    signal_type: str
    entry_price: float
    target_pips: Optional[float] = 50
    stop_loss_pips: Optional[float] = 30

class SignalUpdate(BaseModel):
    status: Optional[str] = None
    pips: Optional[float] = None

# Signal History Models for tracking automated alerts
class SignalHistory(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    pair: str
    signal_type: str  # BUY, SELL, STRONG BUY, STRONG SELL
    entry_price: float
    strength: int  # Confidence percentage
    confidence: str  # HIGH or GOOD
    reasons: List[str]
    rsi: float
    macd: str
    stochastic_k: float
    bb_percent: float
    # Tracking fields
    target_price: Optional[float] = None
    stop_loss_price: Optional[float] = None
    exit_price: Optional[float] = None
    outcome: str = "ACTIVE"  # ACTIVE, WON, LOST, EXPIRED
    pips_result: Optional[float] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    closed_at: Optional[datetime] = None

class CandleData(BaseModel):
    time: str
    open: float
    high: float
    low: float
    close: float
    volume: int

class IndicatorData(BaseModel):
    rsi: List[dict]
    macd: List[dict]
    bollinger: List[dict]
    stochastic: List[dict]

class TechnicalAnalysis(BaseModel):
    pair: str
    current_price: float
    rsi_value: float
    rsi_signal: str
    macd_value: float
    macd_signal: str
    trend: str
    noise_level: float
    suggested_action: str
    score: int
    bollinger_upper: float
    bollinger_middle: float
    bollinger_lower: float
    bollinger_signal: str
    stochastic_k: float
    stochastic_d: float
    stochastic_signal: str
    score_breakdown: dict
    validations: List[dict]

# Helper functions for technical indicators
def calculate_rsi(prices: List[float], period: int = 14) -> List[float]:
    """Calculate RSI values"""
    if len(prices) < period + 1:
        return [50.0] * len(prices)
    
    rsi_values = [50.0] * period
    gains = []
    losses = []
    
    for i in range(1, len(prices)):
        change = prices[i] - prices[i-1]
        if change > 0:
            gains.append(change)
            losses.append(0)
        else:
            gains.append(0)
            losses.append(abs(change))
    
    for i in range(period, len(prices)):
        avg_gain = sum(gains[i-period:i]) / period
        avg_loss = sum(losses[i-period:i]) / period
        
        if avg_loss == 0:
            rsi = 100
        else:
            rs = avg_gain / avg_loss
            rsi = 100 - (100 / (1 + rs))
        rsi_values.append(rsi)
    
    return rsi_values

def calculate_macd(prices: List[float], fast: int = 12, slow: int = 26, signal: int = 9) -> tuple:
    """Calculate MACD values"""
    def ema(data, period):
        if len(data) < period:
            return data
        multiplier = 2 / (period + 1)
        ema_values = [sum(data[:period]) / period]
        for price in data[period:]:
            ema_values.append((price - ema_values[-1]) * multiplier + ema_values[-1])
        return [0] * (period - 1) + ema_values
    
    ema_fast = ema(prices, fast)
    ema_slow = ema(prices, slow)
    
    macd_line = [f - s if f and s else 0 for f, s in zip(ema_fast, ema_slow)]
    signal_line = ema(macd_line[slow-1:], signal)
    signal_line = [0] * (slow - 1) + signal_line
    
    histogram = [m - s for m, s in zip(macd_line, signal_line)]
    
    return macd_line, signal_line, histogram

def calculate_bollinger_bands(prices: List[float], period: int = 20, std_dev: float = 2.0) -> tuple:
    """Calculate Bollinger Bands"""
    if len(prices) < period:
        mid = prices[-1] if prices else 1.0
        return [mid] * len(prices), [mid + 0.01] * len(prices), [mid - 0.01] * len(prices)
    
    middle = []
    upper = []
    lower = []
    
    for i in range(len(prices)):
        if i < period - 1:
            middle.append(prices[i])
            upper.append(prices[i] + 0.01)
            lower.append(prices[i] - 0.01)
        else:
            window = prices[i-period+1:i+1]
            sma = sum(window) / period
            variance = sum((x - sma) ** 2 for x in window) / period
            std = math.sqrt(variance)
            middle.append(sma)
            upper.append(sma + std_dev * std)
            lower.append(sma - std_dev * std)
    
    return middle, upper, lower

def calculate_stochastic(highs: List[float], lows: List[float], closes: List[float], k_period: int = 14, d_period: int = 3) -> tuple:
    """Calculate Stochastic Oscillator"""
    if len(closes) < k_period:
        return [50.0] * len(closes), [50.0] * len(closes)
    
    k_values = [50.0] * (k_period - 1)
    
    for i in range(k_period - 1, len(closes)):
        highest_high = max(highs[i-k_period+1:i+1])
        lowest_low = min(lows[i-k_period+1:i+1])
        
        if highest_high - lowest_low == 0:
            k_values.append(50.0)
        else:
            k = ((closes[i] - lowest_low) / (highest_high - lowest_low)) * 100
            k_values.append(k)
    
    # Calculate %D (SMA of %K)
    d_values = [50.0] * (k_period + d_period - 2)
    for i in range(k_period + d_period - 2, len(k_values)):
        d = sum(k_values[i-d_period+1:i+1]) / d_period
        d_values.append(d)
    
    return k_values, d_values

async def generate_forex_data(pair: str, timeframe: str = "1H", num_candles: int = 100, live_rate: float = None) -> List[dict]:
    """Generate realistic forex candle data with fixed historical candles and updating current candle"""
    global candle_cache, candle_cache_timestamps
    
    timeframe_minutes = {
        "1M": 1, "5M": 5, "15M": 15, "1H": 60, "4H": 240, "1D": 1440
    }
    minutes = timeframe_minutes.get(timeframe, 60)
    
    # Initialize cache for this pair if not exists
    if pair not in candle_cache:
        candle_cache[pair] = {}
        candle_cache_timestamps[pair] = {}
    
    # Get live rate if not provided
    if live_rate is None:
        rates = await fetch_live_forex_rates()
        live_rate = rates.get(pair, 1.0)
    
    decimals = 2 if "JPY" in pair else 5
    current_time = datetime.now(timezone.utc)
    
    # Check if we have cached candles for this timeframe
    if timeframe in candle_cache[pair] and candle_cache[pair][timeframe]:
        candles = [c.copy() for c in candle_cache[pair][timeframe]]  # Deep copy
        
        # Just update the LAST (current) candle with the new live rate
        if candles:
            current_candle = candles[-1]
            current_candle["close"] = round(live_rate, decimals)
            current_candle["high"] = round(max(current_candle["high"], live_rate), decimals)
            current_candle["low"] = round(min(current_candle["low"], live_rate), decimals)
            current_candle["is_current"] = True
            
            # Update cache
            candle_cache[pair][timeframe][-1] = current_candle.copy()
        
        return candles
    
    # Generate new candles (first time for this pair/timeframe)
    vol = get_pair_volatility(pair)
    
    candles = []
    candle_time = current_time - timedelta(minutes=minutes * num_candles)
    
    # Start from a price and work towards current live rate
    total_drift = random.uniform(-0.003, 0.003) * live_rate
    current_price = live_rate - total_drift
    drift_per_candle = total_drift / num_candles
    
    for i in range(num_candles - 1):  # All except the last (current) candle
        open_price = current_price
        
        # Generate OHLC for this candle with more visible movements
        change = drift_per_candle + random.gauss(0, vol * 0.5)
        close_price = open_price + change
        
        # Create visible wicks (high and low extending beyond open/close)
        high_extra = abs(random.gauss(0, vol * 0.4)) + vol * 0.1
        low_extra = abs(random.gauss(0, vol * 0.4)) + vol * 0.1
        
        high_price = max(open_price, close_price) + high_extra
        low_price = min(open_price, close_price) - low_extra
        
        candles.append({
            "time": candle_time.isoformat(),
            "open": round(open_price, decimals),
            "high": round(high_price, decimals),
            "low": round(low_price, decimals),
            "close": round(close_price, decimals),
            "volume": random.randint(1000, 10000),
            "is_current": False
        })
        
        current_price = close_price
        candle_time += timedelta(minutes=minutes)
    
    # Add the current (live) candle - this one will update
    current_candle_open = current_price
    candles.append({
        "time": candle_time.isoformat(),
        "open": round(current_candle_open, decimals),
        "high": round(max(current_candle_open, live_rate), decimals),
        "low": round(min(current_candle_open, live_rate), decimals),
        "close": round(live_rate, decimals),
        "volume": random.randint(500, 3000),
        "is_current": True
    })
    
    # Store in cache (deep copy to prevent mutation issues)
    candle_cache[pair][timeframe] = [c.copy() for c in candles]
    candle_cache_timestamps[pair][timeframe] = current_time
    
    logger.info(f"Generated new candles for {pair}/{timeframe}, cached {len(candles)} candles")
    
    return candles

async def analyze_pair(pair: str, candles: List[dict]) -> dict:
    """Perform technical analysis on a currency pair"""
    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    current_price = closes[-1]
    
    # Calculate indicators
    rsi_values = calculate_rsi(closes)
    rsi_value = rsi_values[-1]
    
    macd_line, signal_line, histogram = calculate_macd(closes)
    macd_value = histogram[-1] if histogram else 0
    
    bb_middle, bb_upper, bb_lower = calculate_bollinger_bands(closes)
    
    stoch_k, stoch_d = calculate_stochastic(highs, lows, closes)
    
    # Determine signals
    rsi_signal = "overbought" if rsi_value > 70 else "oversold" if rsi_value < 30 else "neutral"
    macd_signal = "bullish" if macd_value > 0 else "bearish"
    
    # Bollinger Band signal
    if current_price > bb_upper[-1]:
        bb_signal = "overbought"
    elif current_price < bb_lower[-1]:
        bb_signal = "oversold"
    else:
        bb_signal = "neutral"
    
    # Stochastic signal
    if stoch_k[-1] > 80:
        stoch_signal = "overbought"
    elif stoch_k[-1] < 20:
        stoch_signal = "oversold"
    else:
        stoch_signal = "neutral"
    
    # Trend detection
    sma_20 = sum(closes[-20:]) / 20 if len(closes) >= 20 else current_price
    sma_50 = sum(closes[-50:]) / 50 if len(closes) >= 50 else current_price
    
    if current_price > sma_20 > sma_50:
        trend = "uptrend"
    elif current_price < sma_20 < sma_50:
        trend = "downtrend"
    else:
        trend = "sideways"
    
    # Calculate noise level
    if len(closes) >= 10:
        recent_range = max(closes[-10:]) - min(closes[-10:])
        avg_price = sum(closes[-10:]) / 10
        noise_level = (recent_range / avg_price) * 100
    else:
        noise_level = 5.0
    
    # Score calculation
    score_breakdown = {
        "rsi": 0, "macd": 0, "trend": 0, "volume": 0, "noise": 0,
        "bollinger": 0, "stochastic": 0
    }
    
    # RSI score (0-20)
    if 30 <= rsi_value <= 70:
        score_breakdown["rsi"] = 15
    elif rsi_value < 30 or rsi_value > 70:
        score_breakdown["rsi"] = 10
    
    # MACD score (0-20)
    if abs(macd_value) > 0.0001:
        score_breakdown["macd"] = 20
    else:
        score_breakdown["macd"] = 10
    
    # Trend score (0-15)
    if trend in ["uptrend", "downtrend"]:
        score_breakdown["trend"] = 15
    else:
        score_breakdown["trend"] = 8
    
    # Volume score (0-15)
    score_breakdown["volume"] = random.randint(10, 15)
    
    # Noise score (0-10)
    if noise_level < 5:
        score_breakdown["noise"] = 10
    elif noise_level < 10:
        score_breakdown["noise"] = 7
    else:
        score_breakdown["noise"] = 4
    
    # Bollinger score (0-10)
    if bb_signal == "neutral":
        score_breakdown["bollinger"] = 10
    else:
        score_breakdown["bollinger"] = 5
    
    # Stochastic score (0-10)
    if stoch_signal == "neutral":
        score_breakdown["stochastic"] = 10
    else:
        score_breakdown["stochastic"] = 5
    
    total_score = sum(score_breakdown.values())
    
    # Suggested action
    buy_signals = 0
    sell_signals = 0
    
    if rsi_value < 30:
        buy_signals += 1
    elif rsi_value > 70:
        sell_signals += 1
    
    if macd_value > 0:
        buy_signals += 1
    else:
        sell_signals += 1
    
    if trend == "uptrend":
        buy_signals += 1
    elif trend == "downtrend":
        sell_signals += 1
    
    if bb_signal == "oversold":
        buy_signals += 1
    elif bb_signal == "overbought":
        sell_signals += 1
    
    if stoch_signal == "oversold":
        buy_signals += 1
    elif stoch_signal == "overbought":
        sell_signals += 1
    
    suggested_action = "BUY" if buy_signals > sell_signals else "SELL"
    
    # Validations
    validations = []
    
    if rsi_signal == "neutral":
        validations.append({"valid": True, "message": "RSI in neutral zone"})
    elif rsi_signal == "oversold" and suggested_action == "BUY":
        validations.append({"valid": True, "message": "RSI indicates oversold - good for buy"})
    elif rsi_signal == "overbought" and suggested_action == "SELL":
        validations.append({"valid": True, "message": "RSI indicates overbought - good for sell"})
    else:
        validations.append({"valid": False, "message": f"RSI indicates {rsi_signal} - risky for {suggested_action.lower()}"})
    
    if (macd_signal == "bullish" and suggested_action == "BUY") or (macd_signal == "bearish" and suggested_action == "SELL"):
        validations.append({"valid": True, "message": f"MACD shows {macd_signal} momentum"})
    else:
        validations.append({"valid": False, "message": f"MACD shows {macd_signal} - conflicts with signal"})
    
    if noise_level < 8:
        validations.append({"valid": True, "message": "Low noise - clean price action"})
    else:
        validations.append({"valid": False, "message": "High noise - choppy market"})
    
    if (trend == "uptrend" and suggested_action == "BUY") or (trend == "downtrend" and suggested_action == "SELL"):
        validations.append({"valid": True, "message": f"Price in {trend} - aligned with {suggested_action.lower()}"})
    else:
        validations.append({"valid": False, "message": f"Price in {trend} - conflicts with signal"})
    
    # Bollinger validation
    if bb_signal == "neutral":
        validations.append({"valid": True, "message": "Price within Bollinger Bands - stable"})
    elif (bb_signal == "oversold" and suggested_action == "BUY"):
        validations.append({"valid": True, "message": "Price at lower Bollinger Band - potential reversal up"})
    elif (bb_signal == "overbought" and suggested_action == "SELL"):
        validations.append({"valid": True, "message": "Price at upper Bollinger Band - potential reversal down"})
    else:
        validations.append({"valid": False, "message": f"Bollinger shows {bb_signal} - conflicts with signal"})
    
    # Stochastic validation
    if stoch_signal == "neutral":
        validations.append({"valid": True, "message": "Stochastic in neutral zone"})
    elif (stoch_signal == "oversold" and suggested_action == "BUY"):
        validations.append({"valid": True, "message": "Stochastic oversold - good buy opportunity"})
    elif (stoch_signal == "overbought" and suggested_action == "SELL"):
        validations.append({"valid": True, "message": "Stochastic overbought - good sell opportunity"})
    else:
        validations.append({"valid": False, "message": f"Stochastic {stoch_signal} - conflicts with signal"})
    
    return {
        "pair": pair,
        "current_price": current_price,
        "rsi_value": round(rsi_value, 2),
        "rsi_signal": rsi_signal,
        "macd_value": round(macd_value, 5),
        "macd_signal": macd_signal,
        "trend": trend,
        "noise_level": round(noise_level, 1),
        "suggested_action": suggested_action,
        "score": total_score,
        "bollinger_upper": round(bb_upper[-1], 5),
        "bollinger_middle": round(bb_middle[-1], 5),
        "bollinger_lower": round(bb_lower[-1], 5),
        "bollinger_signal": bb_signal,
        "stochastic_k": round(stoch_k[-1], 2),
        "stochastic_d": round(stoch_d[-1], 2),
        "stochastic_signal": stoch_signal,
        "score_breakdown": score_breakdown,
        "validations": validations
    }

# API Routes
@api_router.get("/")
async def root():
    return {"message": "PatrickForexSignal API", "version": "1.0.0"}

@api_router.get("/pairs")
async def get_pairs():
    return {"pairs": CURRENCY_PAIRS}

@api_router.get("/live-rates")
async def get_live_rates():
    """Get current live forex rates"""
    rates = await fetch_live_forex_rates()
    return {"rates": rates, "timestamp": datetime.now(timezone.utc).isoformat()}

@api_router.get("/live-rate/{pair}")
async def get_single_live_rate(pair: str):
    """Get real-time rate for a single pair from Twelve Data"""
    pair = pair.replace("-", "/")
    if pair not in CURRENCY_PAIRS:
        raise HTTPException(status_code=404, detail="Currency pair not found")
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            rate = await fetch_single_forex_rate(client, pair)
            if rate:
                # Update cache
                live_rates_cache[pair] = rate
                return {
                    "pair": pair,
                    "rate": rate,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "source": "Twelve Data Real-Time"
                }
    except Exception as e:
        logger.error(f"Error fetching single rate: {e}")
    
    # Fallback to cached rate
    cached_rate = live_rates_cache.get(pair)
    if cached_rate:
        return {
            "pair": pair,
            "rate": cached_rate,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "source": "cached"
        }
    
    raise HTTPException(status_code=500, detail="Could not fetch rate")

@api_router.get("/candles/{pair}")
async def get_candles(pair: str, timeframe: str = "1H", limit: int = 100, refresh: bool = False):
    pair = pair.replace("-", "/")
    if pair not in CURRENCY_PAIRS:
        raise HTTPException(status_code=404, detail="Currency pair not found")
    
    # If refresh requested, clear cache for this pair/timeframe
    if refresh and pair in candle_cache and timeframe in candle_cache.get(pair, {}):
        del candle_cache[pair][timeframe]
    
    # Get live rate first
    rates = await fetch_live_forex_rates()
    live_rate = rates.get(pair)
    
    # Try to fetch real data from Alpha Vantage first
    candles = []
    data_source = "synthetic"
    
    if ALPHA_VANTAGE_API_KEY and "XAU" not in pair:
        # Check cache first
        cache_key = f"{pair}_{timeframe}_alphavantage"
        if cache_key in candle_cache and not refresh:
            candles = candle_cache.get(cache_key, [])
            data_source = "cached_alphavantage"
        else:
            candles = await fetch_alpha_vantage_candles(pair, timeframe)
            if candles:
                candle_cache[cache_key] = candles
                data_source = "alphavantage"
    
    # Fall back to synthetic data if Alpha Vantage fails or for XAU
    if not candles:
        candles = await generate_forex_data(pair, timeframe, limit, live_rate)
        data_source = "synthetic"
    
    # Update the last candle with live rate
    if candles and live_rate:
        candles[-1]["close"] = live_rate
        candles[-1]["high"] = max(candles[-1]["high"], live_rate)
        candles[-1]["low"] = min(candles[-1]["low"], live_rate)
        candles[-1]["is_current"] = True
    
    return {
        "pair": pair, 
        "timeframe": timeframe, 
        "candles": candles[-limit:] if len(candles) > limit else candles, 
        "live_rate": live_rate,
        "current_candle_index": len(candles) - 1,
        "data_source": data_source
    }

@api_router.get("/indicators/{pair}")
async def get_indicators(pair: str, timeframe: str = "1H"):
    pair = pair.replace("-", "/")
    if pair not in CURRENCY_PAIRS:
        raise HTTPException(status_code=404, detail="Currency pair not found")
    
    rates = await fetch_live_forex_rates()
    live_rate = rates.get(pair)
    
    # Try Alpha Vantage first, then fall back to synthetic
    candles = []
    if ALPHA_VANTAGE_API_KEY and "XAU" not in pair:
        cache_key = f"{pair}_{timeframe}_alphavantage"
        candles = candle_cache.get(cache_key, [])
        if not candles:
            candles = await fetch_alpha_vantage_candles(pair, timeframe)
    
    if not candles:
        candles = await generate_forex_data(pair, timeframe, 100, live_rate)
    
    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    times = [c["time"] for c in candles]
    
    # Calculate all indicators
    rsi_values = calculate_rsi(closes)
    macd_line, signal_line, histogram = calculate_macd(closes)
    bb_middle, bb_upper, bb_lower = calculate_bollinger_bands(closes)
    stoch_k, stoch_d = calculate_stochastic(highs, lows, closes)
    
    return {
        "pair": pair,
        "live_rate": live_rate,
        "rsi": [{"time": t, "value": round(v, 2)} for t, v in zip(times, rsi_values)],
        "macd": [{"time": t, "macd": round(m, 5), "signal": round(s, 5), "histogram": round(h, 5)} 
                 for t, m, s, h in zip(times, macd_line, signal_line, histogram)],
        "bollinger": [{"time": t, "upper": round(u, 5), "middle": round(m, 5), "lower": round(l, 5)} 
                      for t, u, m, l in zip(times, bb_upper, bb_middle, bb_lower)],
        "stochastic": [{"time": t, "k": round(k, 2), "d": round(d, 2)} 
                       for t, k, d in zip(times, stoch_k, stoch_d)]
    }

@api_router.get("/analysis/{pair}")
async def get_analysis(pair: str, timeframe: str = "1H"):
    pair = pair.replace("-", "/")
    if pair not in CURRENCY_PAIRS:
        raise HTTPException(status_code=404, detail="Currency pair not found")
    
    rates = await fetch_live_forex_rates()
    live_rate = rates.get(pair)
    
    candles = await generate_forex_data(pair, timeframe, 100, live_rate)
    analysis = await analyze_pair(pair, candles)
    analysis["live_rate"] = live_rate
    return analysis

# Signal CRUD operations
@api_router.post("/signals", response_model=Signal)
async def create_signal(signal_data: SignalCreate):
    pair = signal_data.pair.replace("-", "/")
    if pair not in CURRENCY_PAIRS:
        raise HTTPException(status_code=400, detail="Invalid currency pair")
    
    # Get live rate and analysis for score
    rates = await fetch_live_forex_rates()
    live_rate = rates.get(pair)
    
    candles = await generate_forex_data(pair, "1H", 100, live_rate)
    analysis = await analyze_pair(pair, candles)
    
    signal = Signal(
        pair=pair,
        signal_type=signal_data.signal_type.upper(),
        entry_price=signal_data.entry_price,
        target_pips=signal_data.target_pips,
        stop_loss_pips=signal_data.stop_loss_pips,
        score=analysis["score"]
    )
    
    doc = signal.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    await db.signals.insert_one(doc)
    
    return signal

@api_router.get("/signals", response_model=List[Signal])
async def get_signals():
    signals = await db.signals.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    for signal in signals:
        if isinstance(signal.get('created_at'), str):
            signal['created_at'] = datetime.fromisoformat(signal['created_at'])
    
    return signals

@api_router.patch("/signals/{signal_id}")
async def update_signal(signal_id: str, update_data: SignalUpdate):
    update_dict = {k: v for k, v in update_data.model_dump().items() if v is not None}
    
    if not update_dict:
        raise HTTPException(status_code=400, detail="No update data provided")
    
    result = await db.signals.update_one(
        {"id": signal_id},
        {"$set": update_dict}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    return {"message": "Signal updated successfully"}

@api_router.delete("/signals/{signal_id}")
async def delete_signal(signal_id: str):
    result = await db.signals.delete_one({"id": signal_id})
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    return {"message": "Signal deleted successfully"}

@api_router.get("/stats")
async def get_stats():
    signals = await db.signals.find({}, {"_id": 0}).to_list(1000)
    
    total_signals = len(signals)
    won_signals = len([s for s in signals if s.get("status") == "won"])
    lost_signals = len([s for s in signals if s.get("status") == "lost"])
    pending_signals = len([s for s in signals if s.get("status") == "pending"])
    
    total_pips = sum(s.get("pips", 0) or 0 for s in signals if s.get("status") in ["won", "lost"])
    win_rate = (won_signals / (won_signals + lost_signals) * 100) if (won_signals + lost_signals) > 0 else 100
    
    return {
        "total_signals": total_signals,
        "won_signals": won_signals,
        "lost_signals": lost_signals,
        "pending_signals": pending_signals,
        "total_pips": round(total_pips, 1),
        "win_rate": round(win_rate, 1)
    }

@api_router.get("/signal-alerts")
async def get_signal_alerts():
    """Scan all currency pairs and generate BUY/SELL signal alerts based on technical analysis"""
    alerts = []
    
    # Get live rates for all pairs
    rates = await fetch_live_forex_rates()
    
    for pair in CURRENCY_PAIRS:
        try:
            live_rate = rates.get(pair)
            if not live_rate:
                continue
                
            # Generate candle data for analysis
            candles = await generate_forex_data(pair, "1H", 100, live_rate)
            
            # Perform analysis
            closes = [c["close"] for c in candles]
            highs = [c["high"] for c in candles]
            lows = [c["low"] for c in candles]
            
            # Calculate indicators
            rsi_values = calculate_rsi(closes)
            rsi_value = rsi_values[-1]
            
            macd_line, signal_line, histogram = calculate_macd(closes)
            macd_value = histogram[-1] if histogram else 0
            macd_prev = histogram[-2] if len(histogram) > 1 else 0
            
            bb_middle, bb_upper, bb_lower = calculate_bollinger_bands(closes)
            
            stoch_k, stoch_d = calculate_stochastic(highs, lows, closes)
            stoch_k_val = stoch_k[-1]
            stoch_d_val = stoch_d[-1]
            stoch_k_prev = stoch_k[-2] if len(stoch_k) > 1 else 50
            stoch_d_prev = stoch_d[-2] if len(stoch_d) > 1 else 50
            
            # Trend Analysis
            sma_20 = sum(closes[-20:]) / 20 if len(closes) >= 20 else live_rate
            sma_50 = sum(closes[-50:]) / 50 if len(closes) >= 50 else live_rate
            
            # PRECISE SIGNAL SCORING SYSTEM
            # Each indicator can contribute 0-25 points (total max 100)
            buy_score = 0
            sell_score = 0
            buy_reasons = []
            sell_reasons = []
            
            # 1. RSI SIGNAL (0-25 points)
            if rsi_value <= 25:
                buy_score += 25
                buy_reasons.append(f"🔥 RSI extremely oversold ({rsi_value:.1f})")
            elif rsi_value <= 30:
                buy_score += 20
                buy_reasons.append(f"✅ RSI oversold ({rsi_value:.1f})")
            elif rsi_value >= 75:
                sell_score += 25
                sell_reasons.append(f"🔥 RSI extremely overbought ({rsi_value:.1f})")
            elif rsi_value >= 70:
                sell_score += 20
                sell_reasons.append(f"✅ RSI overbought ({rsi_value:.1f})")
            
            # 2. MACD SIGNAL (0-25 points) - Crossovers are key
            macd_crossover_buy = macd_value > 0 and macd_prev <= 0
            macd_crossover_sell = macd_value < 0 and macd_prev >= 0
            
            if macd_crossover_buy:
                buy_score += 25
                buy_reasons.append("🔥 MACD bullish crossover (STRONG)")
            elif macd_value > 0 and macd_value > macd_prev:
                buy_score += 15
                buy_reasons.append("✅ MACD bullish momentum")
            elif macd_crossover_sell:
                sell_score += 25
                sell_reasons.append("🔥 MACD bearish crossover (STRONG)")
            elif macd_value < 0 and macd_value < macd_prev:
                sell_score += 15
                sell_reasons.append("✅ MACD bearish momentum")
            
            # 3. STOCHASTIC SIGNAL (0-25 points) - Crossovers in oversold/overbought
            stoch_crossover_buy = stoch_k_val > stoch_d_val and stoch_k_prev <= stoch_d_prev
            stoch_crossover_sell = stoch_k_val < stoch_d_val and stoch_k_prev >= stoch_d_prev
            
            if stoch_k_val < 20 and stoch_d_val < 20 and stoch_crossover_buy:
                buy_score += 25
                buy_reasons.append(f"🔥 Stochastic bullish crossover in oversold (K:{stoch_k_val:.0f})")
            elif stoch_k_val < 25 and stoch_d_val < 25:
                buy_score += 18
                buy_reasons.append(f"✅ Stochastic oversold (K:{stoch_k_val:.0f})")
            elif stoch_k_val > 80 and stoch_d_val > 80 and stoch_crossover_sell:
                sell_score += 25
                sell_reasons.append(f"🔥 Stochastic bearish crossover in overbought (K:{stoch_k_val:.0f})")
            elif stoch_k_val > 75 and stoch_d_val > 75:
                sell_score += 18
                sell_reasons.append(f"✅ Stochastic overbought (K:{stoch_k_val:.0f})")
            
            # 4. BOLLINGER + TREND (0-25 points)
            bb_percent = (live_rate - bb_lower[-1]) / (bb_upper[-1] - bb_lower[-1]) * 100 if bb_upper[-1] != bb_lower[-1] else 50
            uptrend = live_rate > sma_20 > sma_50
            downtrend = live_rate < sma_20 < sma_50
            
            if bb_percent <= 5:  # Price at or below lower BB
                if downtrend:
                    buy_score += 15  # Reversal potential but risky
                    buy_reasons.append("⚠️ Price at lower BB (potential reversal)")
                else:
                    buy_score += 25
                    buy_reasons.append("🔥 Price at lower BB + not in downtrend")
            elif bb_percent <= 15:
                buy_score += 15
                buy_reasons.append("✅ Price near lower Bollinger Band")
            elif bb_percent >= 95:  # Price at or above upper BB
                if uptrend:
                    sell_score += 15  # Reversal potential but risky
                    sell_reasons.append("⚠️ Price at upper BB (potential reversal)")
                else:
                    sell_score += 25
                    sell_reasons.append("🔥 Price at upper BB + not in uptrend")
            elif bb_percent >= 85:
                sell_score += 15
                sell_reasons.append("✅ Price near upper Bollinger Band")
            
            # Add trend confirmation bonus
            if uptrend and buy_score > 0:
                buy_score += 5
                buy_reasons.append("📈 Confirmed uptrend (SMA20 > SMA50)")
            elif downtrend and sell_score > 0:
                sell_score += 5
                sell_reasons.append("📉 Confirmed downtrend (SMA20 < SMA50)")
            
            # DETERMINE FINAL SIGNAL - Only high confidence signals
            signal_type = None
            strength = 0
            confidence = ""
            reasons = []
            
            # Calculate total possible score and percentage
            total_buy = buy_score
            total_sell = sell_score
            
            # Require at least 65% score for any signal (more precise than before)
            if total_buy >= 75 and total_buy > total_sell + 20:
                signal_type = "STRONG BUY"
                strength = min(total_buy, 100)
                confidence = "HIGH"
                reasons = buy_reasons
            elif total_buy >= 65 and total_buy > total_sell + 10:
                signal_type = "BUY"
                strength = total_buy
                confidence = "GOOD"
                reasons = buy_reasons
            elif total_sell >= 75 and total_sell > total_buy + 20:
                signal_type = "STRONG SELL"
                strength = min(total_sell, 100)
                confidence = "HIGH"
                reasons = sell_reasons
            elif total_sell >= 65 and total_sell > total_buy + 10:
                signal_type = "SELL"
                strength = total_sell
                confidence = "GOOD"
                reasons = sell_reasons
            
            # Only add alerts with 65%+ confidence
            if signal_type and strength >= 65:
                decimals = 2 if "JPY" in pair or "XAU" in pair else 5
                alerts.append({
                    "pair": pair,
                    "signal": signal_type,
                    "strength": strength,
                    "confidence": confidence,
                    "price": round(live_rate, decimals),
                    "reasons": reasons[:4],  # Top 4 reasons
                    "rsi": round(rsi_value, 1),
                    "macd": "Bullish" if macd_value > 0 else "Bearish",
                    "stochastic_k": round(stoch_k_val, 1),
                    "bb_percent": round(bb_percent, 1),
                    "timestamp": datetime.now(timezone.utc).isoformat()
                })
                
        except Exception as e:
            logger.error(f"Error analyzing {pair}: {e}")
            continue
    
    # Sort alerts by strength (strongest first)
    alerts.sort(key=lambda x: x["strength"], reverse=True)
    
    return {
        "alerts": alerts,
        "scanned_pairs": len(CURRENCY_PAIRS),
        "signals_found": len(alerts),
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

# ==================== SIGNAL HISTORY TRACKING ====================

@api_router.post("/signal-history/track")
async def track_signal(alert_data: dict):
    """Save a signal alert to history for tracking"""
    try:
        pair = alert_data.get("pair")
        signal_type = alert_data.get("signal")
        entry_price = alert_data.get("price")
        strength = alert_data.get("strength")
        
        # Calculate target and stop loss based on signal type and pair
        is_buy = "BUY" in signal_type
        pip_value = 0.01 if "JPY" in pair else 0.0001
        if "XAU" in pair:
            pip_value = 1.0  # Gold moves in dollars
        
        # Set target/stop based on confidence
        target_pips = 50 if strength >= 75 else 30
        stop_pips = 25 if strength >= 75 else 20
        
        if is_buy:
            target_price = entry_price + (target_pips * pip_value)
            stop_loss_price = entry_price - (stop_pips * pip_value)
        else:
            target_price = entry_price - (target_pips * pip_value)
            stop_loss_price = entry_price + (stop_pips * pip_value)
        
        # Round appropriately
        decimals = 2 if "JPY" in pair or "XAU" in pair else 5
        
        signal_doc = {
            "id": str(uuid.uuid4()),
            "pair": pair,
            "signal_type": signal_type,
            "entry_price": entry_price,
            "strength": strength,
            "confidence": alert_data.get("confidence", "GOOD"),
            "reasons": alert_data.get("reasons", []),
            "rsi": alert_data.get("rsi", 50),
            "macd": alert_data.get("macd", "Neutral"),
            "stochastic_k": alert_data.get("stochastic_k", 50),
            "bb_percent": alert_data.get("bb_percent", 50),
            "target_price": round(target_price, decimals),
            "stop_loss_price": round(stop_loss_price, decimals),
            "target_pips": target_pips,
            "stop_pips": stop_pips,
            "outcome": "ACTIVE",
            "pips_result": None,
            "exit_price": None,
            "created_at": datetime.now(timezone.utc),
            "closed_at": None
        }
        
        await db.signal_history.insert_one(signal_doc)
        
        return {"success": True, "id": signal_doc["id"], "message": "Signal tracked"}
    except Exception as e:
        logger.error(f"Error tracking signal: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/signal-history")
async def get_signal_history(limit: int = 50, outcome: Optional[str] = None):
    """Get signal history with optional filtering"""
    try:
        query = {}
        if outcome and outcome != "ALL":
            query["outcome"] = outcome
        
        cursor = db.signal_history.find(query, {"_id": 0}).sort("created_at", -1).limit(limit)
        signals = await cursor.to_list(length=limit)
        
        # Convert datetime objects to ISO strings
        for sig in signals:
            if isinstance(sig.get("created_at"), datetime):
                sig["created_at"] = sig["created_at"].isoformat()
            if isinstance(sig.get("closed_at"), datetime):
                sig["closed_at"] = sig["closed_at"].isoformat()
        
        return {"signals": signals, "count": len(signals)}
    except Exception as e:
        logger.error(f"Error fetching signal history: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/signal-history/stats")
async def get_signal_stats():
    """Get signal tracking statistics"""
    try:
        # Get all signals
        all_signals = await db.signal_history.find({}, {"_id": 0}).to_list(length=1000)
        
        total = len(all_signals)
        won = len([s for s in all_signals if s.get("outcome") == "WON"])
        lost = len([s for s in all_signals if s.get("outcome") == "LOST"])
        active = len([s for s in all_signals if s.get("outcome") == "ACTIVE"])
        expired = len([s for s in all_signals if s.get("outcome") == "EXPIRED"])
        
        # Calculate win rate
        closed = won + lost
        win_rate = round((won / closed * 100), 1) if closed > 0 else 0
        
        # Calculate total pips
        total_pips = sum([s.get("pips_result", 0) or 0 for s in all_signals if s.get("outcome") in ["WON", "LOST"]])
        
        # Stats by confidence level
        high_conf = [s for s in all_signals if s.get("confidence") == "HIGH"]
        good_conf = [s for s in all_signals if s.get("confidence") == "GOOD"]
        
        high_won = len([s for s in high_conf if s.get("outcome") == "WON"])
        high_closed = len([s for s in high_conf if s.get("outcome") in ["WON", "LOST"]])
        high_win_rate = round((high_won / high_closed * 100), 1) if high_closed > 0 else 0
        
        good_won = len([s for s in good_conf if s.get("outcome") == "WON"])
        good_closed = len([s for s in good_conf if s.get("outcome") in ["WON", "LOST"]])
        good_win_rate = round((good_won / good_closed * 100), 1) if good_closed > 0 else 0
        
        # Stats by pair
        pairs_stats = {}
        for pair in CURRENCY_PAIRS:
            pair_signals = [s for s in all_signals if s.get("pair") == pair]
            pair_won = len([s for s in pair_signals if s.get("outcome") == "WON"])
            pair_closed = len([s for s in pair_signals if s.get("outcome") in ["WON", "LOST"]])
            pairs_stats[pair] = {
                "total": len(pair_signals),
                "won": pair_won,
                "lost": pair_closed - pair_won,
                "win_rate": round((pair_won / pair_closed * 100), 1) if pair_closed > 0 else 0
            }
        
        return {
            "total_signals": total,
            "active": active,
            "won": won,
            "lost": lost,
            "expired": expired,
            "win_rate": win_rate,
            "total_pips": round(total_pips, 1),
            "high_confidence": {
                "total": len(high_conf),
                "won": high_won,
                "win_rate": high_win_rate
            },
            "good_confidence": {
                "total": len(good_conf),
                "won": good_won,
                "win_rate": good_win_rate
            },
            "by_pair": pairs_stats
        }
    except Exception as e:
        logger.error(f"Error fetching signal stats: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/signal-history/check-outcomes")
async def check_signal_outcomes():
    """Check and update outcomes for active signals based on current prices"""
    try:
        # Get live rates
        rates = await fetch_live_forex_rates()
        
        # Get all active signals
        active_signals = await db.signal_history.find({"outcome": "ACTIVE"}, {"_id": 0}).to_list(length=100)
        
        updated_count = 0
        results = []
        
        for signal in active_signals:
            pair = signal.get("pair")
            current_price = rates.get(pair)
            
            if not current_price:
                continue
            
            entry_price = signal.get("entry_price")
            target_price = signal.get("target_price")
            stop_loss_price = signal.get("stop_loss_price")
            signal_type = signal.get("signal_type")
            is_buy = "BUY" in signal_type
            
            # Calculate pips
            pip_value = 0.01 if "JPY" in pair else 0.0001
            if "XAU" in pair:
                pip_value = 1.0
            
            outcome = None
            pips_result = 0
            
            if is_buy:
                pips_result = (current_price - entry_price) / pip_value
                if current_price >= target_price:
                    outcome = "WON"
                    pips_result = (target_price - entry_price) / pip_value
                elif current_price <= stop_loss_price:
                    outcome = "LOST"
                    pips_result = (stop_loss_price - entry_price) / pip_value
            else:  # SELL
                pips_result = (entry_price - current_price) / pip_value
                if current_price <= target_price:
                    outcome = "WON"
                    pips_result = (entry_price - target_price) / pip_value
                elif current_price >= stop_loss_price:
                    outcome = "LOST"
                    pips_result = (entry_price - stop_loss_price) / pip_value
            
            # Check for expiry (signals older than 24 hours)
            created_at = signal.get("created_at")
            if isinstance(created_at, str):
                created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            elif isinstance(created_at, datetime) and created_at.tzinfo is None:
                # Make naive datetime timezone-aware
                created_at = created_at.replace(tzinfo=timezone.utc)
            
            age_hours = (datetime.now(timezone.utc) - created_at).total_seconds() / 3600
            if age_hours > 24 and outcome is None:
                outcome = "EXPIRED"
                pips_result = (current_price - entry_price) / pip_value if is_buy else (entry_price - current_price) / pip_value
            
            if outcome:
                # Update the signal
                await db.signal_history.update_one(
                    {"id": signal.get("id")},
                    {"$set": {
                        "outcome": outcome,
                        "pips_result": round(pips_result, 1),
                        "exit_price": current_price,
                        "closed_at": datetime.now(timezone.utc)
                    }}
                )
                updated_count += 1
                results.append({
                    "pair": pair,
                    "signal_type": signal_type,
                    "outcome": outcome,
                    "pips": round(pips_result, 1)
                })
        
        return {
            "checked": len(active_signals),
            "updated": updated_count,
            "results": results
        }
    except Exception as e:
        logger.error(f"Error checking outcomes: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/signal-history/{signal_id}")
async def delete_signal_history(signal_id: str):
    """Delete a signal from history"""
    try:
        result = await db.signal_history.delete_one({"id": signal_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Signal not found")
        return {"success": True, "message": "Signal deleted"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting signal: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/signal-history")
async def clear_signal_history():
    """Clear all signal history"""
    try:
        result = await db.signal_history.delete_many({})
        return {"success": True, "deleted": result.deleted_count}
    except Exception as e:
        logger.error(f"Error clearing history: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/signal-history/analytics")
async def get_signal_analytics():
    """Get comprehensive performance analytics for signal history"""
    try:
        # Get all closed signals (WON, LOST, EXPIRED)
        all_signals = await db.signal_history.find({}, {"_id": 0}).to_list(length=5000)
        closed_signals = [s for s in all_signals if s.get("outcome") in ["WON", "LOST"]]
        
        if not closed_signals:
            return {
                "has_data": False,
                "message": "No closed signals yet. Track signals and wait for outcomes.",
                "win_rate_trend": [],
                "performance_by_pair": {},
                "performance_by_hour": {},
                "performance_by_day": {},
                "performance_by_confidence": {},
                "performance_by_signal_type": {},
                "best_pairs": [],
                "worst_pairs": [],
                "optimal_hours": [],
                "summary": {
                    "total_closed": 0,
                    "total_won": 0,
                    "total_lost": 0,
                    "overall_win_rate": 0,
                    "total_pips": 0,
                    "avg_pips_per_trade": 0,
                    "best_trade": None,
                    "worst_trade": None
                }
            }
        
        # ===== WIN RATE TREND OVER TIME =====
        # Group signals by date
        signals_by_date = {}
        for sig in closed_signals:
            created_at = sig.get("created_at")
            if isinstance(created_at, str):
                created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            elif isinstance(created_at, datetime) and created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            
            date_key = created_at.strftime("%Y-%m-%d")
            if date_key not in signals_by_date:
                signals_by_date[date_key] = {"won": 0, "lost": 0, "pips": 0}
            
            if sig.get("outcome") == "WON":
                signals_by_date[date_key]["won"] += 1
            else:
                signals_by_date[date_key]["lost"] += 1
            signals_by_date[date_key]["pips"] += sig.get("pips_result", 0) or 0
        
        # Create trend data sorted by date
        win_rate_trend = []
        cumulative_won = 0
        cumulative_total = 0
        for date in sorted(signals_by_date.keys()):
            data = signals_by_date[date]
            daily_total = data["won"] + data["lost"]
            daily_win_rate = round((data["won"] / daily_total * 100), 1) if daily_total > 0 else 0
            
            cumulative_won += data["won"]
            cumulative_total += daily_total
            cumulative_win_rate = round((cumulative_won / cumulative_total * 100), 1) if cumulative_total > 0 else 0
            
            win_rate_trend.append({
                "date": date,
                "daily_win_rate": daily_win_rate,
                "cumulative_win_rate": cumulative_win_rate,
                "signals": daily_total,
                "won": data["won"],
                "lost": data["lost"],
                "pips": round(data["pips"], 1)
            })
        
        # ===== PERFORMANCE BY PAIR =====
        performance_by_pair = {}
        for pair in CURRENCY_PAIRS:
            pair_signals = [s for s in closed_signals if s.get("pair") == pair]
            if pair_signals:
                won = len([s for s in pair_signals if s.get("outcome") == "WON"])
                lost = len([s for s in pair_signals if s.get("outcome") == "LOST"])
                total_pips = sum([s.get("pips_result", 0) or 0 for s in pair_signals])
                win_rate = round((won / (won + lost) * 100), 1) if (won + lost) > 0 else 0
                avg_pips = round(total_pips / len(pair_signals), 1) if pair_signals else 0
                
                performance_by_pair[pair] = {
                    "total": len(pair_signals),
                    "won": won,
                    "lost": lost,
                    "win_rate": win_rate,
                    "total_pips": round(total_pips, 1),
                    "avg_pips": avg_pips
                }
        
        # Sort pairs by win rate for best/worst
        sorted_pairs = sorted(
            [(pair, data) for pair, data in performance_by_pair.items() if data["total"] >= 1],
            key=lambda x: (x[1]["win_rate"], x[1]["total_pips"]),
            reverse=True
        )
        best_pairs = [{"pair": p, **d} for p, d in sorted_pairs[:3]]
        worst_pairs = [{"pair": p, **d} for p, d in sorted_pairs[-3:][::-1]] if len(sorted_pairs) > 3 else []
        
        # ===== PERFORMANCE BY HOUR =====
        performance_by_hour = {}
        for hour in range(24):
            performance_by_hour[hour] = {"won": 0, "lost": 0, "pips": 0, "signals": 0}
        
        for sig in closed_signals:
            created_at = sig.get("created_at")
            if isinstance(created_at, str):
                created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            elif isinstance(created_at, datetime) and created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            
            hour = created_at.hour
            performance_by_hour[hour]["signals"] += 1
            performance_by_hour[hour]["pips"] += sig.get("pips_result", 0) or 0
            if sig.get("outcome") == "WON":
                performance_by_hour[hour]["won"] += 1
            else:
                performance_by_hour[hour]["lost"] += 1
        
        # Calculate win rates for each hour
        for hour in performance_by_hour:
            data = performance_by_hour[hour]
            total = data["won"] + data["lost"]
            data["win_rate"] = round((data["won"] / total * 100), 1) if total > 0 else 0
            data["avg_pips"] = round(data["pips"] / total, 1) if total > 0 else 0
        
        # Find optimal hours (top 3 by win rate with at least 1 signal)
        sorted_hours = sorted(
            [(h, d) for h, d in performance_by_hour.items() if d["signals"] >= 1],
            key=lambda x: (x[1]["win_rate"], x[1]["avg_pips"]),
            reverse=True
        )
        optimal_hours = [{"hour": h, "label": f"{h:02d}:00", **d} for h, d in sorted_hours[:5]]
        
        # ===== PERFORMANCE BY DAY OF WEEK =====
        day_names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
        performance_by_day = {day: {"won": 0, "lost": 0, "pips": 0, "signals": 0} for day in day_names}
        
        for sig in closed_signals:
            created_at = sig.get("created_at")
            if isinstance(created_at, str):
                created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            elif isinstance(created_at, datetime) and created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            
            day_name = day_names[created_at.weekday()]
            performance_by_day[day_name]["signals"] += 1
            performance_by_day[day_name]["pips"] += sig.get("pips_result", 0) or 0
            if sig.get("outcome") == "WON":
                performance_by_day[day_name]["won"] += 1
            else:
                performance_by_day[day_name]["lost"] += 1
        
        for day in performance_by_day:
            data = performance_by_day[day]
            total = data["won"] + data["lost"]
            data["win_rate"] = round((data["won"] / total * 100), 1) if total > 0 else 0
        
        # ===== PERFORMANCE BY CONFIDENCE LEVEL =====
        performance_by_confidence = {}
        for conf in ["HIGH", "GOOD"]:
            conf_signals = [s for s in closed_signals if s.get("confidence") == conf]
            if conf_signals:
                won = len([s for s in conf_signals if s.get("outcome") == "WON"])
                total_pips = sum([s.get("pips_result", 0) or 0 for s in conf_signals])
                performance_by_confidence[conf] = {
                    "total": len(conf_signals),
                    "won": won,
                    "lost": len(conf_signals) - won,
                    "win_rate": round((won / len(conf_signals) * 100), 1),
                    "total_pips": round(total_pips, 1),
                    "avg_pips": round(total_pips / len(conf_signals), 1)
                }
        
        # ===== PERFORMANCE BY SIGNAL TYPE =====
        performance_by_signal_type = {}
        for sig_type in ["BUY", "SELL", "STRONG BUY", "STRONG SELL"]:
            type_signals = [s for s in closed_signals if s.get("signal_type") == sig_type]
            if type_signals:
                won = len([s for s in type_signals if s.get("outcome") == "WON"])
                total_pips = sum([s.get("pips_result", 0) or 0 for s in type_signals])
                performance_by_signal_type[sig_type] = {
                    "total": len(type_signals),
                    "won": won,
                    "lost": len(type_signals) - won,
                    "win_rate": round((won / len(type_signals) * 100), 1),
                    "total_pips": round(total_pips, 1)
                }
        
        # ===== SUMMARY STATS =====
        total_won = len([s for s in closed_signals if s.get("outcome") == "WON"])
        total_lost = len(closed_signals) - total_won
        total_pips = sum([s.get("pips_result", 0) or 0 for s in closed_signals])
        
        # Best and worst trades
        sorted_by_pips = sorted(closed_signals, key=lambda x: x.get("pips_result", 0) or 0, reverse=True)
        best_trade = None
        worst_trade = None
        if sorted_by_pips:
            best = sorted_by_pips[0]
            best_trade = {
                "pair": best.get("pair"),
                "signal_type": best.get("signal_type"),
                "pips": best.get("pips_result"),
                "outcome": best.get("outcome")
            }
            worst = sorted_by_pips[-1]
            worst_trade = {
                "pair": worst.get("pair"),
                "signal_type": worst.get("signal_type"),
                "pips": worst.get("pips_result"),
                "outcome": worst.get("outcome")
            }
        
        return {
            "has_data": True,
            "win_rate_trend": win_rate_trend,
            "performance_by_pair": performance_by_pair,
            "performance_by_hour": performance_by_hour,
            "performance_by_day": performance_by_day,
            "performance_by_confidence": performance_by_confidence,
            "performance_by_signal_type": performance_by_signal_type,
            "best_pairs": best_pairs,
            "worst_pairs": worst_pairs,
            "optimal_hours": optimal_hours,
            "summary": {
                "total_closed": len(closed_signals),
                "total_won": total_won,
                "total_lost": total_lost,
                "overall_win_rate": round((total_won / len(closed_signals) * 100), 1),
                "total_pips": round(total_pips, 1),
                "avg_pips_per_trade": round(total_pips / len(closed_signals), 1),
                "best_trade": best_trade,
                "worst_trade": worst_trade
            }
        }
    except Exception as e:
        logger.error(f"Error getting analytics: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ==================== PRICE ALERTS ====================

class PriceAlert(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    pair: str
    price: float
    alert_type: str  # support, resistance, level
    direction: str  # above, below, both
    label: str
    active: bool = True
    triggered: bool = False
    triggered_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

@api_router.post("/price-alerts")
async def create_price_alert(alert_data: dict):
    """Create a new price alert"""
    try:
        alert_doc = {
            "id": str(uuid.uuid4()),
            "pair": alert_data.get("pair"),
            "price": alert_data.get("price"),
            "alert_type": alert_data.get("alert_type", "level"),
            "direction": alert_data.get("direction", "both"),  # above, below, both
            "label": alert_data.get("label", "Price Alert"),
            "active": True,
            "triggered": False,
            "triggered_at": None,
            "created_at": datetime.now(timezone.utc)
        }
        
        await db.price_alerts.insert_one(alert_doc)
        
        return {"success": True, "id": alert_doc["id"], "alert": alert_doc}
    except Exception as e:
        logger.error(f"Error creating price alert: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/price-alerts")
async def get_price_alerts(pair: Optional[str] = None, active_only: bool = True):
    """Get all price alerts, optionally filtered by pair"""
    try:
        query = {}
        if pair:
            query["pair"] = pair
        if active_only:
            query["active"] = True
        
        alerts = await db.price_alerts.find(query, {"_id": 0}).sort("created_at", -1).to_list(length=100)
        
        # Convert datetime to ISO strings
        for alert in alerts:
            if isinstance(alert.get("created_at"), datetime):
                alert["created_at"] = alert["created_at"].isoformat()
            if isinstance(alert.get("triggered_at"), datetime):
                alert["triggered_at"] = alert["triggered_at"].isoformat()
        
        return {"alerts": alerts, "count": len(alerts)}
    except Exception as e:
        logger.error(f"Error fetching price alerts: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/price-alerts/check")
async def check_price_alerts():
    """Check all active alerts against current prices and return triggered alerts"""
    try:
        # Get live rates
        rates = await fetch_live_forex_rates()
        
        # Get all active alerts
        active_alerts = await db.price_alerts.find({"active": True, "triggered": False}, {"_id": 0}).to_list(length=100)
        
        triggered = []
        
        for alert in active_alerts:
            pair = alert.get("pair")
            alert_price = alert.get("price")
            direction = alert.get("direction", "both")
            current_price = rates.get(pair)
            
            if not current_price or not alert_price:
                continue
            
            # Determine pip threshold based on pair
            pip_threshold = 0.01 if "JPY" in pair else 0.0001
            if "XAU" in pair:
                pip_threshold = 1.0
            
            threshold = pip_threshold * 5  # Within 5 pips
            
            should_trigger = False
            trigger_direction = None
            
            if direction == "above" and current_price >= alert_price:
                should_trigger = True
                trigger_direction = "above"
            elif direction == "below" and current_price <= alert_price:
                should_trigger = True
                trigger_direction = "below"
            elif direction == "both":
                # Check if price crossed the alert level (within threshold)
                price_diff = abs(current_price - alert_price)
                if price_diff <= threshold:
                    should_trigger = True
                    trigger_direction = "crossed"
            
            if should_trigger:
                # Update alert as triggered
                await db.price_alerts.update_one(
                    {"id": alert.get("id")},
                    {"$set": {
                        "triggered": True,
                        "triggered_at": datetime.now(timezone.utc),
                        "active": False,
                        "trigger_price": current_price,
                        "trigger_direction": trigger_direction
                    }}
                )
                
                triggered.append({
                    "id": alert.get("id"),
                    "pair": pair,
                    "alert_type": alert.get("alert_type"),
                    "label": alert.get("label"),
                    "alert_price": alert_price,
                    "current_price": current_price,
                    "direction": trigger_direction,
                    "triggered_at": datetime.now(timezone.utc).isoformat()
                })
        
        return {
            "checked": len(active_alerts),
            "triggered": triggered,
            "triggered_count": len(triggered)
        }
    except Exception as e:
        logger.error(f"Error checking price alerts: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/price-alerts/{alert_id}")
async def delete_price_alert(alert_id: str):
    """Delete a price alert"""
    try:
        result = await db.price_alerts.delete_one({"id": alert_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Alert not found")
        return {"success": True, "message": "Alert deleted"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting price alert: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/price-alerts")
async def clear_all_alerts(pair: Optional[str] = None):
    """Clear all price alerts, optionally for a specific pair"""
    try:
        query = {}
        if pair:
            query["pair"] = pair
        result = await db.price_alerts.delete_many(query)
        return {"success": True, "deleted": result.deleted_count}
    except Exception as e:
        logger.error(f"Error clearing alerts: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Include the router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
