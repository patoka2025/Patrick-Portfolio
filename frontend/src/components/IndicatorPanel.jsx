import { useMemo } from "react";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

export const IndicatorPanel = ({ indicators, loading }) => {
  const rsiStatus = useMemo(() => {
    if (!indicators?.rsi) return { label: "Neutral", color: "text-muted-foreground", bg: "bg-muted" };
    if (indicators.rsi < 30) return { label: "Oversold", color: "text-[#00FF94]", bg: "bg-[#00FF94]" };
    if (indicators.rsi > 70) return { label: "Overbought", color: "text-[#FF0055]", bg: "bg-[#FF0055]" };
    if (indicators.rsi < 40) return { label: "Weak", color: "text-[#00FF94]/70", bg: "bg-[#00FF94]/70" };
    if (indicators.rsi > 60) return { label: "Strong", color: "text-[#FF0055]/70", bg: "bg-[#FF0055]/70" };
    return { label: "Neutral", color: "text-[#FFB800]", bg: "bg-[#FFB800]" };
  }, [indicators?.rsi]);

  const macdStatus = useMemo(() => {
    if (!indicators?.macd_histogram) return { label: "Neutral", icon: Minus, color: "text-muted-foreground" };
    if (indicators.macd_histogram > 0) return { label: "Bullish", icon: TrendingUp, color: "text-[#00FF94]" };
    return { label: "Bearish", icon: TrendingDown, color: "text-[#FF0055]" };
  }, [indicators?.macd_histogram]);

  const maStatus = useMemo(() => {
    if (!indicators?.sma_20 || !indicators?.sma_50) return { label: "Neutral", icon: Minus, color: "text-muted-foreground" };
    if (indicators.sma_20 > indicators.sma_50) return { label: "Golden Cross", icon: TrendingUp, color: "text-[#00FF94]" };
    return { label: "Death Cross", icon: TrendingDown, color: "text-[#FF0055]" };
  }, [indicators?.sma_20, indicators?.sma_50]);

  const bbStatus = useMemo(() => {
    if (!indicators?.upper_band || !indicators?.lower_band || !indicators?.current_price) {
      return { label: "Neutral", color: "text-muted-foreground" };
    }
    const price = indicators.current_price;
    const upper = indicators.upper_band;
    const lower = indicators.lower_band;
    
    if (price >= upper * 0.99) return { label: "Upper Band - Sell Signal", color: "text-[#FF0055]" };
    if (price <= lower * 1.01) return { label: "Lower Band - Buy Signal", color: "text-[#00FF94]" };
    return { label: "Within Bands", color: "text-[#FFB800]" };
  }, [indicators?.upper_band, indicators?.lower_band, indicators?.current_price]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 skeleton-shimmer" />
        ))}
      </div>
    );
  }

  const MacdIcon = macdStatus.icon;
  const MaIcon = maStatus.icon;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="indicator-panel">
      {/* RSI */}
      <div className="bg-secondary/30 p-4 rounded-sm border border-border/20">
        <div className="flex justify-between items-start mb-3">
          <div>
            <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">RSI (14)</h4>
            <p className={`text-2xl font-mono font-bold ${rsiStatus.color}`}>
              {indicators?.rsi?.toFixed(2) || "—"}
            </p>
          </div>
          <span className={`text-xs font-mono px-2 py-1 rounded-sm ${rsiStatus.color} bg-current/10`}>
            {rsiStatus.label}
          </span>
        </div>
        <div className="relative h-2 bg-secondary rounded-full overflow-hidden">
          <div 
            className={`absolute h-full ${rsiStatus.bg} transition-all duration-500`}
            style={{ width: `${indicators?.rsi || 0}%` }}
          />
          {/* Zone markers */}
          <div className="absolute left-[30%] top-0 bottom-0 w-px bg-[#00FF94]/30" />
          <div className="absolute left-[70%] top-0 bottom-0 w-px bg-[#FF0055]/30" />
        </div>
        <div className="flex justify-between mt-1 text-[10px] font-mono text-muted-foreground">
          <span>0</span>
          <span>30</span>
          <span>70</span>
          <span>100</span>
        </div>
      </div>

      {/* MACD */}
      <div className="bg-secondary/30 p-4 rounded-sm border border-border/20">
        <div className="flex justify-between items-start mb-3">
          <div>
            <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">MACD</h4>
            <p className={`text-2xl font-mono font-bold ${macdStatus.color}`}>
              {indicators?.macd?.toFixed(5) || "—"}
            </p>
          </div>
          <span className={`flex items-center gap-1 text-xs font-mono px-2 py-1 rounded-sm ${macdStatus.color} bg-current/10`}>
            <MacdIcon className="w-3 h-3" />
            {macdStatus.label}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
          <div>
            <span className="text-muted-foreground">Signal:</span>
            <span className="ml-2 text-foreground">{indicators?.macd_signal?.toFixed(5) || "—"}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Hist:</span>
            <span className={`ml-2 ${indicators?.macd_histogram > 0 ? 'text-[#00FF94]' : 'text-[#FF0055]'}`}>
              {indicators?.macd_histogram?.toFixed(5) || "—"}
            </span>
          </div>
        </div>
      </div>

      {/* Moving Averages */}
      <div className="bg-secondary/30 p-4 rounded-sm border border-border/20">
        <div className="flex justify-between items-start mb-3">
          <div>
            <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Moving Averages</h4>
          </div>
          <span className={`flex items-center gap-1 text-xs font-mono px-2 py-1 rounded-sm ${maStatus.color} bg-current/10`}>
            <MaIcon className="w-3 h-3" />
            {maStatus.label}
          </span>
        </div>
        <div className="space-y-2 text-sm font-mono">
          <div className="flex justify-between">
            <span className="text-muted-foreground">SMA 20:</span>
            <span className="text-foreground">{indicators?.sma_20?.toFixed(5) || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">SMA 50:</span>
            <span className="text-foreground">{indicators?.sma_50?.toFixed(5) || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">EMA 12:</span>
            <span className="text-foreground">{indicators?.ema_12?.toFixed(5) || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">EMA 26:</span>
            <span className="text-foreground">{indicators?.ema_26?.toFixed(5) || "—"}</span>
          </div>
        </div>
      </div>

      {/* Bollinger Bands */}
      <div className="bg-secondary/30 p-4 rounded-sm border border-border/20">
        <div className="flex justify-between items-start mb-3">
          <div>
            <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Bollinger Bands</h4>
          </div>
          <span className={`text-xs font-mono px-2 py-1 rounded-sm ${bbStatus.color} bg-current/10`}>
            {bbStatus.label}
          </span>
        </div>
        <div className="space-y-2 text-sm font-mono">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Upper:</span>
            <span className="text-[#FF0055]">{indicators?.upper_band?.toFixed(5) || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Middle:</span>
            <span className="text-foreground">{indicators?.middle_band?.toFixed(5) || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Lower:</span>
            <span className="text-[#00FF94]">{indicators?.lower_band?.toFixed(5) || "—"}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default IndicatorPanel;
