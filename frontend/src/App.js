import { useState, useEffect, useCallback } from "react";
import "@/App.css";
import axios from "axios";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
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

const PIE_COLORS = [COLORS.success, COLORS.danger, COLORS.warning];

// Generate sample price data for demo
const generatePriceData = (basePrice, days = 60) => {
  const data = [];
  let price = basePrice;
  const now = new Date();

  for (let i = days; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);

    const change = (Math.random() - 0.48) * (basePrice * 0.03);
    price = Math.max(price + change, basePrice * 0.5);

    const high = price * (1 + Math.random() * 0.02);
    const low = price * (1 - Math.random() * 0.02);
    const open = low + Math.random() * (high - low);
    const close = low + Math.random() * (high - low);
    const volume = Math.floor(1000000 + Math.random() * 5000000);

    data.push({
      open: parseFloat(open.toFixed(2)),
      high: parseFloat(high.toFixed(2)),
      low: parseFloat(low.toFixed(2)),
      close: parseFloat(close.toFixed(2)),
      volume,
      timestamp: date.toISOString(),
    });
  }

  return data;
};

// Signal Strength Gauge Component
const SignalStrengthGauge = ({ score, confidence }) => {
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
      <svg width="140" height="140" className="transform -rotate-90">
        <circle
          cx="70"
          cy="70"
          r="45"
          fill="none"
          stroke="#1f2937"
          strokeWidth="12"
        />
        <circle
          cx="70"
          cy="70"
          r="45"
          fill="none"
          stroke={getColor()}
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
        />
      </svg>
      <div className="absolute flex flex-col items-center justify-center" style={{ marginTop: '35px' }}>
        <span className="text-3xl font-bold text-white" data-testid="strength-score">{Math.round(score)}</span>
        <span className="text-xs text-gray-400 uppercase" data-testid="confidence-level">{confidence}</span>
      </div>
    </div>
  );
};

