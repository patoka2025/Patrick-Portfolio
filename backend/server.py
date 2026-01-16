from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta
import numpy as np
import pandas as pd
from scipy import stats
import httpx
import asyncio

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Alpha Vantage API
ALPHA_VANTAGE_API_KEY = os.environ.get('ALPHA_VANTAGE_API_KEY', '')
ALPHA_VANTAGE_BASE_URL = "https://www.alphavantage.co/query"

# Cache for real-time rates (to avoid hitting API limits)
rate_cache = {}
CACHE_DURATION_SECONDS = 15  # Cache rates for 15 seconds for faster updates

# Cache for demo candles (so historical candles don't change)
candle_cache = {}
CANDLE_CACHE_DURATION = 3600  # Cache candles for 1 hour

# Price history tracking for trend alignment
price_history_tracker = {}  # Tracks recent prices to determine trend

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Forex pairs
FOREX_PAIRS = [
    {"symbol": "EUR/USD", "from": "EUR", "to": "USD", "name": "Euro / US Dollar"},
    {"symbol": "GBP/USD", "from": "GBP", "to": "USD", "name": "British Pound / US Dollar"},
    {"symbol": "USD/JPY", "from": "USD", "to": "JPY", "name": "US Dollar / Japanese Yen"},
    {"symbol": "USD/CHF", "from": "USD", "to": "CHF", "name": "US Dollar / Swiss Franc"},
    {"symbol": "AUD/USD", "from": "AUD", "to": "USD", "name": "Australian Dollar / US Dollar"},
    {"symbol": "USD/CAD", "from": "USD", "to": "CAD", "name": "US Dollar / Canadian Dollar"},
    {"symbol": "NZD/USD", "from": "NZD", "to": "USD", "name": "New Zealand Dollar / US Dollar"},
    {"symbol": "EUR/GBP", "from": "EUR", "to": "GBP", "name": "Euro / British Pound"},
    {"symbol": "XAU/USD", "from": "XAU", "to": "USD", "name": "Gold / US Dollar"},
]


# ============= Models =============

class PriceData(BaseModel):
    """Historical price data for technical analysis"""
    open: float
    high: float
    low: float
    close: float
    volume: float = 0
    timestamp: Optional[str] = None


class ForexCandle(BaseModel):
    """Forex candlestick data"""
    time: int  # Unix timestamp
    open: float
    high: float
    low: float
    close: float
    volume: float = 0


class TechnicalIndicators(BaseModel):
    """Technical indicators for signal confirmation"""
    rsi: float = Field(description="Relative Strength Index (0-100)")
    rsi_signal: str = Field(description="oversold/neutral/overbought")
    macd: float = Field(description="MACD value")
    macd_signal: float = Field(description="MACD signal line")
    macd_histogram: float = Field(description="MACD histogram")
    macd_trend: str = Field(description="bullish/bearish/neutral")
    volume_ratio: float = Field(description="Current volume vs average")
    volume_signal: str = Field(description="low/normal/high")
    sma_20: float = Field(description="20-period Simple Moving Average")
    sma_50: float = Field(description="50-period Simple Moving Average")
    ema_12: float = Field(description="12-period Exponential Moving Average")
    ema_26: float = Field(description="26-period Exponential Moving Average")
    trend: str = Field(description="uptrend/downtrend/sideways")
    bollinger_upper: Optional[float] = None
    bollinger_lower: Optional[float] = None
    bollinger_middle: Optional[float] = None
    atr: Optional[float] = None  # Average True Range


class NoiseAnalysis(BaseModel):
    """Noise filtering analysis"""
    noise_level: float = Field(description="Noise level (0-100)")
    signal_to_noise: float = Field(description="Signal to noise ratio")
    volatility: float = Field(description="Price volatility")
    smoothed_price: float = Field(description="Noise-filtered price")
    price_deviation: float = Field(description="Deviation from smoothed price")
    noise_quality: str = Field(description="low/moderate/high noise")


class SignalStrength(BaseModel):
    """Composite signal strength scoring"""
    overall_score: float = Field(description="Overall signal strength (0-100)")
    rsi_score: float = Field(description="RSI contribution to score")
    macd_score: float = Field(description="MACD contribution to score")
    volume_score: float = Field(description="Volume contribution to score")
    trend_score: float = Field(description="Trend alignment score")
    noise_score: float = Field(description="Noise quality score")
    confidence: str = Field(description="low/medium/high/very_high")
    recommendation: str = Field(description="strong_buy/buy/hold/sell/strong_sell")


class SignalValidation(BaseModel):
    """Real-time signal validation results"""
    is_valid: bool
    validation_score: float = Field(description="Validation score (0-100)")
    confirmations: List[str] = Field(description="List of confirming factors")
    warnings: List[str] = Field(description="List of warning factors")
    conflicts: List[str] = Field(description="List of conflicting indicators")


class ChartSignal(BaseModel):
    """Signal marker for chart display"""
    time: int  # Unix timestamp
    position: str  # "aboveBar" or "belowBar"
    color: str
    shape: str  # "arrowUp", "arrowDown", "circle"
    text: str
    size: int = 2


class Signal(BaseModel):
    """Trading signal with full analysis"""
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    symbol: str = Field(description="Trading symbol (e.g., EUR/USD)")
    signal_type: str = Field(description="buy/sell")
    entry_price: float
    target_price: Optional[float] = None
    stop_loss: Optional[float] = None
    timeframe: str = Field(default="1h", description="Trading timeframe")
    
    # Analysis results
    technical_indicators: Optional[TechnicalIndicators] = None
    noise_analysis: Optional[NoiseAnalysis] = None
    signal_strength: Optional[SignalStrength] = None
    validation: Optional[SignalValidation] = None
    
    # Tracking
    outcome: Optional[str] = None  # win/loss/pending
    actual_exit_price: Optional[float] = None
    profit_loss_percent: Optional[float] = None
    profit_loss_pips: Optional[float] = None
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    validated_at: Optional[datetime] = None


class SignalCreate(BaseModel):
    """Input for creating a new signal"""
    symbol: str
    signal_type: str = Field(pattern="^(buy|sell)$")
    entry_price: float
    target_price: Optional[float] = None
    stop_loss: Optional[float] = None
    timeframe: str = "1h"
    price_history: Optional[List[PriceData]] = None


class SignalOutcome(BaseModel):
    """Input for validating signal outcome"""
    outcome: str = Field(pattern="^(win|loss)$")
    actual_exit_price: float


