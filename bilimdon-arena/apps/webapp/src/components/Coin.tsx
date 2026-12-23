import { useId } from 'react';

/**
 * Bilimdon tangasi: oltin gardish, ichida miya + geympad, tepada toj, sxema chiziqlari va aquamarine toshlar.
 * Kichik o'lchamda (≤32px) gardishdagi yozuv va mayda chiziqlar chizilmaydi — o'qilmay qoladi.
 */
export function Coin({ size = 24, label }: { size?: number; label?: string }) {
  const id = useId().replace(/:/g, '');
  const big = size > 32;
  const gem = (x: number, y: number, s = 4) => <path d={`M${x} ${y - s}L${x + s * 0.7} ${y}L${x} ${y + s}L${x - s * 0.7} ${y}Z`} fill="#5BF0D6" stroke="#E9FFFB" strokeWidth=".6" />;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="coin">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1B0" /><stop offset=".35" stopColor="#F3C24A" /><stop offset=".7" stopColor="#D89A22" /><stop offset="1" stopColor="#8E5A12" />
        </linearGradient>
        <radialGradient id={`f${id}`} cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#FFE28A" /><stop offset=".6" stopColor="#E7A92E" /><stop offset="1" stopColor="#B57718" />
        </radialGradient>
        <path id={`t${id}`} d="M50 50m-37 0a37 37 0 1 1 74 0a37 37 0 1 1 -74 0" />
      </defs>
      <circle cx="50" cy="50" r="49" fill={`url(#g${id})`} />
      <circle cx="50" cy="50" r="44.5" fill="none" stroke="#8E5A12" strokeWidth="1.2" opacity=".6" />
      {big && (
        <text fontFamily="Unbounded, sans-serif" fontWeight="800" fontSize="7.6" fill="#7A4A0E" letterSpacing="1.4">
          <textPath href={`#t${id}`} startOffset="2%">TANGA · BILIMDON · TANGA · BILIMDON ·</textPath>
        </text>
      )}
      <circle cx="50" cy="50" r="31" fill={`url(#f${id})`} stroke="#9A6214" strokeWidth="1.4" />
      {big && (
        <g stroke="#9A6214" strokeWidth=".9" fill="none" opacity=".7">
          <path d="M22 50h7m42 0h7M50 22v5M50 73v5M30 32l5 5M70 32l-5 5M30 68l5-5M70 68l-5-5" />
          <circle cx="29" cy="50" r="1.3" fill="#9A6214" /><circle cx="71" cy="50" r="1.3" fill="#9A6214" />
        </g>
      )}
      {/* toj */}
      <path d="M38 30l4 5 4-7 4 7 4-7 4 7 4-5-2 8H40z" fill="#FFE9A0" stroke="#8E5A12" strokeWidth="1" strokeLinejoin="round" />
      {/* miya (ikki yarim shar) */}
      <path d="M49 42c-3-4-11-3-12 2-4 1-4 7 0 8 0 4 6 6 9 3h3zM51 42c3-4 11-3 12 2 4 1 4 7 0 8 0 4-6 6-9 3h-3z"
        fill="#FFE28A" stroke="#8E5A12" strokeWidth="1.3" strokeLinejoin="round" />
      {/* geympad */}
      <path d="M38 60h24a5 5 0 015 6l-1 3a3.5 3.5 0 01-6 1l-2-2H42l-2 2a3.5 3.5 0 01-6-1l-1-3a5 5 0 015-6z" fill="#FFE9A0" stroke="#8E5A12" strokeWidth="1.3" />
      <path d="M42 63v4M40 65h4" stroke="#0E5E6E" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="57" cy="64" r="1.2" fill="#0E5E6E" /><circle cx="60" cy="66.5" r="1.2" fill="#0E5E6E" />
      {gem(50, 8, big ? 4 : 6)}{gem(50, 92, big ? 4 : 6)}
      {big && <>{gem(8, 50)}{gem(92, 50)}</>}
    </svg>
  );
}
