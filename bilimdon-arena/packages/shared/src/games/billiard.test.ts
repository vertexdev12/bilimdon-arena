import { describe, expect, it } from 'vitest';
import { BT, billiardInitial, billiardShoot, rackBalls, simulateShot, type Ball, type BilliardPosition } from './billiard';

const pos = (balls: Ball[], extra: Partial<BilliardPosition> = {}): BilliardPosition => ({ balls, turn: 0, groups: [null, null], shots: 5, winner: null, ...extra });

describe('Billiard', () => {
  it('racks 16 balls without overlap', () => {
    const b = rackBalls();
    expect(b).toHaveLength(16);
    for (const p of b) for (const q of b) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(BT.R * 2);
  });

  it('is deterministic and balls stop inside the table', () => {
    const a = simulateShot(rackBalls(), 30, 0.7);
    const b = simulateShot(rackBalls(), 30, 0.7);
    expect(a).toEqual(b);
    for (const x of a.balls.filter((x) => !x.in)) {
      expect(x.x).toBeGreaterThanOrEqual(BT.R - 0.01);
      expect(x.x).toBeLessThanOrEqual(BT.W - BT.R + 0.01);
    }
    expect(a.firstHit).not.toBeNull();
  });

  it('straight shot pots a ball into the corner and keeps the turn; group assigned', () => {
    // oq (100,100) -> 3-shar (300,300) -> burchak (1000,1000)? stol 1000x500: diagonal bo'ylab (450,450) dan (500,500) burchak emas
    const balls: Ball[] = [{ id: 0, x: 300, y: 300, in: false }, { id: 3, x: 400, y: 400, in: false }, { id: 8, x: 900, y: 100, in: false }, { id: 12, x: 700, y: 100, in: false }];
    const r = billiardShoot(pos(balls), 0, Math.PI / 4, 0.6);
    expect(r.lastShot!.pocketed).toContain(3);
    expect(r.groups).toEqual(['solid', 'stripe']);
    expect(r.turn).toBe(0);
  });

  it('scratch is a foul: turn passes and cue ball is respotted', () => {
    const balls: Ball[] = [{ id: 0, x: 400, y: 400, in: false }, { id: 3, x: 100, y: 100, in: false }, { id: 8, x: 900, y: 100, in: false }];
    const r = billiardShoot(pos(balls), 0, Math.PI / 4, 0.8);
    expect(r.lastShot!.foul).toBeTruthy();
    expect(r.turn).toBe(1);
    expect(r.balls.find((b) => b.id === 0)!.in).toBe(false);
  });

  it('potting the 8 early loses, after clearing the group wins', () => {
    const balls: Ball[] = [{ id: 0, x: 300, y: 300, in: false }, { id: 8, x: 400, y: 400, in: false }, { id: 2, x: 700, y: 100, in: false }];
    const early = billiardShoot(pos(balls, { groups: ['solid', 'stripe'] }), 0, Math.PI / 4, 0.6);
    expect(early.winner).toBe(1);
    const solidsIn = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, x: 0, y: 0, in: true }));
    const win = billiardShoot(pos([{ id: 0, x: 300, y: 300, in: false }, { id: 8, x: 400, y: 400, in: false }, ...solidsIn], { groups: ['solid', 'stripe'] }), 0, Math.PI / 4, 0.6);
    expect(win.winner).toBe(0);
  });

  it('break shot from the initial rack scatters balls', () => {
    const r = billiardShoot(billiardInitial(), 0, 0, 1);
    const moved = r.balls.filter((b, i) => b.in || Math.hypot(b.x - billiardInitial().balls[i]!.x, b.y - billiardInitial().balls[i]!.y) > 30);
    expect(moved.length).toBeGreaterThan(5);
    expect(() => billiardShoot(r, r.turn === 0 ? 1 : 0, 0, 1)).toThrow();
  });
});
