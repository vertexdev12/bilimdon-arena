import { useSkin } from '../lib/skins';
import { useEffect, useRef, useState } from 'react';
import { BT, POCKETS, groupOf, simulateShot, type Ball, type BilliardPosition } from '@bilimdon/shared';

const COLORS: Record<number, string> = {
  1: '#F2C230', 2: '#2D5BD3', 3: '#D8342F', 4: '#6B3FA0', 5: '#F07D1F', 6: '#1F8F4E', 7: '#7A1E2B', 8: '#111111',
};
const colorOf = (id: number) => COLORS[id > 8 ? id - 8 : id] ?? '#FFFFFF';
const RAIL = 34; // stol ramkasi (stol birligida)

/**
 * Billiard stoli (vertikal: telefon ekraniga mos). Stolga bosib/surib yo'nalishni tanlang, kuchni sozlang, "Zarba".
 * Oxirgi zarba Mini App'da xuddi shu fizika bilan qayta o'ynaladi (animatsiya), yakuniy holat serverdan keladi.
 */
export function BilliardTable({ pos, canShoot, onShoot }: {
  pos: BilliardPosition; canShoot: boolean; onShoot: (angle: number, power: number) => void;
}) {
  const cloth = useSkin('billiard');
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scale, setScale] = useState(0.5);
  const [aim, setAim] = useState(0); // 0 = stol bo'ylab, uchburchak tomonga
  const [power, setPower] = useState(0.6);
  const [anim, setAnim] = useState<number[][] | null>(null);
  const [frame, setFrame] = useState(0);
  const seenShot = useRef<number>(pos.shots);

  // o'lcham: kenglik va ekran balandligiga sig'sin
  useEffect(() => {
    const fit = () => {
      const w = wrap.current?.clientWidth ?? 360;
      const h = Math.max(320, window.innerHeight - 300);
      setScale(Math.min(w / (BT.H + 2 * RAIL), h / (BT.W + 2 * RAIL)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // yangi zarba keldi — animatsiya
  useEffect(() => {
    if (pos.shots === seenShot.current) return;
    seenShot.current = pos.shots;
    const s = pos.lastShot;
    if (!s || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = simulateShot(s.start, s.vx, s.vy, 1);
    setAnim(r.frames ?? null);
    setFrame(0);
  }, [pos]);
  useEffect(() => {
    if (!anim) return;
    let raf = 0;
    let f = 0;
    const tick = () => {
      f += 2; // 2x tezlik
      if (f >= anim.length) { setAnim(null); return; }
      setFrame(f);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anim]);

  const balls: Ball[] = anim ? pos.balls.map((b, i) => {
    const fr = anim[Math.min(frame, anim.length - 1)]!;
    const st = pos.lastShot!.start;
    const k = st.findIndex((x) => x.id === b.id);
    return k < 0 ? b : { id: b.id, x: fr[k * 3]!, y: fr[k * 3 + 1]!, in: fr[k * 3 + 2] === 1 };
  }) : pos.balls;
  const cue = balls.find((b) => b.id === 0)!;
  const aiming = canShoot && !anim && !cue.in;

  // chizish
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = (BT.H + 2 * RAIL) * scale, H = (BT.W + 2 * RAIL) * scale;
    c.width = W * dpr; c.height = H * dpr;
    c.style.width = `${W}px`; c.style.height = `${H}px`;
    const g = c.getContext('2d')!;
    g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    // stol birligidan ekranga: (x, y) -> (y + RAIL, x + RAIL)
    const P = (x: number, y: number): [number, number] => [y + RAIL, x + RAIL];
    // ramka
    g.fillStyle = '#5A3418';
    roundRect(g, 0, 0, BT.H + 2 * RAIL, BT.W + 2 * RAIL, 26); g.fill();
    g.fillStyle = '#7A4A24';
    roundRect(g, 6, 6, BT.H + 2 * RAIL - 12, BT.W + 2 * RAIL - 12, 22); g.fill();
    // movut
    const felt = g.createRadialGradient(RAIL + BT.H / 2, RAIL + BT.W / 2, 40, RAIL + BT.H / 2, RAIL + BT.W / 2, BT.W * 0.7);
    felt.addColorStop(0, cloth?.[0] ?? '#1FB5A8'); felt.addColorStop(1, cloth?.[1] ?? '#0E6F73');
    g.fillStyle = felt;
    g.fillRect(RAIL, RAIL, BT.H, BT.W);
    // bosh chiziq
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2;
    g.beginPath(); const [a1, b1] = P(BT.W * 0.25, 0), [a2, b2] = P(BT.W * 0.25, BT.H); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke();
    // lunkalar
    POCKETS.forEach(([x, y], i) => {
      const [sx, sy] = P(x, y);
      g.fillStyle = '#05070D';
      g.beginPath(); g.arc(sx, sy, i === 1 || i === 4 ? BT.POCKET_SIDE : BT.POCKET_CORNER, 0, Math.PI * 2); g.fill();
    });
    // nishon chizig'i
    if (aiming) {
      const [cx, cy] = P(cue.x, cue.y);
      const hit = rayHit(balls, cue, aim);
      const [hx, hy] = P(hit.x, hit.y);
      g.setLineDash([10, 8]); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(255,255,255,.7)';
      g.beginPath(); g.arc(hx, hy, BT.R, 0, Math.PI * 2); g.stroke();
      // kiy
      const back = 22 + power * 70;
      const dx = Math.sin(aim), dy = Math.cos(aim); // ekran yo'nalishi (x<->y almashgan)
      g.strokeStyle = '#E2B23C'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - dx * back, cy - dy * back); g.lineTo(cx - dx * (back + 240), cy - dy * (back + 240)); g.stroke();
    }
    // sharlar
    for (const b of balls) {
      if (b.in) continue;
      const [sx, sy] = P(b.x, b.y);
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.beginPath(); g.arc(sx + 2.5, sy + 3, BT.R, 0, Math.PI * 2); g.fill();
      g.save();
      g.beginPath(); g.arc(sx, sy, BT.R, 0, Math.PI * 2); g.clip();
      g.fillStyle = b.id === 0 ? '#F6F3EA' : b.id > 8 ? '#F6F3EA' : colorOf(b.id);
      g.fillRect(sx - BT.R, sy - BT.R, BT.R * 2, BT.R * 2);
      if (b.id > 8) { g.fillStyle = colorOf(b.id); g.fillRect(sx - BT.R, sy - BT.R * 0.55, BT.R * 2, BT.R * 1.1); }
      if (b.id !== 0) { g.fillStyle = '#FFF'; g.beginPath(); g.arc(sx, sy, BT.R * 0.42, 0, Math.PI * 2); g.fill(); }
      const shine = g.createRadialGradient(sx - 4, sy - 4, 1, sx, sy, BT.R);
      shine.addColorStop(0, 'rgba(255,255,255,.55)'); shine.addColorStop(1, 'rgba(0,0,0,.18)');
      g.fillStyle = shine; g.fillRect(sx - BT.R, sy - BT.R, BT.R * 2, BT.R * 2);
      g.restore();
    }
  });

  const setFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aiming) return;
    const r = e.currentTarget.getBoundingClientRect();
    const tx = (e.clientY - r.top) / scale - RAIL; // ekran y -> stol x
    const ty = (e.clientX - r.left) / scale - RAIL;
    setAim(Math.atan2(ty - cue.y, tx - cue.x));
  };

  return (
    <div className="billiard" ref={wrap}>
      <canvas ref={canvas} className="billiard-canvas" aria-label="Billiard stoli. Yo'nalishni tanlash uchun stolga bosing"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setFromPointer(e); }}
        onPointerMove={(e) => e.buttons && setFromPointer(e)} />
      {aiming && (
        <div className="shot-controls">
          <label className="power">Kuch <b>{Math.round(power * 100)}%</b>
            <input type="range" min={5} max={100} value={Math.round(power * 100)} onChange={(e) => setPower(Number(e.target.value) / 100)} />
          </label>
          <div className="inline">
            <button className="btn ghost small" aria-label="Chapga burish" onClick={() => setAim(aim - 0.01)}>↺</button>
            <button className="btn gold" onClick={() => onShoot(aim, power)}>🎱 Zarba</button>
            <button className="btn ghost small" aria-label="O'ngga burish" onClick={() => setAim(aim + 0.01)}>↻</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Nishon: oq shar yo'nalishida birinchi uchraydigan shar yoki bort (taxminiy ko'rsatkich) */
function rayHit(balls: Ball[], cue: Ball, angle: number) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let best = Infinity;
  for (const b of balls) {
    if (b.in || b.id === 0) continue;
    const fx = b.x - cue.x, fy = b.y - cue.y;
    const t = fx * dx + fy * dy;
    if (t <= 0) continue;
    const d2 = fx * fx + fy * fy - t * t;
    const r2 = (2 * BT.R) ** 2;
    if (d2 > r2) continue;
    best = Math.min(best, t - Math.sqrt(r2 - d2));
  }
  const tx = dx > 0 ? (BT.W - BT.R - cue.x) / dx : dx < 0 ? (BT.R - cue.x) / dx : Infinity;
  const ty = dy > 0 ? (BT.H - BT.R - cue.y) / dy : dy < 0 ? (BT.R - cue.y) / dy : Infinity;
  const t = Math.min(best, tx, ty);
  return { x: cue.x + dx * t, y: cue.y + dy * t };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** O'yinchiga ko'rsatiladigan guruh holati */
export function groupInfo(pos: BilliardPosition, seat: 0 | 1) {
  const g = pos.groups[seat];
  if (!g) return 'Stol ochiq';
  const left = pos.balls.filter((b) => groupOf(b.id) === g && !b.in).length;
  return `${g === 'solid' ? '● Yaxlit' : "◐ Yo'l-yo'l"} · ${left ? `${left} qoldi` : '8-sharni tushiring!'}`;
}
