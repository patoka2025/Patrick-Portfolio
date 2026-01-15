import { useState, useEffect, useCallback, useRef } from "react";
import "@/App.css";
import axios from "axios";
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Bar,
  Area,
  ReferenceLine,
  Cell,
  PieChart,
  Pie,
  Legend,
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
};

const FOREX_PAIRS = [
  { symbol: "EUR/USD", from: "EUR", to: "USD", name: "Euro / US Dollar" },
  { symbol: "GBP/USD", from: "GBP", to: "USD", name: "British Pound / US Dollar" },
  { symbol: "USD/JPY", from: "USD", to: "JPY", name: "US Dollar / Japanese Yen" },
  { symbol: "USD/CHF", from: "USD", to: "CHF", name: "US Dollar / Swiss Franc" },
  { symbol: "AUD/USD", from: "AUD", to: "USD", name: "Australian Dollar / US Dollar" },
  { symbol: "USD/CAD", from: "USD", to: "CAD", name: "US Dollar / Canadian Dollar" },
  { symbol: "XAU/USD", from: "XAU", to: "USD", name: "Gold / US Dollar" },
];

const TIMEFRAMES = [
  { value: "1m", label: "1M" },
  { value: "5m", label: "5M" },
  { value: "15m", label: "15M" },
  { value: "1h", label: "1H" },
  { value: "4h", label: "4H" },
  { value: "1d", label: "1D" },
];

// Custom Candlestick component
const Candlestick = (props) => {
  const { x, y, width, height, low, high, openClose: [open, close] } = props;
  const isGreen = close > open;
  const color = isGreen ? COLORS.success : COLORS.danger;
  const bodyHeight = Math.abs(close - open);
  const bodyY = Math.min(open, close);
  const wickY = high;
  const wickHeight = high - low;

  return (
    <g>
      {/* Wick */}
      <line
        x1={x + width / 2}
        y1={y + (high - wickY) * height / wickHeight}
        x2={x + width / 2}
        y2={y + (high - low) * height / wickHeight}
        stroke={color}
        strokeWidth={1}
      />
      {/* Body */}
      <rect
        x={x}
        y={y + (high - Math.max(open, close)) * height / wickHeight}
        width={width}
        height={Math.max(1, bodyHeight * height / wickHeight)}
        fill={color}
        stroke={color}
      />
    </g>
  );
};