class AnalyticsResponse(BaseModel):
    """Historical analytics response"""
    total_signals: int
    validated_signals: int
    win_rate: float
    avg_profit_on_wins: float
    avg_loss_on_losses: float
    profit_factor: float
    avg_signal_strength: float
    total_pips: float
    signals_by_confidence: Dict[str, int]
    signals_by_outcome: Dict[str, int]
    signals_by_pair: Dict[str, Dict[str, int]]
    recent_performance: List[Dict[str, Any]]


class ForexDataResponse(BaseModel):
    """Forex data response with candles and indicators"""
    symbol: str
    timeframe: str
    candles: List[ForexCandle]
    indicators: Dict[str, List[Dict[str, Any]]]
    signals: List[ChartSignal]
    current_analysis: Optional[Dict[str, Any]] = None


# ============= Technical Analysis Functions =============

def calculate_rsi(prices: List[float], period: int = 14) -> List[float]:
    """Calculate RSI for all prices"""
    if len(prices) < period + 1:
        return [50.0] * len(prices)
    
    rsi_values = [50.0] * period
    
    for i in range(period, len(prices)):
        window = prices[i-period:i+1]
        deltas = np.diff(window)
        gains = np.where(deltas > 0, deltas, 0)
        losses = np.where(deltas < 0, -deltas, 0)
        
        avg_gain = np.mean(gains)
        avg_loss = np.mean(losses)
        
        if avg_loss == 0:
            rsi_values.append(100.0)
        else:
            rs = avg_gain / avg_loss
            rsi_values.append(round(100 - (100 / (1 + rs)), 2))
    
    return rsi_values


def calculate_ema_series(prices: List[float], period: int) -> List[float]:
    """Calculate EMA for all prices"""
    if len(prices) < period:
        return prices[:]
    
    multiplier = 2 / (period + 1)
    ema_values = [np.mean(prices[:period])]
    
    for i in range(period, len(prices)):
        ema = (prices[i] - ema_values[-1]) * multiplier + ema_values[-1]
        ema_values.append(ema)
    
    # Pad beginning with first EMA value
    return [ema_values[0]] * (period - 1) + ema_values


def calculate_sma_series(prices: List[float], period: int) -> List[float]:
    """Calculate SMA for all prices"""
    if len(prices) < period:
        return [np.mean(prices)] * len(prices)
    
    sma_values = []
    for i in range(len(prices)):
        if i < period - 1:
            sma_values.append(np.mean(prices[:i+1]))
        else:
            sma_values.append(np.mean(prices[i-period+1:i+1]))
    
    return sma_values


def calculate_macd_series(prices: List[float]) -> tuple:
    """Calculate MACD, Signal Line, and Histogram for all prices"""
    ema_12 = calculate_ema_series(prices, 12)
    ema_26 = calculate_ema_series(prices, 26)
    
    macd_line = [e12 - e26 for e12, e26 in zip(ema_12, ema_26)]
    signal_line = calculate_ema_series(macd_line, 9)
    histogram = [m - s for m, s in zip(macd_line, signal_line)]
    
    return macd_line, signal_line, histogram


def calculate_bollinger_bands(prices: List[float], period: int = 20, std_dev: float = 2) -> tuple:
    """Calculate Bollinger Bands"""
    sma = calculate_sma_series(prices, period)
    upper = []
    lower = []
    
    for i in range(len(prices)):
        if i < period - 1:
            std = np.std(prices[:i+1]) if i > 0 else 0
        else:
            std = np.std(prices[i-period+1:i+1])
        
        upper.append(sma[i] + std_dev * std)
        lower.append(sma[i] - std_dev * std)
    
    return upper, sma, lower


def calculate_atr(highs: List[float], lows: List[float], closes: List[float], period: int = 14) -> List[float]:
    """Calculate Average True Range"""
    if len(highs) < 2:
        return [0.0] * len(highs)
    
    tr_values = [highs[0] - lows[0]]
    
    for i in range(1, len(highs)):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i-1]),
            abs(lows[i] - closes[i-1])
        )
        tr_values.append(tr)
    
    atr_values = calculate_sma_series(tr_values, period)
    return atr_values


def calculate_single_rsi(prices: List[float], period: int = 14) -> float:
    """Calculate RSI for latest price"""
    rsi_series = calculate_rsi(prices, period)
    return rsi_series[-1] if rsi_series else 50.0


def calculate_single_ema(prices: List[float], period: int) -> float:
    """Calculate EMA for latest price"""
    ema_series = calculate_ema_series(prices, period)
    return round(ema_series[-1], 5) if ema_series else prices[-1]


def calculate_single_sma(prices: List[float], period: int) -> float:
    """Calculate SMA for latest price"""
    if len(prices) < period:
        return round(np.mean(prices), 5) if prices else 0
    return round(np.mean(prices[-period:]), 5)


def calculate_single_macd(prices: List[float]) -> tuple:
    """Calculate MACD for latest price"""
    macd_line, signal_line, histogram = calculate_macd_series(prices)
    return (
        round(macd_line[-1], 5) if macd_line else 0,
        round(signal_line[-1], 5) if signal_line else 0,
        round(histogram[-1], 5) if histogram else 0
    )


def calculate_noise_metrics(prices: List[float]) -> dict:
    """Calculate noise filtering metrics"""
    if len(prices) < 20:
        return {
            "noise_level": 50,
            "signal_to_noise": 1,
            "volatility": 0,
            "smoothed_price": prices[-1] if prices else 0,
            "price_deviation": 0
        }
    
    smoothed = calculate_single_sma(prices, 20)
    current_price = prices[-1]
    
    volatility = np.std(prices[-20:]) / np.mean(prices[-20:]) * 100
    
    deviations = [abs(p - smoothed) for p in prices[-20:]]
    avg_deviation = np.mean(deviations)
    noise_level = min(100, (avg_deviation / current_price) * 10000)  # Adjusted for forex
    
    price_change = abs(prices[-1] - prices[0]) if len(prices) > 1 else 0
    noise = np.std(np.diff(prices)) if len(prices) > 1 else 1
    snr = price_change / noise if noise > 0 else 1
    
    price_deviation = ((current_price - smoothed) / smoothed) * 100 if smoothed > 0 else 0
    
    return {
        "noise_level": round(noise_level, 2),
        "signal_to_noise": round(snr, 2),
        "volatility": round(volatility, 4),
        "smoothed_price": round(smoothed, 5),
        "price_deviation": round(price_deviation, 4)
    }


