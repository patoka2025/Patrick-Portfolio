import { useState, useEffect, useCallback, useRef } from "react";
import "@/App.css";
import axios from "axios";
import { createChart, ColorType, CrosshairMode, CandlestickSeries, LineSeries } from "lightweight-charts";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  ReferenceLine,
} from "recharts";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Color palette
const COLORS = {
  primary: "#6366f1",
  success: "#22c55e",
  danger: "#ef4444",
  warning: "#f59e0b",
  info: "#3b82f6",
  purple: "#8b5cf6",
  pink: "#ec4899",
  cyan: "#06b6d4",
  background: "#0f1629",
  cardBg: "#1a1f36",
  border: "#2d3548",
};

const PIE_COLORS = [COLORS.success, COLORS.danger, COLORS.warning];

const FOREX_PAIRS = [
  { symbol: "EUR/USD", from: "EUR", to: "USD", name: "Euro / US Dollar" },
  { symbol: "GBP/USD", from: "GBP", to: "USD", name: "British Pound / US Dollar" },
  { symbol: "USD/JPY", from: "USD", to: "JPY", name: "US Dollar / Japanese Yen" },
  { symbol: "USD/CHF", from: "USD", to: "CHF", name: "US Dollar / Swiss Franc" },
  { symbol: "AUD/USD", from: "AUD", to: "USD", name: "Australian Dollar / US Dollar" },
  { symbol: "USD/CAD", from: "USD", to: "CAD", name: "US Dollar / Canadian Dollar" },
  { symbol: "NZD/USD", from: "NZD", to: "USD", name: "New Zealand Dollar / US Dollar" },
  { symbol: "EUR/GBP", from: "EUR", to: "GBP", name: "Euro / British Pound" },
];

const TIMEFRAMES = [
  { value: "1m", label: "1M" },
  { value: "5m", label: "5M" },
  { value: "15m", label: "15M" },
  { value: "1h", label: "1H" },
  { value: "4h", label: "4H" },
  { value: "1d", label: "1D" },
];

