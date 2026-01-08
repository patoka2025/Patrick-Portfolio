import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { 
  TrendingUp, 
  TrendingDown, 
  Activity, 
  Bell, 
  RefreshCw,
  AlertTriangle,
  ChevronRight,
  Zap
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import PriceChart from "@/components/PriceChart";
import TimeChart from "@/components/TimeChart";
import IndicatorPanel from "@/components/IndicatorPanel";
import AlertsPanel from "@/components/AlertsPanel";
import SignalCard from "@/components/SignalCard";
import CombinedSignal from "@/components/CombinedSignal";
import TakeProfitStopLoss from "@/components/TakeProfitStopLoss";
import SoundControl from "@/components/SoundControl";
import FundamentalAnalysis from "@/components/FundamentalAnalysis";
import useTradingSound from "@/hooks/useTradingSound";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const FOREX_PAIRS = [
  { symbol: "EUR/USD", from: "EUR", to: "USD", name: "Euro/US Dollar" },
  { symbol: "GBP/USD", from: "GBP", to: "USD", name: "British Pound/US Dollar" },
  { symbol: "USD/JPY", from: "USD", to: "JPY", name: "US Dollar/Japanese Yen" },
  { symbol: "XAU/USD", from: "XAU", to: "USD", name: "Gold/US Dollar" },
];

export default function Dashboard() {
  const [selectedPair, setSelectedPair] = useState(FOREX_PAIRS[0]);
  const [rates, setRates] = useState({});
  const [indicators, setIndicators] = useState({});
  const [historicalData, setHistoricalData] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(false);

  // Initialize trading sounds
  const { 
    playBuySound, 
    playSellSound, 
    playSignalSound, 
    playAlertSound,
    setEnabled 
  } = useTradingSound();

  // Sync sound enabled state
  useEffect(() => {
    setEnabled(soundEnabled);
  }, [soundEnabled, setEnabled]);

  const fetchRates = useCallback(async () => {
    try {
      const ratesData = {};
      for (const pair of FOREX_PAIRS) {
        const response = await axios.get(`${API}/forex/rate/${pair.from}/${pair.to}`);
        ratesData[pair.symbol] = response.data;
      }
      setRates(ratesData);
      setLastUpdate(new Date());
    } catch (error) {
      console.error("Error fetching rates:", error);
      toast.error("Failed to fetch exchange rates");
    }
  }, []);

  const fetchIndicators = useCallback(async () => {
    try {
      const response = await axios.get(
        `${API}/forex/indicators/${selectedPair.from}/${selectedPair.to}`
      );
      setIndicators(response.data);
    } catch (error) {
      console.error("Error fetching indicators:", error);
    }
  }, [selectedPair]);

  const fetchHistoricalData = useCallback(async () => {
    try {
      const response = await axios.get(
        `${API}/forex/historical/${selectedPair.from}/${selectedPair.to}`
      );
      setHistoricalData(response.data.data || []);
    } catch (error) {
      console.error("Error fetching historical data:", error);
    }
  }, [selectedPair]);

  const fetchAlerts = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/alerts`);
      setAlerts(response.data);
    } catch (error) {
      console.error("Error fetching alerts:", error);
    }
  }, []);

  const refreshAll = async () => {
    setRefreshing(true);
    await Promise.all([
      fetchRates(),
      fetchIndicators(),
      fetchHistoricalData(),
      fetchAlerts()
    ]);
    setRefreshing(false);
    toast.success("Data refreshed");
  };

  useEffect(() => {
    const loadInitialData = async () => {
      setLoading(true);
      await Promise.all([
        fetchRates(),
        fetchIndicators(),
        fetchHistoricalData(),
        fetchAlerts()
      ]);
      setLoading(false);
    };
    loadInitialData();
  }, [fetchRates, fetchIndicators, fetchHistoricalData, fetchAlerts]);

  useEffect(() => {
    fetchIndicators();
    fetchHistoricalData();
  }, [selectedPair, fetchIndicators, fetchHistoricalData]);

  // Auto-refresh every 60 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      fetchRates();
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchRates]);

  const getSignalColor = (signal) => {
    if (signal?.includes("BUY")) return "text-[#00FF94]";
    if (signal?.includes("SELL")) return "text-[#FF0055]";
    return "text-[#FFB800]";
  };

  const getSignalBgClass = (signal) => {
    if (signal?.includes("BUY")) return "signal-buy";
    if (signal?.includes("SELL")) return "signal-sell";
    return "signal-hold";
  };

  const currentRate = rates[selectedPair.symbol];

  return (
    <div className="min-h-screen bg-[#050505] relative">
      {/* Subtle grid background */}
      <div className="absolute inset-0 grid-lines opacity-50" />
      
      <div className="relative z-10 p-4 md:p-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-foreground">
              PATO<span className="text-[#00F0FF]">FOREXTERMINAL</span>
            </h1>
            <p className="text-muted-foreground text-sm font-mono mt-1">
              Real-time Trading Signals & Analysis
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            {lastUpdate && (
              <span className="text-xs font-mono text-muted-foreground">
                Last update: {lastUpdate.toLocaleTimeString()}
              </span>
            )}
            <div className="flex items-center gap-2 text-[#00FF94]">
              <span className="w-2 h-2 rounded-full bg-[#00FF94] live-indicator" />
              <span className="text-xs font-mono uppercase tracking-wider">Live</span>
            </div>
            <SoundControl
              soundEnabled={soundEnabled}
              setSoundEnabled={setSoundEnabled}
              currentSignal={indicators.signal}
              playSignalSound={playSignalSound}
              playBuySound={playBuySound}
              playSellSound={playSellSound}
              playAlertSound={playAlertSound}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={refreshAll}
              disabled={refreshing}
              className="rounded-none font-mono uppercase tracking-widest text-xs btn-glow"
              data-testid="refresh-btn"
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </header>

        {/* Currency Pair Selector */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {FOREX_PAIRS.map((pair) => {
            const rate = rates[pair.symbol];
            const isSelected = selectedPair.symbol === pair.symbol;
            
            return (
              <button
                key={pair.symbol}
                onClick={() => setSelectedPair(pair)}
                data-testid={`pair-${pair.symbol.replace('/', '-')}`}
                className={`flex-shrink-0 p-4 rounded-sm border transition-all duration-200 ${
                  isSelected 
                    ? 'bg-[#00F0FF]/10 border-[#00F0FF]/50 glow-cyan' 
                    : 'bg-card border-border/40 hover:border-border'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="text-left">
                    <div className={`font-mono font-bold text-lg ${isSelected ? 'text-[#00F0FF]' : 'text-foreground'}`}>
                      {pair.symbol}
                    </div>
                    <div className="text-xs text-muted-foreground">{pair.name}</div>
                  </div>
                  {rate && (
                    <div className="text-right font-mono">
                      <div className="text-lg font-bold">{rate.exchange_rate?.toFixed(4)}</div>
                      <div className="text-xs text-muted-foreground">
                        {rate.is_demo && <Badge variant="outline" className="text-[10px] px-1 py-0">DEMO</Badge>}
                      </div>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column - Price & Chart */}
          <div className="lg:col-span-8 space-y-4">
            {/* Current Price Card */}
            <Card className="trading-card" data-testid="price-card">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="text-sm text-muted-foreground font-mono uppercase tracking-wider mb-1">
                      {selectedPair.symbol}
                    </div>
                    <div className="flex items-baseline gap-3">
                      <span className="text-4xl md:text-5xl font-mono font-bold text-foreground neon-cyan">
                        {currentRate?.exchange_rate?.toFixed(5) || "—"}
                      </span>
                      {indicators.signal && (
                        <Badge 
                          className={`${getSignalBgClass(indicators.signal)} rounded-none font-mono uppercase tracking-widest px-3 py-1`}
                          data-testid="signal-badge"
                        >
                          {indicators.signal?.includes("BUY") && <TrendingUp className="w-3 h-3 mr-1" />}
                          {indicators.signal?.includes("SELL") && <TrendingDown className="w-3 h-3 mr-1" />}
                          {indicators.signal}
                        </Badge>
                      )}
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 text-right">
                    <div>
                      <div className="text-xs text-muted-foreground font-mono uppercase">Bid</div>
                      <div className="font-mono text-lg text-[#00FF94]">
                        {currentRate?.bid_price?.toFixed(5) || "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground font-mono uppercase">Ask</div>
                      <div className="font-mono text-lg text-[#FF0055]">
                        {currentRate?.ask_price?.toFixed(5) || "—"}
                      </div>
                    </div>
                  </div>
                </div>
                {currentRate?.source && (
                  <div className="mt-2 pt-2 border-t border-border/20 flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground font-mono">
                      Source: {currentRate.source}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      Updated: {currentRate.last_refreshed?.split(' ')[0] || 'Now'}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Chart */}
            <Card className="trading-card" data-testid="chart-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#00F0FF]" />
                  {selectedPair.symbol} Price Chart
                </CardTitle>
              </CardHeader>
              <CardContent>
                <TimeChart 
                  data={historicalData} 
                  indicators={indicators}
                  loading={loading}
                  symbol={selectedPair.symbol}
                  currentPrice={currentRate?.exchange_rate}
                  selectedPair={selectedPair}
                />
              </CardContent>
            </Card>

            {/* Technical Indicators */}
            <Card className="trading-card" data-testid="indicators-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#FFB800]" />
                  Technical Indicators
                </CardTitle>
              </CardHeader>
              <CardContent>
                <IndicatorPanel indicators={indicators} loading={loading} />
              </CardContent>
            </Card>

            {/* Fundamental Analysis */}
            <FundamentalAnalysis selectedPair={selectedPair} />
          </div>

          {/* Right Column - Signals & Alerts */}
          <div className="lg:col-span-4 space-y-4">
            {/* Combined Analysis - Shows both Technical & Fundamental */}
            <CombinedSignal selectedPair={selectedPair} />

            {/* Technical Signal Analysis */}
            <SignalCard 
              indicators={indicators} 
              symbol={selectedPair.symbol}
              loading={loading}
            />

            {/* Take Profit / Stop Loss */}
            <TakeProfitStopLoss
              selectedPair={selectedPair}
              currentPrice={currentRate?.exchange_rate}
              signal={indicators.signal}
            />

            {/* Alerts Panel */}
            <Card className="trading-card" data-testid="alerts-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#00F0FF]" />
                  Price Alerts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <AlertsPanel 
                  alerts={alerts} 
                  selectedPair={selectedPair}
                  currentPrice={currentRate?.exchange_rate}
                  onRefresh={fetchAlerts}
                />
              </CardContent>
            </Card>

            {/* Quick Stats */}
            <Card className="trading-card">
              <CardContent className="p-4">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono text-muted-foreground uppercase">RSI</span>
                    <span className={`font-mono font-bold ${
                      indicators.rsi < 30 ? 'text-[#00FF94]' : 
                      indicators.rsi > 70 ? 'text-[#FF0055]' : 'text-foreground'
                    }`}>
                      {indicators.rsi?.toFixed(2) || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono text-muted-foreground uppercase">MACD</span>
                    <span className={`font-mono font-bold ${
                      indicators.macd_histogram > 0 ? 'text-[#00FF94]' : 'text-[#FF0055]'
                    }`}>
                      {indicators.macd?.toFixed(5) || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono text-muted-foreground uppercase">SMA 20</span>
                    <span className="font-mono font-bold text-foreground">
                      {indicators.sma_20?.toFixed(5) || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono text-muted-foreground uppercase">SMA 50</span>
                    <span className="font-mono font-bold text-foreground">
                      {indicators.sma_50?.toFixed(5) || "—"}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-8 pt-4 border-t border-border/40">
          <div className="flex flex-col md:flex-row justify-between items-center gap-2 text-xs text-muted-foreground font-mono">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3 h-3" />
              <span>Trading involves risk. This is for informational purposes only.</span>
            </div>
            <div>
              Data provided by Alpha Vantage
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