def calculate_volume_ratio(volumes: List[float], period: int = 20) -> float:
    """Calculate current volume vs average volume ratio"""
    if not volumes or len(volumes) < period:
        return 1.0
    
    avg_volume = np.mean(volumes[-period:-1]) if len(volumes) > 1 else volumes[-1]
    current_volume = volumes[-1]
    
    return round(current_volume / avg_volume, 2) if avg_volume > 0 else 1.0


def analyze_signal(signal_type: str, entry_price: float, price_history: List[PriceData]) -> dict:
    """Perform comprehensive signal analysis"""
    
    closes = [p.close for p in price_history]
    volumes = [p.volume for p in price_history]
    highs = [p.high for p in price_history]
    lows = [p.low for p in price_history]
    
    # Technical Indicators
    rsi = calculate_single_rsi(closes)
    macd, macd_signal, macd_histogram = calculate_single_macd(closes)
    volume_ratio = calculate_volume_ratio(volumes) if any(v > 0 for v in volumes) else 1.0
    sma_20 = calculate_single_sma(closes, 20)
    sma_50 = calculate_single_sma(closes, 50)
    ema_12 = calculate_single_ema(closes, 12)
    ema_26 = calculate_single_ema(closes, 26)
    
    # Bollinger Bands
    bb_upper, bb_middle, bb_lower = calculate_bollinger_bands(closes)
    
    # ATR
    atr_values = calculate_atr(highs, lows, closes)
    
    # RSI Signal
    if rsi < 30:
        rsi_signal = "oversold"
    elif rsi > 70:
        rsi_signal = "overbought"
    else:
        rsi_signal = "neutral"
    
    # MACD Trend
    if macd_histogram > 0 and macd > macd_signal:
        macd_trend = "bullish"
    elif macd_histogram < 0 and macd < macd_signal:
        macd_trend = "bearish"
    else:
        macd_trend = "neutral"
    
    # Volume Signal
    if volume_ratio < 0.7:
        volume_signal = "low"
    elif volume_ratio > 1.5:
        volume_signal = "high"
    else:
        volume_signal = "normal"
    
    # Trend Analysis
    if sma_20 > sma_50 and closes[-1] > sma_20:
        trend = "uptrend"
    elif sma_20 < sma_50 and closes[-1] < sma_20:
        trend = "downtrend"
    else:
        trend = "sideways"
    
    technical_indicators = TechnicalIndicators(
        rsi=rsi,
        rsi_signal=rsi_signal,
        macd=macd,
        macd_signal=macd_signal,
        macd_histogram=macd_histogram,
        macd_trend=macd_trend,
        volume_ratio=volume_ratio,
        volume_signal=volume_signal,
        sma_20=sma_20,
        sma_50=sma_50,
        ema_12=ema_12,
        ema_26=ema_26,
        trend=trend,
        bollinger_upper=round(bb_upper[-1], 5) if bb_upper else None,
        bollinger_lower=round(bb_lower[-1], 5) if bb_lower else None,
        bollinger_middle=round(bb_middle[-1], 5) if bb_middle else None,
        atr=round(atr_values[-1], 5) if atr_values else None
    )
    
    # Noise Analysis
    noise_metrics = calculate_noise_metrics(closes)
    
    if noise_metrics["noise_level"] < 20:
        noise_quality = "low"
    elif noise_metrics["noise_level"] < 50:
        noise_quality = "moderate"
    else:
        noise_quality = "high"
    
    noise_analysis = NoiseAnalysis(
        noise_level=noise_metrics["noise_level"],
        signal_to_noise=noise_metrics["signal_to_noise"],
        volatility=noise_metrics["volatility"],
        smoothed_price=noise_metrics["smoothed_price"],
        price_deviation=noise_metrics["price_deviation"],
        noise_quality=noise_quality
    )
    
    # Signal Strength Scoring
    signal_strength = calculate_signal_strength(
        signal_type, technical_indicators, noise_analysis
    )
    
    # Signal Validation
    validation = validate_signal(
        signal_type, technical_indicators, noise_analysis, signal_strength
    )
    
    return {
        "technical_indicators": technical_indicators,
        "noise_analysis": noise_analysis,
        "signal_strength": signal_strength,
        "validation": validation
    }


def calculate_signal_strength(signal_type: str, tech: TechnicalIndicators, noise: NoiseAnalysis) -> SignalStrength:
    """Calculate composite signal strength score"""
    
    is_buy = signal_type.lower() == "buy"
    
    # RSI Score (0-25)
    if is_buy:
        if tech.rsi < 30:
            rsi_score = 25
        elif tech.rsi < 50:
            rsi_score = 20
        elif tech.rsi < 70:
            rsi_score = 10
        else:
            rsi_score = 0
    else:
        if tech.rsi > 70:
            rsi_score = 25
        elif tech.rsi > 50:
            rsi_score = 20
        elif tech.rsi > 30:
            rsi_score = 10
        else:
            rsi_score = 0
    
    # MACD Score (0-25)
    if is_buy:
        if tech.macd_trend == "bullish":
            macd_score = 25
        elif tech.macd_trend == "neutral":
            macd_score = 12
        else:
            macd_score = 0
    else:
        if tech.macd_trend == "bearish":
            macd_score = 25
        elif tech.macd_trend == "neutral":
            macd_score = 12
        else:
            macd_score = 0
    
    # Volume Score (0-20)
    if tech.volume_signal == "high":
        volume_score = 20
    elif tech.volume_signal == "normal":
        volume_score = 15
    else:
        volume_score = 5
    
    # Trend Score (0-20)
    if is_buy:
        if tech.trend == "uptrend":
            trend_score = 20
        elif tech.trend == "sideways":
            trend_score = 10
        else:
            trend_score = 0
    else:
        if tech.trend == "downtrend":
            trend_score = 20
        elif tech.trend == "sideways":
            trend_score = 10
        else:
            trend_score = 0
    
    # Noise Score (0-10)
    if noise.noise_quality == "low":
        noise_score = 10
    elif noise.noise_quality == "moderate":
        noise_score = 6
    else:
        noise_score = 2
    
    overall_score = rsi_score + macd_score + volume_score + trend_score + noise_score
    
    if overall_score >= 80:
        confidence = "very_high"
    elif overall_score >= 60:
        confidence = "high"
    elif overall_score >= 40:
        confidence = "medium"
    else:
        confidence = "low"
    
    if is_buy:
        if overall_score >= 75:
            recommendation = "strong_buy"
        elif overall_score >= 50:
            recommendation = "buy"
        else:
            recommendation = "hold"
    else:
        if overall_score >= 75:
            recommendation = "strong_sell"
        elif overall_score >= 50:
            recommendation = "sell"
        else:
            recommendation = "hold"
    
    return SignalStrength(
        overall_score=overall_score,
        rsi_score=rsi_score,
        macd_score=macd_score,
        volume_score=volume_score,
        trend_score=trend_score,
        noise_score=noise_score,
        confidence=confidence,
        recommendation=recommendation
    )


