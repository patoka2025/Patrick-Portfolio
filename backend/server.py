from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from scipy import stats

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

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


# ============= Models =============

class PriceData(BaseModel):
    """Historical price data for technical analysis"""
    open: float
    high: float
    low: float
    close: float
    volume: float
    timestamp: Optional[datetime] = None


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


class Signal(BaseModel):
    """Trading signal with full analysis"""
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    symbol: str = Field(description="Trading symbol (e.g., BTC/USD)")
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
    price_history: List[PriceData] = Field(min_length=50, description="At least 50 price data points")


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
    signals_by_confidence: Dict[str, int]
    signals_by_outcome: Dict[str, int]
    recent_performance: List[Dict[str, Any]]


# ============= Technical Analysis Functions =============

def calculate_rsi(prices: List[float], period: int = 14) -> float:
    """Calculate RSI (Relative Strength Index)"""
    if len(prices) < period + 1:
        return 50.0
    
    deltas = np.diff(prices)
    gains = np.where(deltas > 0, deltas, 0)
    losses = np.where(deltas < 0, -deltas, 0)
    
    avg_gain = np.mean(gains[-period:])
    avg_loss = np.mean(losses[-period:])
    
    if avg_loss == 0:
        return 100.0
    
    rs = avg_gain / avg_loss
    rsi = 100 - (100 / (1 + rs))
    return round(rsi, 2)


def calculate_ema(prices: List[float], period: int) -> float:
    """Calculate Exponential Moving Average"""
    if len(prices) < period:
        return prices[-1] if prices else 0
    
    multiplier = 2 / (period + 1)
    ema = prices[0]
    
    for price in prices[1:]:
        ema = (price - ema) * multiplier + ema
    
    return round(ema, 4)


def calculate_sma(prices: List[float], period: int) -> float:
    """Calculate Simple Moving Average"""
    if len(prices) < period:
        return np.mean(prices) if prices else 0
    return round(np.mean(prices[-period:]), 4)


def calculate_macd(prices: List[float]) -> tuple:
    """Calculate MACD, Signal Line, and Histogram"""
    ema_12 = calculate_ema(prices, 12)
    ema_26 = calculate_ema(prices, 26)
    macd = ema_12 - ema_26
    
    # Calculate signal line (9-period EMA of MACD)
    # For simplicity, we'll use the current MACD as approximation
    macd_values = []
    for i in range(26, len(prices)):
        e12 = calculate_ema(prices[:i+1], 12)
        e26 = calculate_ema(prices[:i+1], 26)
        macd_values.append(e12 - e26)
    
    signal_line = calculate_ema(macd_values, 9) if len(macd_values) >= 9 else macd
    histogram = macd - signal_line
    
    return round(macd, 4), round(signal_line, 4), round(histogram, 4)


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
    
    # Calculate smoothed price using SMA
    smoothed = calculate_sma(prices, 20)
    current_price = prices[-1]
    
    # Calculate volatility (standard deviation)
    volatility = np.std(prices[-20:]) / np.mean(prices[-20:]) * 100
    
    # Calculate noise level based on price deviations from SMA
    deviations = [abs(p - smoothed) for p in prices[-20:]]
    avg_deviation = np.mean(deviations)
    noise_level = min(100, (avg_deviation / current_price) * 1000)
    
    # Signal to noise ratio
    price_change = abs(prices[-1] - prices[0]) if len(prices) > 1 else 0
    noise = np.std(np.diff(prices)) if len(prices) > 1 else 1
    snr = price_change / noise if noise > 0 else 1
    
    price_deviation = ((current_price - smoothed) / smoothed) * 100 if smoothed > 0 else 0
    
    return {
        "noise_level": round(noise_level, 2),
        "signal_to_noise": round(snr, 2),
        "volatility": round(volatility, 2),
        "smoothed_price": round(smoothed, 4),
        "price_deviation": round(price_deviation, 2)
    }