// TradingView-style Chart Component
const TradingChart = ({ symbol, timeframe, onPriceUpdate }) => {
  const chartContainerRef = useRef(null);
  const chartRef = useRef(null);
  const candleSeriesRef = useRef(null);
  const volumeSeriesRef = useRef(null);
  const sma20Ref = useRef(null);
  const sma50Ref = useRef(null);
  const bbUpperRef = useRef(null);
  const bbLowerRef = useRef(null);
  
  const [chartData, setChartData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showIndicators, setShowIndicators] = useState({
    sma20: true,
    sma50: true,
    bollinger: false,
  });

  const fetchChartData = useCallback(async () => {
    if (!symbol) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const [from, to] = symbol.split("/");
      const response = await axios.get(
        `${API}/forex/candles/${from}/${to}?interval=${timeframe}&include_indicators=true&include_signals=true`
      );
      setChartData(response.data);
      
      if (response.data.candles && response.data.candles.length > 0) {
        const lastCandle = response.data.candles[response.data.candles.length - 1];
        onPriceUpdate && onPriceUpdate(lastCandle.close);
      }
    } catch (err) {
      console.error("Error fetching chart data:", err);
      setError("Failed to load chart data");
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe, onPriceUpdate]);

  useEffect(() => {
    fetchChartData();
    const interval = setInterval(fetchChartData, 60000); // Refresh every minute
    return () => clearInterval(interval);
  }, [fetchChartData]);

  useEffect(() => {
    if (!chartContainerRef.current || !chartData?.candles) return;

    // Clear existing chart
    if (chartRef.current) {
      chartRef.current.remove();
    }

    // Create chart
    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: COLORS.background },
        textColor: "#d1d5db",
      },
      grid: {
        vertLines: { color: "#1f2937" },
        horzLines: { color: "#1f2937" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "#6366f1",
          labelBackgroundColor: "#6366f1",
        },
        horzLine: {
          color: "#6366f1",
          labelBackgroundColor: "#6366f1",
        },
      },
      rightPriceScale: {
        borderColor: "#2d3548",
        scaleMargins: {
          top: 0.1,
          bottom: 0.2,
        },
      },
      timeScale: {
        borderColor: "#2d3548",
        timeVisible: true,
        secondsVisible: false,
      },
      width: chartContainerRef.current.clientWidth,
      height: 500,
    });

    chartRef.current = chart;

    // Candlestick series
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: COLORS.success,
      downColor: COLORS.danger,
      borderUpColor: COLORS.success,
      borderDownColor: COLORS.danger,
      wickUpColor: COLORS.success,
      wickDownColor: COLORS.danger,
    });
    candleSeriesRef.current = candleSeries;

    // Set candle data
    const candleData = chartData.candles.map((c) => ({
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(candleData);

    // Add SMA 20
    if (showIndicators.sma20 && chartData.indicators?.sma_20) {
      const sma20Series = chart.addSeries(LineSeries, {
        color: "#3b82f6",
        lineWidth: 1,
        title: "SMA 20",
      });
      sma20Ref.current = sma20Series;
      sma20Series.setData(
        chartData.indicators.sma_20.map((d) => ({ time: d.time, value: d.value }))
      );
    }

    // Add SMA 50
    if (showIndicators.sma50 && chartData.indicators?.sma_50) {
      const sma50Series = chart.addSeries(LineSeries, {
        color: "#f59e0b",
        lineWidth: 1,
        title: "SMA 50",
      });
      sma50Ref.current = sma50Series;
      sma50Series.setData(
        chartData.indicators.sma_50.map((d) => ({ time: d.time, value: d.value }))
      );
    }

    // Add Bollinger Bands
    if (showIndicators.bollinger && chartData.indicators?.bollinger) {
      const bbUpper = chart.addSeries(LineSeries, {
        color: "#8b5cf6",
        lineWidth: 1,
        lineStyle: 2,
        title: "BB Upper",
      });
      bbUpperRef.current = bbUpper;
      bbUpper.setData(
        chartData.indicators.bollinger.map((d) => ({ time: d.time, value: d.upper }))
      );

      const bbLower = chart.addSeries(LineSeries, {
        color: "#8b5cf6",
        lineWidth: 1,
        lineStyle: 2,
        title: "BB Lower",
      });
      bbLowerRef.current = bbLower;
      bbLower.setData(
        chartData.indicators.bollinger.map((d) => ({ time: d.time, value: d.lower }))
      );
    }

    // Add signal markers
    if (chartData.signals && chartData.signals.length > 0) {
      const markers = chartData.signals.map((sig) => ({
        time: sig.time,
        position: sig.position,
        color: sig.color,
        shape: sig.shape,
        text: sig.text,
        size: sig.size,
      }));
      candleSeries.setMarkers(markers);
    }

    // Fit content
    chart.timeScale().fitContent();

    // Handle resize
    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, [chartData, showIndicators]);

  const toggleIndicator = (indicator) => {
    setShowIndicators((prev) => ({ ...prev, [indicator]: !prev[indicator] }));
  };

  if (loading && !chartData) {
    return (
      <div className="h-[500px] flex items-center justify-center bg-gray-900 rounded-xl">
        <div className="flex flex-col items-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500"></div>
          <p className="text-gray-400 mt-4">Loading chart data...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-[500px] flex items-center justify-center bg-gray-900 rounded-xl">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error}</p>
          <button
            onClick={fetchChartData}
            className="px-4 py-2 bg-indigo-600 rounded-lg hover:bg-indigo-500"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative" data-testid="trading-chart">
      {/* Indicator toggles */}
      <div className="absolute top-2 left-2 z-10 flex gap-2">
        <button
          onClick={() => toggleIndicator("sma20")}
          className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
            showIndicators.sma20
              ? "bg-blue-500/30 text-blue-400 border border-blue-500"
              : "bg-gray-700/50 text-gray-400 border border-gray-600"
          }`}
        >
          SMA 20
        </button>
        <button
          onClick={() => toggleIndicator("sma50")}
          className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
            showIndicators.sma50
              ? "bg-yellow-500/30 text-yellow-400 border border-yellow-500"
              : "bg-gray-700/50 text-gray-400 border border-gray-600"
          }`}
        >
          SMA 50
        </button>
        <button
          onClick={() => toggleIndicator("bollinger")}
          className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
            showIndicators.bollinger
              ? "bg-purple-500/30 text-purple-400 border border-purple-500"
              : "bg-gray-700/50 text-gray-400 border border-gray-600"
          }`}
        >
          Bollinger
        </button>
        {chartData?.demo_mode && (
          <span className="px-2 py-1 rounded text-xs font-medium bg-orange-500/30 text-orange-400 border border-orange-500">
            DEMO DATA
          </span>
        )}
      </div>
      
      {/* Refresh indicator */}
      {loading && chartData && (
        <div className="absolute top-2 right-2 z-10">
          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-500"></div>
        </div>
      )}
      
      <div ref={chartContainerRef} className="rounded-xl overflow-hidden" />
    </div>
  );
};

// RSI Chart Component
const RSIChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const formattedData = data.slice(-100).map((d) => ({
    time: new Date(d.time * 1000).toLocaleTimeString(),
    value: d.value,
  }));

  return (
    <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700" data-testid="rsi-chart">
      <h3 className="text-sm font-bold mb-2 text-gray-400">RSI (14)</h3>
      <ResponsiveContainer width="100%" height={120}>
        <AreaChart data={formattedData}>
          <defs>
            <linearGradient id="rsiGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.3} />
              <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis dataKey="time" stroke="#6b7280" tick={{ fontSize: 10 }} />
          <YAxis domain={[0, 100]} stroke="#6b7280" tick={{ fontSize: 10 }} />
          <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
          <ReferenceLine y={30} stroke="#22c55e" strokeDasharray="3 3" />
          <Area
            type="monotone"
            dataKey="value"
            stroke={COLORS.primary}
            fill="url(#rsiGradient)"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "8px",
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

// MACD Chart Component
const MACDChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const formattedData = data.slice(-100).map((d) => ({
    time: new Date(d.time * 1000).toLocaleTimeString(),
    macd: d.macd * 10000, // Scale for visibility
    signal: d.signal * 10000,
    histogram: d.histogram * 10000,
  }));

  return (
    <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700" data-testid="macd-chart">
      <h3 className="text-sm font-bold mb-2 text-gray-400">MACD (12, 26, 9)</h3>
      <ResponsiveContainer width="100%" height={120}>
        <BarChart data={formattedData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis dataKey="time" stroke="#6b7280" tick={{ fontSize: 10 }} />
          <YAxis stroke="#6b7280" tick={{ fontSize: 10 }} />
          <Bar
            dataKey="histogram"
            fill={COLORS.primary}
            radius={[2, 2, 0, 0]}
          />
          <Line type="monotone" dataKey="macd" stroke={COLORS.info} dot={false} />
          <Line type="monotone" dataKey="signal" stroke={COLORS.warning} dot={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "8px",
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

// Signal Strength Gauge
const SignalStrengthGauge = ({ score, confidence, recommendation }) => {
  const getColor = () => {
    if (score >= 75) return COLORS.success;
    if (score >= 50) return COLORS.info;
    if (score >= 25) return COLORS.warning;
    return COLORS.danger;
  };

  const circumference = 2 * Math.PI * 45;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  return (
    <div className="flex flex-col items-center" data-testid="signal-strength-gauge">
      <div className="relative">
        <svg width="120" height="120" className="transform -rotate-90">
          <circle
            cx="60"
            cy="60"
            r="45"
            fill="none"
            stroke="#1f2937"
            strokeWidth="10"
          />
          <circle
            cx="60"
            cy="60"
            r="45"
            fill="none"
            stroke={getColor()}
            strokeWidth="10"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-white">{Math.round(score)}</span>
          <span className="text-xs text-gray-400">{confidence}</span>
        </div>
      </div>
      <span
        className={`mt-2 px-3 py-1 rounded-full text-xs font-bold ${
          recommendation?.includes("buy")
            ? "bg-green-500/20 text-green-400"
            : recommendation?.includes("sell")
            ? "bg-red-500/20 text-red-400"
            : "bg-yellow-500/20 text-yellow-400"
        }`}
      >
        {recommendation?.replace("_", " ").toUpperCase()}
      </span>
    </div>
  );
};

// Analysis Panel Component
const AnalysisPanel = ({ analysis, symbol }) => {
  if (!analysis) return null;

  const { technical_indicators, noise_analysis, signal_strength, validation } = analysis;

  return (
    <div className="space-y-4" data-testid="analysis-panel">
      {/* Signal Strength */}
      <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white mb-1">{symbol}</h3>
            <p className="text-sm text-gray-400">
              Suggested: <span className={analysis.suggested_signal === "buy" ? "text-green-400" : "text-red-400"}>
                {analysis.suggested_signal?.toUpperCase()}
              </span>
            </p>
            <p className="text-xs text-gray-500 mt-1">@ {analysis.current_price?.toFixed(5)}</p>
          </div>
          <SignalStrengthGauge
            score={signal_strength?.overall_score || 0}
            confidence={signal_strength?.confidence}
            recommendation={signal_strength?.recommendation}
          />
        </div>
      </div>

      {/* Technical Indicators Grid */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-800/50 rounded-lg p-3">
          <div className="text-xs text-gray-400 mb-1">RSI (14)</div>
          <div className="text-lg font-bold text-white">{technical_indicators?.rsi?.toFixed(2)}</div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            technical_indicators?.rsi_signal === "oversold" ? "bg-green-500/20 text-green-400" :
            technical_indicators?.rsi_signal === "overbought" ? "bg-red-500/20 text-red-400" :
            "bg-yellow-500/20 text-yellow-400"
          }`}>
            {technical_indicators?.rsi_signal}
          </span>
        </div>
        <div className="bg-gray-800/50 rounded-lg p-3">
          <div className="text-xs text-gray-400 mb-1">MACD</div>
          <div className="text-lg font-bold text-white">{(technical_indicators?.macd * 10000)?.toFixed(2)}</div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            technical_indicators?.macd_trend === "bullish" ? "bg-green-500/20 text-green-400" :
            technical_indicators?.macd_trend === "bearish" ? "bg-red-500/20 text-red-400" :
            "bg-yellow-500/20 text-yellow-400"
          }`}>
            {technical_indicators?.macd_trend}
          </span>
        </div>
        <div className="bg-gray-800/50 rounded-lg p-3">
          <div className="text-xs text-gray-400 mb-1">Trend</div>
          <div className="text-lg font-bold text-white capitalize">{technical_indicators?.trend}</div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            technical_indicators?.trend === "uptrend" ? "bg-green-500/20 text-green-400" :
            technical_indicators?.trend === "downtrend" ? "bg-red-500/20 text-red-400" :
            "bg-yellow-500/20 text-yellow-400"
          }`}>
            {technical_indicators?.trend === "uptrend" ? "↑" : technical_indicators?.trend === "downtrend" ? "↓" : "↔"}
          </span>
        </div>
        <div className="bg-gray-800/50 rounded-lg p-3">
          <div className="text-xs text-gray-400 mb-1">Noise Level</div>
          <div className="text-lg font-bold text-white">{noise_analysis?.noise_level?.toFixed(1)}%</div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            noise_analysis?.noise_quality === "low" ? "bg-green-500/20 text-green-400" :
            noise_analysis?.noise_quality === "moderate" ? "bg-yellow-500/20 text-yellow-400" :
            "bg-red-500/20 text-red-400"
          }`}>
            {noise_analysis?.noise_quality}
          </span>
        </div>
      </div>

      {/* Validation */}
      <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-bold text-white">Signal Validation</h4>
          <span className={`flex items-center gap-1 text-xs ${
            validation?.is_valid ? "text-green-400" : "text-red-400"
          }`}>
            <span className={`w-2 h-2 rounded-full ${validation?.is_valid ? "bg-green-400" : "bg-red-400"}`} />
            {validation?.is_valid ? "Valid" : "Invalid"}
          </span>
        </div>
        <div className="space-y-2">
          {validation?.confirmations?.map((c, i) => (
            <div key={i} className="text-xs text-green-400 flex items-start gap-1">
              <span>✓</span> {c}
            </div>
          ))}
          {validation?.warnings?.map((w, i) => (
            <div key={i} className="text-xs text-yellow-400 flex items-start gap-1">
              <span>⚠</span> {w}
            </div>
          ))}
          {validation?.conflicts?.map((c, i) => (
            <div key={i} className="text-xs text-red-400 flex items-start gap-1">
              <span>✗</span> {c}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// Signal History Table
const SignalHistoryTable = ({ signals, onValidate, onDelete }) => {
  const [selectedSignal, setSelectedSignal] = useState(null);
  const [exitPrice, setExitPrice] = useState("");
  const [outcome, setOutcome] = useState("win");

  const handleValidate = async () => {
    if (selectedSignal && exitPrice) {
      await onValidate(selectedSignal.id, outcome, parseFloat(exitPrice));
      setSelectedSignal(null);
      setExitPrice("");
    }
  };

  return (
    <div className="bg-gray-800/30 rounded-xl border border-gray-700 overflow-hidden" data-testid="signal-history">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-800">
            <tr>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Pair</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Type</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Entry</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Score</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Status</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Pips</th>
              <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {signals.map((signal) => (
              <tr key={signal.id} className="hover:bg-gray-800/50">
                <td className="px-3 py-2 text-sm text-white">{signal.symbol}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    signal.signal_type === "buy" ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"
                  }`}>
                    {signal.signal_type.toUpperCase()}
                  </span>
                </td>
                <td className="px-3 py-2 text-sm text-gray-300">{signal.entry_price?.toFixed(5)}</td>
                <td className="px-3 py-2 text-sm text-gray-300">{signal.signal_strength?.overall_score || 0}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    signal.outcome === "win" ? "bg-green-500/20 text-green-400" :
                    signal.outcome === "loss" ? "bg-red-500/20 text-red-400" :
                    "bg-gray-500/20 text-gray-400"
                  }`}>
                    {signal.outcome || "pending"}
                  </span>
                </td>
                <td className="px-3 py-2 text-sm">
                  {signal.profit_loss_pips != null ? (
                    <span className={signal.profit_loss_pips >= 0 ? "text-green-400" : "text-red-400"}>
                      {signal.profit_loss_pips >= 0 ? "+" : ""}{signal.profit_loss_pips?.toFixed(1)}
                    </span>
                  ) : "-"}
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-1">
                    {signal.outcome === "pending" && (
                      <button
                        onClick={() => {
                          setSelectedSignal(signal);
                          setExitPrice(signal.entry_price?.toString() || "");
                        }}
                        className="px-2 py-1 bg-indigo-500/20 text-indigo-400 rounded text-xs hover:bg-indigo-500/30"
                      >
                        Validate
                      </button>
                    )}
                    <button
                      onClick={() => onDelete(signal.id)}
                      className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs hover:bg-red-500/30"
                    >
                      ×
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Validation Modal */}
      {selectedSignal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700">
            <h3 className="text-lg font-bold text-white mb-4">Validate Trade</h3>
            <p className="text-gray-400 mb-4">
              {selectedSignal.symbol} - {selectedSignal.signal_type.toUpperCase()} @ {selectedSignal.entry_price?.toFixed(5)}
            </p>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Exit Price</label>
                <input
                  type="number"
                  step="0.00001"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Outcome</label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white"
                >
                  <option value="win">Win</option>
                  <option value="loss">Loss</option>
                </select>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setSelectedSignal(null)}
                  className="flex-1 px-4 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={handleValidate}
                  className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-500"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Main App Component
function App() {
  const [selectedPair, setSelectedPair] = useState(FOREX_PAIRS[0]);
  const [timeframe, setTimeframe] = useState("1h");
  const [currentPrice, setCurrentPrice] = useState(null);
  const [chartData, setChartData] = useState(null);
  const [signals, setSignals] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("chart");
  
  // Signal creation form
  const [signalForm, setSignalForm] = useState({
    signal_type: "buy",
    target_pips: 50,
    stop_loss_pips: 30,
  });

  const fetchChartData = useCallback(async () => {
    try {
      const response = await axios.get(
        `${API}/forex/candles/${selectedPair.from}/${selectedPair.to}?interval=${timeframe}&include_indicators=true&include_signals=true`
      );
      setChartData(response.data);
      if (response.data.candles?.length > 0) {
        setCurrentPrice(response.data.candles[response.data.candles.length - 1].close);
      }
    } catch (error) {
      console.error("Error fetching chart data:", error);
    }
  }, [selectedPair, timeframe]);

  const fetchSignals = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signals?symbol=${selectedPair.symbol}`);
      setSignals(response.data);
    } catch (error) {
      console.error("Error fetching signals:", error);
    }
  }, [selectedPair]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signals/analytics/summary`);
      setAnalytics(response.data);
    } catch (error) {
      console.error("Error fetching analytics:", error);
    }
  }, []);

  useEffect(() => {
    fetchChartData();
    fetchSignals();
    fetchAnalytics();
  }, [fetchChartData, fetchSignals, fetchAnalytics]);

  const handleCreateSignal = async () => {
    if (!currentPrice) return;
    
    setLoading(true);
    try {
      const pipValue = selectedPair.symbol.includes("JPY") ? 0.01 : 0.0001;
      const isJPY = selectedPair.symbol.includes("JPY");
      
      const targetPrice = signalForm.signal_type === "buy"
        ? currentPrice + (signalForm.target_pips * pipValue)
        : currentPrice - (signalForm.target_pips * pipValue);
      
      const stopLoss = signalForm.signal_type === "buy"
        ? currentPrice - (signalForm.stop_loss_pips * pipValue)
        : currentPrice + (signalForm.stop_loss_pips * pipValue);

      await axios.post(`${API}/signals`, {
        symbol: selectedPair.symbol,
        signal_type: signalForm.signal_type,
        entry_price: currentPrice,
        target_price: parseFloat(targetPrice.toFixed(isJPY ? 3 : 5)),
        stop_loss: parseFloat(stopLoss.toFixed(isJPY ? 3 : 5)),
        timeframe: timeframe,
      });

      fetchSignals();
      fetchChartData();
      fetchAnalytics();
    } catch (error) {
      console.error("Error creating signal:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleValidateSignal = async (signalId, outcome, exitPrice) => {
    try {
      await axios.post(`${API}/signals/${signalId}/validate`, {
        outcome,
        actual_exit_price: exitPrice,
      });
      fetchSignals();
      fetchAnalytics();
    } catch (error) {
      console.error("Error validating signal:", error);
    }
  };

  const handleDeleteSignal = async (signalId) => {
    try {
      await axios.delete(`${API}/signals/${signalId}`);
      fetchSignals();
      fetchAnalytics();
    } catch (error) {
      console.error("Error deleting signal:", error);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0e1a] text-white">
      {/* Header */}
      <header className="border-b border-gray-800 bg-[#0f1629]/90 backdrop-blur-lg sticky top-0 z-40">
        <div className="max-w-[1800px] mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-lg flex items-center justify-center">
                  <span className="text-lg">📈</span>
                </div>
                <span className="font-bold text-lg">Forex Signal Pro</span>
              </div>
              
              {/* Pair Selector */}
              <select
                value={selectedPair.symbol}
                onChange={(e) => setSelectedPair(FOREX_PAIRS.find(p => p.symbol === e.target.value) || FOREX_PAIRS[0])}
                className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-indigo-500"
                data-testid="pair-selector"
              >
                {FOREX_PAIRS.map((pair) => (
                  <option key={pair.symbol} value={pair.symbol}>
                    {pair.symbol}
                  </option>
                ))}
              </select>
              
              {/* Timeframe Selector */}
              <div className="flex bg-gray-800 rounded-lg p-0.5">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf.value}
                    onClick={() => setTimeframe(tf.value)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                      timeframe === tf.value
                        ? "bg-indigo-600 text-white"
                        : "text-gray-400 hover:text-white"
                    }`}
                    data-testid={`timeframe-${tf.value}`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              {/* Current Price */}
              <div className="text-right">
                <div className="text-xs text-gray-400">{selectedPair.symbol}</div>
                <div className="text-xl font-bold text-white font-mono" data-testid="current-price">
                  {currentPrice?.toFixed(selectedPair.symbol.includes("JPY") ? 3 : 5) || "--"}
                </div>
              </div>
              
              {/* Stats */}
              {analytics && (
                <div className="flex items-center gap-3 text-sm">
                  <div className="px-3 py-1 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Win Rate: </span>
                    <span className={analytics.win_rate >= 50 ? "text-green-400" : "text-red-400"}>
                      {analytics.win_rate?.toFixed(1)}%
                    </span>
                  </div>
                  <div className="px-3 py-1 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Total Pips: </span>
                    <span className={analytics.total_pips >= 0 ? "text-green-400" : "text-red-400"}>
                      {analytics.total_pips >= 0 ? "+" : ""}{analytics.total_pips?.toFixed(1)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1800px] mx-auto p-4">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Chart Section - 3 columns */}
          <div className="lg:col-span-3 space-y-4">
            {/* Main Chart */}
            <TradingChart
              symbol={selectedPair.symbol}
              timeframe={timeframe}
              onPriceUpdate={setCurrentPrice}
            />
            
            {/* Indicator Charts */}
            <div className="grid grid-cols-2 gap-4">
              <RSIChart data={chartData?.indicators?.rsi} />
              <MACDChart data={chartData?.indicators?.macd} />
            </div>
            
            {/* Tabs */}
            <div className="bg-gray-800/30 rounded-xl border border-gray-700">
              <div className="flex border-b border-gray-700">
                {["signals", "analytics"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-3 text-sm font-medium capitalize transition-colors ${
                      activeTab === tab
                        ? "text-indigo-400 border-b-2 border-indigo-400"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              
              <div className="p-4">
                {activeTab === "signals" && (
                  <SignalHistoryTable
                    signals={signals}
                    onValidate={handleValidateSignal}
                    onDelete={handleDeleteSignal}
                  />
                )}
                
                {activeTab === "analytics" && analytics && (
                  <div className="grid grid-cols-4 gap-4">
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <div className="text-gray-400 text-xs mb-1">Total Signals</div>
                      <div className="text-2xl font-bold text-white">{analytics.total_signals}</div>
                    </div>
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <div className="text-gray-400 text-xs mb-1">Win Rate</div>
                      <div className={`text-2xl font-bold ${analytics.win_rate >= 50 ? "text-green-400" : "text-red-400"}`}>
                        {analytics.win_rate?.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <div className="text-gray-400 text-xs mb-1">Profit Factor</div>
                      <div className="text-2xl font-bold text-indigo-400">{analytics.profit_factor?.toFixed(2)}</div>
                    </div>
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <div className="text-gray-400 text-xs mb-1">Total Pips</div>
                      <div className={`text-2xl font-bold ${analytics.total_pips >= 0 ? "text-green-400" : "text-red-400"}`}>
                        {analytics.total_pips >= 0 ? "+" : ""}{analytics.total_pips?.toFixed(1)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          
          {/* Right Panel - 1 column */}
          <div className="space-y-4">
            {/* Quick Trade Panel */}
            <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700">
              <h3 className="text-sm font-bold text-white mb-4">Create Signal</h3>
              
              <div className="space-y-4">
                {/* Buy/Sell Toggle */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setSignalForm({ ...signalForm, signal_type: "buy" })}
                    className={`py-3 rounded-lg font-bold transition-colors ${
                      signalForm.signal_type === "buy"
                        ? "bg-green-600 text-white"
                        : "bg-gray-700 text-gray-400 hover:bg-gray-600"
                    }`}
                    data-testid="buy-btn"
                  >
                    BUY
                  </button>
                  <button
                    onClick={() => setSignalForm({ ...signalForm, signal_type: "sell" })}
                    className={`py-3 rounded-lg font-bold transition-colors ${
                      signalForm.signal_type === "sell"
                        ? "bg-red-600 text-white"
                        : "bg-gray-700 text-gray-400 hover:bg-gray-600"
                    }`}
                    data-testid="sell-btn"
                  >
                    SELL
                  </button>
                </div>
                
                {/* Entry Price */}
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Entry Price</label>
                  <div className="bg-gray-700 rounded-lg px-3 py-2 text-white font-mono">
                    {currentPrice?.toFixed(selectedPair.symbol.includes("JPY") ? 3 : 5) || "--"}
                  </div>
                </div>
                
                {/* Target Pips */}
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Target (pips)</label>
                  <input
                    type="number"
                    value={signalForm.target_pips}
                    onChange={(e) => setSignalForm({ ...signalForm, target_pips: parseInt(e.target.value) || 0 })}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    data-testid="target-pips"
                  />
                </div>
                
                {/* Stop Loss Pips */}
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Stop Loss (pips)</label>
                  <input
                    type="number"
                    value={signalForm.stop_loss_pips}
                    onChange={(e) => setSignalForm({ ...signalForm, stop_loss_pips: parseInt(e.target.value) || 0 })}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    data-testid="stoploss-pips"
                  />
                </div>
                
                {/* Create Signal Button */}
                <button
                  onClick={handleCreateSignal}
                  disabled={loading || !currentPrice}
                  className={`w-full py-3 rounded-lg font-bold transition-all ${
                    signalForm.signal_type === "buy"
                      ? "bg-gradient-to-r from-green-600 to-green-500 hover:from-green-500 hover:to-green-400"
                      : "bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400"
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                  data-testid="create-signal-btn"
                >
                  {loading ? "Creating..." : `Create ${signalForm.signal_type.toUpperCase()} Signal`}
                </button>
              </div>
            </div>
            
            {/* Real-time Analysis */}
            <AnalysisPanel
              analysis={chartData?.current_analysis}
              symbol={selectedPair.symbol}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
