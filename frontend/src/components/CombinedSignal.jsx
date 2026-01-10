import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { 
  TrendingUp, 
  TrendingDown, 
  Minus,
  AlertTriangle,
  Scale,
  BarChart3,
  Globe,
  Zap,
  Shield,
  Target,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Activity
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

  const getConfidenceColor = (score) => {
    if (score >= 80) return "text-[#00FF94]";
    if (score >= 60) return "text-[#00F0FF]";
    if (score >= 40) return "text-[#FFB800]";
    return "text-[#FF0055]";
  };

  const getConfidenceBg = (score) => {
    if (score >= 80) return "bg-[#00FF94]";
    if (score >= 60) return "bg-[#00F0FF]";
    if (score >= 40) return "bg-[#FFB800]";
    return "bg-[#FF0055]";
  };

  const getRecommendationStyle = (rec) => {
    switch (rec) {
      case "STRONG_ENTRY":
        return { bg: "bg-[#00FF94]/20", border: "border-[#00FF94]/50", text: "text-[#00FF94]", icon: CheckCircle2 };
      case "ENTRY":
        return { bg: "bg-[#00F0FF]/20", border: "border-[#00F0FF]/50", text: "text-[#00F0FF]", icon: Target };
      case "CAUTION":
        return { bg: "bg-[#FFB800]/20", border: "border-[#FFB800]/50", text: "text-[#FFB800]", icon: AlertCircle };
      case "NO_TRADE":
        return { bg: "bg-[#FF0055]/20", border: "border-[#FF0055]/50", text: "text-[#FF0055]", icon: XCircle };
      default:
        return { bg: "bg-muted/20", border: "border-muted/50", text: "text-muted-foreground", icon: Minus };
    }
  };

  const getRiskStyle = (risk) => {
    switch (risk) {
      case "low":
        return { color: "text-[#00FF94]", label: "LOW RISK" };
      case "moderate":
        return { color: "text-[#FFB800]", label: "MODERATE RISK" };
      case "high":
        return { color: "text-[#FF6B00]", label: "HIGH RISK" };
      case "very_high":
        return { color: "text-[#FF0055]", label: "VERY HIGH RISK" };
      default:
        return { color: "text-muted-foreground", label: "UNKNOWN" };
    }
  };

  const getFactorStatusIcon = (status) => {
    switch (status) {
      case "aligned":
      case "strong":
      case "high":
      case "clear":
        return <CheckCircle2 className="w-3 h-3 text-[#00FF94]" />;
      case "partial":
      case "moderate":
        return <AlertCircle className="w-3 h-3 text-[#FFB800]" />;
      case "conflict":
      case "weak":
      case "low":
      case "very_low":
      case "unclear":
      case "neutral":
        return <XCircle className="w-3 h-3 text-[#FF0055]" />;
      default:
        return <Minus className="w-3 h-3 text-muted-foreground" />;
    }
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
  const tradeConf = data?.trade_confidence || {};
  const recStyle = getRecommendationStyle(tradeConf.recommendation);
  const riskStyle = getRiskStyle(tradeConf.risk_level);
  const RecIcon = recStyle.icon;

  return (
    <Card className={`trading-card border ${getSignalBg(data?.combined_signal)}`} data-testid="combined-signal-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#00F0FF]" />
          Combined Analysis
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Trade Confidence Indicator - NEW */}
        <div className={`p-4 rounded-sm border ${recStyle.border} ${recStyle.bg}`} data-testid="trade-confidence">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#00F0FF]" />
              <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                Trade Confidence
              </span>
            </div>
            <Badge variant="outline" className={`${riskStyle.color} border-current font-mono text-[10px]`}>
              {riskStyle.label}
            </Badge>
          </div>
          
          {/* Confidence Score */}
          <div className="text-center mb-3">
            <div className={`text-5xl font-black ${getConfidenceColor(tradeConf.score)}`}>
              {tradeConf.score || 0}
              <span className="text-xl text-muted-foreground">%</span>
            </div>
            <div className={`text-lg font-bold font-mono ${recStyle.text} flex items-center justify-center gap-2 mt-1`}>
              <RecIcon className="w-5 h-5" />
              {tradeConf.recommendation?.replace("_", " ") || "ANALYZING"}
            </div>
          </div>
          
          {/* Confidence Progress Bar */}
          <div className="mb-3">
            <div className="flex justify-between text-[10px] font-mono text-muted-foreground mb-1">
              <span>No Trade</span>
              <span>Caution</span>
              <span>Entry</span>
              <span>Strong</span>
            </div>
            <div className="h-3 bg-secondary/50 rounded-full overflow-hidden relative">
              {/* Threshold markers */}
              <div className="absolute left-[40%] top-0 bottom-0 w-px bg-muted-foreground/30" />
              <div className="absolute left-[60%] top-0 bottom-0 w-px bg-muted-foreground/30" />
              <div className="absolute left-[80%] top-0 bottom-0 w-px bg-muted-foreground/30" />
              {/* Progress fill */}
              <div 
                className={`h-full transition-all duration-500 ${getConfidenceBg(tradeConf.score)}`}
                style={{ width: `${tradeConf.score || 0}%` }}
              />
            </div>
          </div>
          
          {/* Trade Advice */}
          <div className="text-xs text-center text-muted-foreground px-2">
            {tradeConf.advice}
          </div>
        </div>

        {/* Confidence Factors Breakdown */}
        <div className="space-y-2">
          <h4 className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            Confidence Factors
          </h4>
          {tradeConf.factors?.map((factor, index) => (
            <div 
              key={index}
              className="flex items-center justify-between p-2 bg-secondary/20 rounded-sm"
            >
              <div className="flex items-center gap-2">
                {getFactorStatusIcon(factor.status)}
                <span className="text-xs">{factor.factor}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground">{factor.detail}</span>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                  +{factor.score}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        {/* Main Combined Signal */}
        <div className="pt-3 border-t border-border/40">
          <div className="text-center py-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground mb-1">
              Combined Signal
            </div>
            <div className={`text-2xl font-black tracking-tight ${getSignalColor(data?.combined_signal)} flex items-center justify-center gap-2`}>
              <SignalIcon className="w-6 h-6" />
              {data?.combined_signal || "ANALYZING"}
            </div>
            <div className="text-xs text-muted-foreground mt-1 px-4">
              {data?.action}
            </div>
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

        {/* Legend */}
        <div className="text-[10px] text-center text-muted-foreground pt-2 border-t border-border/20">
          <div className="flex justify-center gap-4 flex-wrap">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#00FF94]" /> 80-100 Strong Entry
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#00F0FF]" /> 60-79 Entry
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#FFB800]" /> 40-59 Caution
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#FF0055]" /> 0-39 No Trade
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default CombinedSignal;
