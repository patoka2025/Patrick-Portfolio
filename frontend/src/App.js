import React, { useState, useEffect, useCallback, useRef } from "react";
import "@/App.css";
import axios from "axios";
import { createChart } from "lightweight-charts";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  Bar,
  ReferenceLine,
  Area,
  Cell,
  Rectangle,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Check,
  X,
  AlertTriangle,
  Activity,
  BarChart3,
  Trash2,
  MousePointer,
  PenLine,
  ArrowUpDown,
  Bell,
  BellRing,
  Volume2,
  VolumeX,
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const CURRENCY_PAIRS = [
  "EUR/USD",
  "GBP/USD",
  "USD/JPY",
  "USD/CHF",
  "AUD/USD",
  "USD/CAD",
  "NZD/USD",
  "EUR/GBP",
  "XAU/USD",
];

const TIMEFRAMES = [
  { label: "1M", value: "1M" },
  { label: "5M", value: "5M" },
  { label: "15M", value: "15M" },
  { label: "1H", value: "1H" },
  { label: "4H", value: "4H" },
  { label: "1D", value: "1D" },
];

// Custom Candlestick Shape for Recharts
const Candlestick = (props) => {
  const { x, y, width, height, payload, minPrice, maxPrice } = props;
  const { open, close, high, low, is_current } = payload;
  
  if (!open || !close || !high || !low) return null;
  
  const isUp = close >= open;
  const color = isUp ? "#22c55e" : "#ef4444";
  
  // Thinner candle body for traditional look
  const candleWidth = Math.max(width * 0.5, 6);
  const wickWidth = 2;
  
  // Calculate price range for scaling
  const priceRange = maxPrice - minPrice || 1;
  const chartHeight = height;
  
  // Convert price to Y coordinate
  const priceToY = (price) => {
    return y + ((maxPrice - price) / priceRange) * chartHeight;
  };
  
  const candleX = x + (width - candleWidth) / 2;
  const wickX = x + width / 2;
  
  // Calculate positions based on actual OHLC values
  const highY = priceToY(high);
  const lowY = priceToY(low);
  const openY = priceToY(open);
  const closeY = priceToY(close);
  
  const bodyTop = Math.min(openY, closeY);
  const bodyBottom = Math.max(openY, closeY);
  const bodyHeight = Math.max(bodyBottom - bodyTop, 2);
  
  return (
    <g>
      {/* Upper wick (from high to top of body) */}
      <line
        x1={wickX}
        y1={highY}
        x2={wickX}
        y2={bodyTop}
        stroke={color}
        strokeWidth={wickWidth}
      />
      {/* Lower wick (from bottom of body to low) */}
      <line
        x1={wickX}
        y1={bodyBottom}
        x2={wickX}
        y2={lowY}
        stroke={color}
        strokeWidth={wickWidth}
      />
      {/* Candle body */}
      <rect
        x={candleX}
        y={bodyTop}
        width={candleWidth}
        height={bodyHeight}
        fill={isUp ? color : color}
        stroke={color}
        strokeWidth={1}
        rx={1}
      />
      {/* Pulsing glow effect for current candle */}
      {is_current && (
        <>
          <rect
            x={candleX - 4}
            y={bodyTop - 4}
            width={candleWidth + 8}
            height={bodyHeight + 8}
            fill="none"
            stroke={color}
            strokeWidth={2}
            opacity={0.7}
            rx={3}
          >
            <animate
              attributeName="opacity"
              values="0.7;0.3;0.7"
              dur="1.5s"
              repeatCount="indefinite"
            />
          </rect>
          {/* Live price indicator dot */}
          <circle
            cx={wickX}
            cy={closeY}
            r={4}
            fill={color}
          >
            <animate
              attributeName="r"
              values="4;6;4"
              dur="1s"
              repeatCount="indefinite"
            />
          </circle>
        </>
      )}
    </g>
  );
};

