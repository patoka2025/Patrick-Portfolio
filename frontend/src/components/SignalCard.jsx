import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  AlertCircle,
  CheckCircle2,
  XCircle
} from "lucide-react";

export const SignalCard = ({ indicators, symbol, loading }) => {
  const signalInfo = useMemo(() => {
    const signal = indicators?.signal;
    if (!signal) return { 
      label: "ANALYZING", 
      color: "text-muted-foreground",
      bgClass: "bg-muted/20",
      icon: AlertCircle,
      description: "Calculating signals..."
    };
    
    if (signal === "STRONG_BUY") return {
      label: "STRONG BUY",
      color: "text-[#00FF94]",
      bgClass: "bg-[#00FF94]/10 border-[#00FF94]/30",
      icon: TrendingUp,
      description: "Multiple indicators suggest bullish momentum"
    };
    if (signal === "BUY") return {
      label: "BUY",
      color: "text-[#00FF94]",
      bgClass: "bg-[#00FF94]/5 border-[#00FF94]/20",
      icon: TrendingUp,
      description: "Indicators lean bullish"
    };
    if (signal === "STRONG_SELL") return {
      label: "STRONG SELL",
      color: "text-[#FF0055]",
      bgClass: "bg-[#FF0055]/10 border-[#FF0055]/30",
      icon: TrendingDown,
      description: "Multiple indicators suggest bearish momentum"
    };
    if (signal === "SELL") return {
      label: "SELL",
      color: "text-[#FF0055]",
      bgClass: "bg-[#FF0055]/5 border-[#FF0055]/20",
      icon: TrendingDown,
      description: "Indicators lean bearish"
    };
    
    return {
      label: "HOLD",
      color: "text-[#FFB800]",
      bgClass: "bg-[#FFB800]/5 border-[#FFB800]/20",
      icon: Minus,
      description: "No clear directional bias"
    };
  }, [indicators?.signal]);

  const signalBreakdown = useMemo(() => {
    const breakdown = [];
    
    // RSI Signal
    if (indicators?.rsi) {
      if (indicators.rsi < 30) {
        breakdown.push({ indicator: "RSI", signal: "BUY", reason: `Oversold (${indicators.rsi.toFixed(1)})` });
      } else if (indicators.rsi > 70) {
        breakdown.push({ indicator: "RSI", signal: "SELL", reason: `Overbought (${indicators.rsi.toFixed(1)})` });
      } else {
        breakdown.push({ indicator: "RSI", signal: "NEUTRAL", reason: `Neutral (${indicators.rsi.toFixed(1)})` });
      }
    }
    
    // MACD Signal
    if (indicators?.macd_histogram !== undefined && indicators?.macd_histogram !== null) {
      if (indicators.macd_histogram > 0) {
        breakdown.push({ indicator: "MACD", signal: "BUY", reason: "Positive histogram" });
      } else {
        breakdown.push({ indicator: "MACD", signal: "SELL", reason: "Negative histogram" });
      }
    }
    
    // Moving Average Signal
    if (indicators?.sma_20 && indicators?.sma_50) {
      if (indicators.sma_20 > indicators.sma_50) {
        breakdown.push({ indicator: "MA", signal: "BUY", reason: "SMA20 > SMA50" });
      } else {
        breakdown.push({ indicator: "MA", signal: "SELL", reason: "SMA20 < SMA50" });
      }
    }
    
    // Bollinger Bands Signal
    if (indicators?.upper_band && indicators?.lower_band && indicators?.current_price) {
      if (indicators.current_price <= indicators.lower_band) {
        breakdown.push({ indicator: "BB", signal: "BUY", reason: "At lower band" });
      } else if (indicators.current_price >= indicators.upper_band) {
        breakdown.push({ indicator: "BB", signal: "SELL", reason: "At upper band" });
      } else {
        breakdown.push({ indicator: "BB", signal: "NEUTRAL", reason: "Within bands" });
      }
    }
    
    return breakdown;
  }, [indicators]);

  if (loading) {
    return (
      <Card className="trading-card">
        <CardHeader className="pb-2">
          <Skeleton className="h-4 w-32 skeleton-shimmer" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-24 skeleton-shimmer" />
        </CardContent>
      </Card>
    );
  }

  const SignalIcon = signalInfo.icon;

  return (
    <Card className={`trading-card border ${signalInfo.bgClass}`} data-testid="signal-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <SignalIcon className={`w-4 h-4 ${signalInfo.color}`} />
          Trading Signal
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-center py-4">
          <div className={`text-4xl font-black tracking-tighter ${signalInfo.color} mb-2`}>
            {signalInfo.label}
          </div>
          <div className="text-sm text-muted-foreground mb-1">{symbol}</div>
          <div className="text-xs text-muted-foreground">{signalInfo.description}</div>
          
          {/* Signal Strength Bar */}
          <div className="mt-4 px-4">
            <div className="flex justify-between text-[10px] font-mono text-muted-foreground mb-1">
              <span>Strong Sell</span>
              <span>Neutral</span>
              <span>Strong Buy</span>
            </div>
            <div className="h-2 bg-secondary rounded-full relative overflow-hidden">
              <div 
                className="absolute top-0 bottom-0 left-1/2 w-1 bg-muted-foreground/50 -translate-x-1/2"
              />
              <div 
                className={`absolute top-0 bottom-0 h-full transition-all duration-500 ${
                  indicators?.signal_strength > 0 ? 'bg-[#00FF94]' : 'bg-[#FF0055]'
                }`}
                style={{
                  left: indicators?.signal_strength > 0 ? '50%' : 'auto',
                  right: indicators?.signal_strength <= 0 ? '50%' : 'auto',
                  width: `${Math.min(Math.abs(indicators?.signal_strength || 0) * 10, 50)}%`
                }}
              />
            </div>
            <div className="text-center mt-1">
              <span className="text-xs font-mono text-muted-foreground">
                Strength: {indicators?.signal_strength || 0}
              </span>
            </div>
          </div>
        </div>

        {/* Signal Breakdown */}
        <div className="mt-4 pt-4 border-t border-border/40">
          <h5 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-3">
            Indicator Breakdown
          </h5>
          <div className="space-y-2">
            {signalBreakdown.map((item, index) => (
              <div 
                key={index} 
                className="flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-2">
                  {item.signal === "BUY" && <CheckCircle2 className="w-3 h-3 text-[#00FF94]" />}
                  {item.signal === "SELL" && <XCircle className="w-3 h-3 text-[#FF0055]" />}
                  {item.signal === "NEUTRAL" && <Minus className="w-3 h-3 text-[#FFB800]" />}
                  <span className="font-mono text-foreground">{item.indicator}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{item.reason}</span>
                  <Badge 
                    variant="outline" 
                    className={`text-[10px] px-1.5 py-0 rounded-none font-mono ${
                      item.signal === "BUY" ? "text-[#00FF94] border-[#00FF94]/30" :
                      item.signal === "SELL" ? "text-[#FF0055] border-[#FF0055]/30" :
                      "text-[#FFB800] border-[#FFB800]/30"
                    }`}
                  >
                    {item.signal}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default SignalCard;
