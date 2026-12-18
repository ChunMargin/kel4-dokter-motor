import React, { useState } from 'react';

/**
 * Grafik SVG responsif 7-hari tanpa dependensi berat.
 */
function SevenDayChart({ title, unit, rows, series, threshold, featured = false }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!rows?.length) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h3 className="text-sm font-medium text-slate-200">{title}</h3>
        <p className="mt-6 text-center text-xs text-slate-500">Belum ada data 7 hari</p>
      </div>
    );
  }

  const width = 560;
  const height = featured ? 340 : 210;
  const pad = { top: 18, right: 16, bottom: 30, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allValues = [];
  rows.forEach((r) => {
    series.forEach((s) => {
      const v = Number(r[s.key]);
      if (Number.isFinite(v)) allValues.push(v);
    });
  });
  if (threshold?.value !== undefined) allValues.push(threshold.value);

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(1, rawMax - rawMin);
  const yMin = Math.max(0, Math.floor(rawMin - span * 0.15));
  const yMax = Math.ceil(rawMax + span * 0.15);

  const xPos = (i) =>
    rows.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (rows.length - 1)) * plotW;
  const yPos = (val) => pad.top + ((yMax - val) / Math.max(0.001, yMax - yMin)) * plotH;

  const activeIdx = hoverIdx !== null ? hoverIdx : rows.length - 1;
  const activeRow = rows[activeIdx];

  return (
    <div className={`min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-5 ${featured ? 'lg:row-span-2' : ''}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-slate-100">{title}</h3>
          <p className="text-xs text-slate-400">
            {activeRow?.date}:{' '}
            {series.map((s, idx) => (
              <span key={s.key} className="mr-3 inline-flex items-center gap-2">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-slate-300">
                  {s.label}:{' '}
                  <strong className="font-mono font-medium tabular-nums text-slate-100">
                    {Number(activeRow?.[s.key] ?? 0).toFixed(s.decimals ?? 1)} {unit}
                  </strong>
                </span>
              </span>
            ))}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[560px] max-w-none overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
        {/* Grid horizontal */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + t * plotH;
          const val = yMax - t * (yMax - yMin);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke="#343438"
              />
              <text
                x={pad.left - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 text-xs font-mono"
              >
                {val.toFixed(yMax - yMin < 10 ? 1 : 0)}
              </text>
            </g>
          );
        })}

        {/* Garis batas threshold */}
        {threshold && threshold.value >= yMin && threshold.value <= yMax && (
          <g>
            <line
              x1={pad.left}
              y1={yPos(threshold.value)}
              x2={width - pad.right}
              y2={yPos(threshold.value)}
              stroke={threshold.color || '#b89b63'}
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text
              x={width - pad.right}
              y={yPos(threshold.value) - 4}
              textAnchor="end"
              className="text-xs font-medium"
              fill={threshold.color || '#b89b63'}
            >
              {threshold.label}
            </text>
          </g>
        )}

        {/* Garis seri data */}
        {series.map((s) => {
          const points = rows
            .map((r, i) => `${xPos(i)},${yPos(Number(r[s.key] ?? 0))}`)
            .join(' ');
          return (
            <polyline
              key={s.key}
              fill="none"
              stroke={s.color}
              strokeWidth={s.dashed ? 1.5 : 2.3}
              strokeDasharray={s.dashed ? '4 3' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={points}
            />
          );
        })}

        {/* Titik & zona hover */}
        {rows.map((r, i) => {
          const x = xPos(i);
          const isHovered = activeIdx === i;
          return (
            <g key={r.date || i}>
              {isHovered && (
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={height - pad.bottom}
                  stroke="#525256"
                  strokeWidth="1"
                />
              )}

              {series.map((s) => {
                const y = yPos(Number(r[s.key] ?? 0));
                return (
                  <circle
                    key={s.key}
                    cx={x}
                    cy={y}
                    r={isHovered ? 4 : 2.6}
                    fill={s.color}
                    stroke="#141415"
                    strokeWidth="1.2"
                  />
                );
              })}

              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                className={`text-xs font-mono ${
                  isHovered ? 'fill-cyan-300 font-medium' : 'fill-slate-500'
                }`}
              >
                {String(r.date).slice(5)}
              </text>

              {/* Hit target transparan */}
              <rect
                x={x - plotW / Math.max(2, rows.length * 2)}
                y={pad.top}
                width={plotW / Math.max(1, rows.length)}
                height={plotH + 20}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}
        </svg>
      </div>
    </div>
  );
}

export default function TrendCharts({ rows }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
      <SevenDayChart
        title="Suhu motor"
        unit="°C"
        rows={rows}
        threshold={{ value: 50, label: 'Ambang 50°C', color: '#bd7773' }}
        featured
        series={[
          { key: 't_avg', label: 'Rata-rata', color: '#55b6c0', decimals: 1 },
          { key: 't_max', label: 'Maksimum', color: '#a1a1a6', decimals: 1, dashed: true },
        ]}
      />

      <SevenDayChart
        title="Getaran piezo · RMS"
        unit="mVrms"
        rows={rows}
        threshold={{ value: 150, label: 'Ambang 150 mVrms', color: '#b89b63' }}
        series={[
          { key: 'v_rms', label: 'RMS', color: '#55b6c0', decimals: 1 },
          { key: 'v1_rms', label: 'P1', color: '#a1a1a6', decimals: 1, dashed: true },
          { key: 'v2_rms', label: 'P2', color: '#626268', decimals: 1, dashed: true },
        ]}
      />

      <SevenDayChart
        title="Arus beban motor"
        unit="A"
        rows={rows}
        threshold={{ value: 2.5, label: 'Ambang 2,5 A', color: '#bd7773' }}
        series={[
          { key: 'i_avg', label: 'Rata-rata', color: '#55b6c0', decimals: 2 },
          { key: 'i_max', label: 'Maksimum', color: '#a1a1a6', decimals: 2, dashed: true },
        ]}
      />
    </div>
  );
}