def validate_signal(signal_type: str, tech: TechnicalIndicators, noise: NoiseAnalysis, strength: SignalStrength) -> SignalValidation:
    """Validate signal with confirmations and warnings"""
    
    is_buy = signal_type.lower() == "buy"
    confirmations = []
    warnings = []
    conflicts = []
    
    # Check RSI
    if is_buy:
        if tech.rsi < 30:
            confirmations.append("RSI indicates oversold condition")
        elif tech.rsi > 70:
            conflicts.append("RSI indicates overbought - risky for buy")
        else:
            confirmations.append("RSI in neutral zone")
    else:
        if tech.rsi > 70:
            confirmations.append("RSI indicates overbought condition")
        elif tech.rsi < 30:
            conflicts.append("RSI indicates oversold - risky for sell")
        else:
            confirmations.append("RSI in neutral zone")
    
    # Check MACD
    if is_buy and tech.macd_trend == "bullish":
        confirmations.append("MACD shows bullish momentum")
    elif not is_buy and tech.macd_trend == "bearish":
        confirmations.append("MACD shows bearish momentum")
    elif (is_buy and tech.macd_trend == "bearish") or (not is_buy and tech.macd_trend == "bullish"):
        conflicts.append(f"MACD trend ({tech.macd_trend}) conflicts with signal")
    else:
        warnings.append("MACD showing neutral momentum")
    
    # Check Volume
    if tech.volume_signal == "high":
        confirmations.append("High volume confirms price action")
    elif tech.volume_signal == "low":
        warnings.append("Low volume - move may lack conviction")
    
    # Check Trend
    if is_buy and tech.trend == "uptrend":
        confirmations.append("Price in uptrend - aligned with buy")
    elif not is_buy and tech.trend == "downtrend":
        confirmations.append("Price in downtrend - aligned with sell")
    elif (is_buy and tech.trend == "downtrend") or (not is_buy and tech.trend == "uptrend"):
        conflicts.append(f"Price trend ({tech.trend}) conflicts with signal")
    else:
        warnings.append("Price in sideways range")
    
    # Check Noise
    if noise.noise_quality == "high":
        warnings.append("High noise level - signal may be unreliable")
    elif noise.noise_quality == "low":
        confirmations.append("Low noise - clean price action")
    
    # Bollinger Band check
    if tech.bollinger_upper and tech.bollinger_lower:
        if is_buy and noise.smoothed_price <= tech.bollinger_lower:
            confirmations.append("Price near lower Bollinger Band - potential bounce")
        elif not is_buy and noise.smoothed_price >= tech.bollinger_upper:
            confirmations.append("Price near upper Bollinger Band - potential reversal")
    
    base_score = 50
    validation_score = base_score + (len(confirmations) * 10) - (len(warnings) * 5) - (len(conflicts) * 15)
    validation_score = max(0, min(100, validation_score))
    
    is_valid = validation_score >= 50 and len(conflicts) <= 1
    
    return SignalValidation(
        is_valid=is_valid,
        validation_score=validation_score,
        confirmations=confirmations,
        warnings=warnings,
        conflicts=conflicts
    )


# ============= Alpha Vantage API Functions =============

async def fetch_forex_intraday(from_symbol: str, to_symbol: str, interval: str = "60min") -> List[ForexCandle]:
    """Fetch intraday forex data from Alpha Vantage"""
    
    interval_map = {
        "1m": "1min",
        "5m": "5min",
        "15m": "15min",
        "30m": "30min",
        "1h": "60min",
    }
    
    av_interval = interval_map.get(interval, "60min")
    
    params = {
        "function": "FX_INTRADAY",
        "from_symbol": from_symbol,
        "to_symbol": to_symbol,
        "interval": av_interval,
        "outputsize": "full",
        "apikey": ALPHA_VANTAGE_API_KEY
    }
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(ALPHA_VANTAGE_BASE_URL, params=params, timeout=30)
            data = response.json()
            
            if "Error Message" in data:
                logger.error(f"Alpha Vantage error: {data['Error Message']}")
                return []
            
            if "Note" in data:
                logger.warning(f"Alpha Vantage rate limit: {data['Note']}")
                return []
            
            time_series_key = f"Time Series FX (Intraday)"
            if time_series_key not in data:
                # Try alternative key format
                for key in data.keys():
                    if "Time Series" in key:
                        time_series_key = key
                        break
                else:
                    logger.error(f"No time series data found. Keys: {data.keys()}")
                    return []
            
            time_series = data[time_series_key]
            candles = []
            
            for timestamp_str, ohlc in sorted(time_series.items()):
                try:
                    dt = datetime.strptime(timestamp_str, "%Y-%m-%d %H:%M:%S")
                    unix_time = int(dt.timestamp())
                    
                    candles.append(ForexCandle(
                        time=unix_time,
                        open=float(ohlc["1. open"]),
                        high=float(ohlc["2. high"]),
                        low=float(ohlc["3. low"]),
                        close=float(ohlc["4. close"]),
                        volume=0
                    ))
                except Exception as e:
                    logger.error(f"Error parsing candle: {e}")
                    continue
            
            return candles
            
    except Exception as e:
        logger.error(f"Error fetching forex data: {e}")
        return []


async def fetch_forex_daily(from_symbol: str, to_symbol: str) -> List[ForexCandle]:
    """Fetch daily forex data from Alpha Vantage"""
    
    params = {
        "function": "FX_DAILY",
        "from_symbol": from_symbol,
        "to_symbol": to_symbol,
        "outputsize": "full",
        "apikey": ALPHA_VANTAGE_API_KEY
    }
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(ALPHA_VANTAGE_BASE_URL, params=params, timeout=30)
            data = response.json()
            
            if "Error Message" in data or "Note" in data:
                return []
            
            time_series_key = "Time Series FX (Daily)"
            if time_series_key not in data:
                return []
            
            time_series = data[time_series_key]
            candles = []
            
            for date_str, ohlc in sorted(time_series.items()):
                try:
                    dt = datetime.strptime(date_str, "%Y-%m-%d")
                    unix_time = int(dt.timestamp())
                    
                    candles.append(ForexCandle(
                        time=unix_time,
                        open=float(ohlc["1. open"]),
                        high=float(ohlc["2. high"]),
                        low=float(ohlc["3. low"]),
                        close=float(ohlc["4. close"]),
                        volume=0
                    ))
                except Exception as e:
                    continue
            
            return candles[-500:]  # Last 500 days
            
    except Exception as e:
        logger.error(f"Error fetching daily forex data: {e}")
        return []


