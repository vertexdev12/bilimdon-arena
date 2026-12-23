import { useId } from 'react';

/** Ramka ranglari: oddiy rang yoki aylanuvchi gradient (do'kondan sotib olinadi) */
const SOLID: Record<string, string> = {
  frame_silver: '#C9D2E3',
  frame_gold: 'var(--gold)',
  frame_neon: 'var(--tile)',
  frame_aqua: '#5BF0D6',
};
const GRADIENT: Record<string, string[]> = {
  frame_fire: ['#FFD25A', '#FF7A2F', '#D2425A', '#FF7A2F', '#FFD25A'],
  frame_rainbow: ['#FF5A7A', '#FFC24A', '#5BF0D6', '#4A8BFF', '#B46CFF', '#FF5A7A'],
};
const GLOW = new Set(['frame_neon', 'frame_aqua', 'frame_fire', 'frame_rainbow']);

/** 8 qirrali girih yulduzi — Samarqand koshinlari motivi; ichida o'yinchi darajasi. */
export function Emblem({ level, frame, size = 64 }: { level: number; frame?: string | null; size?: number }) {
  const gid = useId().replace(/:/g, '');
  const grad = frame ? GRADIENT[frame] : undefined;
  const ring = grad ? `url(#g${gid})` : (frame && SOLID[frame]) || 'var(--line)';
  const pts = Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 === 0 ? 47 : 36;
    const a = (Math.PI / 8) * i - Math.PI / 2;
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
  }).join(' ');
  return (
    <svg className={`emblem${frame && GLOW.has(frame) ? ` glow ${frame}` : ''}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${level}-daraja`}>
      {grad && (
        <defs>
          <linearGradient id={`g${gid}`} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            {grad.map((c, i) => <stop key={i} offset={i / (grad.length - 1)} stopColor={c} />)}
            <animateTransform attributeName="gradientTransform" type="rotate" from="0 .5 .5" to="360 .5 .5" dur="4s" repeatCount="indefinite" />
          </linearGradient>
        </defs>
      )}
      <polygon points={pts} fill="var(--tile-deep)" stroke={ring} strokeWidth={frame ? 5 : 3.5} strokeLinejoin="round" />
      <rect x="28" y="28" width="44" height="44" fill="none" stroke="var(--tile)" strokeWidth="1.5" transform="rotate(45 50 50)" opacity=".7" />
      <rect x="28" y="28" width="44" height="44" fill="none" stroke="var(--tile)" strokeWidth="1.5" opacity=".7" />
      <text x="50" y="58" textAnchor="middle" fontFamily="Unbounded" fontWeight="800" fontSize="26" fill="var(--porcelain)">{level}</text>
    </svg>
  );
}
