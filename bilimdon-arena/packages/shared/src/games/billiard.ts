/**
 * Billiard (8 sharli, soddalashtirilgan qoidalar). Fizika deterministik: faqat + − × ÷ va sqrt,
 * qat'iy qadam bilan — server natijani hisoblaydi, Mini App xuddi shu simulyatsiyani animatsiya uchun takrorlaydi.
 *
 * Qoidalar:
 *  - 0 — oq shar, 1–7 yaxlit, 8 — qora, 9–15 yo'l-yo'l
 *  - stol ochiq: birinchi bo'lib qoidabuzarliksiz shar tushirgan o'yinchi o'sha guruhni oladi
 *  - o'z sharini tushirsa (qoidabuzarliksiz) — yana uradi, aks holda navbat raqibga
 *  - qoidabuzarlik: oq shar tushdi, hech narsaga tegmadi, birinchi bo'lib raqib shariga/8 ga tegdi
 *  - 8-shar: o'z guruhi tushib bo'lgandan keyin (qoidabuzarliksiz) tushirsa — g'alaba, aks holda mag'lubiyat
 */
export const BT = { W: 1000, H: 500, R: 12, POCKET_CORNER: 26, POCKET_SIDE: 21 } as const;
export const POCKETS: [number, number][] = [[0, 0], [BT.W / 2, -3], [BT.W, 0], [0, BT.H], [BT.W / 2, BT.H + 3], [BT.W, BT.H]];
export const HEAD_SPOT: [number, number] = [BT.W * 0.25, BT.H / 2];
export const FOOT_SPOT: [number, number] = [BT.W * 0.72, BT.H / 2];
const FRICTION = 0.985;
const ROLL_DRAG = 0.012;
const CUSHION = 0.78;
const MAX_SPEED = 32;
const MAX_FRAMES = 1500;

export interface Ball { id: number; x: number; y: number; in: boolean }
export type BilliardGroup = 'solid' | 'stripe';
export const groupOf = (id: number): BilliardGroup | null => (id >= 1 && id <= 7 ? 'solid' : id >= 9 ? 'stripe' : null);

/** Uchburchak: 8 o'rtada, burchaklarda turli guruh */
export function rackBalls(): Ball[] {
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 15, 7];
  const balls: Ball[] = [{ id: 0, x: HEAD_SPOT[0], y: HEAD_SPOT[1], in: false }];
  const d = BT.R * 2 + 0.6;
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j <= row; j++) {
      // qatorlar orasidagi masofa = d * sqrt(3)/2
      balls.push({ id: order[k++]!, x: FOOT_SPOT[0] + row * d * 0.8660254037844386, y: FOOT_SPOT[1] + (j - row / 2) * d, in: false });
    }
  }
  return balls;
}

export interface ShotResult {
  balls: Ball[];
  pocketed: number[];
  firstHit: number | null;
  /** animatsiya uchun: har `every` qadamda barcha sharlarning [x, y, in] holati */
  frames?: number[][];
}