// Technical Indicator Card
const IndicatorCard = ({ title, value, signal, icon }) => {
  const getSignalColor = () => {
    if (signal === "bullish" || signal === "oversold" || signal === "high") return "text-green-400";
    if (signal === "bearish" || signal === "overbought" || signal === "low") return "text-red-400";
    return "text-yellow-400";
  };

  const getSignalBg = () => {
    if (signal === "bullish" || signal === "oversold" || signal === "high") return "bg-green-500/10";
    if (signal === "bearish" || signal === "overbought" || signal === "low") return "bg-red-500/10";
    return "bg-yellow-500/10";
  };

  return (
    <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700" data-testid={`indicator-${title.toLowerCase().replace(/[^a-z]/g, '')}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-gray-400 text-sm">{title}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <div className="text-2xl font-bold text-white mb-1">
        {typeof value === "number" ? value.toFixed(2) : value}
      </div>
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getSignalColor()} ${getSignalBg()}`}>
        {signal}
      </span>
    </div>
  );
};

// Validation Item
const ValidationItem = ({ type, items }) => {
  const getConfig = () => {
    switch (type) {
      case "confirmations":
        return { color: "text-green-400", bg: "bg-green-500/10", icon: "✓" };
      case "warnings":
        return { color: "text-yellow-400", bg: "bg-yellow-500/10", icon: "⚠" };
      case "conflicts":
        return { color: "text-red-400", bg: "bg-red-500/10", icon: "✗" };
      default:
        return { color: "text-gray-400", bg: "bg-gray-500/10", icon: "•" };
    }
  };

  const config = getConfig();

  if (!items || items.length === 0) return null;

  return (
    <div className="mb-4" data-testid={`validation-${type}`}>
      <h4 className={`text-sm font-medium ${config.color} mb-2 capitalize`}>{type}</h4>
      <ul className="space-y-1">
        {items.map((item, idx) => (
          <li key={idx} className={`text-sm ${config.bg} ${config.color} px-3 py-2 rounded-lg flex items-start gap-2`}>
            <span>{config.icon}</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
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
    <div className="bg-gray-800/30 rounded-xl border border-gray-700 overflow-hidden" data-testid="signal-history-table">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-800">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Symbol</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Type</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Entry</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Strength</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Confidence</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">P/L</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {signals.map((signal) => (
              <tr key={signal.id} className="hover:bg-gray-800/50 transition-colors">
                <td className="px-4 py-3 text-sm font-medium text-white">{signal.symbol}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    signal.signal_type === "buy" ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"
                  }`}>
                    {signal.signal_type.toUpperCase()}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-300">${signal.entry_price?.toFixed(2)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-16 bg-gray-700 rounded-full h-2">
                      <div
                        className="h-2 rounded-full transition-all"
                        style={{
                          width: `${signal.signal_strength?.overall_score || 0}%`,
                          backgroundColor: signal.signal_strength?.overall_score >= 60 ? COLORS.success : 
                            signal.signal_strength?.overall_score >= 40 ? COLORS.warning : COLORS.danger
                        }}
                      />
                    </div>
                    <span className="text-sm text-gray-400">{signal.signal_strength?.overall_score || 0}</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    signal.signal_strength?.confidence === "very_high" ? "bg-green-500/20 text-green-400" :
                    signal.signal_strength?.confidence === "high" ? "bg-blue-500/20 text-blue-400" :
                    signal.signal_strength?.confidence === "medium" ? "bg-yellow-500/20 text-yellow-400" :
                    "bg-red-500/20 text-red-400"
                  }`}>
                    {signal.signal_strength?.confidence || "N/A"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    signal.outcome === "win" ? "bg-green-500/20 text-green-400" :
                    signal.outcome === "loss" ? "bg-red-500/20 text-red-400" :
                    "bg-gray-500/20 text-gray-400"
                  }`}>
                    {signal.outcome || "pending"}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm">
                  {signal.profit_loss_percent !== null && signal.profit_loss_percent !== undefined ? (
                    <span className={signal.profit_loss_percent >= 0 ? "text-green-400" : "text-red-400"}>
                      {signal.profit_loss_percent >= 0 ? "+" : ""}{signal.profit_loss_percent.toFixed(2)}%
                    </span>
                  ) : (
                    <span className="text-gray-500">-</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    {signal.outcome === "pending" && (
                      <button
                        onClick={() => setSelectedSignal(signal)}
                        className="px-2 py-1 bg-indigo-500/20 text-indigo-400 rounded text-xs hover:bg-indigo-500/30 transition-colors"
                        data-testid={`validate-btn-${signal.id}`}
                      >
                        Validate
                      </button>
                    )}
                    <button
                      onClick={() => onDelete(signal.id)}
                      className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs hover:bg-red-500/30 transition-colors"
                      data-testid={`delete-btn-${signal.id}`}
                    >
                      Delete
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
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50" data-testid="validation-modal">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700">
            <h3 className="text-xl font-bold text-white mb-4">Validate Signal Outcome</h3>
            <p className="text-gray-400 mb-4">
              {selectedSignal.symbol} - {selectedSignal.signal_type.toUpperCase()} @ ${selectedSignal.entry_price}
            </p>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Exit Price</label>
                <input
                  type="number"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                  placeholder="Enter exit price"
                  data-testid="exit-price-input"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Outcome</label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                  data-testid="outcome-select"
                >
                  <option value="win">Win</option>
                  <option value="loss">Loss</option>
                </select>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setSelectedSignal(null)}
                  className="flex-1 px-4 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleValidate}
                  className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 transition-colors"
                  data-testid="confirm-validate-btn"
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
  const [activeTab, setActiveTab] = useState("create");
  const [signals, setSignals] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [currentAnalysis, setCurrentAnalysis] = useState(null);

  // Form state
  const [formData, setFormData] = useState({
    symbol: "BTC/USD",
    signal_type: "buy",
    entry_price: 65000,
    target_price: 70000,
    stop_loss: 62000,
    timeframe: "1h",
  });

  const fetchSignals = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signals`);
      setSignals(response.data);
    } catch (error) {
      console.error("Error fetching signals:", error);
    }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signals/analytics/summary`);
      setAnalytics(response.data);
    } catch (error) {
      console.error("Error fetching analytics:", error);
    }
  }, []);

  useEffect(() => {
    fetchSignals();
    fetchAnalytics();
  }, [fetchSignals, fetchAnalytics]);

  const handleCreateSignal = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const priceHistory = generatePriceData(formData.entry_price);
      const response = await axios.post(`${API}/signals`, {
        ...formData,
        price_history: priceHistory,
      });

      setCurrentAnalysis(response.data);
      fetchSignals();
      fetchAnalytics();
      setActiveTab("analysis");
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

  // Score breakdown data for chart
  const scoreBreakdownData = currentAnalysis?.signal_strength ? [
    { name: "RSI", score: currentAnalysis.signal_strength.rsi_score, max: 25 },
    { name: "MACD", score: currentAnalysis.signal_strength.macd_score, max: 25 },
    { name: "Volume", score: currentAnalysis.signal_strength.volume_score, max: 20 },
    { name: "Trend", score: currentAnalysis.signal_strength.trend_score, max: 20 },
    { name: "Noise", score: currentAnalysis.signal_strength.noise_score, max: 10 },
  ] : [];

  // Outcome distribution for pie chart
  const outcomeData = analytics ? [
    { name: "Wins", value: analytics.signals_by_outcome?.win || 0 },
    { name: "Losses", value: analytics.signals_by_outcome?.loss || 0 },
    { name: "Pending", value: analytics.signals_by_outcome?.pending || 0 },
  ] : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 text-white">
      {/* Header */}
      <header className="border-b border-gray-700 bg-gray-900/50 backdrop-blur-lg sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-xl flex items-center justify-center">
                <span className="text-xl">📊</span>
              </div>
              <div>
                <h1 className="text-xl font-bold" data-testid="app-title">Signal Quality Analyzer</h1>
                <p className="text-xs text-gray-400">Advanced Trading Signal Analysis</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {analytics && (
                <div className="flex items-center gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400">Win Rate:</span>
                    <span className={`font-bold ${analytics.win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`} data-testid="header-win-rate">
                      {analytics.win_rate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400">Signals:</span>
                    <span className="font-bold text-indigo-400" data-testid="header-total-signals">{analytics.total_signals}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <nav className="max-w-7xl mx-auto px-4 py-4">
        <div className="flex gap-2 bg-gray-800/50 p-1 rounded-xl w-fit">
          {["create", "analysis", "history", "analytics"].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab
                  ? "bg-indigo-600 text-white"
                  : "text-gray-400 hover:text-white hover:bg-gray-700"
              }`}
              data-testid={`tab-${tab}`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Create Signal Tab */}
        {activeTab === "create" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" data-testid="create-tab">
            {/* Signal Input Form */}
            <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
              <h2 className="text-lg font-bold mb-6 flex items-center gap-2">
                <span className="text-2xl">🎯</span> Create New Signal
              </h2>
              <form onSubmit={handleCreateSignal} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Symbol</label>
                    <input
                      type="text"
                      value={formData.symbol}
                      onChange={(e) => setFormData({ ...formData, symbol: e.target.value })}
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                      placeholder="BTC/USD"
                      data-testid="symbol-input"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Signal Type</label>
                    <select
                      value={formData.signal_type}
                      onChange={(e) => setFormData({ ...formData, signal_type: e.target.value })}
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                      data-testid="signal-type-select"
                    >
                      <option value="buy">Buy</option>
                      <option value="sell">Sell</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Entry Price</label>
                  <input
                    type="number"
                    value={formData.entry_price}
                    onChange={(e) => setFormData({ ...formData, entry_price: parseFloat(e.target.value) })}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                    data-testid="entry-price-input"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Target Price</label>
                    <input
                      type="number"
                      value={formData.target_price}
                      onChange={(e) => setFormData({ ...formData, target_price: parseFloat(e.target.value) })}
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                      data-testid="target-price-input"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Stop Loss</label>
                    <input
                      type="number"
                      value={formData.stop_loss}
                      onChange={(e) => setFormData({ ...formData, stop_loss: parseFloat(e.target.value) })}
                      className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                      data-testid="stop-loss-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Timeframe</label>
                  <select
                    value={formData.timeframe}
                    onChange={(e) => setFormData({ ...formData, timeframe: e.target.value })}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
                    data-testid="timeframe-select"
                  >
                    <option value="1m">1 Minute</option>
                    <option value="5m">5 Minutes</option>
                    <option value="15m">15 Minutes</option>
                    <option value="1h">1 Hour</option>
                    <option value="4h">4 Hours</option>
                    <option value="1d">1 Day</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white py-3 rounded-lg font-medium hover:from-indigo-500 hover:to-purple-500 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  data-testid="analyze-btn"
                >
                  {loading ? (
                    <>
                      <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <span>🔍</span> Analyze Signal
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Info Panel */}
            <div className="space-y-6">
              <div className="bg-gradient-to-br from-indigo-600/20 to-purple-600/20 rounded-xl p-6 border border-indigo-500/30">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="text-2xl">💡</span> Analysis Features
                </h3>
                <ul className="space-y-3 text-gray-300">
                  <li className="flex items-start gap-2">
                    <span className="text-green-400 mt-1">✓</span>
                    <span><strong>RSI Analysis:</strong> Identifies overbought/oversold conditions</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-400 mt-1">✓</span>
                    <span><strong>MACD Signals:</strong> Detects momentum shifts and trends</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-400 mt-1">✓</span>
                    <span><strong>Volume Analysis:</strong> Confirms price action strength</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-400 mt-1">✓</span>
                    <span><strong>Noise Filtering:</strong> Removes market noise for clearer signals</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-400 mt-1">✓</span>
                    <span><strong>Signal Scoring:</strong> Composite quality score (0-100)</span>
                  </li>
                </ul>
              </div>

              {currentAnalysis && (
                <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                  <h3 className="text-lg font-bold mb-4">Last Analysis</h3>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-2xl font-bold text-white">{currentAnalysis.symbol}</p>
                      <p className={`text-sm ${currentAnalysis.signal_type === 'buy' ? 'text-green-400' : 'text-red-400'}`}>
                        {currentAnalysis.signal_type.toUpperCase()} @ ${currentAnalysis.entry_price}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-3xl font-bold text-indigo-400">
                        {currentAnalysis.signal_strength?.overall_score}
                      </p>
                      <p className="text-sm text-gray-400">Signal Score</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Analysis Tab */}
        {activeTab === "analysis" && currentAnalysis && (
          <div className="space-y-6" data-testid="analysis-tab">
            {/* Signal Overview */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Signal Strength Gauge */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700 flex flex-col items-center relative">
                <h3 className="text-lg font-bold mb-4">Signal Strength</h3>
                <SignalStrengthGauge
                  score={currentAnalysis.signal_strength?.overall_score || 0}
                  confidence={currentAnalysis.signal_strength?.confidence || "N/A"}
                />
                <div className="mt-4 text-center">
                  <span className={`px-4 py-2 rounded-full text-sm font-bold ${
                    currentAnalysis.signal_strength?.recommendation?.includes('buy') ? 'bg-green-500/20 text-green-400' :
                    currentAnalysis.signal_strength?.recommendation?.includes('sell') ? 'bg-red-500/20 text-red-400' :
                    'bg-yellow-500/20 text-yellow-400'
                  }`} data-testid="recommendation">
                    {currentAnalysis.signal_strength?.recommendation?.replace('_', ' ').toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Signal Info */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4">Signal Details</h3>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Symbol</span>
                    <span className="font-bold text-white">{currentAnalysis.symbol}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Type</span>
                    <span className={`font-bold ${currentAnalysis.signal_type === 'buy' ? 'text-green-400' : 'text-red-400'}`}>
                      {currentAnalysis.signal_type.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Entry</span>
                    <span className="font-bold text-white">${currentAnalysis.entry_price?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Target</span>
                    <span className="font-bold text-green-400">${currentAnalysis.target_price?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Stop Loss</span>
                    <span className="font-bold text-red-400">${currentAnalysis.stop_loss?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Timeframe</span>
                    <span className="font-bold text-white">{currentAnalysis.timeframe}</span>
                  </div>
                </div>
              </div>

              {/* Score Breakdown Chart */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4">Score Breakdown</h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={scoreBreakdownData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis type="number" domain={[0, 25]} stroke="#9ca3af" />
                    <YAxis dataKey="name" type="category" stroke="#9ca3af" width={60} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px' }}
                      formatter={(value, name) => [value, 'Score']}
                    />
                    <Bar dataKey="score" fill={COLORS.primary} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Technical Indicators */}
            <div>
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <span className="text-2xl">📈</span> Technical Indicators
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <IndicatorCard
                  title="RSI (14)"
                  value={currentAnalysis.technical_indicators?.rsi}
                  signal={currentAnalysis.technical_indicators?.rsi_signal}
                  icon="📊"
                />
                <IndicatorCard
                  title="MACD"
                  value={currentAnalysis.technical_indicators?.macd}
                  signal={currentAnalysis.technical_indicators?.macd_trend}
                  icon="📉"
                />
                <IndicatorCard
                  title="Volume Ratio"
                  value={currentAnalysis.technical_indicators?.volume_ratio}
                  signal={currentAnalysis.technical_indicators?.volume_signal}
                  icon="📶"
                />
                <IndicatorCard
                  title="Trend"
                  value={currentAnalysis.technical_indicators?.trend}
                  signal={currentAnalysis.technical_indicators?.trend}
                  icon="🔄"
                />
              </div>
            </div>

            {/* Moving Averages */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="text-2xl">📏</span> Moving Averages
                </h3>
                <div className="space-y-4">
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">SMA 20</span>
                    <span className="font-bold text-blue-400">${currentAnalysis.technical_indicators?.sma_20?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">SMA 50</span>
                    <span className="font-bold text-purple-400">${currentAnalysis.technical_indicators?.sma_50?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">EMA 12</span>
                    <span className="font-bold text-cyan-400">${currentAnalysis.technical_indicators?.ema_12?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">EMA 26</span>
                    <span className="font-bold text-pink-400">${currentAnalysis.technical_indicators?.ema_26?.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Noise Analysis */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="text-2xl">🔇</span> Noise Analysis
                </h3>
                <div className="space-y-4">
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Noise Level</span>
                    <div className="flex items-center gap-2">
                      <div className="w-24 bg-gray-700 rounded-full h-2">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${currentAnalysis.noise_analysis?.noise_level || 0}%`,
                            backgroundColor: currentAnalysis.noise_analysis?.noise_level < 30 ? COLORS.success :
                              currentAnalysis.noise_analysis?.noise_level < 60 ? COLORS.warning : COLORS.danger
                          }}
                        />
                      </div>
                      <span className="font-bold text-white">{currentAnalysis.noise_analysis?.noise_level?.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Signal/Noise Ratio</span>
                    <span className="font-bold text-indigo-400">{currentAnalysis.noise_analysis?.signal_to_noise?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Volatility</span>
                    <span className="font-bold text-yellow-400">{currentAnalysis.noise_analysis?.volatility?.toFixed(2)}%</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-800 rounded-lg">
                    <span className="text-gray-400">Noise Quality</span>
                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                      currentAnalysis.noise_analysis?.noise_quality === 'low' ? 'bg-green-500/20 text-green-400' :
                      currentAnalysis.noise_analysis?.noise_quality === 'moderate' ? 'bg-yellow-500/20 text-yellow-400' :
                      'bg-red-500/20 text-red-400'
                    }`}>
                      {currentAnalysis.noise_analysis?.noise_quality}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Signal Validation */}
            <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <span className="text-2xl">✅</span> Signal Validation
                </h3>
                <div className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full ${currentAnalysis.validation?.is_valid ? 'bg-green-500' : 'bg-red-500'}`} />
                  <span className={currentAnalysis.validation?.is_valid ? 'text-green-400' : 'text-red-400'} data-testid="validation-status">
                    {currentAnalysis.validation?.is_valid ? 'Valid Signal' : 'Invalid Signal'}
                  </span>
                  <span className="text-gray-400 ml-4">Score: {currentAnalysis.validation?.validation_score}/100</span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ValidationItem type="confirmations" items={currentAnalysis.validation?.confirmations} />
                <ValidationItem type="warnings" items={currentAnalysis.validation?.warnings} />
                <ValidationItem type="conflicts" items={currentAnalysis.validation?.conflicts} />
              </div>
            </div>
          </div>
        )}

        {activeTab === "analysis" && !currentAnalysis && (
          <div className="text-center py-20" data-testid="no-analysis">
            <span className="text-6xl mb-4 block">📊</span>
            <h3 className="text-xl font-bold text-white mb-2">No Analysis Available</h3>
            <p className="text-gray-400 mb-6">Create a new signal to see the analysis results</p>
            <button
              onClick={() => setActiveTab("create")}
              className="px-6 py-3 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-500 transition-colors"
            >
              Create Signal
            </button>
          </div>
        )}

        {/* History Tab */}
        {activeTab === "history" && (
          <div data-testid="history-tab">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <span className="text-2xl">📜</span> Signal History
              </h2>
              <span className="text-gray-400">{signals.length} signals</span>
            </div>
            {signals.length > 0 ? (
              <SignalHistoryTable
                signals={signals}
                onValidate={handleValidateSignal}
                onDelete={handleDeleteSignal}
              />
            ) : (
              <div className="text-center py-20 bg-gray-800/30 rounded-xl border border-gray-700">
                <span className="text-6xl mb-4 block">📭</span>
                <h3 className="text-xl font-bold text-white mb-2">No Signals Yet</h3>
                <p className="text-gray-400">Create your first signal to start tracking</p>
              </div>
            )}
          </div>
        )}

        {/* Analytics Tab */}
        {activeTab === "analytics" && (
          <div className="space-y-6" data-testid="analytics-tab">
            {/* Stats Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <p className="text-gray-400 text-sm mb-1">Total Signals</p>
                <p className="text-3xl font-bold text-white" data-testid="total-signals">{analytics?.total_signals || 0}</p>
              </div>
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <p className="text-gray-400 text-sm mb-1">Win Rate</p>
                <p className={`text-3xl font-bold ${(analytics?.win_rate || 0) >= 50 ? 'text-green-400' : 'text-red-400'}`} data-testid="win-rate">
                  {analytics?.win_rate?.toFixed(1) || 0}%
                </p>
              </div>
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <p className="text-gray-400 text-sm mb-1">Profit Factor</p>
                <p className="text-3xl font-bold text-indigo-400" data-testid="profit-factor">{analytics?.profit_factor?.toFixed(2) || 0}</p>
              </div>
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <p className="text-gray-400 text-sm mb-1">Avg Signal Strength</p>
                <p className="text-3xl font-bold text-purple-400" data-testid="avg-strength">{analytics?.avg_signal_strength?.toFixed(0) || 0}</p>
              </div>
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Outcome Distribution */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4">Outcome Distribution</h3>
                {outcomeData.some(d => d.value > 0) ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={outcomeData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={5}
                        dataKey="value"
                        label={({ name, value }) => `${name}: ${value}`}
                      >
                        {outcomeData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[250px] flex items-center justify-center text-gray-500">
                    No data available
                  </div>
                )}
              </div>

              {/* Confidence Distribution */}
              <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
                <h3 className="text-lg font-bold mb-4">Signals by Confidence</h3>
                {analytics?.signals_by_confidence && Object.keys(analytics.signals_by_confidence).length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={Object.entries(analytics.signals_by_confidence).map(([name, value]) => ({ name, value }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                      <XAxis dataKey="name" stroke="#9ca3af" />
                      <YAxis stroke="#9ca3af" />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px' }}
                      />
                      <Bar dataKey="value" fill={COLORS.purple} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[250px] flex items-center justify-center text-gray-500">
                    No data available
                  </div>
                )}
              </div>
            </div>

            {/* Recent Performance */}
            <div className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
              <h3 className="text-lg font-bold mb-4">Recent Performance</h3>
              {analytics?.recent_performance && analytics.recent_performance.length > 0 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={analytics.recent_performance.reverse()}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis dataKey="symbol" stroke="#9ca3af" />
                    <YAxis stroke="#9ca3af" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="profit_loss_percent"
                      stroke={COLORS.primary}
                      fill={COLORS.primary}
                      fillOpacity={0.3}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[200px] flex items-center justify-center text-gray-500">
                  No validated signals yet
                </div>
              )}
            </div>

            {/* Performance Metrics */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-gradient-to-br from-green-600/20 to-green-800/20 rounded-xl p-6 border border-green-500/30">
                <p className="text-green-400 text-sm mb-1">Avg Profit on Wins</p>
                <p className="text-2xl font-bold text-green-400">+{analytics?.avg_profit_on_wins?.toFixed(2) || 0}%</p>
              </div>
              <div className="bg-gradient-to-br from-red-600/20 to-red-800/20 rounded-xl p-6 border border-red-500/30">
                <p className="text-red-400 text-sm mb-1">Avg Loss on Losses</p>
                <p className="text-2xl font-bold text-red-400">-{analytics?.avg_loss_on_losses?.toFixed(2) || 0}%</p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-800 mt-12 py-6">
        <div className="max-w-7xl mx-auto px-4 text-center text-gray-500 text-sm">
          Signal Quality Analyzer • Advanced Trading Signal Analysis System
        </div>
      </footer>
    </div>
  );
}

export default App;
