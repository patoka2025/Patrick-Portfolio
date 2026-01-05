import { useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
  ReferenceLine
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";

export const PriceChart = ({ data, indicators, loading }) => {
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return [];
    
    return data.map((item, index) => ({
      date: item.date,
      close: item.close,
      high: item.high,
      low: item.low,
      open: item.open,
      sma20: indicators?.sma_20,
      sma50: indicators?.sma_50,
      upperBand: indicators?.upper_band,
      lowerBand: indicators?.lower_band,
    }));
  }, [data, indicators]);

  const minValue = useMemo(() => {
    if (chartData.length === 0) return 0;
    return Math.min(...chartData.map(d => d.low || d.close)) * 0.999;
  }, [chartData]);

  const maxValue = useMemo(() => {
    if (chartData.length === 0) return 1;
    return Math.max(...chartData.map(d => d.high || d.close)) * 1.001;
  }, [chartData]);

  if (loading) {
    return (
      <div className="h-[300px] flex items-center justify-center">
        <Skeleton className="w-full h-full skeleton-shimmer" />
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <div className="h-[300px] flex items-center justify-center text-muted-foreground font-mono">
        No chart data available
      </div>
    );
  }

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="chart-tooltip">
          <p className="text-xs text-muted-foreground mb-2">{label}</p>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Open:</span>
              <span className="font-mono text-foreground">{data.open?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">High:</span>
              <span className="font-mono text-[#00FF94]">{data.high?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Low:</span>
              <span className="font-mono text-[#FF0055]">{data.low?.toFixed(5)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Close:</span>
              <span className="font-mono text-[#00F0FF]">{data.close?.toFixed(5)}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="h-[300px]" data-testid="price-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="colorClose" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#00F0FF" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="#00F0FF" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid 
            strokeDasharray="3 3" 
            stroke="rgba(255,255,255,0.05)" 
            vertical={false}
          />
          <XAxis 
            dataKey="date" 
            tick={{ fill: '#888888', fontSize: 10 }}
            tickLine={{ stroke: '#27272A' }}
            axisLine={{ stroke: '#27272A' }}
            tickFormatter={(value) => value.slice(5)}
          />
          <YAxis 
            domain={[minValue, maxValue]}
            tick={{ fill: '#888888', fontSize: 10 }}
            tickLine={{ stroke: '#27272A' }}
            axisLine={{ stroke: '#27272A' }}
            tickFormatter={(value) => value.toFixed(4)}
            width={70}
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
          
          <Area
            type="monotone"
            dataKey="close"
            stroke="#00F0FF"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#colorClose)"
          />
        </AreaChart>
      </ResponsiveContainer>
      
      {/* Legend */}
      <div className="flex justify-center gap-6 mt-2 text-xs font-mono">
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#00F0FF]" />
          <span className="text-muted-foreground">Price</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#FFB800] opacity-70" style={{ borderStyle: 'dashed' }} />
          <span className="text-muted-foreground">SMA 20</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#00FF94] opacity-50" />
          <span className="text-muted-foreground">Lower BB</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-0.5 bg-[#FF0055] opacity-50" />
          <span className="text-muted-foreground">Upper BB</span>
        </div>
      </div>
    </div>
  );
};

export default PriceChart;