/** Bitta zarbani simulyatsiya qilish */
export function simulateShot(start: Ball[], vx: number, vy: number, every = 0): ShotResult {
  const b = start.map((x) => ({ ...x, vx: 0, vy: 0 }));
  const cue = b.find((x) => x.id === 0)!;
  const s0 = Math.sqrt(vx * vx + vy * vy);
  const k = s0 > MAX_SPEED ? MAX_SPEED / s0 : 1;
  cue.vx = vx * k;
  cue.vy = vy * k;
  const pocketed: number[] = [];
  let firstHit: number | null = null;
  const frames: number[][] = [];
  const snap = () => frames.push(b.flatMap((x) => [x.x, x.y, x.in ? 1 : 0]));
  if (every) snap();
  const R = BT.R, D = 2 * R;

  for (let f = 0; f < MAX_FRAMES; f++) {
    let maxV = 0;
    for (const x of b) if (!x.in) maxV = Math.max(maxV, Math.abs(x.vx), Math.abs(x.vy));
    if (maxV === 0) break;
    const steps = Math.min(16, Math.ceil(maxV / (R * 0.4)) || 1);
    for (let s = 0; s < steps; s++) {
      for (const x of b) {
        if (x.in) continue;
        x.x += x.vx / steps;
        x.y += x.vy / steps;
      }
      // sharlar to'qnashuvi (teng massa, deyarli elastik)
      for (let i = 0; i < b.length; i++) {
        const p = b[i]!;
        if (p.in) continue;
        for (let j = i + 1; j < b.length; j++) {
          const q = b[j]!;
          if (q.in) continue;
          const dx = q.x - p.x, dy = q.y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= D * D || d2 === 0) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const overlap = (D - d) / 2;
          p.x -= nx * overlap; p.y -= ny * overlap;
          q.x += nx * overlap; q.y += ny * overlap;
          const rel = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
          if (rel <= 0) continue;
          const imp = rel * 0.97;
          p.vx -= imp * nx; p.vy -= imp * ny;
          q.vx += imp * nx; q.vy += imp * ny;
          if (firstHit === null && (p.id === 0 || q.id === 0)) firstHit = p.id === 0 ? q.id : p.id;
        }
      }
      for (const x of b) {
        if (x.in) continue;
        // lunka
        let fell = false;
        for (let pi = 0; pi < POCKETS.length; pi++) {
          const [px, py] = POCKETS[pi]!;
          const lim = pi === 1 || pi === 4 ? BT.POCKET_SIDE : BT.POCKET_CORNER;
          const dx = x.x - px, dy = x.y - py;
          if (dx * dx + dy * dy < lim * lim) { fell = true; break; }
        }
        if (fell) {
          x.in = true; x.vx = 0; x.vy = 0;
          pocketed.push(x.id);
          continue;
        }
        // bortlar
        if (x.x < R) { x.x = R + (R - x.x); x.vx = -x.vx * CUSHION; }
        if (x.x > BT.W - R) { x.x = BT.W - R - (x.x - (BT.W - R)); x.vx = -x.vx * CUSHION; }
        if (x.y < R) { x.y = R + (R - x.y); x.vy = -x.vy * CUSHION; }
        if (x.y > BT.H - R) { x.y = BT.H - R - (x.y - (BT.H - R)); x.vy = -x.vy * CUSHION; }
      }
    }
    // ishqalanish
    for (const x of b) {
      if (x.in) continue;
      const sp = Math.sqrt(x.vx * x.vx + x.vy * x.vy);
      if (sp === 0) continue;
      const ns = sp * FRICTION - ROLL_DRAG;
      if (ns <= 0.02) { x.vx = 0; x.vy = 0; } else { x.vx = (x.vx / sp) * ns; x.vy = (x.vy / sp) * ns; }
    }
    if (every && f % every === 0) snap();
  }
  if (every) snap();
  return { balls: b.map(({ id, x, y, in: i }) => ({ id, x, y, in: i })), pocketed, firstHit, frames: every ? frames : undefined };
}

/** Oq sharni joyiga qo'yish (boshqa sharga tegmaydigan eng yaqin joy) */
export function respotCue(balls: Ball[]): Ball[] {
  const others = balls.filter((x) => x.id !== 0 && !x.in);
  const free = (x: number, y: number) => others.every((o) => (o.x - x) ** 2 + (o.y - y) ** 2 > (BT.R * 2 + 1) ** 2);
  let [x, y] = HEAD_SPOT;
  for (let i = 0; !free(x, y) && i < 40; i++) x -= BT.R;
  return balls.map((b) => (b.id === 0 ? { id: 0, x, y, in: false } : b));
}

