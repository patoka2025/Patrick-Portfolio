from datetime import datetime, timezone, timedelta
from typing import List, Optional
import random

# ============ Multi-Timeframe Analysis ============

async def analyze_multi_timeframe(from_currency: str, to_currency: str, get_historical_func, calculate_indicators_func):
    """Analyze signals across multiple timeframes for confirmation"""
    timeframes = ["15min", "1h", "4h", "1day"]
    signals = {}
    
    for tf in timeframes:
        try:
            # Get historical data for this timeframe
            historical = await get_historical_func(from_currency, to_currency, interval=tf, outputsize="100")
            
            if historical.get("data"):
                prices = [d["close"] for d in historical["data"]]
                
                # Calculate basic indicators
                rsi = calculate_rsi_simple(prices)
                macd_hist = calculate_macd_simple(prices)
                sma_20 = sum(prices[-20:]) / 20 if len(prices) >= 20 else None
                sma_50 = sum(prices[-50:]) / 50 if len(prices) >= 50 else None
                
                # Determine signal for this timeframe
                score = 0
                if rsi and rsi < 30:
                    score += 2
                elif rsi and rsi > 70:
                    score -= 2
                elif rsi and rsi < 40:
                    score += 1
                elif rsi and rsi > 60:
                    score -= 1
                
                if macd_hist and macd_hist > 0:
                    score += 1
                elif macd_hist and macd_hist < 0:
                    score -= 1
                
                if sma_20 and sma_50:
                    if sma_20 > sma_50:
                        score += 1
                    else:
                        score -= 1
                
                if score >= 2:
                    signals[tf] = {"signal": "BUY", "score": score}
                elif score <= -2:
                    signals[tf] = {"signal": "SELL", "score": score}
                else:
                    signals[tf] = {"signal": "HOLD", "score": score}
        except Exception as e:
            signals[tf] = {"signal": "UNKNOWN", "score": 0, "error": str(e)}
    
    # Calculate alignment
    buy_count = sum(1 for s in signals.values() if s.get("signal") == "BUY")
    sell_count = sum(1 for s in signals.values() if s.get("signal") == "SELL")
    total = len(signals)
    
    alignment_score = max(buy_count, sell_count) / total * 100 if total > 0 else 0
    
    if buy_count >= 3:
        mtf_signal = "STRONG_BUY"
        mtf_confidence = alignment_score
    elif buy_count >= 2:
        mtf_signal = "BUY"
        mtf_confidence = alignment_score * 0.8
    elif sell_count >= 3:
        mtf_signal = "STRONG_SELL"
        mtf_confidence = alignment_score
    elif sell_count >= 2:
        mtf_signal = "SELL"
        mtf_confidence = alignment_score * 0.8
    else:
        mtf_signal = "HOLD"
        mtf_confidence = 50
    
    return {
        "timeframes": signals,
        "mtf_signal": mtf_signal,
        "mtf_confidence": round(mtf_confidence, 1),
        "alignment": f"{max(buy_count, sell_count)}/{total} timeframes agree",
        "buy_count": buy_count,
        "sell_count": sell_count
    }


def calculate_rsi_simple(prices: List[float], period: int = 14) -> Optional[float]:
    """Simple RSI calculation"""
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
    return round(100 - (100 / (1 + rs)), 2)


def calculate_macd_simple(prices: List[float]) -> Optional[float]:
    """Simple MACD histogram calculation"""
    if len(prices) < 26:
        return None
    
    # EMA calculation
    def ema(data, period):
        multiplier = 2 / (period + 1)
        ema_val = data[0]
        for price in data[1:]:
            ema_val = (price - ema_val) * multiplier + ema_val
        return ema_val
    
    ema_12 = ema(prices, 12)
    ema_26 = ema(prices, 26)
    macd_line = ema_12 - ema_26
    
    return round(macd_line, 5)


# ============ Backtesting Engine ============

