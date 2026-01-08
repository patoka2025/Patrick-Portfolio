import { useState, useMemo, useEffect, useCallback } from "react";
import axios from "axios";
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
  ReferenceLine,
  Cell
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  BarChart3, 
  TrendingUp, 
  Clock,
  Maximize2,
  CandlestickChart,
  RefreshCw
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const TIMEFRAMES = [
  { id: "5m", label: "5M", interval: "5min", outputsize: 100 },
  { id: "15m", label: "15M", interval: "15min", outputsize: 100 },
  { id: "30m", label: "30M", interval: "30min", outputsize: 100 },
  { id: "1H", label: "1H", interval: "1h", outputsize: 100 },
  { id: "4H", label: "4H", interval: "4h", outputsize: 100 },
  { id: "1D", label: "1D", interval: "1day", outputsize: 100 },
  { id: "1W", label: "1W", interval: "1week", outputsize: 52 },
];

const CHART_TYPES = [
  { id: "area", label: "Area", icon: TrendingUp },
  { id: "candle", label: "Candle", icon: CandlestickChart },
];

export const TimeChart = ({ data: initialData, indicators, loading: initialLoading, symbol, currentPrice, selectedPair }) => {
  const [timeframe, setTimeframe] = useState("1D");
  const [chartType, setChartType] = useState("area");
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(initialLoading);
  const [dataSource, setDataSource] = useState("");

  // Fetch data when timeframe changes
  const fetchTimeframeData = useCallback(async () => {
    if (!selectedPair) return;
    
    const tf = TIMEFRAMES.find(t => t.id === timeframe);
    if (!tf) return;

    setLoading(true);
    try {
      const response = await axios.get(
        `${API}/forex/historical/${selectedPair.from}/${selectedPair.to}`,
        { params: { interval: tf.interval, outputsize: tf.outputsize } }
      );
      
      const rawData = response.data.data || [];
      setDataSource(response.data.source || "");
      
      const processed = rawData.map((item, index) => {
        const prevClose = index > 0 ? rawData[index - 1].close : item.open;
        const isGreen = item.close >= item.open;
        const dateStr = item.date || "";
        const timeStr = item.time || "00:00";
        
        // Format display date based on timeframe
        let displayDate;
        if (tf.interval.includes("min") || tf.interval === "1h" || tf.interval === "4h") {
          // For intraday, show MM-DD HH:MM
          const datePart = dateStr.slice(5) || dateStr; // MM-DD
          const timePart = timeStr.slice(0, 5) || "00:00"; // HH:MM
          displayDate = `${datePart} ${timePart}`;
        } else {
          // For daily/weekly, show just the date
          displayDate = dateStr.slice(5) || dateStr; // MM-DD
        }
        
        return {
          date: dateStr,
          time: timeStr,
          displayDate: displayDate,
          close: item.close,
          high: item.high,
          low: item.low,
          open: item.open,
          isGreen: isGreen,
          change: prevClose ? ((item.close - prevClose) / prevClose * 100).toFixed(2) : "0",
        };
      });
      
      setChartData(processed);
    } catch (error) {
      console.error("Error fetching timeframe data:", error);
      // Fallback to initial data
      if (initialData && initialData.length > 0) {
        const processed = initialData.map((item, index) => {
          const prevClose = index > 0 ? initialData[index - 1].close : item.open;
          return {
            date: item.date,
            time: item.time || "00:00",
            displayDate: item.date,
            close: item.close,
            high: item.high,
            low: item.low,
            open: item.open,
            isGreen: item.close >= item.open,
            change: prevClose ? ((item.close - prevClose) / prevClose * 100).toFixed(2) : "0",
          };
        });
        setChartData(processed);
      }
    }
    setLoading(false);
  }, [selectedPair, timeframe, initialData]);

  useEffect(() => {
    fetchTimeframeData();
  }, [fetchTimeframeData]);

  // Use initial data on first load
  useEffect(() => {
    if (initialData && initialData.length > 0 && chartData.length === 0) {
      const processed = initialData.map((item, index) => {
        const prevClose = index > 0 ? initialData[index - 1].close : item.open;
        return {
          date: item.date,
          time: item.time || "00:00",
          displayDate: item.date,
          close: item.close,
          high: item.high,
          low: item.low,
          open: item.open,
          isGreen: item.close >= item.open,
          change: prevClose ? ((item.close - prevClose) / prevClose * 100).toFixed(2) : "0",
        };
      });
      setChartData(processed);
    }
  }, [initialData]);

  const { minValue, maxValue, priceChange, priceChangePercent } = useMemo(() => {
    if (chartData.length === 0) return { minValue: 0, maxValue: 1, priceChange: 0, priceChangePercent: 0 };
    
    const min = Math.min(...chartData.map(d => d.low || d.close));
    const max = Math.max(...chartData.map(d => d.high || d.close));
    const padding = (max - min) * 0.05;
    
    const firstPrice = chartData[0]?.open || chartData[0]?.close || 0;
    const lastPrice = chartData[chartData.length - 1]?.close || 0;
    const change = lastPrice - firstPrice;
    const changePercent = firstPrice > 0 ? (change / firstPrice * 100) : 0;
    
    return { 
      minValue: min - padding, 
      maxValue: max + padding,
      priceChange: change,
      priceChangePercent: changePercent
    };
  }, [chartData]);

  if (loading) {
    return (
      <div className="h-[400px] flex items-center justify-center">
        <Skeleton className="w-full h-full skeleton-shimmer" />
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <div className="h-[400px] flex items-center justify-center text-muted-foreground font-mono">
        No chart data available
      </div>
    );
  }

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-card/95 backdrop-blur-sm border border-border p-3 rounded-sm shadow-lg">
          <div className="flex items-center gap-2 mb-2 pb-2 border-b border-border/50">
            <Clock className="w-3 h-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground font-mono">{d.date} {d.time}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">O:</span>
              <span className="font-mono text-foreground">{d.open?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">H:</span>
              <span className="font-mono text-[#00FF94]">{d.high?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">L:</span>
              <span className="font-mono text-[#FF0055]">{d.low?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">C:</span>
              <span className={`font-mono ${d.isGreen ? 'text-[#00FF94]' : 'text-[#FF0055]'}`}>
                {d.close?.toFixed(5)}
              </span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-border/50 text-center">
            <span className={`text-xs font-mono ${parseFloat(d.change) >= 0 ? 'text-[#00FF94]' : 'text-[#FF0055]'}`}>
              {parseFloat(d.change) >= 0 ? '+' : ''}{d.change}%
            </span>
          </div>
        </div>
      );
    }
    return null;
  };

  // Custom Candlestick component
  const CandlestickBar = (props) => {
    const { x, y, width, height, payload } = props;
    if (!payload) return null;
    
    const color = payload.isGreen ? "#00FF94" : "#FF0055";
    const candleWidth = Math.max(width * 0.6, 2);
    const wickWidth = 1;
    
    return (
      <g>
        {/* Wick */}
        <line
          x1={x + width / 2}
          y1={y}
          x2={x + width / 2}
          y2={y + height}
          stroke={color}
          strokeWidth={wickWidth}
        />
        {/* Body */}
        <rect
          x={x + (width - candleWidth) / 2}
          y={y + (payload.wickHigh / (payload.high - payload.low)) * height}
          width={candleWidth}
          height={Math.max((payload.candleBody / (payload.high - payload.low)) * height, 1)}
          fill={payload.isGreen ? color : color}
          fillOpacity={payload.isGreen ? 0.8 : 1}
          stroke={color}
          strokeWidth={1}
        />
      </g>
    );
  };

  return (
    <div data-testid="time-chart" className="space-y-3">
      {/* Chart Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-[#00F0FF]">
              {currentPrice?.toFixed(5) || chartData[chartData.length - 1]?.close?.toFixed(5)}
            </span>
            <Badge 
              variant="outline" 
              className={`font-mono text-xs px-2 py-0 rounded-none ${
                priceChangePercent >= 0 
                  ? 'text-[#00FF94] border-[#00FF94]/30' 
                  : 'text-[#FF0055] border-[#FF0055]/30'
              }`}
            >
              {priceChangePercent >= 0 ? '+' : ''}{priceChangePercent.toFixed(2)}%
            </Badge>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {/* Chart Type Selector */}
          <div className="flex bg-secondary/30 rounded-sm p-0.5">
            {CHART_TYPES.map((type) => {
              const Icon = type.icon;
              return (
                <Button
                  key={type.id}
                  variant="ghost"
                  size="sm"
                  onClick={() => setChartType(type.id)}
                  className={`h-7 px-2 rounded-none ${
                    chartType === type.id 
                      ? 'bg-[#00F0FF]/20 text-[#00F0FF]' 
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                  data-testid={`chart-type-${type.id}`}
                >
                  <Icon className="w-4 h-4" />
                </Button>
              );
            })}
          </div>
          
          {/* Timeframe Selector */}
          <div className="flex bg-secondary/30 rounded-sm p-0.5">
            {TIMEFRAMES.map((tf) => (
              <Button
                key={tf.id}
                variant="ghost"
                size="sm"
                onClick={() => setTimeframe(tf.id)}
                className={`h-7 px-3 rounded-none font-mono text-xs ${
                  timeframe === tf.id 
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF]' 
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                data-testid={`timeframe-${tf.id}`}
              >
                {tf.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="h-[350px]">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === "area" ? (
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorCloseGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00F0FF" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#00F0FF" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid 
                strokeDasharray="3 3" 
                stroke="rgba(255,255,255,0.05)" 
                vertical={false}
              />
              <XAxis 
                dataKey="displayDate" 
                tick={{ fill: '#888888', fontSize: 10 }}
                tickLine={{ stroke: '#27272A' }}
                axisLine={{ stroke: '#27272A' }}
                interval={Math.floor(chartData.length / 8)}
                angle={-45}
                textAnchor="end"
                height={50}
              />
              <YAxis 
                domain={[minValue, maxValue]}
                tick={{ fill: '#888888', fontSize: 10 }}
                tickLine={{ stroke: '#27272A' }}
                axisLine={{ stroke: '#27272A' }}
                tickFormatter={(value) => value.toFixed(4)}
                width={70}
                orientation="right"
              />
              <Tooltip content={<CustomTooltip />} />
              
              {/* Bollinger Bands */}
              {indicators?.upper_band && (
                <ReferenceLine 
                  y={indicators.upper_band} 
                  stroke="#FF0055" 
                  strokeDasharray="3 3" 
                  strokeOpacity={0.5}
                  label={{ value: 'UB', position: 'right', fill: '#FF0055', fontSize: 10 }}
                />
              )}
              {indicators?.lower_band && (
                <ReferenceLine 
                  y={indicators.lower_band} 
                  stroke="#00FF94" 
                  strokeDasharray="3 3" 
                  strokeOpacity={0.5}
                  label={{ value: 'LB', position: 'right', fill: '#00FF94', fontSize: 10 }}
                />
              )}
              {indicators?.sma_20 && (
                <ReferenceLine 
                  y={indicators.sma_20} 
                  stroke="#FFB800" 
                  strokeDasharray="5 5" 
                  strokeOpacity={0.7}
                  label={{ value: 'SMA20', position: 'right', fill: '#FFB800', fontSize: 10 }}
                />
              )}
              
              <Area
                type="monotone"
                dataKey="close"
                stroke="#00F0FF"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorCloseGradient)"
                animationDuration={500}
              />
            </AreaChart>
          ) : (
            <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid 
                strokeDasharray="3 3" 
                stroke="rgba(255,255,255,0.05)" 
                vertical={false}
              />
              <XAxis 
                dataKey="displayDate" 
                tick={{ fill: '#888888', fontSize: 10 }}
                tickLine={{ stroke: '#27272A' }}
                axisLine={{ stroke: '#27272A' }}
                interval={Math.floor(chartData.length / 8)}
                angle={-45}
                textAnchor="end"
                height={50}
              />
              <YAxis 
                domain={[minValue, maxValue]}
                tick={{ fill: '#888888', fontSize: 10 }}
                tickLine={{ stroke: '#27272A' }}
                axisLine={{ stroke: '#27272A' }}
                tickFormatter={(value) => value.toFixed(4)}
                width={70}
                orientation="right"
              />
              <Tooltip content={<CustomTooltip />} />
              
              {/* Bollinger Bands */}
              {indicators?.upper_band && (
                <ReferenceLine 
                  y={indicators.upper_band} 
                  stroke="#FF0055" 
                  strokeDasharray="3 3" 
                  strokeOpacity={0.5}
                />
              )}
              {indicators?.lower_band && (
                <ReferenceLine 
                  y={indicators.lower_band} 
                  stroke="#00FF94" 
                  strokeDasharray="3 3" 
                  strokeOpacity={0.5}
                />
              )}
              {indicators?.sma_20 && (
                <ReferenceLine 
                  y={indicators.sma_20} 
                  stroke="#FFB800" 
                  strokeDasharray="5 5" 
                  strokeOpacity={0.7}
                />
              )}
              
              {/* Candlesticks using Bar */}
              <Bar 
                dataKey="high" 
                barSize={8}
                shape={(props) => {
                  const { x, y, width, height, payload } = props;
                  if (!payload) return null;
                  
                  const color = payload.isGreen ? "#00FF94" : "#FF0055";
                  const candleWidth = Math.max(width * 0.8, 3);
                  
                  // Calculate positions
                  const range = maxValue - minValue;
                  const chartHeight = 330;
                  
                  const highY = ((maxValue - payload.high) / range) * chartHeight + 10;
                  const lowY = ((maxValue - payload.low) / range) * chartHeight + 10;
                  const openY = ((maxValue - payload.open) / range) * chartHeight + 10;
                  const closeY = ((maxValue - payload.close) / range) * chartHeight + 10;
                  
                  const bodyTop = Math.min(openY, closeY);
                  const bodyHeight = Math.max(Math.abs(closeY - openY), 1);
                  
                  return (
                    <g>
                      {/* Upper wick */}
                      <line
                        x1={x + width / 2}
                        y1={highY}
                        x2={x + width / 2}
                        y2={bodyTop}
                        stroke={color}
                        strokeWidth={1}
                      />
                      {/* Lower wick */}
                      <line
                        x1={x + width / 2}
                        y1={bodyTop + bodyHeight}
                        x2={x + width / 2}
                        y2={lowY}
                        stroke={color}
                        strokeWidth={1}
                      />
                      {/* Body */}
                      <rect
                        x={x + (width - candleWidth) / 2}
                        y={bodyTop}
                        width={candleWidth}
                        height={bodyHeight}
                        fill={payload.isGreen ? "transparent" : color}
                        stroke={color}
                        strokeWidth={1}
                      />
                    </g>
                  );
                }}
              />
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap justify-center gap-4 text-xs font-mono">
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#00F0FF]" />
          <span className="text-muted-foreground">Price</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#FFB800]" style={{ borderBottom: '1px dashed #FFB800' }} />
          <span className="text-muted-foreground">SMA 20</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#00FF94] opacity-60" />
          <span className="text-muted-foreground">Lower BB</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#FF0055] opacity-60" />
          <span className="text-muted-foreground">Upper BB</span>
        </div>
        {chartType === "candle" && (
          <>
            <div className="flex items-center gap-2">
              <div className="w-2 h-3 border border-[#00FF94]" />
              <span className="text-muted-foreground">Bullish</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-2 h-3 bg-[#FF0055]" />
              <span className="text-muted-foreground">Bearish</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default TimeChart;