async def get_realtime_rate(from_symbol: str, to_symbol: str) -> Optional[dict]:
    """Get real-time exchange rate with caching"""
    global rate_cache
    
    cache_key = f"{from_symbol}/{to_symbol}"
    current_time = datetime.now(timezone.utc).timestamp()
    
    # Check cache first
    if cache_key in rate_cache:
        cached_data, cached_time = rate_cache[cache_key]
        if current_time - cached_time < CACHE_DURATION_SECONDS:
            logger.info(f"Using cached rate for {cache_key}: {cached_data.get('rate')}")
            return cached_data
    
    params = {
        "function": "CURRENCY_EXCHANGE_RATE",
        "from_currency": from_symbol,
        "to_currency": to_symbol,
        "apikey": ALPHA_VANTAGE_API_KEY
    }
    
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(ALPHA_VANTAGE_BASE_URL, params=params, timeout=15)
            data = response.json()
            
            if "Realtime Currency Exchange Rate" in data:
                rate_data = data["Realtime Currency Exchange Rate"]
                result = {
                    "from": rate_data.get("1. From_Currency Code"),
                    "to": rate_data.get("3. To_Currency Code"),
                    "rate": float(rate_data.get("5. Exchange Rate", 0)),
                    "bid": float(rate_data.get("8. Bid Price", 0)),
                    "ask": float(rate_data.get("9. Ask Price", 0)),
                    "timestamp": rate_data.get("6. Last Refreshed")
                }
                # Cache the result
                rate_cache[cache_key] = (result, current_time)
                logger.info(f"Fetched fresh rate for {cache_key}: {result.get('rate')}")
                return result
            
            # Check for rate limit or error - use stale cache if available
            if "Note" in data or "Information" in data:
                logger.warning(f"Alpha Vantage rate limit for {cache_key}")
                # Return stale cache if available (better than nothing)
                if cache_key in rate_cache:
                    cached_data, _ = rate_cache[cache_key]
                    logger.info(f"Using stale cached rate for {cache_key}: {cached_data.get('rate')}")
                    return cached_data
            
            return None
            
    except Exception as e:
        logger.error(f"Error fetching realtime rate: {e}")
        # Return stale cache if available
        if cache_key in rate_cache:
            cached_data, _ = rate_cache[cache_key]
            return cached_data
        return None


def track_price_movement(symbol: str, current_price: float) -> dict:
    """Track price movements to determine trend direction"""
    global price_history_tracker
    
    current_time = datetime.now(timezone.utc).timestamp()
    
    if symbol not in price_history_tracker:
        price_history_tracker[symbol] = {
            "prices": [(current_time, current_price)],
            "initial_price": current_price,
            "trend": "neutral"
        }
    else:
        tracker = price_history_tracker[symbol]
        tracker["prices"].append((current_time, current_price))
        
        # Keep only last 60 price points (about 10 minutes of data)
        if len(tracker["prices"]) > 60:
            tracker["prices"] = tracker["prices"][-60:]
        
        # Determine trend based on price movement
        if len(tracker["prices"]) >= 3:
            recent_prices = [p[1] for p in tracker["prices"][-10:]]
            avg_recent = np.mean(recent_prices[-5:]) if len(recent_prices) >= 5 else recent_prices[-1]
            avg_older = np.mean(recent_prices[:5]) if len(recent_prices) >= 5 else recent_prices[0]
            
            price_change = (avg_recent - avg_older) / avg_older * 100
            
            if price_change > 0.01:  # 0.01% threshold
                tracker["trend"] = "bullish"
            elif price_change < -0.01:
                tracker["trend"] = "bearish"
            else:
                tracker["trend"] = "neutral"
    
    return price_history_tracker[symbol]


