/**
 * Bolta — chinorni kesish arkadasi (canvas). O'yin mantig'i @bilimdon/shared/bolta da:
 * server seed beradi, natijani bosishlar ro'yxatidan qayta hisoblaydi.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BOLTA, boltaAdvance, boltaInit, boltaTap, type BoltaSide, type BoltaState, type BoltaTap } from '@bilimdon/shared';
import { api } from '../lib/api';
import { haptic } from '../lib/telegram';

interface Run { runId: string; seed: number }
interface Result { score: number; best: number; isRecord: boolean; coins: number; points: number; death: string | null }
type Phase = 'ready' | 'playing' | 'sending' | 'over';

const DEATH: Record<string, string> = {
  branch: 'Shoxga urildingiz', squashed: 'Tushgan shox ostida qoldingiz', time: 'Vaqt tugadi',
};

const C = {
  skyTop: '#10204A', skyMid: '#3A2E6E', skyLow: '#D2425A', sun: '#E2B23C',
  hill1: '#22336A', hill2: '#182C5E', ground: '#0F4C6B', groundTop: '#1FB5B0',
  bark: '#7A4A2A', barkDark: '#5A3319', barkLight: '#9C6438', band: '#E2B23C',
  leaf: '#1FB5B0', leafDark: '#0F7C7A', ice: '#BFE7F2', iceLine: '#5FA9C4',
  chopon: ['#1FB5B0', '#10204A'], skin: '#E6B48A', doppi: '#141414', white: '#F3F6FB', axe: '#C9D2E3',
};

interface Anim { chopAt: number; chunk: { side: BoltaSide; at: number; kind: string } | null; shake: number }

function draw(ctx: CanvasRenderingContext2D, W: number, H: number, s: BoltaState, now: number, anim: Anim, gameT: number) {
  // osmon: shom payti
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.skyTop); g.addColorStop(0.55, C.skyMid); g.addColorStop(0.85, C.skyLow);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.sun; ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(W * 0.78, H * 0.62, W * 0.09, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  // tog'lar
  const hills = (color: string, base: number, peaks: number[]) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
    peaks.forEach((p, i) => ctx.lineTo((i / (peaks.length - 1)) * W, base - p * H));
    ctx.lineTo(W, H); ctx.fill();
  };
  hills(C.hill1, H * 0.72, [0.08, 0.2, 0.12, 0.26, 0.1, 0.18, 0.06]);
  hills(C.hill2, H * 0.8, [0.04, 0.1, 0.05, 0.12, 0.03, 0.09, 0.05]);

  const groundY = H * 0.84;
  ctx.fillStyle = C.ground; ctx.fillRect(0, groundY, W, H - groundY);
  ctx.fillStyle = C.groundTop; ctx.fillRect(0, groundY, W, 4);

  const shake = anim.shake > now ? (Math.random() - 0.5) * 6 : 0;
  ctx.save(); ctx.translate(shake, 0);

  const tw = Math.min(W * 0.2, 90);
  const sh = Math.min(H * 0.085, 64);
  const cx = W / 2;
  // daraxt tushish animatsiyasi
  const fall = Math.max(0, 1 - (now - anim.chopAt) / 90) * sh;

  // ildiz/kunda
  ctx.fillStyle = C.barkDark;
  ctx.beginPath(); ctx.moveTo(cx - tw * 0.75, groundY + 2); ctx.lineTo(cx - tw / 2, groundY - sh * 0.3); ctx.lineTo(cx + tw / 2, groundY - sh * 0.3); ctx.lineTo(cx + tw * 0.75, groundY + 2); ctx.fill();

  s.segments.forEach((seg, i) => {
    const y = groundY - sh * 0.3 - (i + 1) * sh - fall;
    if (y + sh < -sh) return;
    const x = cx - tw / 2;
    if (seg.kind === 'ice') {
      ctx.fillStyle = C.ice; ctx.fillRect(x, y, tw, sh + 1);
      ctx.strokeStyle = C.iceLine; ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tw - 2, sh - 1);
      if (seg.hp === 1) { // yorilgan muz
        ctx.beginPath(); ctx.moveTo(x + tw * 0.2, y + sh * 0.1); ctx.lineTo(x + tw * 0.5, y + sh * 0.5); ctx.lineTo(x + tw * 0.35, y + sh * 0.9);
        ctx.moveTo(x + tw * 0.5, y + sh * 0.5); ctx.lineTo(x + tw * 0.85, y + sh * 0.35); ctx.stroke();
      }
    } else {
      ctx.fillStyle = seg.kind === 'gold' ? C.band : C.bark; ctx.fillRect(x, y, tw, sh + 1);
      ctx.fillStyle = seg.kind === 'gold' ? '#F6D77A' : C.barkLight; ctx.fillRect(x + tw * 0.12, y, tw * 0.1, sh + 1);
      ctx.fillStyle = seg.kind === 'gold' ? '#B8891F' : C.barkDark; ctx.fillRect(x + tw * 0.7, y, tw * 0.16, sh + 1);
      if (seg.kind === 'gold' && Math.sin(now / 160 + i) > 0.6) { // yaltirash
        ctx.fillStyle = C.white; ctx.globalAlpha = 0.7; ctx.fillRect(x + tw * 0.4, y + sh * 0.2, 4, sh * 0.6); ctx.globalAlpha = 1;
      }
      if (i % 3 === 0 && seg.kind === 'log') { // o'yma naqsh kamari
        ctx.fillStyle = C.band; ctx.globalAlpha = 0.5; ctx.fillRect(x, y + sh - 4, tw, 3); ctx.globalAlpha = 1;
      }
    }
    if (seg.branch) {
      const dir = seg.branch === 'L' ? -1 : 1;
      const bx = seg.branch === 'L' ? x : x + tw;
      const len = Math.min(W * 0.26, 140);
      ctx.fillStyle = C.barkDark;
      ctx.beginPath(); ctx.moveTo(bx, y + sh * 0.35); ctx.lineTo(bx + dir * len, y + sh * 0.25); ctx.lineTo(bx + dir * len, y + sh * 0.5); ctx.lineTo(bx, y + sh * 0.7); ctx.fill();
      for (const [ox, oy, r] of [[0.85, 0.15, 0.32], [1.05, 0.35, 0.28], [0.65, 0.05, 0.24]] as const) {
        ctx.fillStyle = oy > 0.2 ? C.leafDark : C.leaf;
        ctx.beginPath(); ctx.arc(bx + dir * len * ox, y + sh * oy, sh * r, 0, Math.PI * 2); ctx.fill();
      }
    }
  });

  // uchib ketayotgan bo'lak
  if (anim.chunk) {
    const k = (now - anim.chunk.at) / 350;
    if (k < 1) {
      const dir = anim.chunk.side === 'L' ? 1 : -1;
      ctx.save();
      ctx.translate(cx + dir * k * W * 0.6, groundY - sh * 1.3 - Math.sin(k * Math.PI) * sh);
      ctx.rotate(dir * k * 3);
      ctx.fillStyle = anim.chunk.kind === 'gold' ? C.band : anim.chunk.kind === 'ice' ? C.ice : C.bark;
      ctx.fillRect(-tw / 2, -sh / 2, tw, sh);
      ctx.restore();
    } else anim.chunk = null;
  }

  // o'tinchi: chopon, do'ppi, bolta
  const px = s.side === 'L' ? cx - tw / 2 - 34 : cx + tw / 2 + 34;
  const face = s.side === 'L' ? 1 : -1;
  const swing = Math.max(0, 1 - (now - anim.chopAt) / 120);
  const by = groundY;
  ctx.save(); ctx.translate(px, by);
  if (!s.alive && s.death !== 'time') { ctx.rotate(face * -1.2); ctx.translate(0, -6); }
  ctx.fillStyle = '#2B2B2B'; ctx.fillRect(-10, -18, 7, 18); ctx.fillRect(3, -18, 7, 18); // oyoqlar
  for (let i = 0; i < 6; i++) { ctx.fillStyle = C.chopon[i % 2]!; ctx.fillRect(-15 + i * 5, -54, 5, 38); } // yo'l-yo'l chopon
  ctx.fillStyle = C.band; ctx.fillRect(-15, -34, 30, 4); // belbog'
  ctx.fillStyle = C.skin; ctx.beginPath(); ctx.arc(0, -64, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.doppi; ctx.fillRect(-11, -79, 22, 9); // do'ppi
  ctx.fillStyle = C.white; for (const dx of [-7, 0, 7]) { ctx.beginPath(); ctx.arc(dx, -75, 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.save(); ctx.translate(face * 12, -46); ctx.rotate(face * (-0.9 + swing * 1.9)); // bolta
  ctx.fillStyle = C.barkLight; ctx.fillRect(-2, -30, 4, 32);
  ctx.fillStyle = C.axe; ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(face * 14, -36); ctx.lineTo(face * 14, -20); ctx.lineTo(0, -22); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.restore();

  // chaqmoq: ogohlantirish buluti va zarba
  const L = s.lightning;
  if (s.started && s.alive && gameT >= L.warnAt) {
    const lx = L.side === 'L' ? W * 0.22 : W * 0.78;
    const blink = Math.floor(now / 120) % 2 === 0;
    ctx.fillStyle = blink ? '#5A5F7A' : '#3A3F5A';
    for (const [ox, r] of [[-26, 20], [0, 28], [26, 20]] as const) { ctx.beginPath(); ctx.arc(lx + ox, H * 0.14, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = C.sun; ctx.font = `700 ${Math.round(W * 0.07)}px Unbounded, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('⚡', lx, H * 0.14 + 10);
  }
  if (s.lastStrike && gameT - s.lastStrike.at < 260 && gameT >= s.lastStrike.at) {
    const lx = s.lastStrike.side === 'L' ? W * 0.22 : W * 0.78;
    ctx.strokeStyle = '#FFF6C8'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lx, H * 0.16);
    for (let i = 1; i <= 6; i++) ctx.lineTo(lx + (i % 2 ? 18 : -18), H * 0.16 + (groundY - H * 0.16) * (i / 6));
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,246,200,0.25)'; ctx.fillRect(0, 0, W, H);
  }

  // vaqt chizig'i va ochko
  const bw = Math.min(W * 0.6, 280), bx = (W - bw) / 2, bY = 18;
  ctx.fillStyle = 'rgba(5,12,30,0.55)'; ctx.fillRect(bx - 3, bY - 3, bw + 6, 16);
  ctx.fillStyle = s.time < 0.25 ? '#D2425A' : C.sun; ctx.fillRect(bx, bY, bw * s.time, 10);
  ctx.fillStyle = C.white; ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(Math.min(W * 0.14, 64))}px Unbounded, sans-serif`;
  ctx.fillText(String(s.score), W / 2, bY + 16 + Math.min(W * 0.14, 64));
}

export function BoltaGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<BoltaState | null>(null);
  const runRef = useRef<Run | null>(null);
  const tapsRef = useRef<BoltaTap[]>([]);
  const t0Ref = useRef(0);
  const animRef = useRef<Anim>({ chopAt: -1e9, chunk: null, shake: 0 });
  const [phase, setPhase] = useState<Phase>('ready');
  const phaseRef = useRef<Phase>('ready');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const setP = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  const prepare = useCallback(async () => {
    setError(''); setResult(null);
    tapsRef.current = []; t0Ref.current = 0;
    try {
      const run = await api<Run>('/api/arcade/bolta/start', { method: 'POST' });
      runRef.current = run;
      stateRef.current = boltaInit(run.seed);
      setP('ready');
    } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => { void prepare(); }, [prepare]);

  const finish = useCallback(async () => {
    setP('sending');
    haptic.error();
    try {
      const r = await api<Result>('/api/arcade/bolta/finish', { method: 'POST', body: { runId: runRef.current!.runId, taps: tapsRef.current } });
      setResult(r);
      if (r.isRecord) haptic.success();
    } catch (e) { setError((e as Error).message); }
    setP('over');
  }, []);

  const tap = useCallback((side: BoltaSide) => {
    const s = stateRef.current;
    if (!s || !runRef.current || (phaseRef.current !== 'ready' && phaseRef.current !== 'playing') || !s.alive) return;
    const now = performance.now();
    if (!s.started) { t0Ref.current = now; setP('playing'); }
    const t = Math.round(now - t0Ref.current);
    const last = tapsRef.current[tapsRef.current.length - 1];
    if (last && t - last[0] < BOLTA.minTapGapMs) return; // server bunday tez bosishni qabul qilmaydi
    const bottom = s.segments[0]!;
    tapsRef.current.push([t, side === 'L' ? 0 : 1]);
    const chopsBefore = s.chops;
    boltaTap(s, side, t);
    const a = animRef.current;
    a.chopAt = now;
    if (s.chops > chopsBefore) { a.chunk = { side, at: now, kind: bottom.kind }; haptic.tap(); } else if (s.alive) a.shake = now + 120;
    if (!s.alive) void finish();
  }, [finish]);

  // klaviatura
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); tap('L'); }
      if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); tap('R'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tap]);

  // chizish sikli
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const cv = canvasRef.current, wrap = wrapRef.current, s = stateRef.current;
      if (cv && wrap && s) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const W = wrap.clientWidth, H = wrap.clientHeight;
        if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
        const ctx = cv.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const now = performance.now();
        const gameT = s.started ? now - t0Ref.current : 0;
        if (phaseRef.current === 'playing' && s.alive) {
          boltaAdvance(s, gameT);
          if (!s.alive) void finish();
        }
        draw(ctx, W, H, s, now, animRef.current, gameT);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [finish]);

  const onPointer = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    tap(e.clientX - r.left < r.width / 2 ? 'L' : 'R');
  };

  return (
    <div className="bolta">
      <div ref={wrapRef} className="bolta-stage" onPointerDown={onPointer} role="application" aria-label="Bolta o'yini: chap yoki o'ng tomonni bosing">
        <canvas ref={canvasRef} />
        {phase === 'ready' && !error && (
          <div className="bolta-hint" aria-live="polite">
            <p><b>Chap</b> yoki <b>o'ng</b> tomonni bosib chinorni kesing</p>
            <p className="muted">Shoxlar tomonida turmang. 🧊 Muzni ikki marta uring. ⚡ Bulut chiqsa — narigi tomonga o'ting.</p>
          </div>
        )}
      </div>
      {(phase === 'over' || phase === 'sending' || error) && (
        <div className="bolta-result" role="dialog" aria-label="Natija">
          {phase === 'sending' && <p className="muted">Natija tekshirilmoqda…</p>}
          {result && (
            <>
              <p className="muted">{DEATH[result.death ?? ''] ?? "O'yin tugadi"}</p>
              <p className="bolta-score">{result.score}</p>
              <p>{result.isRecord ? '🏆 Yangi rekord!' : `Eng yaxshi natijangiz: ${result.best}`}</p>
              {result.points > 0 && <p className="muted">+{result.points} ball reytingga{result.coins ? `, +${result.coins} tanga` : ''}</p>}
            </>
          )}
          {error && <p className="error">{error}</p>}
          {phase !== 'sending' && <button className="btn primary wide" onClick={() => void prepare()}>Yana o'ynash</button>}
        </div>
      )}
    </div>
  );
}
