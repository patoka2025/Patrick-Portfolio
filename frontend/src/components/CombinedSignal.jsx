import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  TrendingUp, 
  TrendingDown, 
  Minus,
  AlertTriangle,
  Scale,
  BarChart3,
  Globe,
  Zap
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const CombinedSignal = ({ selectedPair }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchCombinedSignal = useCallback(async () => {
    try {
      const response = await axios.get(
        `${API}/forex/combined-signal/${selectedPair.from}/${selectedPair.to}`
      );
      setData(response.data);
    } catch (error) {
      console.error("Error fetching combined signal:", error);
    }
    setLoading(false);
  }, [selectedPair]);

  useEffect(() => {
    setLoading(true);
    fetchCombinedSignal();
  }, [fetchCombinedSignal]);

  const getSignalColor = (signal) => {
    if (signal?.includes("BUY")) return "text-[#00FF94]";
    if (signal?.includes("SELL")) return "text-[#FF0055]";
    return "text-[#FFB800]";
  };

  const getSignalBg = (signal) => {
    if (signal?.includes("BUY")) return "bg-[#00FF94]/10 border-[#00FF94]/30";
    if (signal?.includes("SELL")) return "bg-[#FF0055]/10 border-[#FF0055]/30";
    return "bg-[#FFB800]/10 border-[#FFB800]/30";
  };

  const getSignalIcon = (signal) => {
    if (signal?.includes("BUY")) return TrendingUp;
    if (signal?.includes("SELL")) return TrendingDown;
    return Minus;
  };

  if (loading) {
    return (
      <Card className="trading-card">
        <CardHeader className="pb-2">
          <Skeleton className="h-4 w-32 skeleton-shimmer" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-40 skeleton-shimmer" />
        </CardContent>
      </Card>
    );
  }

  const SignalIcon = getSignalIcon(data?.combined_signal);

  return (
    <Card className={`trading-card border ${getSignalBg(data?.combined_signal)}`} data-testid="combined-signal-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#00F0FF]" />
          Combined Analysis
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Main Combined Signal */}
        <div className="text-center py-3">
          <div className={`text-3xl font-black tracking-tight ${getSignalColor(data?.combined_signal)} flex items-center justify-center gap-2`}>
            <SignalIcon className="w-8 h-8" />
            {data?.combined_signal || "ANALYZING"}
          </div>
          <div className="text-xs text-muted-foreground mt-2 px-4">
            {data?.action}
          </div>
        </div>

        {/* Conflict Warning */}
        {data?.conflict && (
          <div className="flex items-start gap-2 p-3 bg-[#FFB800]/10 border border-[#FFB800]/30 rounded-sm">
            <AlertTriangle className="w-4 h-4 text-[#FFB800] flex-shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-mono text-[#FFB800] uppercase mb-1">Signal Conflict</div>
              <p className="text-xs text-muted-foreground">{data?.conflict_note}</p>
            </div>
          </div>
        )}

        {/* Technical vs Fundamental Breakdown */}
        <div className="grid grid-cols-2 gap-3">
          {/* Technical */}
          <div className="p-3 bg-secondary/30 rounded-sm border border-border/20">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="w-3 h-3 text-[#FFB800]" />
              <span className="text-[10px] font-mono uppercase text-muted-foreground">Technical</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 ml-auto">
                {data?.technical?.weight}
              </Badge>
            </div>
            <div className={`text-lg font-bold font-mono ${getSignalColor(data?.technical?.signal)}`}>
              {data?.technical?.signal}
            </div>
            <div className="text-[10px] text-muted-foreground font-mono">
              Strength: {data?.technical?.strength}
            </div>
          </div>

          {/* Fundamental */}
          <div className="p-3 bg-secondary/30 rounded-sm border border-border/20">
            <div className="flex items-center gap-2 mb-2">
              <Globe className="w-3 h-3 text-[#00F0FF]" />
              <span className="text-[10px] font-mono uppercase text-muted-foreground">Fundamental</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 ml-auto">
                {data?.fundamental?.weight}
              </Badge>
            </div>
            <div className={`text-lg font-bold font-mono ${getSignalColor(data?.fundamental?.signal)}`}>
              {data?.fundamental?.signal}
            </div>
            <div className="text-[10px] text-muted-foreground font-mono">
              Confidence: {data?.fundamental?.confidence}%
            </div>
          </div>
        </div>

        {/* Combined Score Meter */}
        <div className="pt-2">
          <div className="flex justify-between text-[10px] font-mono text-muted-foreground mb-1">
            <span>Strong Sell</span>
            <span>Combined Score: {data?.combined_score}</span>
            <span>Strong Buy</span>
          </div>
          <div className="h-2 bg-secondary rounded-full relative overflow-hidden">
            {/* Center line */}
            <div className="absolute top-0 bottom-0 left-1/2 w-px bg-muted-foreground/50 -translate-x-1/2 z-10" />
            {/* Score indicator */}
            <div 
              className={`absolute top-0 bottom-0 transition-all duration-500 ${
                data?.combined_score >= 0 ? 'bg-[#00FF94]' : 'bg-[#FF0055]'
              }`}
              style={{
                left: data?.combined_score >= 0 ? '50%' : 'auto',
                right: data?.combined_score < 0 ? '50%' : 'auto',
                width: `${Math.min(Math.abs(data?.combined_score || 0) * 25, 50)}%`
              }}
            />
          </div>
        </div>

        {/* Legend */}
        <div className="text-[10px] text-center text-muted-foreground pt-2 border-t border-border/20">
          Technical (60%) + Fundamental (40%) = Combined Signal
        </div>
      </CardContent>
    </Card>
  );
};

export default CombinedSignal;