def generate_historical_candles(base_price: float, count: int = 200, interval_minutes: int = 60, trend: str = "neutral") -> List[ForexCandle]:
    """Generate historical candles that align with the current price and trend"""
    candles = []
    now = datetime.now(timezone.utc)
    
    # Round to the nearest interval to keep candle times consistent
    minutes_since_midnight = now.hour * 60 + now.minute
    rounded_minutes = (minutes_since_midnight // interval_minutes) * interval_minutes
    base_time = now.replace(hour=rounded_minutes // 60, minute=rounded_minutes % 60, second=0, microsecond=0)
    
    # Determine trend bias for candle generation
    if trend == "bullish":
        trend_bias = 0.52  # Slight upward bias
    elif trend == "bearish":
        trend_bias = 0.48  # Slight downward bias
    else:
        trend_bias = 0.50  # Neutral
    
    # Generate close prices working backwards from base_price
    close_prices = [base_price]
    price = base_price
    
    for i in range(count - 1):
        # Random walk backwards with trend consideration
        # Going backwards, so reverse the bias
        backward_bias = 1 - trend_bias
        change = (np.random.random() - backward_bias) * (base_price * 0.0010)
        price = price - change
        close_prices.insert(0, price)
    
    # Generate candles in chronological order
    for i in range(count):
        timestamp = base_time - timedelta(minutes=(count - 1 - i) * interval_minutes)
        unix_time = int(timestamp.timestamp())
        
        close = close_prices[i]
        
        # Open is previous close (or slightly offset for first candle)
        if i == 0:
            open_p = close + (np.random.random() - 0.5) * (base_price * 0.0003)
        else:
            open_p = close_prices[i - 1]
        
        # Generate high/low based on candle direction
        volatility = base_price * 0.0005
        is_bullish = close > open_p
        
        if is_bullish:
            high = close + np.random.random() * volatility * 0.5
            low = open_p - np.random.random() * volatility * 0.5
        else:
            high = open_p + np.random.random() * volatility * 0.5
            low = close - np.random.random() * volatility * 0.5
        
        candles.append(ForexCandle(
            time=unix_time,
            open=round(open_p, 5),
            high=round(high, 5),
            low=round(low, 5),
            close=round(close, 5),
            volume=0
        ))
    
    return candles


def get_cached_candles(symbol: str, interval: str, base_price: float, count: int = 200) -> List[ForexCandle]:
    """Get cached candles with live price alignment. Updates last candles to match live movement."""
    global candle_cache
    
    cache_key = f"{symbol}_{interval}"
    current_time = datetime.now(timezone.utc).timestamp()
    
    interval_minutes = {
        "1m": 1, "5m": 5, "15m": 15, "30m": 30, "1h": 60, "4h": 240, "1d": 1440
    }.get(interval, 60)
    
    # Track current price movement
    price_tracker = track_price_movement(symbol, base_price)
    current_trend = price_tracker.get("trend", "neutral")
    
    # Check if we have cached candles
    if cache_key in candle_cache:
        cached_candles, cached_time, cached_base_price = candle_cache[cache_key]
        
        # Check if cache is still valid
        if current_time - cached_time < CANDLE_CACHE_DURATION:
            # Deep copy cached candles
            candles = [ForexCandle(**c.model_dump()) for c in cached_candles]
            
            if candles and base_price:
                # Calculate price change from cached base
                price_change = base_price - cached_base_price
                price_change_pct = price_change / cached_base_price if cached_base_price else 0
                
                # Update last few candles to reflect live price movement
                # This creates smooth transition to current price
                num_candles_to_adjust = min(5, len(candles))
                
                for i in range(num_candles_to_adjust):
                    idx = len(candles) - 1 - i
                    candle = candles[idx]
                    
                    # Adjustment factor: strongest on last candle, weaker on earlier ones
                    adjustment_factor = (num_candles_to_adjust - i) / num_candles_to_adjust
                    price_adjustment = price_change * adjustment_factor * 0.3
                    
                    if i == 0:
                        # Last candle: set close to exact live price
                        new_close = base_price
                        new_open = candle.open + price_adjustment * 0.5
                    else:
                        # Earlier candles: gradual adjustment
                        new_close = candle.close + price_adjustment
                        new_open = candle.open + price_adjustment * 0.5
                    
                    new_high = max(candle.high + price_adjustment * 0.3, new_open, new_close)
                    new_low = min(candle.low + price_adjustment * 0.3, new_open, new_close)
                    
                    candles[idx] = ForexCandle(
                        time=candle.time,
                        open=round(new_open, 5),
                        high=round(new_high, 5),
                        low=round(new_low, 5),
                        close=round(new_close, 5),
                        volume=0
                    )
            
            return candles
    
    # Generate new candles with current trend
    candles = generate_historical_candles(base_price, count, interval_minutes, current_trend)
    candle_cache[cache_key] = (candles, current_time, base_price)
    
    return candles


# ============= API Routes =============

@api_router.get("/")
async def root():
    return {"message": "Forex Trading Signal Quality API"}


@api_router.get("/forex/pairs")
async def get_forex_pairs():
    """Get available forex pairs"""
    return {"pairs": FOREX_PAIRS}


@api_router.get("/forex/rate/{from_symbol}/{to_symbol}")
async def get_exchange_rate(from_symbol: str, to_symbol: str):
    """Get real-time exchange rate"""
    rate = await get_realtime_rate(from_symbol.upper(), to_symbol.upper())
    if rate:
        return rate
    
    # Return fallback rate if API fails
    demo_rates = {
        "EUR": {"USD": 1.16049},
        "GBP": {"USD": 1.33775},
        "USD": {"JPY": 158.66, "CHF": 0.8035, "CAD": 1.3895},
        "AUD": {"USD": 0.6700},
        "NZD": {"USD": 0.5740},
        "XAU": {"USD": 4611.18},
    }
    
    from_sym = from_symbol.upper()
    to_sym = to_symbol.upper()
    base_rate = demo_rates.get(from_sym, {}).get(to_sym, 1.0)
    
    return {
        "from": from_sym,
        "to": to_sym,
        "rate": base_rate,
        "bid": base_rate - 0.0002,
        "ask": base_rate + 0.0002,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "demo": True
    }


@api_router.get("/forex/candles/{from_symbol}/{to_symbol}")
async def get_forex_candles(
    from_symbol: str,
    to_symbol: str,
    interval: str = "1h",
    include_indicators: bool = True,
    include_signals: bool = True
):
    """Get forex candles with technical indicators and signals"""
    
    from_sym = from_symbol.upper()
    to_sym = to_symbol.upper()
    
    # First, get the real-time rate (we'll need it either way)
    real_rate = await get_realtime_rate(from_sym, to_sym)
    current_live_price = real_rate.get("rate") if real_rate else None
    
    # For free Alpha Vantage tier, only daily data works
    # Intraday requires premium, so we skip it to avoid rate limit hits
    candles = []
    if interval in ["1d", "1D", "D"]:
        candles = await fetch_forex_daily(from_sym, to_sym)
    # Note: Skipping intraday fetch since free tier doesn't support FX_INTRADAY
    
    # If no candles, generate demo data using REAL-TIME price
    demo_mode = False
    if not candles:
        demo_mode = True
        
        if current_live_price:
            base_price = current_live_price
            logger.info(f"Using real-time rate for demo data {from_sym}/{to_sym}: {base_price}")
        else:
            # Fallback to current market rates (updated with live data)
            demo_rates = {
                "EUR": {"USD": 1.16049, "GBP": 0.8674},
                "GBP": {"USD": 1.33775},
                "USD": {"JPY": 158.66, "CHF": 0.8035, "CAD": 1.3895},
                "AUD": {"USD": 0.6700},
                "NZD": {"USD": 0.5740},
                "XAU": {"USD": 4611.18},  # Gold price per ounce
            }
            base_price = demo_rates.get(from_sym, {}).get(to_sym, 1.0)
            current_live_price = base_price  # Use fallback as live price too
            logger.warning(f"Using fallback rate for {from_sym}/{to_sym}: {base_price}")
        
        # Use cached candles - only the last candle will update with live price
        symbol = f"{from_sym}/{to_sym}"
        candles = get_cached_candles(symbol, interval, base_price, 200)
    
    if not candles:
        raise HTTPException(status_code=404, detail="No data available")
    
    response_data = {
        "symbol": f"{from_sym}/{to_sym}",
        "timeframe": interval,
        "candles": [c.model_dump() for c in candles],
        "demo_mode": demo_mode,
        "live_price": current_live_price,  # Add live price to response
        "indicators": {},
        "signals": [],
        "current_analysis": None
    }
    
    if include_indicators and len(candles) >= 26:
        closes = [c.close for c in candles]
        highs = [c.high for c in candles]
        lows = [c.low for c in candles]
        times = [c.time for c in candles]
        
        # Calculate indicators
        rsi_values = calculate_rsi(closes)
        macd_line, signal_line, histogram = calculate_macd_series(closes)
        sma_20 = calculate_sma_series(closes, 20)
        sma_50 = calculate_sma_series(closes, 50)
        ema_12 = calculate_ema_series(closes, 12)
        ema_26 = calculate_ema_series(closes, 26)
        bb_upper, bb_middle, bb_lower = calculate_bollinger_bands(closes)
        atr_values = calculate_atr(highs, lows, closes)
        
        response_data["indicators"] = {
            "rsi": [{"time": t, "value": round(v, 2)} for t, v in zip(times, rsi_values)],
            "macd": [{"time": t, "macd": round(m, 5), "signal": round(s, 5), "histogram": round(h, 5)} 
                     for t, m, s, h in zip(times, macd_line, signal_line, histogram)],
            "sma_20": [{"time": t, "value": round(v, 5)} for t, v in zip(times, sma_20)],
            "sma_50": [{"time": t, "value": round(v, 5)} for t, v in zip(times, sma_50)],
            "ema_12": [{"time": t, "value": round(v, 5)} for t, v in zip(times, ema_12)],
            "ema_26": [{"time": t, "value": round(v, 5)} for t, v in zip(times, ema_26)],
            "bollinger": [{"time": t, "upper": round(u, 5), "middle": round(m, 5), "lower": round(l, 5)} 
                          for t, u, m, l in zip(times, bb_upper, bb_middle, bb_lower)],
            "atr": [{"time": t, "value": round(v, 5)} for t, v in zip(times, atr_values)]
        }
        
        # Current analysis
        price_history = [PriceData(open=c.open, high=c.high, low=c.low, close=c.close, volume=c.volume) for c in candles]
        
        # Determine signal type based on indicators
        current_rsi = rsi_values[-1]
        current_macd_hist = histogram[-1]
        
        if current_rsi < 40 and current_macd_hist > 0:
            suggested_signal = "buy"
        elif current_rsi > 60 and current_macd_hist < 0:
            suggested_signal = "sell"
        else:
            suggested_signal = "buy" if current_macd_hist > 0 else "sell"
        
        analysis = analyze_signal(suggested_signal, closes[-1], price_history)
        
        response_data["current_analysis"] = {
            "suggested_signal": suggested_signal,
            "current_price": closes[-1],
            "technical_indicators": analysis["technical_indicators"].model_dump(),
            "noise_analysis": analysis["noise_analysis"].model_dump(),
            "signal_strength": analysis["signal_strength"].model_dump(),
            "validation": analysis["validation"].model_dump()
        }
    
    if include_signals:
        # Get stored signals for this pair
        stored_signals = await db.signals.find(
            {"symbol": f"{from_sym}/{to_sym}"},
            {"_id": 0}
        ).sort("created_at", -1).to_list(50)
        
        chart_signals = []
        for sig in stored_signals:
            try:
                created_at = sig.get('created_at')
                if isinstance(created_at, str):
                    created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
                
                sig_time = int(created_at.timestamp())
                
                chart_signals.append({
                    "time": sig_time,
                    "position": "belowBar" if sig['signal_type'] == 'buy' else "aboveBar",
                    "color": "#22c55e" if sig['signal_type'] == 'buy' else "#ef4444",
                    "shape": "arrowUp" if sig['signal_type'] == 'buy' else "arrowDown",
                    "text": f"{sig['signal_type'].upper()} ({sig.get('signal_strength', {}).get('overall_score', 0)})",
                    "size": 2,
                    "id": sig['id'],
                    "outcome": sig.get('outcome', 'pending')
                })
            except Exception as e:
                logger.error(f"Error processing signal: {e}")
                continue
        
        response_data["signals"] = chart_signals
    
    return response_data


@api_router.post("/signals", response_model=Signal)
async def create_signal(input: SignalCreate):
    """Create and analyze a new trading signal"""
    
    # If no price history provided, fetch it
    if not input.price_history:
        parts = input.symbol.split('/')
        if len(parts) == 2:
            candles = await fetch_forex_intraday(parts[0], parts[1], input.timeframe)
            if not candles:
                # Generate demo data
                demo_rates = {"EUR/USD": 1.0850, "GBP/USD": 1.2650, "USD/JPY": 149.50}
                base_price = demo_rates.get(input.symbol, input.entry_price)
                candles = generate_demo_candles(base_price, 100, 60)
            
            input.price_history = [
                PriceData(open=c.open, high=c.high, low=c.low, close=c.close, volume=c.volume)
                for c in candles
            ]
    
    if not input.price_history or len(input.price_history) < 50:
        # Generate minimal price history
        price_history = []
        price = input.entry_price
        for _ in range(60):
            change = (np.random.random() - 0.48) * (input.entry_price * 0.002)
            price = price + change
            high = price * (1 + np.random.random() * 0.001)
            low = price * (1 - np.random.random() * 0.001)
            price_history.append(PriceData(
                open=low + np.random.random() * (high - low),
                high=high,
                low=low,
                close=low + np.random.random() * (high - low),
                volume=0
            ))
        input.price_history = price_history
    
    # Perform comprehensive analysis
    analysis = analyze_signal(
        input.signal_type,
        input.entry_price,
        input.price_history
    )
    
    # Calculate pips for target and stop loss
    pip_value = 0.0001 if 'JPY' not in input.symbol else 0.01
    
    # Create signal with analysis
    signal = Signal(
        symbol=input.symbol,
        signal_type=input.signal_type,
        entry_price=input.entry_price,
        target_price=input.target_price,
        stop_loss=input.stop_loss,
        timeframe=input.timeframe,
        technical_indicators=analysis["technical_indicators"],
        noise_analysis=analysis["noise_analysis"],
        signal_strength=analysis["signal_strength"],
        validation=analysis["validation"],
        outcome="pending"
    )
    
    # Save to database
    doc = signal.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    await db.signals.insert_one(doc)
    
    return signal


@api_router.get("/signals", response_model=List[Signal])
async def get_signals(limit: int = 50, outcome: Optional[str] = None, symbol: Optional[str] = None):
    """Get all signals with optional filtering"""
    
    query = {}
    if outcome:
        query["outcome"] = outcome
    if symbol:
        query["symbol"] = symbol
    
    signals = await db.signals.find(query, {"_id": 0}).sort("created_at", -1).to_list(limit)
    
    for signal in signals:
        if isinstance(signal.get('created_at'), str):
            signal['created_at'] = datetime.fromisoformat(signal['created_at'].replace('Z', '+00:00'))
        if signal.get('validated_at') and isinstance(signal['validated_at'], str):
            signal['validated_at'] = datetime.fromisoformat(signal['validated_at'].replace('Z', '+00:00'))
    
    return signals


@api_router.get("/signals/{signal_id}", response_model=Signal)
async def get_signal(signal_id: str):
    """Get a specific signal by ID"""
    
    signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    
    if not signal:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    if isinstance(signal.get('created_at'), str):
        signal['created_at'] = datetime.fromisoformat(signal['created_at'].replace('Z', '+00:00'))
    if signal.get('validated_at') and isinstance(signal['validated_at'], str):
        signal['validated_at'] = datetime.fromisoformat(signal['validated_at'].replace('Z', '+00:00'))
    
    return signal


@api_router.post("/signals/{signal_id}/validate", response_model=Signal)
async def validate_signal_outcome(signal_id: str, outcome: SignalOutcome):
    """Mark a signal's outcome for accuracy tracking"""
    
    signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    
    if not signal:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    entry_price = signal['entry_price']
    exit_price = outcome.actual_exit_price
    
    # Calculate profit/loss
    if signal['signal_type'] == 'buy':
        profit_loss = ((exit_price - entry_price) / entry_price) * 100
    else:
        profit_loss = ((entry_price - exit_price) / entry_price) * 100
    
    # Calculate pips
    pip_value = 0.0001 if 'JPY' not in signal['symbol'] else 0.01
    if signal['signal_type'] == 'buy':
        pips = (exit_price - entry_price) / pip_value
    else:
        pips = (entry_price - exit_price) / pip_value
    
    update_data = {
        "outcome": outcome.outcome,
        "actual_exit_price": outcome.actual_exit_price,
        "profit_loss_percent": round(profit_loss, 4),
        "profit_loss_pips": round(pips, 1),
        "validated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.signals.update_one(
        {"id": signal_id},
        {"$set": update_data}
    )
    
    updated_signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    if isinstance(updated_signal.get('created_at'), str):
        updated_signal['created_at'] = datetime.fromisoformat(updated_signal['created_at'].replace('Z', '+00:00'))
    if updated_signal.get('validated_at') and isinstance(updated_signal['validated_at'], str):
        updated_signal['validated_at'] = datetime.fromisoformat(updated_signal['validated_at'].replace('Z', '+00:00'))
    
    return updated_signal


@api_router.get("/signals/analytics/summary", response_model=AnalyticsResponse)
async def get_analytics():
    """Get historical accuracy and performance analytics"""
    
    all_signals = await db.signals.find({}, {"_id": 0}).to_list(1000)
    
    if not all_signals:
        return AnalyticsResponse(
            total_signals=0,
            validated_signals=0,
            win_rate=0,
            avg_profit_on_wins=0,
            avg_loss_on_losses=0,
            profit_factor=0,
            avg_signal_strength=0,
            total_pips=0,
            signals_by_confidence={},
            signals_by_outcome={"pending": 0, "win": 0, "loss": 0},
            signals_by_pair={},
            recent_performance=[]
        )
    
    total_signals = len(all_signals)
    validated_signals = [s for s in all_signals if s.get('outcome') in ['win', 'loss']]
    wins = [s for s in validated_signals if s.get('outcome') == 'win']
    losses = [s for s in validated_signals if s.get('outcome') == 'loss']
    
    win_rate = (len(wins) / len(validated_signals) * 100) if validated_signals else 0
    
    avg_profit = np.mean([s.get('profit_loss_percent', 0) for s in wins]) if wins else 0
    avg_loss = np.mean([abs(s.get('profit_loss_percent', 0)) for s in losses]) if losses else 0
    
    total_profit = sum(s.get('profit_loss_percent', 0) for s in wins)
    total_loss = sum(abs(s.get('profit_loss_percent', 0)) for s in losses)
    profit_factor = total_profit / total_loss if total_loss > 0 else total_profit if total_profit > 0 else 0
    
    # Total pips
    total_pips = sum(s.get('profit_loss_pips', 0) for s in validated_signals)
    
    # Average signal strength
    strengths = [s.get('signal_strength', {}).get('overall_score', 0) for s in all_signals if s.get('signal_strength')]
    avg_strength = np.mean(strengths) if strengths else 0
    
    # Signals by confidence
    confidence_counts = {}
    for s in all_signals:
        conf = s.get('signal_strength', {}).get('confidence', 'unknown')
        confidence_counts[conf] = confidence_counts.get(conf, 0) + 1
    
    # Signals by outcome
    outcome_counts = {"pending": 0, "win": 0, "loss": 0}
    for s in all_signals:
        outcome = s.get('outcome', 'pending')
        outcome_counts[outcome] = outcome_counts.get(outcome, 0) + 1
    
    # Signals by pair
    pair_stats = {}
    for s in all_signals:
        pair = s.get('symbol', 'Unknown')
        if pair not in pair_stats:
            pair_stats[pair] = {"total": 0, "wins": 0, "losses": 0, "pending": 0}
        pair_stats[pair]["total"] += 1
        outcome = s.get('outcome', 'pending')
        if outcome == 'win':
            pair_stats[pair]["wins"] += 1
        elif outcome == 'loss':
            pair_stats[pair]["losses"] += 1
        else:
            pair_stats[pair]["pending"] += 1
    
    # Recent performance
    recent = sorted(
        [s for s in validated_signals],
        key=lambda x: x.get('validated_at', ''),
        reverse=True
    )[:10]
    
    recent_performance = [
        {
            "symbol": s.get('symbol'),
            "signal_type": s.get('signal_type'),
            "outcome": s.get('outcome'),
            "profit_loss_percent": s.get('profit_loss_percent'),
            "profit_loss_pips": s.get('profit_loss_pips'),
            "signal_strength": s.get('signal_strength', {}).get('overall_score', 0)
        }
        for s in recent
    ]
    
    return AnalyticsResponse(
        total_signals=total_signals,
        validated_signals=len(validated_signals),
        win_rate=round(win_rate, 2),
        avg_profit_on_wins=round(avg_profit, 4),
        avg_loss_on_losses=round(avg_loss, 4),
        profit_factor=round(profit_factor, 2),
        avg_signal_strength=round(avg_strength, 2),
        total_pips=round(total_pips, 1),
        signals_by_confidence=confidence_counts,
        signals_by_outcome=outcome_counts,
        signals_by_pair=pair_stats,
        recent_performance=recent_performance
    )


@api_router.delete("/signals/{signal_id}")
async def delete_signal(signal_id: str):
    """Delete a signal"""
    result = await db.signals.delete_one({"id": signal_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Signal not found")
    return {"message": "Signal deleted successfully"}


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