// Candlestick Chart Component using custom rendering
const CandlestickChart = ({ data, sma20, sma50, signals }) => {
  if (!data || data.length === 0) return null;

  // Format data for display - only show last 100 candles
  const displayData = data.slice(-100).map((candle, index) => {
    const date = new Date(candle.time * 1000);
    const sma20Point = sma20?.find(s => s.time === candle.time);
    const sma50Point = sma50?.find(s => s.time === candle.time);
    
    return {
      index,
      time: `${date.getMonth()+1}/${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      sma20: sma20Point?.value,
      sma50: sma50Point?.value,
      // For candlestick rendering
      range: [candle.low, candle.high],
      body: [candle.open, candle.close],
      isGreen: candle.close >= candle.open,
    };
  });

  // Find min/max for Y axis
  const prices = displayData.flatMap(d => [d.high, d.low]);
  const minPrice = Math.min(...prices) * 0.9995;
  const maxPrice = Math.max(...prices) * 1.0005;

  return (
    <div className="bg-[#0f1629] rounded-xl p-4 border border-gray-800" data-testid="candlestick-chart">
      <ResponsiveContainer width="100%" height={400}>
        <ComposedChart data={displayData} margin={{ top: 10, right: 30, left: 10, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis 
            dataKey="time" 
            stroke="#6b7280" 
            tick={{ fontSize: 10 }}
            interval="preserveStartEnd"
          />
          <YAxis 
            domain={[minPrice, maxPrice]} 
            stroke="#6b7280" 
            tick={{ fontSize: 10 }}
            tickFormatter={(v) => v.toFixed(4)}
            orientation="right"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "8px",
            }}
            formatter={(value, name) => {
              if (typeof value === 'number') {
                return [value.toFixed(5), name];
              }
              return [value, name];
            }}
            labelStyle={{ color: '#9ca3af' }}
          />
          
          {/* High-Low range as thin bars */}
          <Bar dataKey="range" barSize={2} fill="#6b7280" shape={(props) => {
            const { x, y, width, height, payload } = props;
            const color = payload.isGreen ? COLORS.success : COLORS.danger;
            return (
              <rect x={x + width/2 - 0.5} y={y} width={1} height={height} fill={color} />
            );
          }} />
          
          {/* Open-Close body as wider bars */}
          <Bar dataKey="body" barSize={8} shape={(props) => {
            const { x, y, width, height, payload } = props;
            const color = payload.isGreen ? COLORS.success : COLORS.danger;
            const bodyHeight = Math.abs(height) || 1;
            return (
              <rect 
                x={x} 
                y={payload.isGreen ? y + height : y} 
                width={width} 
                height={bodyHeight} 
                fill={color}
                stroke={color}
              />
            );
          }} />
          
          {/* SMA 20 */}
          <Line 
            type="monotone" 
            dataKey="sma20" 
            stroke={COLORS.info} 
            dot={false} 
            strokeWidth={1}
            name="SMA 20"
          />
          
          {/* SMA 50 */}
          <Line 
            type="monotone" 
            dataKey="sma50" 
            stroke={COLORS.warning} 
            dot={false} 
            strokeWidth={1}
            name="SMA 50"
          />
          
          {/* Signal markers */}
          {signals?.map((sig, i) => {
            const sigDate = new Date(sig.time * 1000);
            const sigTime = `${sigDate.getMonth()+1}/${sigDate.getDate()} ${sigDate.getHours()}:${String(sigDate.getMinutes()).padStart(2, '0')}`;
            const dataPoint = displayData.find(d => d.time === sigTime);
            if (!dataPoint) return null;
            
            return (
              <ReferenceLine
                key={i}
                x={dataPoint.index}
                stroke={sig.color}
                strokeDasharray="3 3"
                label={{ value: sig.shape === 'arrowUp' ? '▲' : '▼', fill: sig.color, fontSize: 16 }}
              />
            );
          })}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

// RSI Chart Component
const RSIChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const formattedData = data.slice(-100).map((d) => {
    const date = new Date(d.time * 1000);
    return {
      time: `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`,
      value: d.value,
    };
  });

  return (
    <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700" data-testid="rsi-chart">
      <h3 className="text-sm font-bold mb-2 text-gray-400">RSI (14)</h3>
      <ResponsiveContainer width="100%" height={120}>
        <ComposedChart data={formattedData}>
          <defs>
            <linearGradient id="rsiGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.3} />
              <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis dataKey="time" stroke="#6b7280" tick={{ fontSize: 9 }} interval="preserveEnd" />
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
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

// MACD Chart Component
const MACDChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const formattedData = data.slice(-100).map((d) => {
    const date = new Date(d.time * 1000);
    return {
      time: `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`,
      macd: d.macd * 10000,
      signal: d.signal * 10000,
      histogram: d.histogram * 10000,
      histColor: d.histogram >= 0 ? COLORS.success : COLORS.danger,
    };
  });

  return (
    <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700" data-testid="macd-chart">
      <h3 className="text-sm font-bold mb-2 text-gray-400">MACD (12, 26, 9)</h3>
      <ResponsiveContainer width="100%" height={120}>
        <ComposedChart data={formattedData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis dataKey="time" stroke="#6b7280" tick={{ fontSize: 9 }} interval="preserveEnd" />
          <YAxis stroke="#6b7280" tick={{ fontSize: 10 }} />
          <Bar dataKey="histogram" barSize={3}>
            {formattedData.map((entry, index) => (
              <Cell key={index} fill={entry.histColor} />
            ))}
          </Bar>
          <Line type="monotone" dataKey="macd" stroke={COLORS.info} dot={false} strokeWidth={1} />
          <Line type="monotone" dataKey="signal" stroke={COLORS.warning} dot={false} strokeWidth={1} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "8px",
            }}
          />
        </ComposedChart>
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
          <circle cx="60" cy="60" r="45" fill="none" stroke="#1f2937" strokeWidth="10" />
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

      {/* Score Breakdown */}
      <div className="bg-gray-800/30 rounded-xl p-4 border border-gray-700">
        <h4 className="text-sm font-bold text-white mb-3">Score Breakdown</h4>
        <div className="space-y-2">
          {[
            { name: "RSI", score: signal_strength?.rsi_score, max: 25, color: COLORS.info },
            { name: "MACD", score: signal_strength?.macd_score, max: 25, color: COLORS.purple },
            { name: "Trend", score: signal_strength?.trend_score, max: 20, color: COLORS.success },
            { name: "Volume", score: signal_strength?.volume_score, max: 20, color: COLORS.warning },
            { name: "Noise", score: signal_strength?.noise_score, max: 10, color: COLORS.cyan },
          ].map((item) => (
            <div key={item.name} className="flex items-center gap-2">
              <span className="text-xs text-gray-400 w-14">{item.name}</span>
              <div className="flex-1 bg-gray-700 rounded-full h-2">
                <div
                  className="h-2 rounded-full transition-all"
                  style={{
                    width: `${(item.score / item.max) * 100}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
              <span className="text-xs text-gray-300 w-10 text-right">{item.score}/{item.max}</span>
            </div>
          ))}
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
        <div className="space-y-2 max-h-40 overflow-y-auto">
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

  if (!signals || signals.length === 0) {
    return (
      <div className="text-center py-8 text-gray-500">
        No signals yet. Create your first signal!
      </div>
    );
  }

  return (
    <div data-testid="signal-history">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-800/50">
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
          <tbody className="divide-y divide-gray-700/50">
            {signals.map((signal) => (
              <tr key={signal.id} className="hover:bg-gray-800/30">
                <td className="px-3 py-2 text-sm text-white">{signal.symbol}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    signal.signal_type === "buy" ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"
                  }`}>
                    {signal.signal_type.toUpperCase()}
                  </span>
                </td>
                <td className="px-3 py-2 text-sm text-gray-300 font-mono">{signal.entry_price?.toFixed(5)}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1">
                    <div className="w-12 bg-gray-700 rounded-full h-1.5">
                      <div
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${signal.signal_strength?.overall_score || 0}%`,
                          backgroundColor: (signal.signal_strength?.overall_score || 0) >= 60 ? COLORS.success : 
                            (signal.signal_strength?.overall_score || 0) >= 40 ? COLORS.warning : COLORS.danger
                        }}
                      />
                    </div>
                    <span className="text-xs text-gray-400">{signal.signal_strength?.overall_score || 0}</span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    signal.outcome === "win" ? "bg-green-500/20 text-green-400" :
                    signal.outcome === "loss" ? "bg-red-500/20 text-red-400" :
                    "bg-gray-500/20 text-gray-400"
                  }`}>
                    {signal.outcome || "pending"}
                  </span>
                </td>
                <td className="px-3 py-2 text-sm font-mono">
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
                        Close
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
            <h3 className="text-lg font-bold text-white mb-4">Close Trade</h3>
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
  const [chartData, setChartData] = useState(null);
  const [signals, setSignals] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [chartLoading, setChartLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("signals");
  const [priceFlash, setPriceFlash] = useState(false);
  const [lastPrice, setLastPrice] = useState(null);
  
  // Signal creation form
  const [signalForm, setSignalForm] = useState({
    signal_type: "buy",
    target_pips: 50,
    stop_loss_pips: 30,
  });

  // Use live price if available, otherwise fallback to last candle close
  const currentPrice = chartData?.live_price || chartData?.candles?.[chartData.candles.length - 1]?.close;
  
  // Flash effect when price changes
  useEffect(() => {
    if (currentPrice && lastPrice && currentPrice !== lastPrice) {
      setPriceFlash(true);
      setTimeout(() => setPriceFlash(false), 500);
    }
    setLastPrice(currentPrice);
  }, [currentPrice, lastPrice]);
  
  // Helper function to get decimal places based on pair
  const getDecimalPlaces = (symbol) => {
    if (symbol?.includes("JPY")) return 3;
    if (symbol?.includes("XAU")) return 2;
    return 5;
  };

  const fetchChartData = useCallback(async () => {
    setChartLoading(true);
    try {
      const response = await axios.get(
        `${API}/forex/candles/${selectedPair.from}/${selectedPair.to}?interval=${timeframe}&include_indicators=true&include_signals=true`
      );
      setChartData(response.data);
    } catch (error) {
      console.error("Error fetching chart data:", error);
    } finally {
      setChartLoading(false);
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
    
    // Auto-refresh chart every 30 seconds
    const chartInterval = setInterval(() => {
      fetchChartData();
    }, 30000);
    
    // Fetch live price every 10 seconds for faster updates
    const priceInterval = setInterval(async () => {
      try {
        const response = await axios.get(
          `${API}/forex/rate/${selectedPair.from}/${selectedPair.to}`
        );
        if (response.data?.rate) {
          // Update chartData with new live price
          setChartData(prev => prev ? { ...prev, live_price: response.data.rate } : prev);
        }
      } catch (error) {
        console.error("Error fetching live price:", error);
      }
    }, 10000);
    
    return () => {
      clearInterval(chartInterval);
      clearInterval(priceInterval);
    };
  }, [fetchChartData, fetchSignals, fetchAnalytics, selectedPair]);

  const handleCreateSignal = async () => {
    if (!currentPrice) return;
    
    setLoading(true);
    try {
      // Pip value: JPY pairs = 0.01, Gold = 0.10, others = 0.0001
      let pipValue = 0.0001;
      if (selectedPair.symbol.includes("JPY")) pipValue = 0.01;
      else if (selectedPair.symbol.includes("XAU")) pipValue = 0.10;  // Gold pip = $0.10
      
      const decimals = getDecimalPlaces(selectedPair.symbol);
      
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
        target_price: parseFloat(targetPrice.toFixed(decimals)),
        stop_loss: parseFloat(stopLoss.toFixed(decimals)),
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
                <span className="font-bold text-lg">PatrickForexSignal</span>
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
              
              {chartData?.demo_mode && (
                <span className="px-2 py-1 rounded text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/50" title="Historical data is simulated, prices are live">
                  DEMO CHART
                </span>
              )}
            </div>
            
            <div className="flex items-center gap-4">
              {/* Current Price */}
              <div className="text-right">
                <div className="text-xs text-gray-400 flex items-center gap-1">
                  {selectedPair.symbol}
                  <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" title="Live - updates every 10-15s"></span>
                </div>
                <div 
                  className={`text-xl font-bold font-mono transition-all duration-300 ${
                    priceFlash 
                      ? (currentPrice > lastPrice ? 'text-green-400 scale-110' : 'text-red-400 scale-110')
                      : 'text-white'
                  }`} 
                  data-testid="current-price"
                >
                  {currentPrice?.toFixed(getDecimalPlaces(selectedPair.symbol)) || "--"}
                </div>
                <div className="text-[10px] text-gray-500">Updates every 10-15s</div>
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
                    <span className="text-gray-400">Pips: </span>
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
            {chartLoading && !chartData ? (
              <div className="h-[400px] bg-[#0f1629] rounded-xl flex items-center justify-center border border-gray-800">
                <div className="flex flex-col items-center">
                  <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500"></div>
                  <p className="text-gray-400 mt-4">Loading chart...</p>
                </div>
              </div>
            ) : (
              <CandlestickChart
                data={chartData?.candles}
                sma20={chartData?.indicators?.sma_20}
                sma50={chartData?.indicators?.sma_50}
                signals={chartData?.signals}
              />
            )}
            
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
                    {currentPrice?.toFixed(getDecimalPlaces(selectedPair.symbol)) || "--"}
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