// TradingView-style Candlestick Chart with Volume, Drawing Tools, and Price Alerts
const CandlestickChart = ({ data, bollingerData, selectedPair, livePrice, onAlertCreate, priceAlerts = [], signalAlerts = [] }) => {
  const chartContainerRef = useRef(null);
  const volumeContainerRef = useRef(null);
  const chartRef = useRef(null);
  const volumeChartRef = useRef(null);
  const candlestickSeriesRef = useRef(null);
  const volumeSeriesRef = useRef(null);
  const bbUpperRef = useRef(null);
  const bbLowerRef = useRef(null);
  const bbMiddleRef = useRef(null);
  const drawnLinesRef = useRef([]);
  const alertLinesRef = useRef({});
  
  // Drawing tools state
  const [activeTool, setActiveTool] = useState('pointer');
  const [drawnLines, setDrawnLines] = useState([]);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [chartError, setChartError] = useState(null);
  const [chartLoading, setChartLoading] = useState(true);
  const [showSignalMarkers, setShowSignalMarkers] = useState(true);

  // Initialize charts
  useEffect(() => {
    if (!chartContainerRef.current || !volumeContainerRef.current) return;

    setChartLoading(true);
    setChartError(null);

    // Remove old charts
    if (chartRef.current) {
      try {
        chartRef.current.remove();
      } catch (e) {}
      chartRef.current = null;
    }
    if (volumeChartRef.current) {
      try {
        volumeChartRef.current.remove();
      } catch (e) {}
      volumeChartRef.current = null;
    }

    // Create main chart with custom localization to avoid locale issues
    let chart;
    let volumeChart;
    
    try {
      chart = createChart(chartContainerRef.current, {
        width: chartContainerRef.current.clientWidth,
        height: 350,
        layout: {
          background: { type: 'solid', color: 'transparent' },
          textColor: '#9ca3af',
        },
        grid: {
          vertLines: { color: '#374151', style: 1 },
          horzLines: { color: '#374151', style: 1 },
        },
        crosshair: {
          mode: 1,
          vertLine: { color: '#6b7280', width: 1, style: 2, labelBackgroundColor: '#374151' },
          horzLine: { color: '#6b7280', width: 1, style: 2, labelBackgroundColor: '#374151' },
        },
        rightPriceScale: {
          borderColor: '#374151',
          autoScale: true,
          scaleMargins: { top: 0.1, bottom: 0.1 },
          entireTextOnly: false,
        },
        timeScale: {
          borderColor: '#374151',
          timeVisible: true,
          secondsVisible: false,
          rightOffset: 5,
          barSpacing: 10,
          minBarSpacing: 5,
        },
        localization: {
          locale: 'en-US',
          dateFormat: 'yyyy-MM-dd',
        },
        handleScroll: true,
        handleScale: true,
      });
    } catch (err) {
      console.error('Error creating main chart:', err);
      setChartError('Failed to initialize chart. Please refresh the page.');
      setChartLoading(false);
      return;
    }

    chartRef.current = chart;
    setChartLoading(false);

    // Add candlestick series (v4 API)
    try {
      candlestickSeriesRef.current = chart.addCandlestickSeries({
        upColor: '#22c55e',
        downColor: '#ef4444',
        borderUpColor: '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor: '#22c55e',
        wickDownColor: '#ef4444',
      });

      // Add Bollinger Bands (v4 API)
      bbUpperRef.current = chart.addLineSeries({
        color: '#8b5cf6',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });

      bbLowerRef.current = chart.addLineSeries({
        color: '#8b5cf6',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });

      bbMiddleRef.current = chart.addLineSeries({
        color: '#a78bfa',
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
    } catch (err) {
      console.error('Error adding series:', err);
    }

    // Create volume chart
    try {
      volumeChart = createChart(volumeContainerRef.current, {
        width: volumeContainerRef.current.clientWidth,
        height: 80,
        layout: {
          background: { type: 'solid', color: 'transparent' },
          textColor: '#9ca3af',
        },
        grid: {
          vertLines: { color: '#374151', style: 1 },
          horzLines: { visible: false },
        },
        rightPriceScale: {
          borderColor: '#374151',
          scaleMargins: { top: 0.1, bottom: 0 },
        },
        timeScale: {
          visible: false,
        },
        crosshair: {
          mode: 0,
        },
      });

      volumeChartRef.current = volumeChart;

      // Add volume histogram (v4 API)
      volumeSeriesRef.current = volumeChart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceLineVisible: false,
        lastValueVisible: false,
      });
    } catch (err) {
      console.error('Error creating volume chart:', err);
    }

    // Sync time scales - wrapped in try-catch to handle errors gracefully
    try {
      chart.timeScale().subscribeVisibleTimeRangeChange(() => {
        try {
          const range = chart.timeScale().getVisibleRange();
          if (range && volumeChart) {
            volumeChart.timeScale().setVisibleRange(range);
          }
        } catch (e) {
          // Ignore sync errors
        }
      });
    } catch (e) {
      // Ignore subscription errors
    }

    // Handle resize
    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
        volumeChart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    // Clear drawn lines on pair change
    drawnLinesRef.current = [];
    setDrawnLines([]);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
      if (volumeChartRef.current) {
        volumeChartRef.current.remove();
        volumeChartRef.current = null;
      }
    };
  }, [selectedPair]);

  // Update data
  useEffect(() => {
    if (!candlestickSeriesRef.current || !data || data.length === 0) return;

    try {
      // Filter out invalid candles and convert to lightweight-charts format
      const candleData = data
        .filter(candle => candle.time && candle.open != null && candle.high != null && candle.low != null && candle.close != null)
        .map(candle => ({
          time: Math.floor(new Date(candle.time).getTime() / 1000),
          open: Number(candle.open),
          high: Number(candle.high),
          low: Number(candle.low),
          close: Number(candle.close),
        }));

      if (candleData.length > 0) {
        candlestickSeriesRef.current.setData(candleData);
      }

      // Update Bollinger Bands
      if (bollingerData && bollingerData.length > 0 && bbUpperRef.current) {
        const bbUpper = bollingerData.map((bb, i) => ({
          time: Math.floor(new Date(data[i]?.time || Date.now()).getTime() / 1000),
          value: bb.upper,
        })).filter(d => d.value);

        const bbLower = bollingerData.map((bb, i) => ({
          time: Math.floor(new Date(data[i]?.time || Date.now()).getTime() / 1000),
          value: bb.lower,
        })).filter(d => d.value);

        const bbMiddle = bollingerData.map((bb, i) => ({
          time: Math.floor(new Date(data[i]?.time || Date.now()).getTime() / 1000),
          value: bb.middle,
        })).filter(d => d.value);

        bbUpperRef.current.setData(bbUpper);
        bbLowerRef.current.setData(bbLower);
        bbMiddleRef.current.setData(bbMiddle);
      }

      // Update volume data - generate synthetic volume based on price movement
      if (volumeSeriesRef.current) {
        const volumeData = data.map((candle, i) => {
          const prevCandle = data[i - 1];
          const priceChange = prevCandle ? Math.abs(candle.close - prevCandle.close) : 0;
          const baseVolume = 1000000;
          const volume = baseVolume + (priceChange * 10000000);
          const isUp = candle.close >= candle.open;
          
          return {
            time: Math.floor(new Date(candle.time).getTime() / 1000),
            value: volume,
            color: isUp ? 'rgba(34, 197, 94, 0.6)' : 'rgba(239, 68, 68, 0.6)',
          };
        });
        volumeSeriesRef.current.setData(volumeData);
      }

      // Fit content with proper scaling
      if (chartRef.current) {
        // First fit content to time scale
        chartRef.current.timeScale().fitContent();
        
        // Then ensure price scale is properly auto-scaled
        try {
          const priceScale = chartRef.current.priceScale('right');
          if (priceScale) {
            priceScale.applyOptions({
              autoScale: true,
              scaleMargins: { top: 0.1, bottom: 0.1 },
            });
          }
        } catch (e) {
          // Ignore price scale errors
        }
      }
      if (volumeChartRef.current) {
        volumeChartRef.current.timeScale().fitContent();
      }
    } catch (err) {
      console.error('Chart data error:', err);
    }
  }, [data, bollingerData]);

  // Update live price
  useEffect(() => {
    if (!candlestickSeriesRef.current || !data || data.length === 0 || !livePrice) return;

    try {
      const lastCandle = data[data.length - 1];
      if (lastCandle) {
        candlestickSeriesRef.current.update({
          time: Math.floor(new Date(lastCandle.time).getTime() / 1000),
          open: lastCandle.open,
          high: Math.max(lastCandle.high, livePrice),
          low: Math.min(lastCandle.low, livePrice),
          close: livePrice,
        });
      }
    } catch (err) {
      // Ignore
    }
  }, [livePrice, data]);

  // Update signal markers on chart
  useEffect(() => {
    if (!candlestickSeriesRef.current || !data || data.length === 0 || !showSignalMarkers) return;

    try {
      // Get the current pair's signal alerts
      const currentPairSignals = signalAlerts.filter(alert => alert.pair === selectedPair);
      
      if (currentPairSignals.length === 0) {
        // Clear markers if no signals
        candlestickSeriesRef.current.setMarkers([]);
        return;
      }

      // Get the last candle time for placing markers
      const lastCandle = data[data.length - 1];
      const lastCandleTime = Math.floor(new Date(lastCandle.time).getTime() / 1000);

      // Create markers for each signal
      const markers = currentPairSignals.map(alert => {
        const isBuy = alert.signal?.includes('BUY');
        const isStrong = alert.signal?.includes('STRONG');
        
        return {
          time: lastCandleTime,
          position: isBuy ? 'belowBar' : 'aboveBar',
          color: isBuy ? '#22c55e' : '#ef4444',
          shape: isBuy ? 'arrowUp' : 'arrowDown',
          text: `${isStrong ? '⭐ ' : ''}${alert.signal} ${alert.strength}%`,
          size: isStrong ? 3 : 2,
        };
      });

      candlestickSeriesRef.current.setMarkers(markers);
    } catch (err) {
      console.error('Error setting signal markers:', err);
    }
  }, [signalAlerts, selectedPair, data, showSignalMarkers]);

  // Add horizontal support/resistance line with optional alert
  const addHorizontalLine = (price, label, color = '#f59e0b', alertType = 'level') => {
    if (!candlestickSeriesRef.current) return;
    
    const line = candlestickSeriesRef.current.createPriceLine({
      price: price,
      color: color,
      lineWidth: 2,
      lineStyle: 0,
      axisLabelVisible: true,
      title: label,
    });
    
    const lineData = { type: 'horizontal', line, price, label, color, alertType };
    drawnLinesRef.current.push(lineData);
    setDrawnLines([...drawnLinesRef.current]);
    
    // Create price alert if alerts are enabled
    if (alertsEnabled && onAlertCreate) {
      const direction = alertType === 'support' ? 'below' : alertType === 'resistance' ? 'above' : 'both';
      onAlertCreate({
        pair: selectedPair,
        price: price,
        alert_type: alertType,
        direction: direction,
        label: `${label} @ ${price.toFixed(5)}`
      });
    }
  };

  // Add support line at recent low
  const addSupportLine = () => {
    if (!data || data.length === 0) return;
    const recentLow = Math.min(...data.slice(-20).map(d => d.low));
    addHorizontalLine(recentLow, 'Support', '#22c55e', 'support');
  };

  // Add resistance line at recent high
  const addResistanceLine = () => {
    if (!data || data.length === 0) return;
    const recentHigh = Math.max(...data.slice(-20).map(d => d.high));
    addHorizontalLine(recentHigh, 'Resistance', '#ef4444', 'resistance');
  };

  // Add custom horizontal line
  const addCustomLine = () => {
    if (!data || data.length === 0) return;
    const currentPrice = data[data.length - 1]?.close;
    if (currentPrice) {
      addHorizontalLine(currentPrice, 'Level', '#f59e0b', 'level');
    }
  };

  // Clear all drawn lines
  const clearAllLines = () => {
    drawnLinesRef.current.forEach(item => {
      if (item.type === 'horizontal' && candlestickSeriesRef.current) {
        try {
          candlestickSeriesRef.current.removePriceLine(item.line);
        } catch (e) {
          // Ignore removal errors
        }
      }
    });
    drawnLinesRef.current = [];
    setDrawnLines([]);
  };

  // Remove specific line
  const removeLine = (index) => {
    const item = drawnLinesRef.current[index];
    if (item && item.type === 'horizontal' && candlestickSeriesRef.current) {
      try {
        candlestickSeriesRef.current.removePriceLine(item.line);
      } catch (e) {
        // Ignore
      }
    }
    drawnLinesRef.current.splice(index, 1);
    setDrawnLines([...drawnLinesRef.current]);
  };

  // Show error state
  if (chartError) {
    return (
      <div className="space-y-2" data-testid="enhanced-chart">
        <div className="bg-red-900/30 border border-red-700 rounded-lg p-8 text-center">
          <AlertTriangle className="w-12 h-12 mx-auto mb-4 text-red-500" />
          <h3 className="text-lg font-semibold text-red-400 mb-2">Chart Error</h3>
          <p className="text-gray-400 text-sm">{chartError}</p>
          <Button 
            className="mt-4 bg-red-700 hover:bg-red-600"
            onClick={() => window.location.reload()}
          >
            Refresh Page
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="enhanced-chart">
      {/* Loading indicator */}
      {chartLoading && (
        <div className="absolute inset-0 bg-gray-900/80 flex items-center justify-center z-10 rounded-lg">
          <div className="text-center">
            <Activity className="w-8 h-8 animate-spin mx-auto mb-2 text-blue-500" />
            <p className="text-sm text-gray-400">Loading chart...</p>
          </div>
        </div>
      )}
      
      {/* Drawing Tools Toolbar */}
      <div className="flex items-center justify-between bg-gray-800/50 rounded-lg p-2">
        <div className="flex items-center gap-1">
          <span className="text-xs text-gray-400 mr-2">Drawing Tools:</span>
          <Button
            size="sm"
            className={`px-2 py-1 text-xs ${activeTool === 'pointer' ? 'bg-blue-600' : 'bg-gray-700'}`}
            onClick={() => setActiveTool('pointer')}
            title="Pointer"
            data-testid="tool-pointer"
          >
            <MousePointer className="w-4 h-4" />
          </Button>
          <Button
            size="sm"
            className="px-2 py-1 text-xs bg-green-700 hover:bg-green-600"
            onClick={addSupportLine}
            title="Add Support Line"
            data-testid="add-support-btn"
          >
            <ArrowUpDown className="w-4 h-4 mr-1" />
            Support
          </Button>
          <Button
            size="sm"
            className="px-2 py-1 text-xs bg-red-700 hover:bg-red-600"
            onClick={addResistanceLine}
            title="Add Resistance Line"
            data-testid="add-resistance-btn"
          >
            <ArrowUpDown className="w-4 h-4 mr-1" />
            Resistance
          </Button>
          <Button
            size="sm"
            className="px-2 py-1 text-xs bg-yellow-700 hover:bg-yellow-600"
            onClick={addCustomLine}
            title="Add Price Level"
            data-testid="add-level-btn"
          >
            <PenLine className="w-4 h-4 mr-1" />
            Level
          </Button>
          {/* Reset Zoom Button */}
          <Button
            size="sm"
            className="px-2 py-1 text-xs bg-blue-700 hover:bg-blue-600"
            onClick={() => {
              if (chartRef.current) {
                chartRef.current.timeScale().fitContent();
                try {
                  const priceScale = chartRef.current.priceScale('right');
                  if (priceScale) {
                    priceScale.applyOptions({ autoScale: true });
                  }
                } catch (e) {}
              }
            }}
            title="Reset Zoom / Fit Content"
            data-testid="reset-zoom-btn"
          >
            <Activity className="w-4 h-4 mr-1" />
            Reset
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {/* Signal Markers Toggle */}
          <Button
            size="sm"
            className={`px-2 py-1 text-xs ${showSignalMarkers ? 'bg-cyan-600 hover:bg-cyan-500' : 'bg-gray-700 hover:bg-gray-600'}`}
            onClick={() => setShowSignalMarkers(!showSignalMarkers)}
            title={showSignalMarkers ? "Signal Markers ON - Click to Hide" : "Signal Markers OFF - Click to Show"}
            data-testid="toggle-signals-btn"
          >
            <TrendingUp className="w-4 h-4 mr-1" />
            Signals
          </Button>
          {/* Alerts Toggle */}
          <Button
            size="sm"
            className={`px-2 py-1 text-xs ${alertsEnabled ? 'bg-purple-600 hover:bg-purple-500' : 'bg-gray-700 hover:bg-gray-600'}`}
            onClick={() => setAlertsEnabled(!alertsEnabled)}
            title={alertsEnabled ? "Alerts Enabled - Click to Disable" : "Alerts Disabled - Click to Enable"}
            data-testid="toggle-alerts-btn"
          >
            {alertsEnabled ? <Bell className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </Button>
          {drawnLines.length > 0 && (
            <span className="text-xs text-gray-400">{drawnLines.length} line(s)</span>
          )}
          <Button
            size="sm"
            className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600"
            onClick={clearAllLines}
            title="Clear All Lines"
            data-testid="clear-lines-btn"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Clear
          </Button>
        </div>
      </div>

      {/* Main Candlestick Chart */}
      <div 
        ref={chartContainerRef} 
        className="w-full h-[350px] rounded-lg overflow-hidden" 
        data-testid="candlestick-chart"
      />
      
      {/* Volume Chart */}
      <div className="bg-gray-800/30 rounded-lg p-1">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider">Volume</span>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500/60 rounded"></span>
              <span className="text-gray-400">Buy</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-red-500/60 rounded"></span>
              <span className="text-gray-400">Sell</span>
            </span>
          </div>
        </div>
        <div 
          ref={volumeContainerRef} 
          className="w-full h-[80px]" 
          data-testid="volume-chart"
        />
      </div>

      {/* Drawn Lines List */}
      {drawnLines.length > 0 && (
        <div className="bg-gray-800/30 rounded-lg p-2">
          <div className="text-[10px] text-gray-400 uppercase tracking-wider mb-2">Active Lines</div>
          <div className="flex flex-wrap gap-2">
            {drawnLines.map((item, idx) => (
              <div 
                key={idx} 
                className="flex items-center gap-2 bg-gray-700/50 rounded px-2 py-1"
                data-testid={`drawn-line-${idx}`}
              >
                <span 
                  className="w-3 h-0.5 rounded" 
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-xs">{item.label}</span>
                <span className="text-xs text-gray-400">@ {item.price?.toFixed(5)}</span>
                <button 
                  className="text-gray-400 hover:text-red-400 transition-colors"
                  onClick={() => removeLine(idx)}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// RSI Chart Component
const RSIChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const chartData = data.map((d) => ({
    time: new Date(d.time).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    value: d.value,
  }));

  return (
    <ResponsiveContainer width="100%" height={120}>
      <ComposedChart data={chartData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
        <XAxis
          dataKey="time"
          tick={{ fill: "#9ca3af", fontSize: 9 }}
          tickLine={{ stroke: "#374151" }}
          interval={Math.floor(chartData.length / 6)}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: "#9ca3af", fontSize: 9 }}
          tickLine={{ stroke: "#374151" }}
          ticks={[0, 25, 50, 75, 100]}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "#1f2937",
            border: "1px solid #374151",
            borderRadius: "8px",
          }}
        />
        <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
        <ReferenceLine y={30} stroke="#22c55e" strokeDasharray="3 3" />
        <Area
          type="monotone"
          dataKey="value"
          stroke="#8b5cf6"
          fill="rgba(139, 92, 246, 0.3)"
          strokeWidth={2}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
};

// MACD Chart Component
const MACDChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const chartData = data.map((d) => ({
    time: new Date(d.time).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    macd: d.macd * 10000,
    signal: d.signal * 10000,
    histogram: d.histogram * 10000,
    histColor: d.histogram >= 0 ? "#22c55e" : "#ef4444",
  }));

  return (
    <ResponsiveContainer width="100%" height={120}>
      <ComposedChart data={chartData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
        <XAxis
          dataKey="time"
          tick={{ fill: "#9ca3af", fontSize: 9 }}
          tickLine={{ stroke: "#374151" }}
          interval={Math.floor(chartData.length / 6)}
        />
        <YAxis tick={{ fill: "#9ca3af", fontSize: 9 }} tickLine={{ stroke: "#374151" }} />
        <Tooltip
          contentStyle={{
            backgroundColor: "#1f2937",
            border: "1px solid #374151",
            borderRadius: "8px",
          }}
        />
        <ReferenceLine y={0} stroke="#6b7280" />
        <Bar dataKey="histogram" fill="#22c55e" />
        <Line type="monotone" dataKey="macd" stroke="#3b82f6" strokeWidth={2} dot={false} />
        <Line
          type="monotone"
          dataKey="signal"
          stroke="#f59e0b"
          strokeWidth={2}
          dot={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
};

// Stochastic Chart Component
const StochasticChart = ({ data }) => {
  if (!data || data.length === 0) return null;

  const chartData = data.map((d) => ({
    time: new Date(d.time).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    k: d.k,
    d: d.d,
  }));

  return (
    <ResponsiveContainer width="100%" height={120}>
      <ComposedChart data={chartData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
        <XAxis
          dataKey="time"
          tick={{ fill: "#9ca3af", fontSize: 9 }}
          tickLine={{ stroke: "#374151" }}
          interval={Math.floor(chartData.length / 6)}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: "#9ca3af", fontSize: 9 }}
          tickLine={{ stroke: "#374151" }}
          ticks={[0, 20, 50, 80, 100]}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "#1f2937",
            border: "1px solid #374151",
            borderRadius: "8px",
          }}
        />
        <ReferenceLine y={80} stroke="#ef4444" strokeDasharray="3 3" />
        <ReferenceLine y={20} stroke="#22c55e" strokeDasharray="3 3" />
        <Line type="monotone" dataKey="k" stroke="#3b82f6" strokeWidth={2} dot={false} name="%K" />
        <Line type="monotone" dataKey="d" stroke="#f59e0b" strokeWidth={2} dot={false} name="%D" />
      </ComposedChart>
    </ResponsiveContainer>
  );
};

function App() {
  const [selectedPair, setSelectedPair] = useState("EUR/USD");
  const [timeframe, setTimeframe] = useState("1H");
  const [candles, setCandles] = useState([]);
  const [indicators, setIndicators] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [signals, setSignals] = useState([]);
  const [stats, setStats] = useState({ win_rate: 100, total_pips: 0 });
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("signals");
  const [activeIndicator, setActiveIndicator] = useState("rsi");
  const [liveRate, setLiveRate] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [signalAlerts, setSignalAlerts] = useState([]);
  const [showAlerts, setShowAlerts] = useState(true);
  const [alertPrices, setAlertPrices] = useState({}); // Store live prices for each pair
  const [priceChanges, setPriceChanges] = useState({}); // Track price direction changes

  // Signal form state
  const [signalType, setSignalType] = useState("BUY");
  const [entryPrice, setEntryPrice] = useState("");
  const [targetPips, setTargetPips] = useState("50");
  const [stopLossPips, setStopLossPips] = useState("30");

  // Signal History state
  const [signalHistory, setSignalHistory] = useState([]);
  const [historyStats, setHistoryStats] = useState({
    total_signals: 0,
    active: 0,
    won: 0,
    lost: 0,
    expired: 0,
    win_rate: 0,
    total_pips: 0
  });
  const [historyFilter, setHistoryFilter] = useState("ALL");
  const [showHistory, setShowHistory] = useState(false);

  // Analytics state
  const [analytics, setAnalytics] = useState(null);
  const [showAnalytics, setShowAnalytics] = useState(false);

  // Price Alerts state
  const [priceAlerts, setPriceAlerts] = useState([]);
  const [triggeredAlerts, setTriggeredAlerts] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioRef = useRef(null);

  // Create audio element for alert sound
  useEffect(() => {
    // Create a simple beep sound using Web Audio API
    const createBeep = () => {
      try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.value = 880; // A5 note
        oscillator.type = 'sine';
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.5);
      } catch (e) {
        console.log('Audio not supported');
      }
    };
    audioRef.current = createBeep;
  }, []);

  // Play alert sound
  const playAlertSound = useCallback(() => {
    if (soundEnabled && audioRef.current) {
      audioRef.current();
    }
  }, [soundEnabled]);

  // Create a price alert
  const createPriceAlert = useCallback(async (alertData) => {
    try {
      const response = await axios.post(`${API}/price-alerts`, alertData);
      if (response.data.success) {
        fetchPriceAlerts();
      }
    } catch (error) {
      console.error("Error creating price alert:", error);
    }
  }, []);

  // Fetch price alerts
  const fetchPriceAlerts = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/price-alerts?pair=${selectedPair}`);
      if (response.data.alerts) {
        setPriceAlerts(response.data.alerts);
      }
    } catch (error) {
      console.error("Error fetching price alerts:", error);
    }
  }, [selectedPair]);

  // Check price alerts
  const checkPriceAlerts = useCallback(async () => {
    try {
      const response = await axios.post(`${API}/price-alerts/check`);
      if (response.data.triggered && response.data.triggered.length > 0) {
        // New alerts triggered!
        setTriggeredAlerts(prev => [...response.data.triggered, ...prev].slice(0, 10));
        
        // Play sound for each triggered alert
        response.data.triggered.forEach(() => {
          playAlertSound();
        });
        
        // Refresh alerts list
        fetchPriceAlerts();
      }
    } catch (error) {
      console.error("Error checking price alerts:", error);
    }
  }, [playAlertSound, fetchPriceAlerts]);

  // Delete a price alert
  const deletePriceAlert = useCallback(async (alertId) => {
    try {
      await axios.delete(`${API}/price-alerts/${alertId}`);
      fetchPriceAlerts();
    } catch (error) {
      console.error("Error deleting price alert:", error);
    }
  }, [fetchPriceAlerts]);

  // Fetch signal history
  const fetchSignalHistory = useCallback(async () => {
    try {
      const [historyRes, statsRes] = await Promise.all([
        axios.get(`${API}/signal-history?limit=50&outcome=${historyFilter}`),
        axios.get(`${API}/signal-history/stats`)
      ]);
      if (historyRes.data.signals) {
        setSignalHistory(historyRes.data.signals);
      }
      if (statsRes.data) {
        setHistoryStats(statsRes.data);
      }
    } catch (error) {
      console.error("Error fetching signal history:", error);
    }
  }, [historyFilter]);

  // Fetch analytics
  const fetchAnalytics = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signal-history/analytics`);
      if (response.data) {
        setAnalytics(response.data);
      }
    } catch (error) {
      console.error("Error fetching analytics:", error);
    }
  }, []);

  // Track a signal alert
  const trackSignal = useCallback(async (alert) => {
    try {
      await axios.post(`${API}/signal-history/track`, alert);
      fetchSignalHistory();
    } catch (error) {
      console.error("Error tracking signal:", error);
    }
  }, [fetchSignalHistory]);

  // Check outcomes for active signals
  const checkOutcomes = useCallback(async () => {
    try {
      await axios.post(`${API}/signal-history/check-outcomes`);
      fetchSignalHistory();
    } catch (error) {
      console.error("Error checking outcomes:", error);
    }
  }, [fetchSignalHistory]);

  // Fetch signal alerts from all pairs
  const fetchSignalAlerts = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/signal-alerts`);
      if (response.data.alerts) {
        setSignalAlerts(response.data.alerts);
        // Initialize prices from alerts
        const prices = {};
        response.data.alerts.forEach(alert => {
          prices[alert.pair] = alert.price;
        });
        setAlertPrices(prev => ({ ...prev, ...prices }));
      }
    } catch (error) {
      console.error("Error fetching signal alerts:", error);
    }
  }, []);

  // Fetch live prices for all alert pairs (fast updates)
  const fetchAllLivePrices = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/live-rates`);
      if (response.data.rates) {
        const newPrices = response.data.rates;
        
        setAlertPrices(prevPrices => {
          // Calculate price changes (up/down)
          const changes = {};
          Object.keys(newPrices).forEach(pair => {
            const oldPrice = prevPrices[pair];
            const newPrice = newPrices[pair];
            if (oldPrice && newPrice) {
              if (newPrice > oldPrice) changes[pair] = 'up';
              else if (newPrice < oldPrice) changes[pair] = 'down';
              else changes[pair] = 'neutral';
            }
          });
          setPriceChanges(changes);
          return newPrices;
        });
      }
    } catch (error) {
      console.error("Error fetching live prices:", error);
    }
  }, []);

  // Fetch full data (candles, indicators, etc.)
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const pairParam = selectedPair.replace("/", "-");

      const [candlesRes, indicatorsRes, analysisRes, signalsRes, statsRes] =
        await Promise.all([
          axios.get(`${API}/candles/${pairParam}?timeframe=${timeframe}`),
          axios.get(`${API}/indicators/${pairParam}?timeframe=${timeframe}`),
          axios.get(`${API}/analysis/${pairParam}?timeframe=${timeframe}`),
          axios.get(`${API}/signals`),
          axios.get(`${API}/stats`),
        ]);

      setCandles(candlesRes.data.candles);
      setIndicators(indicatorsRes.data);
      setAnalysis(analysisRes.data);
      setSignals(signalsRes.data);
      setStats(statsRes.data);
      
      // Set live rate from API
      if (candlesRes.data.live_rate) {
        setLiveRate(candlesRes.data.live_rate);
        setLastUpdate(new Date());
      }

      if (candlesRes.data.live_rate) {
        const decimals = selectedPair.includes("JPY") ? 3 : 5;
        setEntryPrice(candlesRes.data.live_rate.toFixed(decimals));
      } else if (candlesRes.data.candles.length > 0) {
        setEntryPrice(
          candlesRes.data.candles[candlesRes.data.candles.length - 1].close.toFixed(5)
        );
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    }
    setLoading(false);
  }, [selectedPair, timeframe]);

  // Fetch only live price (faster updates for current candle)
  const fetchLivePrice = useCallback(async () => {
    try {
      const pairParam = selectedPair.replace("/", "-");
      const response = await axios.get(`${API}/live-rate/${pairParam}`);
      
      if (response.data.rate) {
        const newRate = response.data.rate;
        setLiveRate(newRate);
        setLastUpdate(new Date());
        
        // Update entry price
        const decimals = selectedPair.includes("JPY") || selectedPair.includes("XAU") ? 2 : 5;
        setEntryPrice(newRate.toFixed(decimals));
        
        // Update current candle with new live price
        setCandles(prevCandles => {
          if (!prevCandles || prevCandles.length === 0) return prevCandles;
          
          const updatedCandles = [...prevCandles];
          const currentCandle = { ...updatedCandles[updatedCandles.length - 1] };
          
          // Update close price
          currentCandle.close = newRate;
          // Update high if new price is higher
          currentCandle.high = Math.max(currentCandle.high, newRate);
          // Update low if new price is lower
          currentCandle.low = Math.min(currentCandle.low, newRate);
          currentCandle.is_current = true;
          
          updatedCandles[updatedCandles.length - 1] = currentCandle;
          return updatedCandles;
        });
      }
    } catch (error) {
      console.error("Error fetching live price:", error);
    }
  }, [selectedPair]);

  // Full data refresh every 30 seconds
  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Live price update every 3 seconds (for active current candle)
  useEffect(() => {
    const liveInterval = setInterval(fetchLivePrice, 3000);
    return () => clearInterval(liveInterval);
  }, [fetchLivePrice]);

  // Fetch signal alerts every 15 seconds
  useEffect(() => {
    fetchSignalAlerts();
    const alertInterval = setInterval(fetchSignalAlerts, 15000);
    return () => clearInterval(alertInterval);
  }, [fetchSignalAlerts]);

  // Update live prices for alerts every 2 seconds
  useEffect(() => {
    fetchAllLivePrices();
    const priceInterval = setInterval(fetchAllLivePrices, 2000);
    return () => clearInterval(priceInterval);
  }, [fetchAllLivePrices]);

  // Fetch signal history on mount and when filter changes
  useEffect(() => {
    fetchSignalHistory();
  }, [fetchSignalHistory]);

  // Check outcomes every 30 seconds
  useEffect(() => {
    const outcomeInterval = setInterval(checkOutcomes, 30000);
    return () => clearInterval(outcomeInterval);
  }, [checkOutcomes]);

  // Fetch analytics when showAnalytics changes
  useEffect(() => {
    if (showAnalytics) {
      fetchAnalytics();
    }
  }, [showAnalytics, fetchAnalytics]);

  // Fetch price alerts on pair change
  useEffect(() => {
    fetchPriceAlerts();
  }, [fetchPriceAlerts]);

  // Check price alerts every 5 seconds
  useEffect(() => {
    const alertCheckInterval = setInterval(checkPriceAlerts, 5000);
    return () => clearInterval(alertCheckInterval);
  }, [checkPriceAlerts]);

  // Clear triggered alerts after 30 seconds
  useEffect(() => {
    if (triggeredAlerts.length > 0) {
      const timeout = setTimeout(() => {
        setTriggeredAlerts([]);
      }, 30000);
      return () => clearTimeout(timeout);
    }
  }, [triggeredAlerts]);

  const createSignal = async () => {
    try {
      await axios.post(`${API}/signals`, {
        pair: selectedPair,
        signal_type: signalType,
        entry_price: parseFloat(entryPrice),
        target_pips: parseFloat(targetPips),
        stop_loss_pips: parseFloat(stopLossPips),
      });
      fetchData();
    } catch (error) {
      console.error("Error creating signal:", error);
    }
  };

  const deleteSignal = async (signalId) => {
    try {
      await axios.delete(`${API}/signals/${signalId}`);
      fetchData();
    } catch (error) {
      console.error("Error deleting signal:", error);
    }
  };

  const closeSignal = async (signalId, status, pips) => {
    try {
      await axios.patch(`${API}/signals/${signalId}`, { status, pips });
      fetchData();
    } catch (error) {
      console.error("Error closing signal:", error);
    }
  };

  const getSignalColor = (signal) => {
    if (signal === "overbought") return "text-red-400";
    if (signal === "oversold") return "text-green-400";
    if (signal === "bullish") return "text-green-400";
    if (signal === "bearish") return "text-red-400";
    return "text-yellow-400";
  };

  const getTrendIcon = (trend) => {
    if (trend === "uptrend") return <TrendingUp className="w-4 h-4 text-green-400" />;
    if (trend === "downtrend") return <TrendingDown className="w-4 h-4 text-red-400" />;
    return <Minus className="w-4 h-4 text-yellow-400" />;
  };

  const currentPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;

  return (
    <div className="min-h-screen bg-gray-950 text-white" data-testid="app-container">
      {/* Header */}
      <header className="border-b border-gray-800 px-6 py-3" data-testid="header">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-gradient-to-br from-green-400 to-blue-500 rounded-lg flex items-center justify-center">
                <Activity className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold">PatrickForexSignal</span>
            </div>

            <Select value={selectedPair} onValueChange={setSelectedPair}>
              <SelectTrigger
                className="w-32 bg-gray-800 border-gray-700"
                data-testid="pair-selector"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-gray-800 border-gray-700">
                {CURRENCY_PAIRS.map((pair) => (
                  <SelectItem key={pair} value={pair}>
                    {pair}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-1" data-testid="timeframe-buttons">
              {TIMEFRAMES.map((tf) => (
                <Button
                  key={tf.value}
                  variant={timeframe === tf.value ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setTimeframe(tf.value)}
                  className={`px-3 ${
                    timeframe === tf.value
                      ? "bg-blue-600 hover:bg-blue-700"
                      : "text-gray-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </Button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchData}
              className="border-green-500 text-green-500 hover:bg-green-500/20"
              data-testid="refresh-chart-btn"
            >
              {loading ? "Loading..." : "REFRESH CHART"}
            </Button>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-xs text-gray-400 flex items-center gap-2">
                {selectedPair}
                <span className="flex items-center gap-1 bg-green-500/20 text-green-400 px-2 py-0.5 rounded text-[10px] font-semibold">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                  LIVE
                </span>
              </div>
              <div className="text-2xl font-bold font-mono" data-testid="current-price">
                {liveRate ? (selectedPair.includes("JPY") ? liveRate.toFixed(3) : liveRate.toFixed(5)) : currentPrice.toFixed(5)}
              </div>
              <div className="text-xs text-gray-500">
                {lastUpdate ? `Updated ${Math.floor((Date.now() - lastUpdate) / 1000)}s ago` : "Updates every 10s"}
              </div>
            </div>

            <div className="flex gap-4">
              <div className="text-center px-4 py-1 bg-gray-800 rounded-lg">
                <div className="text-xs text-gray-400">Win Rate</div>
                <div className="text-lg font-bold text-green-400" data-testid="win-rate">
                  {stats.win_rate}%
                </div>
              </div>
              <div className="text-center px-4 py-1 bg-gray-800 rounded-lg">
                <div className="text-xs text-gray-400">Pips</div>
                <div
                  className={`text-lg font-bold ${
                    stats.total_pips >= 0 ? "text-green-400" : "text-red-400"
                  }`}
                  data-testid="total-pips"
                >
                  {stats.total_pips >= 0 ? "+" : ""}
                  {stats.total_pips}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Main Chart Area */}
        <div className="flex-1 p-4">
          {/* Candlestick Chart with Bollinger Bands */}
          <div
            className="bg-gray-900 rounded-lg p-4 mb-4 border border-gray-800"
            data-testid="main-chart"
          >
            <CandlestickChart 
              data={candles} 
              bollingerData={indicators?.bollinger} 
              selectedPair={selectedPair} 
              livePrice={liveRate}
              onAlertCreate={createPriceAlert}
              priceAlerts={priceAlerts}
              signalAlerts={signalAlerts}
            />
          </div>

          {/* Triggered Alerts Notification */}
          {triggeredAlerts.length > 0 && (
            <div className="fixed top-4 right-4 z-50 space-y-2 max-w-sm" data-testid="triggered-alerts">
              {triggeredAlerts.map((alert, idx) => (
                <div 
                  key={alert.id || idx}
                  className="bg-gradient-to-r from-purple-900 to-indigo-900 border-2 border-purple-500 rounded-lg p-4 shadow-2xl animate-pulse"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <BellRing className="w-5 h-5 text-yellow-400 animate-bounce" />
                    <span className="font-bold text-yellow-400">PRICE ALERT!</span>
                  </div>
                  <div className="text-lg font-bold">{alert.pair}</div>
                  <div className="text-sm text-gray-300">
                    {alert.label} triggered at {alert.current_price?.toFixed(5)}
                  </div>
                  <div className="text-xs text-gray-400 mt-1">
                    Alert: {alert.alert_price?.toFixed(5)} | Direction: {alert.direction}
                  </div>
                  <Button
                    size="sm"
                    className="mt-2 w-full bg-gray-700 hover:bg-gray-600 text-xs"
                    onClick={() => setTriggeredAlerts(prev => prev.filter((_, i) => i !== idx))}
                  >
                    Dismiss
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Indicator Tabs */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            {/* RSI Chart */}
            <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="rsi-chart">
              <h3 className="text-sm font-semibold text-gray-400 mb-2">RSI (14)</h3>
              <RSIChart data={indicators?.rsi} />
            </div>

            {/* MACD Chart */}
            <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="macd-chart">
              <h3 className="text-sm font-semibold text-gray-400 mb-2">MACD (12, 26, 9)</h3>
              <MACDChart data={indicators?.macd} />
            </div>
          </div>

          {/* New Indicators Row - Bollinger & Stochastic */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            {/* Stochastic Chart */}
            <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="stochastic-chart">
              <h3 className="text-sm font-semibold text-gray-400 mb-2">Stochastic (14, 3, 3)</h3>
              <StochasticChart data={indicators?.stochastic} />
            </div>

            {/* Bollinger Band Info */}
            <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="bollinger-info">
              <h3 className="text-sm font-semibold text-gray-400 mb-2">Bollinger Bands (20, 2)</h3>
              {analysis && (
                <div className="space-y-3 mt-4">
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400 text-sm">Upper Band</span>
                    <span className="text-purple-400 font-mono">
                      {analysis.bollinger_upper?.toFixed(5)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400 text-sm">Middle (SMA)</span>
                    <span className="text-purple-300 font-mono">
                      {analysis.bollinger_middle?.toFixed(5)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400 text-sm">Lower Band</span>
                    <span className="text-purple-400 font-mono">
                      {analysis.bollinger_lower?.toFixed(5)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-gray-700">
                    <span className="text-gray-400 text-sm">Signal</span>
                    <Badge
                      className={`${
                        analysis.bollinger_signal === "overbought"
                          ? "bg-red-500/20 text-red-400"
                          : analysis.bollinger_signal === "oversold"
                          ? "bg-green-500/20 text-green-400"
                          : "bg-yellow-500/20 text-yellow-400"
                      }`}
                    >
                      {analysis.bollinger_signal}
                    </Badge>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Signals Table */}
          <div className="bg-gray-900 rounded-lg border border-gray-800" data-testid="signals-section">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="bg-transparent border-b border-gray-800 w-full justify-start rounded-none h-auto p-0">
                <TabsTrigger
                  value="signals"
                  className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-blue-500 rounded-none px-6 py-3"
                >
                  Signals
                </TabsTrigger>
                <TabsTrigger
                  value="analytics"
                  className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-blue-500 rounded-none px-6 py-3"
                >
                  Analytics
                </TabsTrigger>
              </TabsList>

              <TabsContent value="signals" className="p-4">
                <div className="overflow-x-auto">
                  <table className="w-full" data-testid="signals-table">
                    <thead>
                      <tr className="text-gray-400 text-sm border-b border-gray-800">
                        <th className="text-left py-3 px-4">PAIR</th>
                        <th className="text-left py-3 px-4">TYPE</th>
                        <th className="text-left py-3 px-4">ENTRY</th>
                        <th className="text-left py-3 px-4">SCORE</th>
                        <th className="text-left py-3 px-4">STATUS</th>
                        <th className="text-left py-3 px-4">PIPS</th>
                        <th className="text-left py-3 px-4">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {signals.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="text-center py-8 text-gray-500">
                            No signals yet. Create your first signal!
                          </td>
                        </tr>
                      ) : (
                        signals.map((signal) => (
                          <tr
                            key={signal.id}
                            className="border-b border-gray-800 hover:bg-gray-800/50"
                            data-testid={`signal-row-${signal.id}`}
                          >
                            <td className="py-3 px-4 font-medium">{signal.pair}</td>
                            <td className="py-3 px-4">
                              <Badge
                                className={`${
                                  signal.signal_type === "BUY"
                                    ? "bg-green-500 hover:bg-green-600"
                                    : "bg-red-500 hover:bg-red-600"
                                }`}
                              >
                                {signal.signal_type}
                              </Badge>
                            </td>
                            <td className="py-3 px-4 font-mono">{signal.entry_price}</td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <Progress value={signal.score} className="w-20 h-2" />
                                <span className="text-sm">{signal.score}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <Badge
                                variant="outline"
                                className={`${
                                  signal.status === "won"
                                    ? "border-green-500 text-green-500"
                                    : signal.status === "lost"
                                    ? "border-red-500 text-red-500"
                                    : "border-yellow-500 text-yellow-500"
                                }`}
                              >
                                {signal.status}
                              </Badge>
                            </td>
                            <td className="py-3 px-4">
                              {signal.pips !== null ? (
                                <span
                                  className={`font-medium ${
                                    signal.pips >= 0 ? "text-green-400" : "text-red-400"
                                  }`}
                                >
                                  {signal.pips >= 0 ? "+" : ""}
                                  {signal.pips}
                                </span>
                              ) : (
                                "-"
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex gap-2">
                                {signal.status === "pending" && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="border-green-500 text-green-500 hover:bg-green-500/20"
                                      onClick={() =>
                                        closeSignal(
                                          signal.id,
                                          "won",
                                          signal.target_pips || 50
                                        )
                                      }
                                    >
                                      Won
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="border-red-500 text-red-500 hover:bg-red-500/20"
                                      onClick={() =>
                                        closeSignal(
                                          signal.id,
                                          "lost",
                                          -(signal.stop_loss_pips || 30)
                                        )
                                      }
                                    >
                                      Lost
                                    </Button>
                                  </>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-gray-400 hover:text-red-400"
                                  onClick={() => deleteSignal(signal.id)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              <TabsContent value="analytics" className="p-6">
                <div className="grid grid-cols-4 gap-4">
                  <div className="bg-gray-800 rounded-lg p-4 text-center">
                    <div className="text-3xl font-bold text-blue-400">
                      {stats.total_signals}
                    </div>
                    <div className="text-sm text-gray-400">Total Signals</div>
                  </div>
                  <div className="bg-gray-800 rounded-lg p-4 text-center">
                    <div className="text-3xl font-bold text-green-400">
                      {stats.won_signals}
                    </div>
                    <div className="text-sm text-gray-400">Won</div>
                  </div>
                  <div className="bg-gray-800 rounded-lg p-4 text-center">
                    <div className="text-3xl font-bold text-red-400">
                      {stats.lost_signals}
                    </div>
                    <div className="text-sm text-gray-400">Lost</div>
                  </div>
                  <div className="bg-gray-800 rounded-lg p-4 text-center">
                    <div className="text-3xl font-bold text-yellow-400">
                      {stats.pending_signals}
                    </div>
                    <div className="text-sm text-gray-400">Pending</div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="w-96 p-4 border-l border-gray-800 space-y-4 overflow-y-auto max-h-screen" data-testid="sidebar">
          {/* Signal Alerts Panel */}
          <div className="bg-gradient-to-r from-gray-900 to-gray-800 rounded-lg p-4 border border-gray-700" data-testid="signal-alerts-panel">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-yellow-500" />
                Precise Signals
              </h3>
              <Badge className={signalAlerts.length > 0 ? "bg-green-500 text-white animate-pulse" : "bg-gray-600 text-white"}>
                {signalAlerts.length} Active
              </Badge>
            </div>
            
            <div className="text-xs text-gray-400 mb-3 bg-gray-800/50 p-2 rounded">
              ⚡ Only showing <span className="text-yellow-400 font-bold">65%+ confidence</span> signals
            </div>
            
            {signalAlerts.length === 0 ? (
              <div className="text-center py-6 text-gray-500">
                <Activity className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm font-medium">No Precise Signals</p>
                <p className="text-xs mt-1">Waiting for high-confidence opportunities...</p>
                <p className="text-xs text-gray-600 mt-2">Scanning all 9 pairs every 15s</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-80 overflow-y-auto">
                {signalAlerts.map((alert, index) => {
                  const livePrice = alertPrices[alert.pair] || alert.price;
                  const priceDirection = priceChanges[alert.pair];
                  const decimals = alert.pair.includes("JPY") || alert.pair.includes("XAU") ? 2 : 5;
                  const isHighConfidence = alert.confidence === "HIGH";
                  const isGoodConfidence = alert.confidence === "GOOD";
                  const isBuy = alert.signal.includes("BUY");
                  const isStrong = alert.signal.includes("STRONG");
                  
                  // Confidence color mapping
                  const confidenceColor = isHighConfidence 
                    ? "from-yellow-500 to-orange-500" 
                    : "from-blue-500 to-cyan-500";
                  const confidenceBadgeClass = isHighConfidence 
                    ? "bg-gradient-to-r from-yellow-500 to-orange-500 text-black" 
                    : "bg-gradient-to-r from-blue-500 to-cyan-500 text-white";
                  
                  return (
                    <div
                      key={`${alert.pair}-${index}`}
                      className={`p-3 rounded-lg border-2 cursor-pointer transition-all hover:scale-[1.02] relative overflow-hidden ${
                        isBuy
                          ? isHighConfidence 
                            ? "bg-green-500/20 border-green-400 shadow-lg shadow-green-500/20"
                            : "bg-green-500/10 border-green-500/50"
                          : isHighConfidence
                            ? "bg-red-500/20 border-red-400 shadow-lg shadow-red-500/20"
                            : "bg-red-500/10 border-red-500/50"
                      }`}
                      onClick={() => {
                        setSelectedPair(alert.pair);
                        setSignalType(isBuy ? "BUY" : "SELL");
                        setEntryPrice(livePrice.toFixed(decimals));
                      }}
                      data-testid={`signal-alert-${alert.pair.replace('/', '-')}`}
                    >
                      {/* Confidence Glow Effect for HIGH */}
                      {isHighConfidence && (
                        <div className={`absolute inset-0 bg-gradient-to-r ${isBuy ? 'from-green-500/10' : 'from-red-500/10'} to-transparent pointer-events-none`} />
                      )}
                      
                      {/* Header */}
                      <div className="flex items-center justify-between mb-2 relative z-10">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-lg">{alert.pair}</span>
                          <Badge 
                            className={`text-[10px] px-2 py-0.5 font-semibold ${confidenceBadgeClass} ${isHighConfidence ? 'animate-pulse' : ''}`}
                            data-testid={`confidence-badge-${alert.pair.replace('/', '-')}`}
                          >
                            {isHighConfidence ? '⭐ HIGH' : '✓ GOOD'}
                          </Badge>
                        </div>
                        <Badge
                          className={`text-sm px-3 py-1 font-bold ${
                            isStrong
                              ? isBuy
                                ? "bg-green-500 animate-pulse shadow-lg shadow-green-500/50"
                                : "bg-red-500 animate-pulse shadow-lg shadow-red-500/50"
                              : isBuy
                              ? "bg-green-600"
                              : "bg-red-600"
                          }`}
                          data-testid={`signal-type-${alert.pair.replace('/', '-')}`}
                        >
                          {alert.signal}
                        </Badge>
                      </div>
                      
                      {/* Confidence Progress Bar */}
                      <div className="mb-3 relative z-10" data-testid={`confidence-bar-${alert.pair.replace('/', '-')}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-gray-400 uppercase tracking-wider">Confidence Score</span>
                          <span className={`text-sm font-bold ${isHighConfidence ? 'text-yellow-400' : 'text-blue-400'}`}>
                            {alert.strength}%
                          </span>
                        </div>
                        <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full bg-gradient-to-r ${confidenceColor} transition-all duration-500`}
                            style={{ width: `${alert.strength}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[8px] text-gray-500 mt-0.5">
                          <span>65%</span>
                          <span>75%</span>
                          <span>100%</span>
                        </div>
                      </div>
                      
                      {/* Price Display */}
                      <div className="flex items-center justify-between mb-2 relative z-10">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-gray-400 uppercase">Live Price</span>
                          <span className={`font-mono text-xl font-bold transition-all duration-300 ${
                            priceDirection === 'up' ? 'text-green-400' : 
                            priceDirection === 'down' ? 'text-red-400' : 'text-white'
                          }`}>
                            {livePrice.toFixed(decimals)}
                          </span>
                          {priceDirection === 'up' && (
                            <TrendingUp className="w-4 h-4 text-green-400 animate-bounce" />
                          )}
                          {priceDirection === 'down' && (
                            <TrendingDown className="w-4 h-4 text-red-400 animate-bounce" />
                          )}
                          <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                        </div>
                      </div>
                      
                      {/* Reasons Section */}
                      <div className="mt-2 space-y-1.5 border-t border-gray-700/50 pt-2 relative z-10" data-testid={`signal-reasons-${alert.pair.replace('/', '-')}`}>
                        <div className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Why This Signal?</div>
                        {alert.reasons.map((reason, i) => (
                          <div 
                            key={i} 
                            className="text-xs text-gray-300 flex items-start gap-1.5 bg-gray-800/30 px-2 py-1 rounded"
                          >
                            <span className="text-gray-500">•</span>
                            <span>{reason}</span>
                          </div>
                        ))}
                      </div>
                      
                      {/* Technical Stats */}
                      <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] relative z-10">
                        <span className={`px-2 py-1 rounded ${alert.rsi < 30 ? 'bg-green-700/50 text-green-300' : alert.rsi > 70 ? 'bg-red-700/50 text-red-300' : 'bg-gray-700'}`}>
                          RSI: {alert.rsi}
                        </span>
                        <span className={`px-2 py-1 rounded ${alert.stochastic_k < 20 ? 'bg-green-700/50 text-green-300' : alert.stochastic_k > 80 ? 'bg-red-700/50 text-red-300' : 'bg-gray-700'}`}>
                          Stoch: {alert.stochastic_k}
                        </span>
                        <span className={`px-2 py-1 rounded ${alert.bb_percent < 0 ? 'bg-green-700/50 text-green-300' : alert.bb_percent > 100 ? 'bg-red-700/50 text-red-300' : 'bg-gray-700'}`}>
                          BB: {alert.bb_percent}%
                        </span>
                        <span className={`px-2 py-1 rounded ${alert.macd === 'Bullish' ? 'bg-green-700/50 text-green-300' : 'bg-red-700/50 text-red-300'}`}>
                          MACD: {alert.macd}
                        </span>
                      </div>
                      
                      {/* Track Signal Button */}
                      <Button
                        className="w-full mt-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs py-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          trackSignal(alert);
                        }}
                        data-testid={`track-signal-${alert.pair.replace('/', '-')}`}
                      >
                        📊 Track This Signal
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
            
            <div className="mt-3 pt-3 border-t border-gray-700 text-xs text-gray-500 text-center flex items-center justify-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Live prices • 65%+ confidence only
            </div>
          </div>

          {/* Price Alerts Panel */}
          <div className="bg-gradient-to-r from-purple-900/50 to-indigo-900/50 rounded-lg p-4 border border-purple-700/50" data-testid="price-alerts-panel">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Bell className="w-5 h-5 text-purple-400" />
                Price Alerts
                {priceAlerts.length > 0 && (
                  <Badge className="bg-purple-600 text-xs">{priceAlerts.length}</Badge>
                )}
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className={`px-2 py-1 text-xs ${soundEnabled ? 'text-green-400' : 'text-gray-500'}`}
                  onClick={() => setSoundEnabled(!soundEnabled)}
                  title={soundEnabled ? "Sound On" : "Sound Off"}
                  data-testid="toggle-sound-btn"
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </Button>
              </div>
            </div>
            
            {priceAlerts.length === 0 ? (
              <div className="text-center py-4 text-gray-400">
                <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No active price alerts</p>
                <p className="text-xs mt-1">Draw support/resistance lines to create alerts</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {priceAlerts.map((alert, idx) => {
                  const currentPrice = alertPrices[alert.pair] || 0;
                  const distance = currentPrice ? Math.abs(currentPrice - alert.price) : 0;
                  const decimals = alert.pair?.includes("JPY") || alert.pair?.includes("XAU") ? 2 : 5;
                  const pipValue = alert.pair?.includes("JPY") ? 0.01 : alert.pair?.includes("XAU") ? 1 : 0.0001;
                  const distancePips = Math.round(distance / pipValue);
                  
                  return (
                    <div 
                      key={alert.id || idx}
                      className={`p-2 rounded-lg border ${
                        alert.alert_type === 'support' 
                          ? 'bg-green-900/30 border-green-700/50' 
                          : alert.alert_type === 'resistance'
                          ? 'bg-red-900/30 border-red-700/50'
                          : 'bg-yellow-900/30 border-yellow-700/50'
                      }`}
                      data-testid={`price-alert-${idx}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${
                            alert.alert_type === 'support' ? 'bg-green-500' :
                            alert.alert_type === 'resistance' ? 'bg-red-500' : 'bg-yellow-500'
                          }`} />
                          <span className="font-semibold text-sm">{alert.pair}</span>
                          <Badge className="text-[10px] bg-gray-700">
                            {alert.alert_type?.toUpperCase()}
                          </Badge>
                        </div>
                        <button
                          className="text-gray-400 hover:text-red-400 transition-colors"
                          onClick={() => deletePriceAlert(alert.id)}
                          data-testid={`delete-alert-${idx}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between mt-1 text-xs">
                        <span className="text-gray-400">
                          Alert @ <span className="text-white font-mono">{alert.price?.toFixed(decimals)}</span>
                        </span>
                        <span className={`font-semibold ${distancePips < 10 ? 'text-yellow-400 animate-pulse' : 'text-gray-400'}`}>
                          {distancePips} pips away
                        </span>
                      </div>
                      <div className="text-[10px] text-gray-500 mt-1">
                        Direction: {alert.direction} | Current: {currentPrice?.toFixed(decimals) || 'N/A'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            
            <div className="mt-3 pt-2 border-t border-gray-700/50 text-xs text-gray-500 flex items-center justify-between">
              <span>Alerts checked every 5s</span>
              <span className={soundEnabled ? 'text-green-400' : 'text-gray-500'}>
                {soundEnabled ? '🔔 Sound ON' : '🔕 Sound OFF'}
              </span>
            </div>
          </div>

          {/* Signal History Panel */}
          <div className="bg-gradient-to-r from-gray-900 to-gray-800 rounded-lg p-4 border border-gray-700" data-testid="signal-history-panel">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-purple-500" />
                Signal History
              </h3>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => setShowHistory(!showHistory)}
                data-testid="toggle-history-btn"
              >
                {showHistory ? 'Hide' : 'Show'}
              </Button>
            </div>
            
            {/* Stats Summary */}
            <div className="grid grid-cols-4 gap-2 mb-3">
              <div className="bg-gray-800/50 rounded p-2 text-center">
                <div className="text-xl font-bold text-blue-400">{historyStats.total_signals}</div>
                <div className="text-[10px] text-gray-400">Total</div>
              </div>
              <div className="bg-gray-800/50 rounded p-2 text-center">
                <div className="text-xl font-bold text-green-400">{historyStats.won}</div>
                <div className="text-[10px] text-gray-400">Won</div>
              </div>
              <div className="bg-gray-800/50 rounded p-2 text-center">
                <div className="text-xl font-bold text-red-400">{historyStats.lost}</div>
                <div className="text-[10px] text-gray-400">Lost</div>
              </div>
              <div className="bg-gray-800/50 rounded p-2 text-center">
                <div className="text-xl font-bold text-yellow-400">{historyStats.active}</div>
                <div className="text-[10px] text-gray-400">Active</div>
              </div>
            </div>
            
            {/* Win Rate Display */}
            <div className="bg-gray-800/30 rounded-lg p-3 mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-gray-400">Win Rate</span>
                <span className={`text-2xl font-bold ${historyStats.win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                  {historyStats.win_rate}%
                </span>
              </div>
              <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${historyStats.win_rate >= 50 ? 'bg-green-500' : 'bg-red-500'}`}
                  style={{ width: `${historyStats.win_rate}%` }}
                />
              </div>
              <div className="flex justify-between mt-2 text-xs">
                <span className={`${historyStats.total_pips >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  Total Pips: {historyStats.total_pips >= 0 ? '+' : ''}{historyStats.total_pips}
                </span>
                <span className="text-gray-400">
                  {historyStats.won + historyStats.lost} Closed
                </span>
              </div>
            </div>
            
            {showHistory && (
              <>
                {/* Filter Buttons */}
                <div className="flex gap-1 mb-3 flex-wrap">
                  {['ALL', 'ACTIVE', 'WON', 'LOST', 'EXPIRED'].map(filter => (
                    <Button
                      key={filter}
                      size="sm"
                      className={`text-[10px] px-2 py-1 ${
                        historyFilter === filter 
                          ? filter === 'WON' ? 'bg-green-600' : filter === 'LOST' ? 'bg-red-600' : filter === 'ACTIVE' ? 'bg-yellow-600' : 'bg-purple-600'
                          : 'bg-gray-700'
                      }`}
                      onClick={() => setHistoryFilter(filter)}
                      data-testid={`filter-${filter.toLowerCase()}-btn`}
                    >
                      {filter}
                    </Button>
                  ))}
                </div>
                
                {/* Signal History List */}
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {signalHistory.length === 0 ? (
                    <div className="text-center py-4 text-gray-500">
                      <p className="text-sm">No signals tracked yet</p>
                      <p className="text-xs mt-1">Click "Track This Signal" on any alert</p>
                    </div>
                  ) : (
                    signalHistory.map((sig, idx) => {
                      const isBuy = sig.signal_type?.includes('BUY');
                      const outcomeColor = sig.outcome === 'WON' ? 'border-green-500 bg-green-500/10' : 
                                          sig.outcome === 'LOST' ? 'border-red-500 bg-red-500/10' : 
                                          sig.outcome === 'ACTIVE' ? 'border-yellow-500 bg-yellow-500/10' : 
                                          'border-gray-600 bg-gray-800/50';
                      const outcomeIcon = sig.outcome === 'WON' ? <Check className="w-4 h-4 text-green-400" /> : 
                                         sig.outcome === 'LOST' ? <X className="w-4 h-4 text-red-400" /> : 
                                         sig.outcome === 'ACTIVE' ? <Activity className="w-4 h-4 text-yellow-400 animate-pulse" /> :
                                         <Minus className="w-4 h-4 text-gray-400" />;
                      
                      return (
                        <div 
                          key={sig.id || idx} 
                          className={`p-2 rounded border ${outcomeColor}`}
                          data-testid={`history-item-${idx}`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">{sig.pair}</span>
                              <Badge className={`text-[10px] ${isBuy ? 'bg-green-600' : 'bg-red-600'}`}>
                                {sig.signal_type}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1">
                              {outcomeIcon}
                              <span className={`text-xs font-semibold ${
                                sig.outcome === 'WON' ? 'text-green-400' : 
                                sig.outcome === 'LOST' ? 'text-red-400' : 
                                sig.outcome === 'ACTIVE' ? 'text-yellow-400' : 'text-gray-400'
                              }`}>
                                {sig.outcome}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-1 text-[10px] text-gray-400">
                            <div>Entry: <span className="text-white">{sig.entry_price}</span></div>
                            <div>Target: <span className="text-green-400">{sig.target_price}</span></div>
                            <div>Stop: <span className="text-red-400">{sig.stop_loss_price}</span></div>
                          </div>
                          {sig.pips_result !== null && sig.pips_result !== undefined && (
                            <div className="mt-1 text-xs">
                              <span className={sig.pips_result >= 0 ? 'text-green-400' : 'text-red-400'}>
                                {sig.pips_result >= 0 ? '+' : ''}{sig.pips_result} pips
                              </span>
                              <span className="text-gray-500 ml-2">
                                @ {sig.exit_price}
                              </span>
                            </div>
                          )}
                          <div className="text-[9px] text-gray-500 mt-1">
                            {new Date(sig.created_at).toLocaleString()}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                
                {/* Check Outcomes Button */}
                <Button
                  className="w-full mt-3 bg-gray-700 hover:bg-gray-600 text-xs"
                  onClick={checkOutcomes}
                  data-testid="check-outcomes-btn"
                >
                  🔄 Check Signal Outcomes
                </Button>
              </>
            )}
          </div>

          {/* Performance Analytics Panel */}
          <div className="bg-gradient-to-r from-indigo-900/50 to-purple-900/50 rounded-lg p-4 border border-indigo-700/50" data-testid="analytics-panel">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-indigo-400" />
                Performance Analytics
              </h3>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => {
                  setShowAnalytics(!showAnalytics);
                  if (!showAnalytics) fetchAnalytics();
                }}
                data-testid="toggle-analytics-btn"
              >
                {showAnalytics ? 'Hide' : 'Show'}
              </Button>
            </div>

            {showAnalytics && analytics && (
              <>
                {!analytics.has_data ? (
                  <div className="text-center py-4 text-gray-400">
                    <Activity className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">{analytics.message}</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Summary Stats */}
                    <div className="bg-gray-800/50 rounded-lg p-3">
                      <h4 className="text-xs font-semibold text-indigo-300 uppercase tracking-wider mb-2">Overall Performance</h4>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div>
                          <div className={`text-2xl font-bold ${analytics.summary.overall_win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                            {analytics.summary.overall_win_rate}%
                          </div>
                          <div className="text-[10px] text-gray-400">Win Rate</div>
                        </div>
                        <div>
                          <div className={`text-2xl font-bold ${analytics.summary.total_pips >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                            {analytics.summary.total_pips >= 0 ? '+' : ''}{analytics.summary.total_pips}
                          </div>
                          <div className="text-[10px] text-gray-400">Total Pips</div>
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-blue-400">
                            {analytics.summary.total_closed}
                          </div>
                          <div className="text-[10px] text-gray-400">Trades</div>
                        </div>
                      </div>
                    </div>

                    {/* Best & Worst Trades */}
                    {(analytics.summary.best_trade || analytics.summary.worst_trade) && (
                      <div className="grid grid-cols-2 gap-2">
                        {analytics.summary.best_trade && (
                          <div className="bg-green-900/30 border border-green-700/50 rounded p-2">
                            <div className="text-[10px] text-green-400 uppercase">Best Trade</div>
                            <div className="font-bold text-sm">{analytics.summary.best_trade.pair}</div>
                            <div className="text-green-400 text-lg font-bold">+{analytics.summary.best_trade.pips} pips</div>
                          </div>
                        )}
                        {analytics.summary.worst_trade && (
                          <div className="bg-red-900/30 border border-red-700/50 rounded p-2">
                            <div className="text-[10px] text-red-400 uppercase">Worst Trade</div>
                            <div className="font-bold text-sm">{analytics.summary.worst_trade.pair}</div>
                            <div className="text-red-400 text-lg font-bold">{analytics.summary.worst_trade.pips} pips</div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Best Performing Pairs */}
                    {analytics.best_pairs && analytics.best_pairs.length > 0 && (
                      <div className="bg-gray-800/50 rounded-lg p-3">
                        <h4 className="text-xs font-semibold text-green-400 uppercase tracking-wider mb-2">🏆 Best Performing Pairs</h4>
                        <div className="space-y-2">
                          {analytics.best_pairs.map((pair, idx) => (
                            <div key={pair.pair} className="flex items-center justify-between bg-gray-700/30 rounded p-2">
                              <div className="flex items-center gap-2">
                                <span className="text-yellow-400 font-bold">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</span>
                                <span className="font-semibold">{pair.pair}</span>
                              </div>
                              <div className="text-right">
                                <div className="text-green-400 font-bold">{pair.win_rate}%</div>
                                <div className="text-[10px] text-gray-400">{pair.won}W / {pair.lost}L ({pair.total_pips} pips)</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Optimal Trading Hours */}
                    {analytics.optimal_hours && analytics.optimal_hours.length > 0 && (
                      <div className="bg-gray-800/50 rounded-lg p-3">
                        <h4 className="text-xs font-semibold text-blue-400 uppercase tracking-wider mb-2">⏰ Optimal Trading Hours (UTC)</h4>
                        <div className="flex flex-wrap gap-2">
                          {analytics.optimal_hours.map((hour, idx) => (
                            <div 
                              key={hour.hour} 
                              className={`px-3 py-2 rounded-lg text-center ${
                                idx === 0 ? 'bg-blue-600/50 border border-blue-500' : 'bg-gray-700/50'
                              }`}
                            >
                              <div className="font-bold text-sm">{hour.label}</div>
                              <div className={`text-lg font-bold ${hour.win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                                {hour.win_rate}%
                              </div>
                              <div className="text-[9px] text-gray-400">{hour.signals} trades</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Performance by Day */}
                    {analytics.performance_by_day && Object.keys(analytics.performance_by_day).some(d => analytics.performance_by_day[d].signals > 0) && (
                      <div className="bg-gray-800/50 rounded-lg p-3">
                        <h4 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-2">📅 Performance by Day</h4>
                        <div className="grid grid-cols-7 gap-1 text-center">
                          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, idx) => {
                            const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
                            const dayData = analytics.performance_by_day[dayNames[idx]];
                            return (
                              <div key={day} className="bg-gray-700/30 rounded p-1">
                                <div className="text-[9px] text-gray-400">{day}</div>
                                <div className={`text-sm font-bold ${
                                  dayData.signals === 0 ? 'text-gray-500' :
                                  dayData.win_rate >= 50 ? 'text-green-400' : 'text-red-400'
                                }`}>
                                  {dayData.signals > 0 ? `${dayData.win_rate}%` : '-'}
                                </div>
                                <div className="text-[8px] text-gray-500">{dayData.signals || 0}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Performance by Confidence */}
                    {analytics.performance_by_confidence && Object.keys(analytics.performance_by_confidence).length > 0 && (
                      <div className="bg-gray-800/50 rounded-lg p-3">
                        <h4 className="text-xs font-semibold text-yellow-400 uppercase tracking-wider mb-2">📊 Confidence Level Analysis</h4>
                        <div className="grid grid-cols-2 gap-2">
                          {analytics.performance_by_confidence.HIGH && (
                            <div className="bg-yellow-900/30 border border-yellow-700/50 rounded p-2">
                              <div className="flex items-center gap-1 mb-1">
                                <span className="text-yellow-400">⭐</span>
                                <span className="text-xs font-semibold">HIGH Confidence</span>
                              </div>
                              <div className={`text-xl font-bold ${analytics.performance_by_confidence.HIGH.win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                                {analytics.performance_by_confidence.HIGH.win_rate}%
                              </div>
                              <div className="text-[10px] text-gray-400">
                                {analytics.performance_by_confidence.HIGH.won}W / {analytics.performance_by_confidence.HIGH.lost}L
                              </div>
                            </div>
                          )}
                          {analytics.performance_by_confidence.GOOD && (
                            <div className="bg-blue-900/30 border border-blue-700/50 rounded p-2">
                              <div className="flex items-center gap-1 mb-1">
                                <span className="text-blue-400">✓</span>
                                <span className="text-xs font-semibold">GOOD Confidence</span>
                              </div>
                              <div className={`text-xl font-bold ${analytics.performance_by_confidence.GOOD.win_rate >= 50 ? 'text-green-400' : 'text-red-400'}`}>
                                {analytics.performance_by_confidence.GOOD.win_rate}%
                              </div>
                              <div className="text-[10px] text-gray-400">
                                {analytics.performance_by_confidence.GOOD.won}W / {analytics.performance_by_confidence.GOOD.lost}L
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Win Rate Trend Chart */}
                    {analytics.win_rate_trend && analytics.win_rate_trend.length > 1 && (
                      <div className="bg-gray-800/50 rounded-lg p-3">
                        <h4 className="text-xs font-semibold text-cyan-400 uppercase tracking-wider mb-2">📈 Win Rate Trend</h4>
                        <ResponsiveContainer width="100%" height={100}>
                          <LineChart data={analytics.win_rate_trend} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                            <XAxis 
                              dataKey="date" 
                              tick={{ fill: '#9ca3af', fontSize: 8 }}
                              tickFormatter={(value) => value.slice(5)}
                            />
                            <YAxis 
                              domain={[0, 100]} 
                              tick={{ fill: '#9ca3af', fontSize: 8 }}
                              ticks={[0, 50, 100]}
                            />
                            <Tooltip 
                              contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px', fontSize: '11px' }}
                              formatter={(value) => [`${value}%`, 'Win Rate']}
                            />
                            <ReferenceLine y={50} stroke="#6b7280" strokeDasharray="3 3" />
                            <Line 
                              type="monotone" 
                              dataKey="cumulative_win_rate" 
                              stroke="#06b6d4" 
                              strokeWidth={2} 
                              dot={{ fill: '#06b6d4', r: 3 }}
                              name="Cumulative Win Rate"
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    {/* Refresh Button */}
                    <Button
                      className="w-full bg-indigo-700 hover:bg-indigo-600 text-xs"
                      onClick={fetchAnalytics}
                      data-testid="refresh-analytics-btn"
                    >
                      🔄 Refresh Analytics
                    </Button>
                  </div>
                )}
              </>
            )}

            {!showAnalytics && (
              <div className="text-center py-2 text-xs text-gray-400">
                Click 'Show' to view detailed performance analytics
              </div>
            )}
          </div>

          {/* Create Signal Panel */}
          <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="create-signal-panel">
            <h3 className="text-lg font-semibold mb-4">Create Signal</h3>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <Button
                className={`${
                  signalType === "BUY"
                    ? "bg-green-500 hover:bg-green-600"
                    : "bg-gray-700 hover:bg-gray-600"
                }`}
                onClick={() => setSignalType("BUY")}
                data-testid="buy-button"
              >
                BUY
              </Button>
              <Button
                className={`${
                  signalType === "SELL"
                    ? "bg-red-500 hover:bg-red-600"
                    : "bg-gray-700 hover:bg-gray-600"
                }`}
                onClick={() => setSignalType("SELL")}
                data-testid="sell-button"
              >
                SELL
              </Button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-sm text-gray-400">Entry Price</label>
                <Input
                  type="number"
                  step="0.00001"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  className="bg-gray-800 border-gray-700"
                  data-testid="entry-price-input"
                />
              </div>
              <div>
                <label className="text-sm text-gray-400">Target (pips)</label>
                <Input
                  type="number"
                  value={targetPips}
                  onChange={(e) => setTargetPips(e.target.value)}
                  className="bg-gray-800 border-gray-700"
                  data-testid="target-pips-input"
                />
              </div>
              <div>
                <label className="text-sm text-gray-400">Stop Loss (pips)</label>
                <Input
                  type="number"
                  value={stopLossPips}
                  onChange={(e) => setStopLossPips(e.target.value)}
                  className="bg-gray-800 border-gray-700"
                  data-testid="stop-loss-input"
                />
              </div>
            </div>

            <Button
              className={`w-full mt-4 ${
                signalType === "BUY"
                  ? "bg-green-500 hover:bg-green-600"
                  : "bg-red-500 hover:bg-red-600"
              }`}
              onClick={createSignal}
              data-testid="create-signal-btn"
            >
              Create {signalType} Signal
            </Button>
          </div>

          {/* Analysis Card */}
          {analysis && (
            <div className="bg-gray-900 rounded-lg p-4 border border-gray-800" data-testid="analysis-card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-semibold">{analysis.pair}</h3>
                  <div className="text-sm">
                    Suggested:{" "}
                    <span
                      className={`font-bold ${
                        analysis.suggested_action === "BUY"
                          ? "text-green-400"
                          : "text-red-400"
                      }`}
                    >
                      {analysis.suggested_action}
                    </span>
                  </div>
                  <div className="text-xs text-gray-400">
                    @ {analysis.current_price.toFixed(5)}
                  </div>
                </div>
                <div className="relative">
                  <svg className="w-20 h-20 transform -rotate-90">
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      stroke="#374151"
                      strokeWidth="6"
                      fill="none"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      stroke={analysis.score >= 70 ? "#22c55e" : analysis.score >= 50 ? "#eab308" : "#ef4444"}
                      strokeWidth="6"
                      fill="none"
                      strokeDasharray={`${(analysis.score / 100) * 220} 220`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold">{analysis.score}</span>
                    <span className="text-xs text-gray-400">
                      {analysis.score >= 70 ? "high" : analysis.score >= 50 ? "med" : "low"}
                    </span>
                  </div>
                </div>
              </div>

              <Button
                className={`w-full mb-4 ${
                  analysis.suggested_action === "BUY"
                    ? "bg-green-500 hover:bg-green-600"
                    : "bg-red-500 hover:bg-red-600"
                }`}
                onClick={() => {
                  setSignalType(analysis.suggested_action);
                  createSignal();
                }}
              >
                {analysis.suggested_action}
              </Button>

              {/* Indicator Values */}
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">RSI (14)</div>
                  <div className="text-lg font-bold">{analysis.rsi_value}</div>
                  <Badge
                    className={`text-xs ${
                      analysis.rsi_signal === "overbought"
                        ? "bg-red-500/20 text-red-400"
                        : analysis.rsi_signal === "oversold"
                        ? "bg-green-500/20 text-green-400"
                        : "bg-yellow-500/20 text-yellow-400"
                    }`}
                  >
                    {analysis.rsi_signal}
                  </Badge>
                </div>
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">MACD</div>
                  <div className="text-lg font-bold">
                    {(analysis.macd_value * 10000).toFixed(2)}
                  </div>
                  <Badge
                    className={`text-xs ${
                      analysis.macd_signal === "bullish"
                        ? "bg-green-500/20 text-green-400"
                        : "bg-red-500/20 text-red-400"
                    }`}
                  >
                    {analysis.macd_signal}
                  </Badge>
                </div>
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">Stochastic %K</div>
                  <div className="text-lg font-bold">{analysis.stochastic_k}</div>
                  <Badge
                    className={`text-xs ${
                      analysis.stochastic_signal === "overbought"
                        ? "bg-red-500/20 text-red-400"
                        : analysis.stochastic_signal === "oversold"
                        ? "bg-green-500/20 text-green-400"
                        : "bg-yellow-500/20 text-yellow-400"
                    }`}
                  >
                    {analysis.stochastic_signal}
                  </Badge>
                </div>
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">Bollinger</div>
                  <div className="text-lg font-bold">
                    {analysis.bollinger_signal === "neutral" ? "Mid" : analysis.bollinger_signal === "overbought" ? "Upper" : "Lower"}
                  </div>
                  <Badge
                    className={`text-xs ${
                      analysis.bollinger_signal === "overbought"
                        ? "bg-red-500/20 text-red-400"
                        : analysis.bollinger_signal === "oversold"
                        ? "bg-green-500/20 text-green-400"
                        : "bg-yellow-500/20 text-yellow-400"
                    }`}
                  >
                    {analysis.bollinger_signal}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">Trend</div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium capitalize">{analysis.trend}</span>
                    {getTrendIcon(analysis.trend)}
                  </div>
                </div>
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="text-xs text-gray-400">Noise Level</div>
                  <div className="text-lg font-bold">{analysis.noise_level}%</div>
                  <Badge
                    className={`text-xs ${
                      analysis.noise_level < 5
                        ? "bg-green-500/20 text-green-400"
                        : analysis.noise_level < 10
                        ? "bg-yellow-500/20 text-yellow-400"
                        : "bg-red-500/20 text-red-400"
                    }`}
                  >
                    {analysis.noise_level < 5
                      ? "low"
                      : analysis.noise_level < 10
                      ? "medium"
                      : "high"}
                  </Badge>
                </div>
              </div>

              {/* Score Breakdown */}
              <div className="mb-4">
                <h4 className="text-sm font-semibold mb-3">Score Breakdown</h4>
                <div className="space-y-2">
                  {Object.entries(analysis.score_breakdown).map(([key, value]) => (
                    <div key={key} className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-20 capitalize">{key}</span>
                      <Progress
                        value={
                          key === "rsi" || key === "macd"
                            ? (value / 20) * 100
                            : key === "trend"
                            ? (value / 15) * 100
                            : key === "volume"
                            ? (value / 15) * 100
                            : (value / 10) * 100
                        }
                        className="flex-1 h-2"
                      />
                      <span className="text-xs text-gray-400 w-12 text-right">
                        {value}/
                        {key === "rsi" || key === "macd"
                          ? 20
                          : key === "trend" || key === "volume"
                          ? 15
                          : 10}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Signal Validation */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold">Signal Validation</h4>
                  <Badge
                    className={`${
                      analysis.validations.filter((v) => v.valid).length >=
                      analysis.validations.length / 2
                        ? "bg-green-500"
                        : "bg-red-500"
                    }`}
                  >
                    {analysis.validations.filter((v) => v.valid).length >=
                    analysis.validations.length / 2
                      ? "Valid"
                      : "Risky"}
                  </Badge>
                </div>
                <div className="space-y-2">
                  {analysis.validations.map((validation, index) => (
                    <div key={index} className="flex items-start gap-2 text-sm">
                      {validation.valid ? (
                        <Check className="w-4 h-4 text-green-400 mt-0.5 flex-shrink-0" />
                      ) : (
                        <X className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                      )}
                      <span
                        className={validation.valid ? "text-green-400" : "text-red-400"}
                      >
                        {validation.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
