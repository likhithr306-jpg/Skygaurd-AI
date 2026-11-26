import React from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const AnomalyDot = (props) => {
  const { cx, cy, payload } = props;
  if (!payload || !payload.is_anomaly) return null;
  return (
    <svg x={cx - 8} y={cy - 8} width={16} height={16} fill="none">
      <circle cx="8" cy="8" r="6" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx="8" cy="8" r="8" fill="#EF4444" opacity="0.4" className="animate-ping" />
    </svg>
  );
};

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-slate-900 border border-slate-700 p-3 rounded-lg shadow-xl text-xs text-slate-100">
        <p className="text-slate-400 font-mono mb-1">{label}</p>
        <p className="text-sm font-semibold">Temp: <span className="text-emerald-400">{data.temperature}°C</span></p>
        {data.is_anomaly ? (
          <div className="mt-2 flex items-center gap-1.5 text-red-400 font-bold bg-red-950/60 px-2 py-1 rounded border border-red-800">
            <AlertTriangle size={14} /><span>ML Anomaly Detected</span>
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-1 text-emerald-400">
            <CheckCircle2 size={13} /><span>Nominal Consensus</span>
          </div>
        )}
      </div>
    );
  }
  return null;
};

export default function TemperatureAnomalyChart({ telemetryData, stationId = "ST-01" }) {
  const defaultData = [
    { time: '14:40', temperature: 24.2, is_anomaly: false },
    { time: '14:42', temperature: 24.5, is_anomaly: false },
    { time: '14:44', temperature: 24.1, is_anomaly: false },
    { time: '14:46', temperature: 24.8, is_anomaly: false },
    { time: '14:48', temperature: 48.6, is_anomaly: true },
    { time: '14:50', temperature: 49.2, is_anomaly: true },
    { time: '14:52', temperature: 25.1, is_anomaly: false },
    { time: '14:54', temperature: 24.7, is_anomaly: false }
  ];
  const chartData = telemetryData && telemetryData.length > 0 ? telemetryData : defaultData;
  const hasActiveAnomaly = chartData.some((d) => d.is_anomaly);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl w-full">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            Real-Time Temperature Stream
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">{stationId}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">Isolation Forest Boundary & Consensus Telemetry</p>
        </div>
        <div className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 ${hasActiveAnomaly ? 'bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'}`}>
          <span className={`w-2 h-2 rounded-full ${hasActiveAnomaly ? 'bg-red-500' : 'bg-emerald-500'}`} />
          {hasActiveAnomaly ? 'CRITICAL ANOMALY' : 'GRID STABLE'}
        </div>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
            <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit="°C" />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine y={40} stroke="#EF4444" strokeDasharray="4 4" />
            <Line type="monotone" dataKey="temperature" stroke="#06B6D4" strokeWidth={2.5} dot={<AnomalyDot />} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