def calculate_volume_ratio(volumes: List[float], period: int = 20) -> float:
    """Calculate current volume vs average volume ratio"""
    if len(volumes) < period:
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
    rsi = calculate_rsi(closes)
    macd, macd_signal, macd_histogram = calculate_macd(closes)
    volume_ratio = calculate_volume_ratio(volumes)
    sma_20 = calculate_sma(closes, 20)
    sma_50 = calculate_sma(closes, 50)
    ema_12 = calculate_ema(closes, 12)
    ema_26 = calculate_ema(closes, 26)
    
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
        trend=trend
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
            rsi_score = 25  # Oversold - good for buy
        elif tech.rsi < 50:
            rsi_score = 20
        elif tech.rsi < 70:
            rsi_score = 10
        else:
            rsi_score = 0  # Overbought - bad for buy
    else:
        if tech.rsi > 70:
            rsi_score = 25  # Overbought - good for sell
        elif tech.rsi > 50:
            rsi_score = 20
        elif tech.rsi > 30:
            rsi_score = 10
        else:
            rsi_score = 0  # Oversold - bad for sell
    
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
        volume_score = 20  # High volume confirms moves
    elif tech.volume_signal == "normal":
        volume_score = 15
    else:
        volume_score = 5  # Low volume is weak
    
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
    
    # Calculate overall score
    overall_score = rsi_score + macd_score + volume_score + trend_score + noise_score
    
    # Determine confidence level
    if overall_score >= 80:
        confidence = "very_high"
    elif overall_score >= 60:
        confidence = "high"
    elif overall_score >= 40:
        confidence = "medium"
    else:
        confidence = "low"
    
    # Determine recommendation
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
    
    # Calculate validation score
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


# ============= API Routes =============

@api_router.get("/")
async def root():
    return {"message": "Trading Signal Quality API"}


@api_router.post("/signals", response_model=Signal)
async def create_signal(input: SignalCreate):
    """Create and analyze a new trading signal"""
    
    # Perform comprehensive analysis
    analysis = analyze_signal(
        input.signal_type,
        input.entry_price,
        input.price_history
    )
    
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
async def get_signals(limit: int = 50, outcome: Optional[str] = None):
    """Get all signals with optional filtering"""
    
    query = {}
    if outcome:
        query["outcome"] = outcome
    
    signals = await db.signals.find(query, {"_id": 0}).sort("created_at", -1).to_list(limit)
    
    for signal in signals:
        if isinstance(signal.get('created_at'), str):
            signal['created_at'] = datetime.fromisoformat(signal['created_at'])
        if signal.get('validated_at') and isinstance(signal['validated_at'], str):
            signal['validated_at'] = datetime.fromisoformat(signal['validated_at'])
    
    return signals


@api_router.get("/signals/{signal_id}", response_model=Signal)
async def get_signal(signal_id: str):
    """Get a specific signal by ID"""
    
    signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    
    if not signal:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    if isinstance(signal.get('created_at'), str):
        signal['created_at'] = datetime.fromisoformat(signal['created_at'])
    if signal.get('validated_at') and isinstance(signal['validated_at'], str):
        signal['validated_at'] = datetime.fromisoformat(signal['validated_at'])
    
    return signal


@api_router.post("/signals/{signal_id}/validate", response_model=Signal)
async def validate_signal_outcome(signal_id: str, outcome: SignalOutcome):
    """Mark a signal's outcome for accuracy tracking"""
    
    signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    
    if not signal:
        raise HTTPException(status_code=404, detail="Signal not found")
    
    # Calculate profit/loss percentage
    entry_price = signal['entry_price']
    exit_price = outcome.actual_exit_price
    
    if signal['signal_type'] == 'buy':
        profit_loss = ((exit_price - entry_price) / entry_price) * 100
    else:
        profit_loss = ((entry_price - exit_price) / entry_price) * 100
    
    # Update signal
    update_data = {
        "outcome": outcome.outcome,
        "actual_exit_price": outcome.actual_exit_price,
        "profit_loss_percent": round(profit_loss, 2),
        "validated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.signals.update_one(
        {"id": signal_id},
        {"$set": update_data}
    )
    
    # Return updated signal
    updated_signal = await db.signals.find_one({"id": signal_id}, {"_id": 0})
    if isinstance(updated_signal.get('created_at'), str):
        updated_signal['created_at'] = datetime.fromisoformat(updated_signal['created_at'])
    if updated_signal.get('validated_at') and isinstance(updated_signal['validated_at'], str):
        updated_signal['validated_at'] = datetime.fromisoformat(updated_signal['validated_at'])
    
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
            signals_by_confidence={},
            signals_by_outcome={"pending": 0, "win": 0, "loss": 0},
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
    
    # Recent performance (last 10 validated)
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
            "signal_strength": s.get('signal_strength', {}).get('overall_score', 0)
        }
        for s in recent
    ]
    
    return AnalyticsResponse(
        total_signals=total_signals,
        validated_signals=len(validated_signals),
        win_rate=round(win_rate, 2),
        avg_profit_on_wins=round(avg_profit, 2),
        avg_loss_on_losses=round(avg_loss, 2),
        profit_factor=round(profit_factor, 2),
        avg_signal_strength=round(avg_strength, 2),
        signals_by_confidence=confidence_counts,
        signals_by_outcome=outcome_counts,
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