export interface BilliardPosition {
  balls: Ball[];
  turn: 0 | 1;
  groups: [BilliardGroup | null, BilliardGroup | null];
  shots: number;
  winner: 0 | 1 | null;
  /** oxirgi zarba: animatsiya va xabar uchun */
  lastShot?: { seat: 0 | 1; vx: number; vy: number; start: Ball[]; pocketed: number[]; foul: string | null; note: string };
}

export function billiardInitial(): BilliardPosition {
  return { balls: rackBalls(), turn: 0, groups: [null, null], shots: 0, winner: null };
}

const NAMES: Record<BilliardGroup, string> = { solid: 'yaxlit', stripe: "yo'l-yo'l" };
const cleared = (balls: Ball[], g: BilliardGroup | null) => !!g && balls.filter((b) => groupOf(b.id) === g).every((b) => b.in);

/** Zarba: burchak (radian) va kuch (0..1). Noto'g'ri bo'lsa Error. */
export function billiardShoot(pos: BilliardPosition, seat: 0 | 1, angle: number, power: number): BilliardPosition {
  if (pos.winner !== null) throw new Error("O'yin tugagan");
  if (seat !== pos.turn) throw new Error('Sizning navbatingiz emas');
  if (!Number.isFinite(angle) || !Number.isFinite(power)) throw new Error("Noto'g'ri zarba");
  const p = Math.min(1, Math.max(0.05, power));
  const speed = 3 + p * (MAX_SPEED - 3);
  const vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
  const res = simulateShot(pos.balls, vx, vy);
  const opp = (1 - seat) as 0 | 1;
  const groups: [BilliardGroup | null, BilliardGroup | null] = [...pos.groups];
  const mine = groups[seat];
  const myBefore = cleared(pos.balls, mine);
  const isBreak = pos.shots === 0;

  let foul: string | null = null;
  if (res.pocketed.includes(0)) foul = 'Oq shar tushib ketdi';
  else if (res.firstHit === null) foul = 'Oq shar hech qaysi sharga tegmadi';
  else if (!isBreak && res.firstHit === 8 && !myBefore) foul = '8-sharga birinchi tegildi';
  else if (!isBreak && mine && res.firstHit !== 8 && groupOf(res.firstHit) !== mine) foul = 'Birinchi bo\'lib raqib shariga tegildi';

  let balls = res.balls;
  const potted = res.pocketed.filter((id) => id !== 0);
  let winner: 0 | 1 | null = null;
  let note = '';

  if (potted.includes(8)) {
    if (isBreak) {
      // zarbada 8 tushsa — qaytadan joyiga
      balls = balls.map((b) => (b.id === 8 ? { id: 8, x: FOOT_SPOT[0], y: FOOT_SPOT[1], in: false } : b));
      note = '8-shar joyiga qaytarildi';
    } else {
      winner = !foul && myBefore ? seat : opp;
      note = winner === seat ? '8-shar tushirildi — g\'alaba!' : '8-shar vaqtidan oldin tushdi — mag\'lubiyat';
    }
  }
  // guruh tanlash: ochiq stolda qoidabuzarliksiz birinchi tushgan shar
  if (!mine && !foul && winner === null) {
    const first = potted.find((id) => groupOf(id));
    if (first !== undefined) {
      groups[seat] = groupOf(first);
      groups[opp] = groups[seat] === 'solid' ? 'stripe' : 'solid';
      note = `Sizning guruhingiz: ${NAMES[groups[seat]!]}`;
    }
  }
  if (res.pocketed.includes(0)) balls = respotCue(balls);
  const own = groups[seat];
  const pottedOwn = potted.some((id) => (own ? groupOf(id) === own : groupOf(id) !== null));
  const keepTurn = winner === null && !foul && pottedOwn;
  return {
    balls, groups, shots: pos.shots + 1, winner,
    turn: winner !== null ? pos.turn : keepTurn ? seat : opp,
    lastShot: { seat, vx, vy, start: pos.balls, pocketed: res.pocketed, foul, note },
  };
}
