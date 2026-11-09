// Biểu đồ nhẹ (SVG thuần) cho tab Huấn luyện AI, nền sáng
const FEATURE_LABELS = {
  clim: 'Khí hậu khu vực theo tháng',
  lag1: 'LST kỳ trước (lag 1)',
  lag2: 'LST 2 kỳ trước (lag 2)',
  roll3: 'Trung bình 3 kỳ trước',
  ms: 'Mùa vụ (sin tháng)',
  mc: 'Mùa vụ (cos tháng)',
  ndvi: 'NDVI',
  luong_mua: 'Lượng mưa',
  do_am_dat: 'Độ ẩm đất',
  kinh_do: 'Kinh độ',
  vi_do: 'Vĩ độ',
};
const labelOf = (f) => FEATURE_LABELS[f] || (f.startsWith('lc_') ? `Lớp phủ: ${f.slice(3)}` : f);

export function PredChart({ series }) {
  if (!series || series.length < 2) return null;
  const W = 640, H = 240, L = 46, R = 12, T = 14, B = 34;
  const all = series.flatMap(s => [s.actual, s.pred, s.clim]);
  const lo = Math.floor(Math.min(...all) - 0.5), hi = Math.ceil(Math.max(...all) + 0.5);
  const x = (i) => L + (i / (series.length - 1)) * (W - L - R);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const path = (k) => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[k]).toFixed(1)}`).join(' ');
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const step = Math.max(1, Math.floor(series.length / 6));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="LST thực tế và dự báo trên tập kiểm tra">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
          <text x={L - 6} y={y(t) + 4} fontSize={12} fill="#475569" textAnchor="end">{t.toFixed(1)}</text>
        </g>
      ))}
      <path d={path('clim')} fill="none" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 4" />
      <path d={path('actual')} fill="none" stroke="#0f172a" strokeWidth={2.5} />
      <path d={path('pred')} fill="none" stroke="#1e40af" strokeWidth={2.5} />
      {series.map((s, i) => (i % step === 0 || i === series.length - 1) && (
        <text key={i} x={x(i)} y={H - 10} fontSize={12} fill="#475569" textAnchor="middle">{s.date.slice(5)}</text>
      ))}
    </svg>
  );
}

export function ScatterPlot({ points }) {
  if (!points || points.length < 3) return null;
  const S = 260, P = 36;
  const vals = points.flat();
  const lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals));
  const sc = (v) => P + ((v - lo) / (hi - lo || 1)) * (S - P - 10);
  const sy = (v) => S - sc(v) + P - 10;
  return (
    <svg viewBox={`0 0 ${S} ${S}`} style={{ width: '100%', maxWidth: 320, height: 'auto' }} role="img" aria-label="Thực tế so với dự báo">
      <line x1={sc(lo)} y1={sy(lo)} x2={sc(hi)} y2={sy(hi)} stroke="#94a3b8" strokeDasharray="4 4" />
      {points.map(([a, p], i) => <circle key={i} cx={sc(a)} cy={sy(p)} r={3} fill="#1e40af" opacity={0.45} />)}
      <text x={S / 2} y={S - 4} fontSize={12} fill="#475569" textAnchor="middle">LST thực (°C)</text>
      <text x={12} y={S / 2} fontSize={12} fill="#475569" textAnchor="middle" transform={`rotate(-90 12 ${S / 2})`}>Dự báo (°C)</text>
      <text x={P} y={14} fontSize={12} fill="#475569">{lo}–{hi} °C</text>
    </svg>
  );
}

export function ImportanceBars({ items }) {
  if (!items || !items.length) return null;
  const max = Math.max(...items.map(i => i.value)) || 1;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.slice(0, 8).map(i => (
        <div key={i.feature} style={{ display: 'grid', gridTemplateColumns: '190px 1fr 56px', gap: 10, alignItems: 'center', fontSize: 15 }}>
          <span>{labelOf(i.feature)}</span>
          <div style={{ background: '#eff6ff', borderRadius: 6, height: 12 }}>
            <div style={{ width: `${(i.value / max) * 100}%`, background: '#1e40af', height: 12, borderRadius: 6 }} />
          </div>
          <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{(i.value * 100).toFixed(1)}%</span>
        </div>
      ))}
    </div>
  );
}
