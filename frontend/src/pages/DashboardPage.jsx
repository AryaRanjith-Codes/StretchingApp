import { Component, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import PoseCamera from '../components/PoseCamera.jsx';
import { useCoachDashboardData } from '../hooks/useCoachDashboardData.js';

// Small inline error boundary: any render-time throw inside the dashboard body
// shows the actual error on-screen instead of leaving the page blank. Useful
// during active development; worth replacing with a nicer global boundary
// once this page stabilises.
class DashboardErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('[DashboardPage] render crash:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 p-8">
          <div className="max-w-3xl mx-auto rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6">
            <h1 className="font-serif text-xl font-semibold text-rose-500">
              Dashboard crashed while rendering
            </h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
              Open DevTools → Console for the full stack. Summary below:
            </p>
            <pre className="mt-4 text-xs overflow-auto whitespace-pre-wrap text-rose-400">
              {String(this.state.error?.stack || this.state.error)}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ------------------------------------------------------------------ *
 * WarmUp — Coach dashboard
 *
 * The coach view consumes live Supabase data via useCoachDashboardData.
 * RADAR_AREAS below stays as a one-array fallback that the radar chart
 * falls back to only if no exercise has any form scores recorded yet,
 * so the shape never collapses into nothing on a brand-new team.
 * ------------------------------------------------------------------ */

const RADAR_AREAS = [
  { label: 'Knee', value: 0.78 },
  { label: 'Hamstring', value: 0.72 },
  { label: 'Groin', value: 0.68 },
  { label: 'Calf', value: 0.82 },
  { label: 'Hip Flexor', value: 0.65 },
  { label: 'Quad', value: 0.74 },
];

/* ------------------------------------------------------------------ *
 *  Student (player) mock data — mirrors the StretchGuard screenshot
 *  structure, but the vocabulary and shape match our own WarmUp site
 *  (FIFA 11+ / Nordic warm-up — stretches rather than "routines").
 * ------------------------------------------------------------------ */

const STUDENT_STRETCHES = [
  { name: 'Standing reach',       hold: 'Hold 20s',         status: 'done' },
  { name: 'Hamstring reach',      hold: 'Hold 30s',         status: 'done' },
  { name: 'Butterfly stretch',    hold: 'Hold 30s',         status: 'next' },
  { name: 'Calf stretch',         hold: 'Hold 25s · each leg', status: 'todo' },
  { name: 'Walking lunge',        hold: '8 reps',           status: 'todo' },
  { name: 'ACL knee control squat', hold: '10 reps',        status: 'todo' },
];

const STUDENT_STREAK = [
  { letter: 'M', done: true },
  { letter: 'T', done: true },
  { letter: 'W', done: true },
  { letter: 'T', done: true },
  { letter: 'F', done: true },
  { letter: 'S', today: true },
  { letter: 'S' },
];

const STUDENT_TREND = [
  { label: 'Sun', value: 64 },
  { label: 'Mon', value: 68 },
  { label: 'Tue', value: 66 },
  { label: 'Wed', value: 73 },
  { label: 'Thu', value: 72 },
  { label: 'Fri', value: 75 },
  { label: 'Sat', value: 78 },
];

const STUDENT_LAST_SESSION = [
  { name: 'Standing reach',   pct: 92, tier: 'strong' },
  { name: 'Hamstring reach',  pct: 84, tier: 'watch'  },
  { name: 'Butterfly stretch', pct: 88, tier: 'strong' },
  { name: 'Calf stretch',     pct: 80, tier: 'watch'  },
  { name: 'Walking lunge',    pct: 66, tier: 'watch',
    note: 'Front knee stopped shallow — aim deeper, torso tall.' },
  { name: 'ACL knee control squat', pct: 58, tier: 'low',
    note: 'Knee caved inward — push it out over your toes.' },
];

/* ------------------------------------------------------------------ *
 *  Small shared bits
 * ------------------------------------------------------------------ */

function BrandMark() {
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-7 w-7 text-stone-900 dark:text-stone-100">
        <path
          d="M8 24 L14 8 L18 20 L22 12 L26 24"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cx="16" cy="26" r="1.6" fill="currentColor" />
      </svg>
      <span className="font-serif text-xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
        WarmUp
      </span>
    </div>
  );
}

function Card({ className = '', children }) {
  return (
    <div
      className={`rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900/60 ${className}`}
    >
      {children}
    </div>
  );
}

function Badge({ tone = 'neutral', children }) {
  const map = {
    neutral: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
    accent: 'bg-accent/10 text-accent dark:bg-accent/15',
    up: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    down: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    high: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
    med: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${map[tone]}`}>
      {children}
    </span>
  );
}

function StatCard({ icon, value, suffix, label, caption, trend, tone = 'neutral' }) {
  const valueColor = {
    neutral: 'text-stone-900 dark:text-stone-50',
    alert: 'text-rose-500 dark:text-rose-400',
  }[tone];

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200">
          {icon}
        </div>
        {trend && (
          <Badge tone={trend.startsWith('+') ? 'up' : 'down'}>
            {trend.startsWith('+') ? '▲' : '▼'} {trend}
          </Badge>
        )}
      </div>
      <div className="mt-4 flex items-baseline gap-1">
        <span className={`font-serif text-4xl font-semibold ${valueColor}`}>{value}</span>
        {suffix && <span className="text-sm text-stone-500 dark:text-stone-400">{suffix}</span>}
      </div>
      <p className="mt-1 text-sm font-medium text-stone-700 dark:text-stone-200">{label}</p>
      {caption && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{caption}</p>}
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 *  Icons used inside stat cards + section headers
 * ------------------------------------------------------------------ */

const IconTrend = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M3 17l6-6 4 4 7-7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14 8h6v6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconUsers = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M17 11a4 4 0 10-8 0 4 4 0 008 0z" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 21v-2a4 4 0 014-4h5a4 4 0 014 4v2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M17 7a3 3 0 110 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconCheck = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconBell = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M10 21a2 2 0 004 0" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconShield = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconCamera = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="13" r="4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconChartBar = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M3 3v18h18" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="7" y="10" width="3" height="8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="12" y="6" width="3" height="12" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="17" y="13" width="3" height="5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconTarget = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconSliders = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path d="M4 7h10M20 7h-2M4 17h4M20 17h-8M4 12h14M20 12h0" strokeLinecap="round" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </svg>
);
const IconWarn = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
    <path d="M12 3l10 18H2L12 3z" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 10v4M12 18h0" strokeLinecap="round" />
  </svg>
);
const IconSend = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ------------------------------------------------------------------ *
 *  Stick-figure silhouettes — pro reference vs. player
 * ------------------------------------------------------------------ */

function StickFigure({ color, highlightKnee }) {
  return (
    <svg viewBox="0 0 200 320" className="h-full w-auto">
      {/* Head */}
      <circle cx="100" cy="42" r="22" stroke={color} strokeWidth="6" fill="none" />
      {/* Torso */}
      <line x1="100" y1="64" x2="100" y2="170" stroke={color} strokeWidth="6" strokeLinecap="round" />
      {/* Arms */}
      <line x1="100" y1="90" x2="60" y2="140" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <line x1="100" y1="90" x2="140" y2="140" stroke={color} strokeWidth="6" strokeLinecap="round" />
      {/* Hip crossbar */}
      <line x1="76" y1="170" x2="124" y2="170" stroke={color} strokeWidth="6" strokeLinecap="round" />
      {/* Legs — right one deliberately angled to suggest a hip flexor lunge */}
      <line x1="76" y1="170" x2="60" y2="260" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <line x1="60" y1="260" x2="55" y2="300" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <line x1="124" y1="170" x2="150" y2="230" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <line x1="150" y1="230" x2="130" y2="300" stroke={color} strokeWidth="6" strokeLinecap="round" />
      {/* Highlight the problem joint on the player view */}
      {highlightKnee && (
        <circle cx="150" cy="230" r="18" stroke={color} strokeWidth="2" fill="none" opacity="0.5" />
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 *  Charts (hand-rolled inline SVG — no external library)
 * ------------------------------------------------------------------ */

function LineChart({ data }) {
  const width = 520;
  const height = 200;
  const padX = 36;
  const padTop = 20;
  const padBottom = 32;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const min = 60;
  const max = 100;

  const points = data.map((d, i) => {
    const x = padX + (i * innerW) / (data.length - 1);
    const y = padTop + innerH - ((d.value - min) / (max - min)) * innerH;
    return { x, y, value: d.value, label: d.label };
  });

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  const area = `${path} L${points[points.length - 1].x},${padTop + innerH} L${points[0].x},${padTop + innerH} Z`;

  const gridYs = [100, 75, 50, 25];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {gridYs.map((g) => {
        const y = padTop + innerH - ((g - 0) / 100) * innerH;
        return (
          <g key={g}>
            <line x1={padX} y1={y} x2={width - padX} y2={y} className="stroke-stone-200 dark:stroke-stone-800" strokeWidth="1" />
            <text x={padX - 8} y={y + 4} textAnchor="end" className="fill-stone-400 dark:fill-stone-500 text-[10px]">
              {g}
            </text>
          </g>
        );
      })}

      <defs>
        <linearGradient id="lineFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#e85d4a" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#e85d4a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#lineFill)" />
      <path d={path} fill="none" stroke="#e85d4a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {points.map((p) => (
        <g key={p.label}>
          <circle cx={p.x} cy={p.y} r="4" fill="#e85d4a" />
          <text x={p.x} y={p.y - 10} textAnchor="middle" className="fill-stone-700 dark:fill-stone-200 text-[11px] font-semibold">
            {p.value}
          </text>
          <text x={p.x} y={height - 10} textAnchor="middle" className="fill-stone-500 dark:fill-stone-400 text-[10px]">
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function BarChart({ data }) {
  const width = 520;
  const height = 200;
  const padX = 36;
  const padTop = 20;
  const padBottom = 50;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const barW = innerW / data.length - 14;

  const colorFor = (tier) => {
    if (tier === 'strong') return '#10b981';
    if (tier === 'watch') return '#f59e0b';
    return '#f43f5e';
  };

  const gridYs = [100, 75, 50, 25];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {gridYs.map((g) => {
        const y = padTop + innerH - (g / 100) * innerH;
        return (
          <g key={g}>
            <line x1={padX} y1={y} x2={width - padX} y2={y} className="stroke-stone-200 dark:stroke-stone-800" strokeWidth="1" />
            <text x={padX - 8} y={y + 4} textAnchor="end" className="fill-stone-400 dark:fill-stone-500 text-[10px]">
              {g}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const x = padX + i * (innerW / data.length) + 7;
        const h = (d.value / 100) * innerH;
        const y = padTop + innerH - h;
        return (
          <g key={d.label}>
            <rect x={x} y={y} width={barW} height={h} rx="6" fill={colorFor(d.tier)} />
            <text x={x + barW / 2} y={height - 24} textAnchor="middle" className="fill-stone-500 dark:fill-stone-400 text-[10px]">
              {d.label}
            </text>
          </g>
        );
      })}

      {/* legend */}
      {[
        { label: 'Strong', color: '#10b981' },
        { label: 'Watch', color: '#f59e0b' },
        { label: 'Low', color: '#f43f5e' },
      ].map((l, i) => (
        <g key={l.label} transform={`translate(${padX + i * 70}, ${height - 8})`}>
          <rect x="0" y="-8" width="10" height="10" rx="2" fill={l.color} />
          <text x="16" y="1" className="fill-stone-500 dark:fill-stone-400 text-[10px]">{l.label}</text>
        </g>
      ))}
    </svg>
  );
}

function RadarChart({ data }) {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 120;
  const levels = 4;

  const angleFor = (i) => (Math.PI * 2 * i) / data.length - Math.PI / 2;
  const point = (i, r) => {
    const a = angleFor(i);
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  };

  const ringPaths = Array.from({ length: levels }, (_, lv) => {
    const r = ((lv + 1) / levels) * radius;
    const pts = data.map((_, i) => point(i, r));
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + ' Z';
  });

  const dataPts = data.map((d, i) => point(i, d.value * radius));
  const dataPath = dataPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + ' Z';

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto max-w-[360px] mx-auto">
      {ringPaths.map((d, i) => (
        <path key={i} d={d} fill="none" className="stroke-stone-300 dark:stroke-stone-700" strokeWidth="1" />
      ))}
      {data.map((_, i) => {
        const p = point(i, radius);
        return (
          <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} className="stroke-stone-300 dark:stroke-stone-700" strokeWidth="1" />
        );
      })}

      <path d={dataPath} fill="#e85d4a" fillOpacity="0.2" stroke="#e85d4a" strokeWidth="2" />
      {dataPts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill="#e85d4a" />
      ))}

      {data.map((d, i) => {
        const labelPt = point(i, radius + 24);
        return (
          <text
            key={d.label}
            x={labelPt.x}
            y={labelPt.y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-stone-600 dark:fill-stone-300 text-[12px] font-medium"
          >
            {d.label}
          </text>
        );
      })}
    </svg>
  );
}

function ProgressRing({ pct, centerLabel, centerSub }) {
  const size = 120;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-28 w-28">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        className="stroke-stone-200 dark:stroke-stone-800"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        stroke="#e85d4a"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2}
        y={size / 2 - 2}
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-stone-900 dark:fill-stone-50 font-serif text-2xl font-semibold"
      >
        {centerLabel}
      </text>
      {centerSub && (
        <text
          x={size / 2}
          y={size / 2 + 20}
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-stone-500 dark:fill-stone-400 text-[9px] font-semibold tracking-[0.2em] uppercase"
        >
          {centerSub}
        </text>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 *  Squad row + filter
 * ------------------------------------------------------------------ */

function SquadRow({ player }) {
  const barColor = player.tier === 'strong'
    ? 'bg-emerald-500'
    : player.tier === 'watch' ? 'bg-amber-500' : 'bg-rose-500';
  const pctColor = player.tier === 'strong'
    ? 'text-emerald-500'
    : player.tier === 'watch' ? 'text-amber-500' : 'text-rose-500';
  const edge = player.tier === 'low' ? 'border-l-rose-500' : player.tier === 'watch' ? 'border-l-amber-500' : 'border-l-emerald-500';

  return (
    <div className={`relative flex items-center gap-3 border-l-4 ${edge} px-3 py-3 rounded-r-lg hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors`}>
      <div className="relative shrink-0">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-stone-700 to-stone-500 text-white text-xs font-semibold">
          {player.initials}
        </div>
        <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-stone-900 text-[9px] font-semibold text-stone-100 ring-2 ring-white dark:ring-stone-900">
          {player.number}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">{player.name}</p>
        <p className="text-[11px] text-stone-500 dark:text-stone-400">{player.role}</p>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
          <div className={`h-full ${barColor}`} style={{ width: `${player.pct}%` }} />
        </div>
      </div>
      <div className="text-right">
        <p className="text-[11px] text-stone-500 dark:text-stone-400">{player.completed}/{player.total}</p>
        <p className={`text-sm font-semibold ${pctColor}`}>{player.pct}%</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  Page
 * ------------------------------------------------------------------ */

function CoachDashboardBody() {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();

  const [squadFilter, setSquadFilter] = useState('all');
  const [threshold, setThreshold] = useState(70);
  const [holdTarget, setHoldTarget] = useState(30);
  const [alertSensitivity, setAlertSensitivity] = useState(6);

  const dash = useCoachDashboardData({ profile });

  const coachName = profile?.full_name || 'Coach';
  const coachTitle = 'Head Coach';
  const initials = coachName
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const filteredSquad = useMemo(() => {
    if (squadFilter === 'attention') return dash.squad.filter((p) => p.tier !== 'strong');
    if (squadFilter === 'completed') return dash.squad.filter((p) => p.completed === p.total && p.total > 0);
    return dash.squad;
  }, [squadFilter, dash.squad]);

  // Radar: derive muscle-area coverage from the exercise catalog + real form
  // scores. Falls back to the RADAR_AREAS placeholder shape when there's no
  // live data yet so the chart doesn't collapse.
  const radarAreas = useMemo(() => {
    const groups = {};
    for (const ex of dash.exercises) {
      const rows = dash.completions.filter((c) => c.exercise_id === ex.id && c.form_score != null);
      if (!rows.length) continue;
      const avg = rows.reduce((s, c) => s + c.form_score, 0) / rows.length;
      const area = ex.muscle_area || 'other';
      if (!groups[area]) groups[area] = [];
      groups[area].push(avg);
    }
    const labelFor = {
      knee: 'Knee', hamstring: 'Hamstring', groin: 'Groin',
      calf: 'Calf', hip_flexor: 'Hip Flexor', quad: 'Quad',
    };
    const out = Object.entries(groups).map(([area, vals]) => ({
      label: labelFor[area] || area,
      value: vals.reduce((s, v) => s + v, 0) / vals.length / 100,
    }));
    return out.length ? out : RADAR_AREAS;
  }, [dash.exercises, dash.completions]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  // ---- Empty states ------------------------------------------------
  if (dash.needsTeamCode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 p-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/15 text-accent">
            <IconUsers />
          </div>
          <h1 className="mt-4 font-serif text-xl font-semibold">No team assigned yet</h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
            Your coach account has no team_code set, so the dashboard has nothing to show. Add one in your Supabase
            <code className="mx-1 rounded bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 text-[11px]">public.profiles</code>
            row (or re-sign-up and fill the Team code field), then reload.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-5 inline-flex items-center rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (dash.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-950 text-stone-500 dark:text-stone-400">
        <p className="text-sm">Loading dashboard…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 transition-colors">
      {/* -------------------------------------------------------- */}
      {/*  Header                                                 */}
      {/* -------------------------------------------------------- */}
      <header className="sticky top-0 z-40 border-b border-stone-200 dark:border-stone-800 bg-stone-100/90 dark:bg-stone-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <BrandMark />
            <Badge tone="accent">Coach</Badge>
            <div className="hidden md:block text-sm text-stone-500 dark:text-stone-400 pl-4 border-l border-stone-200 dark:border-stone-800">
              {dash.team?.name || profile?.team_code || 'Team'}
              {dash.session?.title ? ` · ${dash.session.title}` : ''}
              {dash.session?.scheduled_at
                ? ` · ${new Date(dash.session.scheduled_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
                : ''}
            </div>
          </div>
          <div className="flex items-center gap-4">
            {dash.session?.status === 'live' && (
              <span className="hidden sm:inline-flex items-center gap-2 rounded-full bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-500">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-60"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500"></span>
                </span>
                Session live
              </span>
            )}
            <ThemeToggle />
            <div className="flex items-center gap-2 rounded-full border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 pl-1 pr-3 py-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 text-white text-xs font-semibold">
                {initials}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">{coachName}</p>
                <p className="text-[10px] text-stone-500 dark:text-stone-400">{coachTitle}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="ml-2 text-[10px] uppercase tracking-wider text-stone-500 hover:text-accent"
                title="Sign out"
              >
                Out
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* -------------------------------------------------------- */}
      {/*  Body                                                   */}
      {/* -------------------------------------------------------- */}
      <main className="mx-auto max-w-[1600px] px-6 py-8 space-y-8">
        {/* Top stat strip — live from dash.summary */}
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          <StatCard
            icon={<IconTrend />}
            value={`${dash.summary.avgForm}%`}
            label="Avg form accuracy"
            caption="across active squad"
          />
          <StatCard
            icon={<IconUsers />}
            value={dash.summary.rosterSize}
            label="Players on roster"
            caption={dash.session ? 'in current session' : 'no session running'}
          />
          <StatCard
            icon={<IconCheck />}
            value={dash.completions.filter((c) => c.completed).length}
            suffix={`/${dash.completions.length || 0}`}
            label="Warm-ups completed"
            caption={`${dash.summary.completedPlayers} players finished`}
          />
          <StatCard
            icon={<IconBell />}
            value={dash.summary.alertCount}
            label="Flagged for form"
            caption={`below ${threshold}% threshold`}
            tone="alert"
          />
          <StatCard
            icon={<IconShield />}
            value={radarAreas.length ? `${Math.round(radarAreas.reduce((s, r) => s + r.value, 0) / radarAreas.length * 100)}%` : '—'}
            label="Injury-risk coverage"
            caption="knee · ACL · hamstring"
          />
        </section>

        {/* Main workspace: Live session + Squad */}
        <section className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6">
          {/* Live session + per-stretch charts stack */}
          <div className="space-y-6">
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-lg font-semibold">
                  <IconCamera /> Live session
                </h2>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-500">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    LIVE
                  </span>
                  <button type="button" className="rounded-full border border-stone-200 dark:border-stone-700 px-3 py-1 text-xs text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800">
                    Pause
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 md:grid-cols-[1fr_1fr_1.1fr] gap-4">
                {/* Pro reference */}
                <div className="relative rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 p-4 h-72 flex items-end justify-center">
                  <span className="absolute left-3 top-3 text-[10px] font-semibold tracking-wider uppercase bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">
                    Pro reference
                  </span>
                  <StickFigure color="#10b981" />
                  <span className="absolute bottom-3 left-3 text-xs text-stone-500 dark:text-stone-400">Ideal form</span>
                </div>
                {/* Player — live camera feed. Pose engine wiring lands on the
                    POSE-ENGINE-SEAM props in PoseCamera when the ML side ships. */}
                <PoseCamera
                  title="Tyler Brooks · #9"
                  subtitle="Lunge hip flexor · live feed"
                />

                {/* Metrics column */}
                <div className="flex flex-col gap-4">
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 p-4 flex items-center gap-4">
                    {/* ring */}
                    <div className="relative h-20 w-20 shrink-0">
                      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                        <circle cx="40" cy="40" r="32" fill="none" className="stroke-stone-200 dark:stroke-stone-800" strokeWidth="8" />
                        <circle
                          cx="40"
                          cy="40"
                          r="32"
                          fill="none"
                          stroke="#e85d4a"
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={`${(42 / 100) * 201} 201`}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="font-serif text-xl font-bold">42</span>
                        <span className="text-[9px] text-stone-500 dark:text-stone-400 uppercase tracking-wider">Match %</span>
                      </div>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-stone-500 dark:text-stone-400">Current warm-up</p>
                      <p className="font-serif text-lg font-semibold">Lunge Hip Flexor</p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">Hold 2s / 30s</p>
                      <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                        <div className="h-full bg-accent" style={{ width: '8%' }} />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <MetricTile label="Hip" value="88" delta="±2°" refValue="ref 90°" ok />
                    <MetricTile label="Knee" value="108" delta="Δ18°" refValue="ref 90°" alert />
                    <MetricTile label="Ankle" value="78" delta="±7°" refValue="ref 85°" ok />
                  </div>

                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs flex gap-2">
                    <IconWarn />
                    <div>
                      <p className="font-semibold text-amber-600 dark:text-amber-300">Deviation above threshold — coach notified.</p>
                      <p className="mt-0.5 text-stone-600 dark:text-stone-300">Right knee is tracking medial to the ankle.</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 px-4 py-3 text-sm text-stone-700 dark:text-stone-200">
                <span className="font-semibold">Correction cue: </span>
                "Knee out, over your toes." Reset and hold 3 slow reps before the next rep counts.
              </div>
            </Card>

            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="p-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
                  <IconTrend /> Team form accuracy by warm-up
                </h3>
                <div className="mt-3">
                  {dash.formAccuracySeries.length ? (
                    <LineChart data={dash.formAccuracySeries} />
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-stone-400 py-8 text-center">
                      No form scores recorded yet.
                    </p>
                  )}
                </div>
              </Card>
              <Card className="p-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
                  <IconChartBar /> Completion rate by warm-up
                </h3>
                <div className="mt-3">
                  {dash.completionSeries.length ? (
                    <BarChart data={dash.completionSeries} />
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-stone-400 py-8 text-center">
                      No completions recorded yet.
                    </p>
                  )}
                </div>
              </Card>
            </div>

            {/* Radar */}
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
                  <IconTarget /> Injury-risk coverage by body area
                </h3>
                <Badge tone="up">▲ +9% vs last</Badge>
              </div>
              <div className="mt-4">
                <RadarChart data={radarAreas} />
              </div>
            </Card>
          </div>

          {/* Right rail: Squad + Alerts + Params */}
          <div className="space-y-6">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
                  <IconUsers /> Squad <span className="text-stone-400">{dash.squad.length}</span>
                </h3>
              </div>
              <div className="mt-3 inline-flex rounded-full border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-stone-900 p-1 text-xs">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'attention', label: 'Needs attention' },
                  { id: 'completed', label: 'Completed' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSquadFilter(t.id)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      squadFilter === t.id
                        ? 'bg-accent text-white'
                        : 'text-stone-600 dark:text-stone-300 hover:text-accent'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 max-h-[480px] overflow-y-auto pr-1 space-y-1">
                {filteredSquad.length === 0 ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400 py-6 text-center">
                    {dash.squad.length === 0
                      ? `No players have joined team “${profile?.team_code}” yet. Share your team code with your players at sign-up.`
                      : 'No players match this filter.'}
                  </p>
                ) : (
                  filteredSquad.map((p) => <SquadRow key={p.id} player={p} />)
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-500">
                  <IconBell /> Form alerts
                </h3>
                <Badge tone="down">{dash.alerts.length} new</Badge>
              </div>
              <div className="mt-3 space-y-3">
                {dash.alerts.length === 0 && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 py-6 text-center">
                    No form alerts right now.
                  </p>
                )}
                {dash.alerts.map((a) => (
                  <div key={a.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">{a.name}</p>
                      <Badge tone={a.severity === 'HIGH' ? 'high' : 'med'}>
                        {a.severity} · {a.deviation}
                      </Badge>
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-sm font-medium">
                      <IconWarn /> {a.title}
                    </p>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                      {a.detail}
                    </p>
                    <div className="mt-3 flex items-center gap-3">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                      >
                        <IconSend /> Notify player
                      </button>
                      <button
                        type="button"
                        className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
                <IconSliders /> Session parameters
              </h3>
              <div className="mt-4 space-y-5">
                <SliderRow label="Form accuracy threshold" value={threshold} setValue={setThreshold} min={50} max={95} suffix="%" />
                <SliderRow label="Hold target per stretch" value={holdTarget} setValue={setHoldTarget} min={10} max={60} suffix="s" />
                <SliderRow label="Alert sensitivity" value={alertSensitivity} setValue={setAlertSensitivity} min={1} max={10} />
              </div>
              <div className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs flex items-start gap-2">
                <div className="h-4 w-4 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3">
                    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <p className="text-emerald-700 dark:text-emerald-300">
                  On-device pose tracking · no video stored or uploaded
                </p>
              </div>
              <button
                type="button"
                className="mt-4 w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-accent hover:text-accent transition-colors"
              >
                Copy session summary for trainer
              </button>
            </Card>
          </div>
        </section>

        <p className="text-xs text-stone-500 dark:text-stone-400 text-center">
          Signed in as {profile?.email || user?.email} · Team <span className="font-semibold">{profile?.team_code}</span> · Live data from Supabase · {dash.error ? `error: ${dash.error.message}` : 'realtime connected'}
        </p>
      </main>
    </div>
  );
}

/* ================================================================== *
 *  Student (player) dashboard — same WarmUp design system, laid out
 *  after the StretchGuard reference the user shared.
 * ================================================================== */

function StudentDashboardBody() {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  const fullName = profile?.full_name || 'Jordan Lee';
  const firstName = fullName.split(/\s+/)[0];
  const initials = fullName
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  const done = STUDENT_STRETCHES.filter((s) => s.status === 'done').length;
  const total = STUDENT_STRETCHES.length;
  const pct = Math.round((done / total) * 100);

  const monthlyBest = STUDENT_TREND[STUDENT_TREND.length - 1].value + 16; // playful mock
  const sessionsThisMonth = 14;
  const totalReps = 320;

  const tierBar = (t) =>
    t === 'strong' ? 'bg-emerald-500' : t === 'watch' ? 'bg-amber-500' : 'bg-rose-500';
  const tierText = (t) =>
    t === 'strong' ? 'text-emerald-500' : t === 'watch' ? 'text-amber-500' : 'text-rose-500';

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 transition-colors">
      {/* -------------------------------------------------------- */}
      {/*  Header                                                 */}
      {/* -------------------------------------------------------- */}
      <header className="sticky top-0 z-40 border-b border-stone-200 dark:border-stone-800 bg-stone-100/90 dark:bg-stone-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <BrandMark />
            <Badge tone="accent">Player</Badge>
            <div className="hidden md:block text-sm text-stone-500 dark:text-stone-400 pl-4 border-l border-stone-200 dark:border-stone-800">
              Varsity Soccer · Pre-match warm-up
            </div>
          </div>
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <div className="flex items-center gap-2 rounded-full border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 pl-1 pr-3 py-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-accent to-rose-500 text-white text-xs font-semibold">
                {initials}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">{fullName}</p>
                <p className="text-[10px] text-stone-500 dark:text-stone-400">Forward · Varsity</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="ml-2 text-[10px] uppercase tracking-wider text-stone-500 hover:text-accent"
                title="Sign out"
              >
                Out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* ========== LEFT COLUMN ========== */}
          <div className="lg:col-span-7 space-y-6">
            {/* Greeting + progress */}
            <Card className="p-6 sm:p-8">
              <p className="text-xs uppercase tracking-[0.2em] text-stone-500 dark:text-stone-400">
                {new Date().toLocaleDateString(undefined, { weekday: 'long' })} · pre-match warm-up
              </p>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-stone-50">
                {greeting}, <span className="italic">{firstName}</span>
              </h1>

              <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-6">
                <ProgressRing pct={pct} centerLabel={pct} centerSub="Today" />
                <div className="flex-1">
                  <p className="font-serif text-xl font-semibold text-stone-900 dark:text-stone-50">
                    {done} of {total} stretches done
                  </p>
                  <p className="mt-1 text-sm text-stone-600 dark:text-stone-300 max-w-md">
                    Finish your warm-up before kickoff to keep your streak alive.
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="mt-6 btn-accent w-full sm:w-auto"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Continue warm-up
              </button>
            </Card>

            {/* Live camera — player's own pose capture. Pose engine wiring
                lands on the POSE-ENGINE-SEAM props when the ML side ships. */}
            <PoseCamera
              title="Your camera"
              subtitle="Switch it on when you're ready to start a stretch — we'll check your form live."
            />

            {/* Today's warm-up checklist */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">
                  <IconCheck /> Today&apos;s warm-up
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {done} / {total}
                </span>
              </div>

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
              </div>

              <ul className="mt-4 divide-y divide-stone-200 dark:divide-stone-800">
                {STUDENT_STRETCHES.map((s) => {
                  const isDone = s.status === 'done';
                  const isNext = s.status === 'next';
                  return (
                    <li key={s.name} className="flex items-center gap-3 py-3">
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                          isDone
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                            : isNext
                              ? 'border-accent bg-accent/15 text-accent'
                              : 'border-stone-300 dark:border-stone-700 text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        {isDone ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="h-3.5 w-3.5">
                            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : isNext ? (
                          <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        ) : null}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold ${isDone ? 'text-stone-500 dark:text-stone-400 line-through' : 'text-stone-900 dark:text-stone-100'}`}>
                          {s.name}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400">{s.hold}</p>
                      </div>
                      <Badge tone={isDone ? 'up' : isNext ? 'accent' : 'neutral'}>
                        {isDone ? 'Done' : isNext ? 'Up next' : 'To do'}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Last session breakdown */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">
                  <IconTrend /> Last session — how your form looked
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400">Thu · 78% overall</span>
              </div>

              <div className="mt-4 space-y-4">
                {STUDENT_LAST_SESSION.map((s) => (
                  <div key={s.name}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-stone-800 dark:text-stone-100">{s.name}</span>
                      <span className={`font-semibold tabular-nums ${tierText(s.tier)}`}>{s.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                      <div className={`h-full ${tierBar(s.tier)}`} style={{ width: `${s.pct}%` }} />
                    </div>
                    {s.note && (
                      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                        <IconWarn />
                        <span>{s.note}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* ========== RIGHT COLUMN ========== */}
          <div className="lg:col-span-5 space-y-6">
            {/* Streak */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                    <path d="M13 2s2 3 2 6-2 4-2 6 3 2 3 6a6 6 0 01-12 0c0-4 4-4 4-8 0-3-2-5-2-5s4 1 7 5z" />
                  </svg>
                </div>
                <div>
                  <p className="font-serif text-2xl font-semibold text-stone-900 dark:text-stone-50">
                    5 <span className="text-base font-sans font-medium text-stone-500 dark:text-stone-400">days</span>
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">warm-up streak</p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-7 gap-2">
                {STUDENT_STREAK.map((d, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold ${
                        d.done
                          ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40'
                          : d.today
                            ? 'border border-accent text-accent'
                            : 'border border-stone-200 dark:border-stone-800 text-stone-400 dark:text-stone-600'
                      }`}
                    >
                      {d.done ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="h-3.5 w-3.5">
                          <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : null}
                    </div>
                    <span className="text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      {d.letter}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Form trend */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">
                  <IconTrend /> Your form trend
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400">last 7 sessions</span>
              </div>
              <div className="mt-2">
                <LineChart data={STUDENT_TREND} />
              </div>
            </Card>

            {/* Work on this */}
            <Card className="p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">
                <IconTarget /> Work on this
              </h2>
              <div className="mt-3 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
                  <IconBell />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">Knee control</p>
                  <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
                    Your knee drifts inward on lunges and the ACL squat. Cue: push your knee out, over your toes.
                  </p>
                </div>
              </div>
            </Card>

            {/* This month */}
            <Card className="p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">
                <IconChartBar /> This month
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                {[
                  { value: monthlyBest, label: 'best form' },
                  { value: sessionsThisMonth, label: 'sessions' },
                  { value: totalReps, label: 'total reps' },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 p-3 text-center">
                    <p className="font-serif text-2xl font-semibold text-emerald-500">{m.value}</p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">{m.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge tone="up">★ 5-day streak</Badge>
                <Badge tone="up">✓ Perfect week</Badge>
                <Badge tone="accent">☆ Form 90+</Badge>
              </div>
            </Card>
          </div>
        </div>

        <p className="text-xs text-stone-500 dark:text-stone-400 text-center">
          Signed in as {profile?.email || user?.email} · Player dashboard preview — live data wiring lands in a later phase.
        </p>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  Unauthorized state — shown when a signed-in user has no profile row
 *  or an unrecognized role. Previously these users silently landed on
 *  the coach dashboard; now they are blocked and asked to sign out.
 * ------------------------------------------------------------------ */

function UnauthorizedAccess({ title, message }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 p-6 transition-colors">
      <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-500">
          <IconShield />
        </div>
        <h1 className="mt-4 font-serif text-xl font-semibold text-rose-500">{title}</h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">{message}</p>
        {user?.email && (
          <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
            Signed in as {user.email}
          </p>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-5 inline-flex items-center rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  Router — picks coach vs. student based on the signed-in profile.
 *  Any other state (no profile loaded, unrecognized role) is blocked
 *  explicitly rather than defaulting to the coach view.
 * ------------------------------------------------------------------ */

function DashboardRouter() {
  const { profile } = useAuth();

  if (!profile) {
    return (
      <UnauthorizedAccess
        title="Profile not found"
        message="Your account is signed in, but we couldn't find a matching profile. Please contact your coach or administrator to finish setting up your account."
      />
    );
  }

  if (profile.role === 'student_player') {
    return <StudentDashboardBody />;
  }

  if (profile.role === 'coach') {
    return <CoachDashboardBody />;
  }

  return (
    <UnauthorizedAccess
      title="Access denied"
      message={`Your account role (“${profile.role || 'unknown'}”) isn't permitted on this dashboard. Please contact your administrator.`}
    />
  );
}

export default function DashboardPage() {
  return (
    <DashboardErrorBoundary>
      <DashboardRouter />
    </DashboardErrorBoundary>
  );
}

/* ------------------------------------------------------------------ *
 *  MetricTile + SliderRow (small reusable bits used only here)
 * ------------------------------------------------------------------ */

function MetricTile({ label, value, delta, refValue, alert }) {
  return (
    <div
      className={`rounded-lg border p-2.5 ${
        alert
          ? 'border-rose-500/50 bg-rose-500/5'
          : 'border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-900'
      }`}
    >
      <p className="text-[9px] uppercase tracking-wider text-stone-500 dark:text-stone-400">{label}</p>
      <p className="mt-0.5 text-base font-semibold">
        {value} <span className={`text-[10px] font-medium ${alert ? 'text-rose-500' : 'text-stone-500 dark:text-stone-400'}`}>{delta}</span>
      </p>
      <p className="text-[9px] text-stone-500 dark:text-stone-400">{refValue}</p>
    </div>
  );
}

function SliderRow({ label, value, setValue, min, max, suffix = '' }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-stone-700 dark:text-stone-200">{label}</span>
        <span className="rounded-md bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[11px] font-semibold text-stone-700 dark:text-stone-200 tabular-nums">
          {value}{suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => setValue(Number(e.target.value))}
        className="mt-2 w-full accent-accent"
      />
    </div>
  );
}