def backtest_signals(historical_data: List[dict], lookback_periods: int = 50) -> dict:
    """Backtest trading signals against historical data"""
    if len(historical_data) < lookback_periods + 20:
        return {"error": "Insufficient data for backtesting"}
    
    results = {
        "total_signals": 0,
        "winning_trades": 0,
        "losing_trades": 0,
        "win_rate": 0,
        "avg_win_pips": 0,
        "avg_loss_pips": 0,
        "profit_factor": 0,
        "max_drawdown": 0,
        "trades": []
    }
    
    prices = [d["close"] for d in historical_data]
    wins = []
    losses = []
    equity_curve = [0]
    
    for i in range(lookback_periods, len(prices) - 5):
        # Get signal at this point using data up to index i
        subset_prices = prices[:i+1]
        
        rsi = calculate_rsi_simple(subset_prices)
        macd = calculate_macd_simple(subset_prices)
        sma_20 = sum(subset_prices[-20:]) / 20 if len(subset_prices) >= 20 else None
        sma_50 = sum(subset_prices[-50:]) / 50 if len(subset_prices) >= 50 else None
        
        # Generate signal
        score = 0
        if rsi and rsi < 30:
            score += 2
        elif rsi and rsi > 70:
            score -= 2
        if macd and macd > 0:
            score += 1
        elif macd and macd < 0:
            score -= 1
        if sma_20 and sma_50 and sma_20 > sma_50:
            score += 1
        elif sma_20 and sma_50:
            score -= 1
        
        # Only trade on strong signals
        if abs(score) >= 2:
            entry_price = prices[i]
            exit_price = prices[min(i + 5, len(prices) - 1)]  # Exit after 5 periods
            
            if score >= 2:  # BUY signal
                pips = (exit_price - entry_price) * 10000
                signal_type = "BUY"
            else:  # SELL signal
                pips = (entry_price - exit_price) * 10000
                signal_type = "SELL"
            
            results["total_signals"] += 1
            
            if pips > 0:
                results["winning_trades"] += 1
                wins.append(pips)
            else:
                results["losing_trades"] += 1
                losses.append(abs(pips))
            
            equity_curve.append(equity_curve[-1] + pips)
            
            results["trades"].append({
                "date": historical_data[i].get("date", ""),
                "signal": signal_type,
                "entry": round(entry_price, 5),
                "exit": round(exit_price, 5),
                "pips": round(pips, 1),
                "result": "WIN" if pips > 0 else "LOSS"
            })
    
    # Calculate statistics
    if results["total_signals"] > 0:
        results["win_rate"] = round(results["winning_trades"] / results["total_signals"] * 100, 1)
    
    if wins:
        results["avg_win_pips"] = round(sum(wins) / len(wins), 1)
    
    if losses:
        results["avg_loss_pips"] = round(sum(losses) / len(losses), 1)
    
    if results["avg_loss_pips"] > 0:
        results["profit_factor"] = round(
            (results["avg_win_pips"] * results["winning_trades"]) / 
            (results["avg_loss_pips"] * results["losing_trades"]) if results["losing_trades"] > 0 else 999,
            2
        )
    
    # Max drawdown
    peak = 0
    max_dd = 0
    for eq in equity_curve:
        if eq > peak:
            peak = eq
        dd = peak - eq
        if dd > max_dd:
            max_dd = dd
    results["max_drawdown"] = round(max_dd, 1)
    
    # Only return last 20 trades for display
    results["trades"] = results["trades"][-20:]
    
    return results


# ============ Signal Strength Filter ============

def calculate_signal_strength(indicators: dict) -> dict:
    """Calculate comprehensive signal strength with confidence levels"""
    strength_factors = []
    total_score = 0
    max_score = 0
    
    # RSI strength (0-25 points)
    rsi = indicators.get("rsi")
    if rsi is not None:
        max_score += 25
        if rsi < 25:
            strength_factors.append({"factor": "RSI Extreme Oversold", "points": 25, "direction": "BUY"})
            total_score += 25
        elif rsi < 30:
            strength_factors.append({"factor": "RSI Oversold", "points": 20, "direction": "BUY"})
            total_score += 20
        elif rsi < 40:
            strength_factors.append({"factor": "RSI Weak", "points": 10, "direction": "BUY"})
            total_score += 10
        elif rsi > 75:
            strength_factors.append({"factor": "RSI Extreme Overbought", "points": -25, "direction": "SELL"})
            total_score -= 25
        elif rsi > 70:
            strength_factors.append({"factor": "RSI Overbought", "points": -20, "direction": "SELL"})
            total_score -= 20
        elif rsi > 60:
            strength_factors.append({"factor": "RSI Strong", "points": -10, "direction": "SELL"})
            total_score -= 10
    
    # MACD strength (0-20 points)
    macd_hist = indicators.get("macd_histogram")
    if macd_hist is not None:
        max_score += 20
        if macd_hist > 0.001:
            strength_factors.append({"factor": "MACD Strong Bullish", "points": 20, "direction": "BUY"})
            total_score += 20
        elif macd_hist > 0:
            strength_factors.append({"factor": "MACD Bullish", "points": 10, "direction": "BUY"})
            total_score += 10
        elif macd_hist < -0.001:
            strength_factors.append({"factor": "MACD Strong Bearish", "points": -20, "direction": "SELL"})
            total_score -= 20
        elif macd_hist < 0:
            strength_factors.append({"factor": "MACD Bearish", "points": -10, "direction": "SELL"})
            total_score -= 10
    
    # Moving Average strength (0-20 points)
    sma_20 = indicators.get("sma_20")
    sma_50 = indicators.get("sma_50")
    current_price = indicators.get("current_price")
    if sma_20 and sma_50 and current_price:
        max_score += 20
        if sma_20 > sma_50 and current_price > sma_20:
            strength_factors.append({"factor": "Price above MAs + Golden Cross", "points": 20, "direction": "BUY"})
            total_score += 20
        elif sma_20 > sma_50:
            strength_factors.append({"factor": "Golden Cross", "points": 10, "direction": "BUY"})
            total_score += 10
        elif sma_20 < sma_50 and current_price < sma_20:
            strength_factors.append({"factor": "Price below MAs + Death Cross", "points": -20, "direction": "SELL"})
            total_score -= 20
        elif sma_20 < sma_50:
            strength_factors.append({"factor": "Death Cross", "points": -10, "direction": "SELL"})
            total_score -= 10
    
    # Bollinger Band strength (0-15 points)
    upper_band = indicators.get("upper_band")
    lower_band = indicators.get("lower_band")
    if upper_band and lower_band and current_price:
        max_score += 15
        if current_price <= lower_band:
            strength_factors.append({"factor": "Price at Lower BB", "points": 15, "direction": "BUY"})
            total_score += 15
        elif current_price >= upper_band:
            strength_factors.append({"factor": "Price at Upper BB", "points": -15, "direction": "SELL"})
            total_score -= 15
    
    # Calculate confidence
    if max_score > 0:
        confidence = min(abs(total_score) / max_score * 100, 100)
    else:
        confidence = 0
    
    # Determine signal with strength
    if total_score >= 40:
        signal = "STRONG_BUY"
        quality = "HIGH"
    elif total_score >= 20:
        signal = "BUY"
        quality = "MEDIUM"
    elif total_score <= -40:
        signal = "STRONG_SELL"
        quality = "HIGH"
    elif total_score <= -20:
        signal = "SELL"
        quality = "MEDIUM"
    else:
        signal = "HOLD"
        quality = "LOW"
    
    return {
        "signal": signal,
        "quality": quality,
        "confidence": round(confidence, 1),
        "score": total_score,
        "max_possible_score": max_score,
        "factors": strength_factors,
        "recommendation": get_recommendation(signal, confidence, quality)
    }


