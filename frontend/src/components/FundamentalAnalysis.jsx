import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { 
  TrendingUp, 
  TrendingDown, 
  Minus,
  BarChart3,
  Calendar,
  Globe,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  DollarSign,
  Activity,
  Briefcase,
  ShoppingCart,
  Factory
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const INDICATOR_ICONS = {
  interest_rate: DollarSign,
  gdp_growth: BarChart3,
  inflation: TrendingUp,
  unemployment: Briefcase,
  trade_balance: Globe,
  consumer_confidence: ShoppingCart,
  pmi_manufacturing: Factory,
  pmi_services: Activity,
};

export const FundamentalAnalysis = ({ selectedPair }) => {
  const [analysis, setAnalysis] = useState(null);
  const [baseIndicators, setBaseIndicators] = useState([]);
  const [quoteIndicators, setQuoteIndicators] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [analysisRes, baseRes, quoteRes, calendarRes] = await Promise.all([
        axios.get(`${API}/fundamental/analysis/${selectedPair.from}/${selectedPair.to}`),
        axios.get(`${API}/fundamental/indicators/${selectedPair.from}`),
        axios.get(`${API}/fundamental/indicators/${selectedPair.to}`),
        axios.get(`${API}/fundamental/calendar`)
      ]);
      
      setAnalysis(analysisRes.data);
      setBaseIndicators(baseRes.data);
      setQuoteIndicators(quoteRes.data);
      setCalendar(calendarRes.data);
    } catch (error) {
      console.error("Error fetching fundamental data:", error);
      toast.error("Failed to fetch fundamental analysis");
    }
    setLoading(false);
  }, [selectedPair]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const getBiasColor = (bias) => {
    if (bias?.includes("BUY")) return "text-[#00FF94]";
    if (bias?.includes("SELL")) return "text-[#FF0055]";
    return "text-[#FFB800]";
  };

  const getBiasBgClass = (bias) => {
    if (bias?.includes("BUY")) return "bg-[#00FF94]/10 border-[#00FF94]/30";
    if (bias?.includes("SELL")) return "bg-[#FF0055]/10 border-[#FF0055]/30";
    return "bg-[#FFB800]/10 border-[#FFB800]/30";
  };

  const getImpactColor = (impact) => {
    switch (impact) {
      case "high": return "text-[#FF0055] bg-[#FF0055]/10";
      case "medium": return "text-[#FFB800] bg-[#FFB800]/10";
      default: return "text-muted-foreground bg-muted/10";
    }
  };

  if (loading) {
    return (
      <Card className="trading-card">
        <CardHeader className="pb-2">
          <Skeleton className="h-4 w-48 skeleton-shimmer" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-96 skeleton-shimmer" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="trading-card" data-testid="fundamental-card">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#00F0FF]" />
            Fundamental Analysis
          </CardTitle>
          <Button
            variant="ghost"
            size="icon"
            onClick={fetchData}
            className="h-6 w-6"
            data-testid="refresh-fundamental-btn"
          >
            <RefreshCw className="w-3 h-3" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 mb-4">
            <TabsTrigger value="overview" className="font-mono text-xs">OVERVIEW</TabsTrigger>
            <TabsTrigger value="indicators" className="font-mono text-xs">INDICATORS</TabsTrigger>
            <TabsTrigger value="calendar" className="font-mono text-xs">CALENDAR</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            {/* Fundamental Bias */}
            <div className={`p-4 rounded-sm border ${getBiasBgClass(analysis?.fundamental_bias)}`}>
              <div className="text-center">
                <div className="text-xs text-muted-foreground font-mono uppercase mb-1">
                  Fundamental Bias
                </div>
                <div className={`text-3xl font-black tracking-tight ${getBiasColor(analysis?.fundamental_bias)}`}>
                  {analysis?.fundamental_bias || "ANALYZING"}
                </div>
                <div className="text-xs text-muted-foreground font-mono mt-1">
                  Confidence: {analysis?.confidence}%
                </div>
              </div>
            </div>

            {/* Currency Strength Comparison */}
            <div className="grid grid-cols-2 gap-3">
              <CurrencyStrengthCard 
                currency={selectedPair.from}
                strength={analysis?.base_strength}
                trend={analysis?.base_trend}
              />
              <CurrencyStrengthCard 
                currency={selectedPair.to}
                strength={analysis?.quote_strength}
                trend={analysis?.quote_trend}
              />
            </div>

            {/* Strength Differential */}
            <div className="p-3 bg-secondary/30 rounded-sm">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-mono text-muted-foreground uppercase">
                  Strength Differential
                </span>
                <span className={`font-mono font-bold ${
                  analysis?.strength_differential > 0 ? 'text-[#00FF94]' : 
                  analysis?.strength_differential < 0 ? 'text-[#FF0055]' : 'text-muted-foreground'
                }`}>
                  {analysis?.strength_differential > 0 ? '+' : ''}{analysis?.strength_differential}
                </span>
              </div>
              <div className="h-2 bg-secondary rounded-full relative overflow-hidden">
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-muted-foreground/30" />
                <div 
                  className={`absolute top-0 bottom-0 h-full transition-all duration-500 ${
                    analysis?.strength_differential > 0 ? 'bg-[#00FF94]' : 'bg-[#FF0055]'
                  }`}
                  style={{
                    left: analysis?.strength_differential > 0 ? '50%' : 'auto',
                    right: analysis?.strength_differential <= 0 ? '50%' : 'auto',
                    width: `${Math.min(Math.abs(analysis?.strength_differential || 0), 50)}%`
                  }}
                />
              </div>
              <div className="flex justify-between mt-1 text-[10px] font-mono text-muted-foreground">
                <span>{selectedPair.to} Stronger</span>
                <span>{selectedPair.from} Stronger</span>
              </div>
            </div>

            {/* Key Factors */}
            <div data-testid="key-factors-section">
              <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                Key Factors
              </h4>
              <div className="space-y-2">
                {analysis?.factors && analysis.factors.length > 0 ? (
                  analysis.factors.slice(0, 6).map((factor, index) => (
                    <div 
                      key={index}
                      className="flex items-center justify-between p-2 bg-secondary/20 rounded-sm"
                      data-testid={`factor-item-${index}`}
                    >
                      <div className="flex items-center gap-2">
                        <Badge 
                          variant="outline" 
                          className="text-[10px] px-1.5 py-0 rounded-none font-mono"
                        >
                          {factor.currency}
                        </Badge>
                        <span className="text-sm">{factor.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{factor.detail}</span>
                        {factor.impact === "positive" ? (
                          <ArrowUpRight className="w-3 h-3 text-[#00FF94]" />
                        ) : factor.impact === "negative" ? (
                          <ArrowDownRight className="w-3 h-3 text-[#FF0055]" />
                        ) : (
                          <Minus className="w-3 h-3 text-muted-foreground" />
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-muted-foreground text-center py-2">
                    Loading factors...
                  </div>
                )}
                        <Minus className="w-3 h-3 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* Indicators Tab */}
          <TabsContent value="indicators" className="space-y-4">
            <div className="grid grid-cols-1 gap-4">
              <IndicatorSection 
                title={selectedPair.from}
                indicators={baseIndicators}
              />
              <IndicatorSection 
                title={selectedPair.to}
                indicators={quoteIndicators}
              />
            </div>
          </TabsContent>

          {/* Calendar Tab */}
          <TabsContent value="calendar">
            <ScrollArea className="h-[400px]">
              <div className="space-y-2">
                {calendar.filter(e => 
                  e.currency === selectedPair.from || e.currency === selectedPair.to
                ).slice(0, 15).map((event) => (
                  <div 
                    key={event.id}
                    className="p-3 bg-secondary/20 rounded-sm border border-border/20"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge 
                            variant="outline" 
                            className={`text-[10px] px-1.5 py-0 rounded-none font-mono ${getImpactColor(event.impact)}`}
                          >
                            {event.impact.toUpperCase()}
                          </Badge>
                          <Badge 
                            variant="outline" 
                            className="text-[10px] px-1.5 py-0 rounded-none font-mono"
                          >
                            {event.currency}
                          </Badge>
                        </div>
                        <div className="font-medium text-sm">{event.title}</div>
                        <div className="text-xs text-muted-foreground font-mono mt-1">
                          {event.date} • {event.time} UTC
                        </div>
                      </div>
                      <Calendar className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                ))}
                {calendar.filter(e => 
                  e.currency === selectedPair.from || e.currency === selectedPair.to
                ).length === 0 && (
                  <div className="text-center py-8 text-muted-foreground">
                    <Calendar className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-mono">No upcoming events for this pair</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
};

const CurrencyStrengthCard = ({ currency, strength, trend }) => {
  const getTrendIcon = () => {
    if (trend === "bullish") return <TrendingUp className="w-4 h-4 text-[#00FF94]" />;
    if (trend === "bearish") return <TrendingDown className="w-4 h-4 text-[#FF0055]" />;
    return <Minus className="w-4 h-4 text-[#FFB800]" />;
  };

  const getStrengthColor = () => {
    if (strength >= 60) return "text-[#00FF94]";
    if (strength <= 40) return "text-[#FF0055]";
    return "text-[#FFB800]";
  };

  return (
    <div className="p-3 bg-secondary/30 rounded-sm border border-border/20">
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono font-bold text-lg">{currency}</span>
        {getTrendIcon()}
      </div>
      <div className={`text-2xl font-mono font-bold ${getStrengthColor()}`}>
        {strength || 0}
      </div>
      <div className="text-[10px] text-muted-foreground font-mono uppercase">
        Strength Score
      </div>
      <div className="mt-2">
        <Progress 
          value={strength || 0} 
          className="h-1.5"
        />
      </div>
    </div>
  );
};

const IndicatorSection = ({ title, indicators }) => {
  return (
    <div className="p-3 bg-secondary/20 rounded-sm border border-border/20">
      <h4 className="font-mono font-bold text-sm mb-3 flex items-center gap-2">
        <Globe className="w-4 h-4 text-[#00F0FF]" />
        {title} Indicators
      </h4>
      <div className="space-y-2">
        {indicators.map((indicator) => {
          const Icon = INDICATOR_ICONS[indicator.key] || Activity;
          return (
            <div 
              key={indicator.key}
              className="flex items-center justify-between py-1.5 border-b border-border/10 last:border-0"
            >
              <div className="flex items-center gap-2">
                <Icon className="w-3 h-3 text-muted-foreground" />
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <span className="text-xs text-muted-foreground">{indicator.name}</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Previous: {indicator.previous}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold">
                  {indicator.value}
                  {indicator.key.includes("rate") || indicator.key.includes("growth") || 
                   indicator.key.includes("inflation") || indicator.key.includes("unemployment") ? "%" : ""}
                </span>
                <span className={`text-[10px] font-mono ${
                  indicator.trend === "bullish" ? "text-[#00FF94]" : 
                  indicator.trend === "bearish" ? "text-[#FF0055]" : "text-muted-foreground"
                }`}>
                  {indicator.change > 0 ? "+" : ""}{indicator.change}
                </span>
                {indicator.trend === "bullish" ? (
                  <ArrowUpRight className="w-3 h-3 text-[#00FF94]" />
                ) : indicator.trend === "bearish" ? (
                  <ArrowDownRight className="w-3 h-3 text-[#FF0055]" />
                ) : (
                  <Minus className="w-3 h-3 text-muted-foreground" />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default FundamentalAnalysis;
