import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Target, 
  Shield, 
  TrendingUp, 
  TrendingDown,
  Calculator,
  RefreshCw,
  AlertTriangle,
  CheckCircle2
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const TakeProfitStopLoss = ({ selectedPair, currentPrice, signal }) => {
  const [tpslData, setTpslData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [positionType, setPositionType] = useState("buy");
  const [customEntry, setCustomEntry] = useState("");
  const [riskPercent, setRiskPercent] = useState("1");
  const [accountBalance, setAccountBalance] = useState("10000");
  const [calculatedPosition, setCalculatedPosition] = useState(null);

  const fetchTpSl = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axios.get(
        `${API}/forex/tpsl/${selectedPair.from}/${selectedPair.to}`
      );
      setTpslData(response.data);
    } catch (error) {
      console.error("Error fetching TP/SL:", error);
      toast.error("Failed to fetch TP/SL levels");
    }
    setLoading(false);
  }, [selectedPair]);

  useEffect(() => {
    fetchTpSl();
  }, [fetchTpSl]);

  useEffect(() => {
    if (currentPrice) {
      setCustomEntry(currentPrice.toFixed(5));
    }
  }, [currentPrice]);

  const calculatePosition = async () => {
    if (!customEntry) {
      toast.error("Please enter an entry price");
      return;
    }
    
    setCalculating(true);
    try {
      const response = await axios.post(
        `${API}/forex/calculate-position?from_currency=${selectedPair.from}&to_currency=${selectedPair.to}`,
        {
          entry_price: parseFloat(customEntry),
          position_type: positionType,
          risk_percent: parseFloat(riskPercent),
          account_balance: parseFloat(accountBalance)
        }
      );
      setCalculatedPosition(response.data);
      toast.success("Position calculated");
    } catch (error) {
      console.error("Error calculating position:", error);
      toast.error("Failed to calculate position");
    }
    setCalculating(false);
  };

  if (loading) {
    return (
      <Card className="trading-card">
        <CardHeader className="pb-2">
          <Skeleton className="h-4 w-40 skeleton-shimmer" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 skeleton-shimmer" />
        </CardContent>
      </Card>
    );
  }

  const displayData = calculatedPosition || tpslData;
  const isBuy = positionType === "buy" || (signal && signal.includes("BUY"));

  return (
    <Card className="trading-card" data-testid="tpsl-card">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <Target className="w-4 h-4 text-[#00F0FF]" />
            Take Profit / Stop Loss
          </CardTitle>
          <Button
            variant="ghost"
            size="icon"
            onClick={fetchTpSl}
            className="h-6 w-6"
            data-testid="refresh-tpsl-btn"
          >
            <RefreshCw className="w-3 h-3" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="auto" className="w-full">
          <TabsList className="grid w-full grid-cols-2 mb-4">
            <TabsTrigger value="auto" className="font-mono text-xs">AUTO LEVELS</TabsTrigger>
            <TabsTrigger value="calculator" className="font-mono text-xs">CALCULATOR</TabsTrigger>
          </TabsList>

          {/* Auto Levels Tab */}
          <TabsContent value="auto" className="space-y-4">
            {/* Current Price & Signal */}
            <div className="flex items-center justify-between p-3 bg-secondary/30 rounded-sm">
              <div>
                <span className="text-xs text-muted-foreground font-mono">CURRENT PRICE</span>
                <div className="text-xl font-mono font-bold text-[#00F0FF]">
                  {tpslData?.current_price?.toFixed(5) || "—"}
                </div>
              </div>
              <Badge className={`${
                signal?.includes("BUY") ? "signal-buy" : 
                signal?.includes("SELL") ? "signal-sell" : "signal-hold"
              } rounded-none font-mono`}>
                {signal || "ANALYZING"}
              </Badge>
            </div>

            {/* Support & Resistance */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-[#00FF94]/5 border border-[#00FF94]/20 rounded-sm">
                <div className="text-[10px] text-muted-foreground font-mono uppercase mb-1">Support Levels</div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-xs text-muted-foreground">S1:</span>
                    <span className="font-mono text-sm text-[#00FF94]">{tpslData?.support_1?.toFixed(5) || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-xs text-muted-foreground">S2:</span>
                    <span className="font-mono text-sm text-[#00FF94]/70">{tpslData?.support_2?.toFixed(5) || "—"}</span>
                  </div>
                </div>
              </div>
              <div className="p-3 bg-[#FF0055]/5 border border-[#FF0055]/20 rounded-sm">
                <div className="text-[10px] text-muted-foreground font-mono uppercase mb-1">Resistance Levels</div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-xs text-muted-foreground">R1:</span>
                    <span className="font-mono text-sm text-[#FF0055]">{tpslData?.resistance_1?.toFixed(5) || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-xs text-muted-foreground">R2:</span>
                    <span className="font-mono text-sm text-[#FF0055]/70">{tpslData?.resistance_2?.toFixed(5) || "—"}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* BUY Levels */}
            <div className="p-3 bg-[#00FF94]/5 border border-[#00FF94]/30 rounded-sm">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp className="w-4 h-4 text-[#00FF94]" />
                <span className="font-mono text-sm font-bold text-[#00FF94]">BUY POSITION</span>
              </div>
              <div className="space-y-2">
                <LevelRow 
                  label="Entry" 
                  value={tpslData?.buy_entry} 
                  color="text-foreground" 
                  icon={<CheckCircle2 className="w-3 h-3" />}
                />
                <LevelRow 
                  label="Stop Loss" 
                  value={tpslData?.buy_stop_loss} 
                  color="text-[#FF0055]" 
                  icon={<Shield className="w-3 h-3" />}
                  badge={`-${((tpslData?.buy_entry - tpslData?.buy_stop_loss) * 10000).toFixed(1)} pips`}
                />
                <LevelRow 
                  label="TP 1" 
                  value={tpslData?.buy_take_profit_1} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.buy_risk_reward_1}`}
                />
                <LevelRow 
                  label="TP 2" 
                  value={tpslData?.buy_take_profit_2} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.buy_risk_reward_2}`}
                />
                <LevelRow 
                  label="TP 3" 
                  value={tpslData?.buy_take_profit_3} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.buy_risk_reward_3}`}
                />
              </div>
            </div>

            {/* SELL Levels */}
            <div className="p-3 bg-[#FF0055]/5 border border-[#FF0055]/30 rounded-sm">
              <div className="flex items-center gap-2 mb-3">
                <TrendingDown className="w-4 h-4 text-[#FF0055]" />
                <span className="font-mono text-sm font-bold text-[#FF0055]">SELL POSITION</span>
              </div>
              <div className="space-y-2">
                <LevelRow 
                  label="Entry" 
                  value={tpslData?.sell_entry} 
                  color="text-foreground" 
                  icon={<CheckCircle2 className="w-3 h-3" />}
                />
                <LevelRow 
                  label="Stop Loss" 
                  value={tpslData?.sell_stop_loss} 
                  color="text-[#FF0055]" 
                  icon={<Shield className="w-3 h-3" />}
                  badge={`-${((tpslData?.sell_stop_loss - tpslData?.sell_entry) * 10000).toFixed(1)} pips`}
                />
                <LevelRow 
                  label="TP 1" 
                  value={tpslData?.sell_take_profit_1} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.sell_risk_reward_1}`}
                />
                <LevelRow 
                  label="TP 2" 
                  value={tpslData?.sell_take_profit_2} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.sell_risk_reward_2}`}
                />
                <LevelRow 
                  label="TP 3" 
                  value={tpslData?.sell_take_profit_3} 
                  color="text-[#00FF94]" 
                  icon={<Target className="w-3 h-3" />}
                  badge={`R:R ${tpslData?.sell_risk_reward_3}`}
                />
              </div>
            </div>

            {/* ATR Info */}
            {tpslData?.atr && (
              <div className="text-xs text-muted-foreground font-mono text-center">
                ATR (14): {tpslData.atr.toFixed(5)} • Levels based on volatility
              </div>
            )}
          </TabsContent>

          {/* Calculator Tab */}
          <TabsContent value="calculator" className="space-y-4">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-mono uppercase tracking-wider">Position Type</Label>
                  <Select value={positionType} onValueChange={setPositionType}>
                    <SelectTrigger className="font-mono" data-testid="position-type-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="buy">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-[#00FF94]" />
                          BUY
                        </div>
                      </SelectItem>
                      <SelectItem value="sell">
                        <div className="flex items-center gap-2">
                          <TrendingDown className="w-4 h-4 text-[#FF0055]" />
                          SELL
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-mono uppercase tracking-wider">Entry Price</Label>
                  <Input
                    type="number"
                    step="0.00001"
                    value={customEntry}
                    onChange={(e) => setCustomEntry(e.target.value)}
                    className="font-mono"
                    placeholder="1.08500"
                    data-testid="entry-price-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-mono uppercase tracking-wider">Risk %</Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={riskPercent}
                    onChange={(e) => setRiskPercent(e.target.value)}
                    className="font-mono"
                    placeholder="1.0"
                    data-testid="risk-percent-input"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-mono uppercase tracking-wider">Account Balance</Label>
                  <Input
                    type="number"
                    value={accountBalance}
                    onChange={(e) => setAccountBalance(e.target.value)}
                    className="font-mono"
                    placeholder="10000"
                    data-testid="account-balance-input"
                  />
                </div>
              </div>

              <Button
                onClick={calculatePosition}
                disabled={calculating}
                className="w-full rounded-none font-mono uppercase tracking-widest text-xs bg-[#00F0FF] text-black hover:bg-[#00F0FF]/80"
                data-testid="calculate-btn"
              >
                <Calculator className="w-4 h-4 mr-2" />
                {calculating ? "Calculating..." : "Calculate Position"}
              </Button>
            </div>

            {/* Calculated Results */}
            {calculatedPosition && (
              <div className={`p-3 rounded-sm border ${
                calculatedPosition.position_type === "buy" 
                  ? "bg-[#00FF94]/5 border-[#00FF94]/30" 
                  : "bg-[#FF0055]/5 border-[#FF0055]/30"
              }`}>
                <div className="flex items-center gap-2 mb-3">
                  {calculatedPosition.position_type === "buy" ? (
                    <TrendingUp className="w-4 h-4 text-[#00FF94]" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-[#FF0055]" />
                  )}
                  <span className={`font-mono text-sm font-bold ${
                    calculatedPosition.position_type === "buy" ? "text-[#00FF94]" : "text-[#FF0055]"
                  }`}>
                    {calculatedPosition.position_type.toUpperCase()} POSITION
                  </span>
                </div>

                <div className="space-y-2 mb-4">
                  <LevelRow 
                    label="Entry" 
                    value={calculatedPosition.entry_price} 
                    color="text-foreground" 
                  />
                  <LevelRow 
                    label="Stop Loss" 
                    value={calculatedPosition.stop_loss} 
                    color="text-[#FF0055]"
                    badge={`${calculatedPosition.risk_pips} pips`}
                  />
                  <LevelRow 
                    label="TP 1" 
                    value={calculatedPosition.take_profit_1} 
                    color="text-[#00FF94]"
                    badge={`R:R ${calculatedPosition.risk_reward_1}`}
                  />
                  <LevelRow 
                    label="TP 2" 
                    value={calculatedPosition.take_profit_2} 
                    color="text-[#00FF94]"
                    badge={`R:R ${calculatedPosition.risk_reward_2}`}
                  />
                  <LevelRow 
                    label="TP 3" 
                    value={calculatedPosition.take_profit_3} 
                    color="text-[#00FF94]"
                    badge={`R:R ${calculatedPosition.risk_reward_3}`}
                  />
                </div>

                <div className="pt-3 border-t border-border/40 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground font-mono">Risk Amount:</span>
                    <span className="font-mono font-bold text-[#FF0055]">${calculatedPosition.risk_amount}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground font-mono">Suggested Lot Size:</span>
                    <span className="font-mono font-bold text-[#00F0FF]">{calculatedPosition.suggested_lot_size}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Risk Warning */}
            <div className="flex items-start gap-2 p-2 bg-[#FFB800]/10 border border-[#FFB800]/30 rounded-sm">
              <AlertTriangle className="w-4 h-4 text-[#FFB800] flex-shrink-0 mt-0.5" />
              <p className="text-[10px] text-muted-foreground">
                These are suggested levels based on technical analysis. Always use proper risk management and never risk more than you can afford to lose.
              </p>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
};

const LevelRow = ({ label, value, color, icon, badge }) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      {icon && <span className={color}>{icon}</span>}
      <span className="text-xs text-muted-foreground font-mono">{label}:</span>
    </div>
    <div className="flex items-center gap-2">
      <span className={`font-mono text-sm font-bold ${color}`}>
        {value?.toFixed(5) || "—"}
      </span>
      {badge && (
        <Badge variant="outline" className="text-[9px] px-1 py-0 rounded-none font-mono">
          {badge}
        </Badge>
      )}
    </div>
  </div>
);

export default TakeProfitStopLoss;