def get_recommendation(signal: str, confidence: float, quality: str) -> str:
    """Generate actionable recommendation based on signal analysis"""
    if quality == "HIGH" and confidence >= 70:
        if "BUY" in signal:
            return "Strong buying opportunity. Consider entering with standard position size."
        else:
            return "Strong selling opportunity. Consider entering short with standard position size."
    elif quality == "MEDIUM" and confidence >= 50:
        if "BUY" in signal:
            return "Moderate buy signal. Consider smaller position or wait for confirmation."
        else:
            return "Moderate sell signal. Consider smaller position or wait for confirmation."
    else:
        return "Weak or conflicting signals. Best to wait for clearer setup."


# ============ News Sentiment Analysis ============

# Simulated news sentiment (in production, integrate real news API)
def get_market_sentiment(symbol: str) -> dict:
    """Get market sentiment from news and social sources"""
    # In production, this would call a news API like:
    # - NewsAPI.org
    # - Alpha Vantage News Sentiment
    # - Twitter/X API
    # - Reddit API
    
    # For now, return simulated sentiment based on symbol
    sentiments = {
        "EUR/USD": {
            "overall": "NEUTRAL",
            "score": 0.1,
            "news_count": 15,
            "positive": 6,
            "negative": 5,
            "neutral": 4,
            "top_headlines": [
                {"title": "ECB holds rates steady amid inflation concerns", "sentiment": "neutral", "source": "Reuters"},
                {"title": "US jobs data beats expectations", "sentiment": "bearish", "source": "Bloomberg"},
                {"title": "Euro zone PMI shows manufacturing recovery", "sentiment": "bullish", "source": "FT"}
            ]
        },
        "GBP/USD": {
            "overall": "SLIGHTLY_BEARISH",
            "score": -0.2,
            "news_count": 12,
            "positive": 4,
            "negative": 6,
            "neutral": 2,
            "top_headlines": [
                {"title": "BoE signals cautious approach to rate cuts", "sentiment": "neutral", "source": "Reuters"},
                {"title": "UK inflation remains above target", "sentiment": "bearish", "source": "BBC"},
                {"title": "Sterling weakens on growth concerns", "sentiment": "bearish", "source": "FT"}
            ]
        },
        "USD/JPY": {
            "overall": "BULLISH",
            "score": 0.4,
            "news_count": 10,
            "positive": 6,
            "negative": 2,
            "neutral": 2,
            "top_headlines": [
                {"title": "BoJ maintains ultra-loose policy", "sentiment": "bullish", "source": "Nikkei"},
                {"title": "Yen weakens to multi-year low", "sentiment": "bullish", "source": "Reuters"},
                {"title": "Japan trade deficit widens", "sentiment": "bullish", "source": "Bloomberg"}
            ]
        },
        "XAU/USD": {
            "overall": "BULLISH",
            "score": 0.5,
            "news_count": 18,
            "positive": 10,
            "negative": 3,
            "neutral": 5,
            "top_headlines": [
                {"title": "Gold rallies on safe-haven demand", "sentiment": "bullish", "source": "Kitco"},
                {"title": "Central banks continue gold buying spree", "sentiment": "bullish", "source": "WGC"},
                {"title": "Geopolitical tensions support precious metals", "sentiment": "bullish", "source": "Reuters"}
            ]
        }
    }
    
    return sentiments.get(symbol, {
        "overall": "NEUTRAL",
        "score": 0,
        "news_count": 0,
        "positive": 0,
        "negative": 0,
        "neutral": 0,
        "top_headlines": []
    })
