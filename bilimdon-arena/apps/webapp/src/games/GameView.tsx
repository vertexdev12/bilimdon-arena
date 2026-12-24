import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  xoBotMove, xoInitial, xoMove, getGame, miniAppLink, draughtsInitial, draughtsApply, draughtsMoves, draughtsResult, billiardInitial, billiardShoot, groupOf,
  type XoState, type ChessPublicState, type DraughtsPublicState, type DraughtsPosition, type DraughtsMove, type BilliardPosition,
} from '@bilimdon/shared';
import { DraughtsBoard } from './DraughtsBoard';
import { BilliardTable, groupInfo } from './BilliardTable';
import { api, isDemo } from '../lib/api';
import { useSession } from '../lib/useSession';
import { haptic, openLink } from '../lib/telegram';
import { XoBoard } from './XoBoard';
import { ChessBoard } from './ChessBoard';
import { GameOver, type Outcome } from './GameOver';

/** O'yin tugagach: o'yinlar sahifasiga qaytish va shu o'yindan yangisini boshlash */
export interface EndActions { onGames: () => void; onNew: () => void }

const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';
const ICON: Record<string, [string, string]> = { xo: ['❌', '⭕'], shaxmat: ['♙', '♟'], shashka: ['⚪', '⚫'], billiard: ['🎱', '🎱'] };
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Duel: avval tanlov — tasodifiy raqib yoki do'st (havola/kod). Demo'da bot bilan. */
export function Duel({ gameSlug, onGames, onNew }: { gameSlug: string } & EndActions) {
  const [mode, setMode] = useState<'pick' | 'friend' | 'random'>('pick');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (isDemo || mode !== 'friend') return;
    api<{ id: string }>('/api/sessions', { method: 'POST', body: { gameSlug } }).then((r) => setSessionId(r.id)).catch((e) => setErr(e.message));
  }, [gameSlug, mode]);
  if (isDemo) return gameSlug === 'xo' ? <XoVsBot /> : gameSlug === 'shashka' ? <DraughtsVsBot /> : gameSlug === 'billiard' ? <BilliardVsBot /> : <ChessVsBot onGames={onGames} />;
  if (err) return <p className="error">{err}</p>;
  if (sessionId) return <OnlineGame sessionId={sessionId} gameSlug={gameSlug} onGames={onGames} onNew={onNew} />;
  if (mode === 'random') return <RandomMatch gameSlug={gameSlug} onMatched={setSessionId} onCancel={() => setMode('pick')} />;
  if (mode === 'friend') return <p className="muted">Sessiya yaratilmoqda…</p>;
  return (
    <div className="duel-pick">
      <p className="muted">Kim bilan o'ynaysiz?</p>
      <button className="duel-opt" onClick={() => { haptic.tap(); setMode('random'); }}>
        <span aria-hidden>🎲</span>
        <span><b>Tasodifiy raqib</b><span className="muted">Hozir qidirayotgan o'yinchi bilan</span></span>
      </button>
      <button className="duel-opt" onClick={() => { haptic.tap(); setMode('friend'); }}>
        <span aria-hidden>👥</span>
        <span><b>Do'st bilan</b><span className="muted">Havola yoki 6 xonali kod orqali</span></span>
      </button>
    </div>
  );
}

/** Tasodifiy raqib qidirish: server ~2 soniyada so'raladi; topilganda sessiyaga o'tadi */
function RandomMatch({ gameSlug, onMatched, onCancel }: { gameSlug: string; onMatched: (id: string) => void; onCancel: () => void }) {
  const [info, setInfo] = useState<{ waitedSec: number; searching: number } | null>(null);
  const [opp, setOpp] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const r = await api<{ status: 'waiting'; waitedSec: number; searching: number } | { status: 'matched'; sessionId: string; opponent: string }>(
          '/api/matchmaking', { method: 'POST', body: { gameSlug } });
        if (stop) return;
        if (r.status === 'matched') {
          stop = true;
          haptic.success();
          setOpp(r.opponent);
          setTimeout(() => onMatched(r.sessionId), 900);
          return;
        }
        setInfo(r); setErr('');
      } catch (e) {
        if (stop) return;
        setErr((e as Error).message);
      }
      timer = setTimeout(poll, 2000);
    };
    void poll();
    return () => {
      clearTimeout(timer);
      if (!stop) { stop = true; void api('/api/matchmaking', { method: 'DELETE' }).catch(() => {}); }
    };
  }, [gameSlug]);
  if (opp) return <div className="matching found"><span className="big" aria-hidden>⚔️</span><b>Raqib topildi: {opp}</b><span className="muted">O'yin boshlanmoqda…</span></div>;
  const w = info?.waitedSec ?? 0;
  return (
    <div className="matching" role="status">
      <span className="radar" aria-hidden />
      <b>Raqib qidirilmoqda…</b>
      <span className="muted">{Math.floor(w / 60)}:{String(w % 60).padStart(2, '0')}</span>
      {w >= 30 && <p className="fine center-text">Hozir bu o'yinni boshqa hech kim qidirmayapti. Kutib turing yoki do'stingizni chaqiring.</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn ghost" onClick={onCancel}>Bekor qilish</button>
    </div>
  );
}

export function OnlineGame({ sessionId, gameSlug, spectate = false, onGames, onNew }: { sessionId: string; gameSlug: string; spectate?: boolean } & EndActions) {
  const { snap, error, me, send } = useSession(sessionId, spectate);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(t); }, []);
  if (!snap) return error ? <p className="error">{error}</p> : <p className="muted">Ulanmoqda…</p>;

  const mySeat = snap.players.find((p) => p.userId === me)?.seat ?? null;
  const isPlayer = mySeat !== null;
  const share = miniAppLink(BOT, (import.meta.env.VITE_MINIAPP_SHORT_NAME as string) || 'play', { kind: 'session', sessionId });
  const name = (seat: number) => snap.players.find((p) => p.seat === seat)?.name ?? 'Kutilmoqda…';
  const winnerName = snap.result ? snap.players.find((p) => p.userId === snap.result!.winnerUserId)?.name : null;

  let board: React.ReactNode = null;
  let turnSeat = 0;
  if (gameSlug === 'xo' && snap.state) {
    const st = snap.state as XoState;
    turnSeat = st.turn === 'X' ? 0 : 1;
    board = <XoBoard state={st} canMove={isPlayer && snap.status === 'active' && mySeat === turnSeat} onMove={(cell) => { haptic.tap(); send({ t: 'move', sessionId, move: { cell } }); }} />;
  }
  let clocks: [number, number] | null = null;
  if (gameSlug === 'shaxmat' && snap.state) {
    const st = snap.state as ChessPublicState;
    turnSeat = st.turn === 'w' ? 0 : 1;
    clocks = [...st.clocksMs];
    if (snap.status === 'active') clocks[turnSeat] -= Date.now() - snap.serverTime;
    board = <ChessBoard fen={st.fen} flipped={mySeat === 1} lastMove={st.lastMove} canMove={isPlayer && snap.status === 'active' && mySeat === turnSeat}
      onMove={(from, to, promotion) => { haptic.tap(); send({ t: 'move', sessionId, move: { from, to, promotion } }); }} />;
  }
  if (gameSlug === 'shashka' && snap.state) {
    const st = snap.state as unknown as DraughtsPublicState;
    turnSeat = st.turn === 'w' ? 0 : 1;
    clocks = [...st.clocksMs];
    if (snap.status === 'active') clocks[turnSeat] -= Date.now() - snap.serverTime;
    board = <DraughtsBoard pos={st} flipped={mySeat === 1} lastMove={st.lastMove} canMove={isPlayer && snap.status === 'active' && mySeat === turnSeat}
      onMove={(path) => { haptic.tap(); send({ t: 'move', sessionId, move: { path } }); }} />;
  }
  let shotLeft: number | null = null;
  let billiardNote = '';
  if (gameSlug === 'billiard' && snap.state) {
    const st = snap.state as unknown as BilliardPosition & { leftMs: number | null };
    turnSeat = st.turn;
    if (st.leftMs != null && snap.status === 'active') shotLeft = st.leftMs - (Date.now() - snap.serverTime);
    billiardNote = [st.lastShot?.foul ? `⚠️ ${st.lastShot.foul}` : '', st.lastShot?.note ?? ''].filter(Boolean).join(' · ');
    board = <>
      {isPlayer && <p className="fine center-text">{groupInfo(st, mySeat as 0 | 1)}</p>}
      <BilliardTable pos={st} canShoot={isPlayer && snap.status === 'active' && mySeat === turnSeat}
        onShoot={(angle, power) => { haptic.tap(); send({ t: 'move', sessionId, move: { angle, power } }); }} />
    </>;
  }
  const drawOffer = (snap.state as ChessPublicState | null)?.drawOfferBy;
  let outcome: Outcome | null = null;
  let detail = '';
  if (snap.status === 'finished' && snap.result) {
    const w = snap.result.winnerUserId;
    outcome = !isPlayer ? 'watch' : w == null ? 'draw' : w === me ? 'win' : 'lose';
    if (gameSlug === 'shaxmat' && snap.state && snap.result.reason === 'normal') {
      const c = new Chess((snap.state as ChessPublicState).fen);
      detail = c.isCheckmate() ? 'Mat' : c.isStalemate() ? 'Pat' : c.isDraw() ? 'Durang holati' : '';
    }
  }

  return (
    <div className="game-screen">
      <div className="players">
        {[0, 1].map((seat) => (
          <div key={seat} className={`player ${snap.status === 'active' && turnSeat === seat ? 'turn' : ''}`}>
            <span>{ICON[gameSlug]?.[seat] ?? ''} {name(seat)}</span>
            {clocks && <b className="clock">{fmt(clocks[seat]!)}</b>}
            {shotLeft != null && turnSeat === seat && <b className="clock">{fmt(shotLeft)}</b>}
          </div>
        ))}
      </div>
      {board}
      <p className="status" role="status">
        {snap.status === 'waiting' && (snap.joinCode ? 'Raqib kutilmoqda. Do\'stingizga kodni ayting yoki havolani yuboring.' : 'Raqib kutilmoqda. Havolani do\'stingizga yuboring.')}
        {snap.status === 'active' && (isPlayer ? (mySeat === turnSeat ? 'Sizning navbatingiz' : 'Raqib o\'ylamoqda') : `Kuzatuvchi rejimi, ${snap.spectators} kishi kuzatmoqda`)}
        {snap.status === 'finished' && (winnerName ? `G'olib: ${winnerName}` : 'Durang')}
      </p>
      {snap.status === 'waiting' && snap.joinCode && (
        <div className="join-code">
          <span className="muted">Qo'shilish kodi</span>
          <b aria-label={`Kod ${snap.joinCode.split('').join(' ')}`}>{snap.joinCode.slice(0, 3)} {snap.joinCode.slice(3)}</b>
          <span className="fine">Do'stingiz: O'yinlar → «🔢 Kod bilan qo'shilish»</span>
        </div>
      )}
      {billiardNote && snap.status === 'active' && <p className="fine center-text">{billiardNote}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {outcome && <GameOver outcome={outcome} detail={detail} reason={snap.result?.reason} winnerName={winnerName} onGames={onGames} onNew={onNew} />}
      <div className="actions">
        {snap.status === 'waiting' && <button className="btn primary" onClick={() => openLink(`https://t.me/share/url?url=${encodeURIComponent(share)}&text=${encodeURIComponent(`${getGame(gameSlug)?.title} o'ynaymizmi?${snap.joinCode ? ` Kod: ${snap.joinCode}` : ''}`)}`)}>Do'stni chaqirish</button>}
        {snap.status === 'active' && isPlayer && <>
          <button className="btn ghost" onClick={() => send({ t: 'resign', sessionId })}>Taslim bo'lish</button>
          {gameSlug === 'shaxmat' && (drawOffer && drawOffer !== me
            ? <button className="btn primary" onClick={() => send({ t: 'accept_draw', sessionId })}>Durangni qabul qilish</button>
            : <button className="btn ghost" disabled={!!drawOffer} onClick={() => send({ t: 'offer_draw', sessionId })}>{drawOffer ? 'Taklif yuborildi' : 'Durang taklif qilish'}</button>)}
        </>}
      </div>
    </div>
  );
}

function XoVsBot() {
  const [s, setS] = useState<XoState>(xoInitial());
  const move = (cell: number) => {
    haptic.tap();
    let n = xoMove(s, cell, 'X');
    if (!n.winner) n = xoMove(n, xoBotMove(n, 'O'), 'O');
    if (n.winner) n.winner === 'X' ? haptic.success() : haptic.error();
    setS(n);
  };
  return (
    <div className="game-screen">
      <p className="fine">Demo: siz ❌, bot ⭕. Onlayn duel Telegram ichida backend bilan ishlaydi.</p>
      <XoBoard state={s} canMove={!s.winner && s.turn === 'X'} onMove={move} />
      <p className="status">{s.winner ? (s.winner === 'draw' ? 'Durang' : s.winner === 'X' ? 'Siz yutdingiz' : 'Bot yutdi') : 'Sizning navbatingiz'}</p>
      {s.winner && <div className="actions"><button className="btn primary" onClick={() => setS(xoInitial())}>Yana o'ynash</button></div>}
    </div>
  );
}

function ChessVsBot({ onGames }: { onGames: () => void }) {
  const [fen, setFen] = useState(new Chess().fen());
  const [last, setLast] = useState<{ from: string; to: string }>();
  const c = new Chess(fen);
  const over = c.isGameOver();
  const reset = () => { setFen(new Chess().fen()); setLast(undefined); };
  const move = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    const g = new Chess(fen);
    try { g.move({ from, to, promotion: promotion ?? 'q' }); } catch { return haptic.error(); }
    haptic.tap();
    setFen(g.fen()); setLast({ from, to });
    if (g.isGameOver()) return;
    setTimeout(() => {
      const moves = g.moves({ verbose: true });
      const pick = moves.find((m) => m.isCapture()) ?? moves[Math.floor(Math.random() * moves.length)]!;
      g.move(pick); setFen(g.fen()); setLast({ from: pick.from, to: pick.to });
    }, 350);
  };
  return (
    <div className="game-screen">
      <p className="fine">Demo: oddiy bot bilan. Onlayn shaxmat (taymer, durang, taslim) backend orqali.</p>
      <ChessBoard fen={fen} flipped={false} canMove={!over && c.turn() === 'w'} lastMove={last} onMove={move} />
      <p className="status">{over ? (c.isCheckmate() ? (c.turn() === 'b' ? 'Mat! Siz yutdingiz' : 'Mat. Bot yutdi') : 'Durang') : c.turn() === 'w' ? 'Sizning navbatingiz' : 'Bot o\'ylamoqda'}</p>
      {over && <GameOver outcome={c.isCheckmate() ? (c.turn() === 'b' ? 'win' : 'lose') : 'draw'} detail={c.isCheckmate() ? 'Mat' : c.isStalemate() ? 'Pat' : ''} onGames={onGames} onNew={reset} />}
    </div>
  );
}

/** Demo: shashka oddiy botga qarshi (bot ko'proq uradigan yurishni tanlaydi) */
function DraughtsVsBot() {
  const [pos, setPos] = useState<DraughtsPosition>(draughtsInitial());
  const [last, setLast] = useState<DraughtsMove>();
  const res = draughtsResult(pos);
  const move = (path: number[]) => {
    haptic.tap();
    const r = draughtsApply(pos, path);
    setPos(r.pos); setLast(r.move);
    if (draughtsResult(r.pos)) return;
    setTimeout(() => {
      const ms = draughtsMoves(r.pos);
      const best = Math.max(...ms.map((m) => m.captured.length));
      const pool = ms.filter((m) => m.captured.length === best);
      const pick = pool[Math.floor(Math.random() * pool.length)]!;
      const b = draughtsApply(r.pos, pick.path);
      setPos(b.pos); setLast(b.move);
    }, 450);
  };
  return (
    <div className="game-screen">
      <p className="fine">Demo: siz oq donalar, bot qora. Onlayn duel Telegram ichida.</p>
      <DraughtsBoard pos={pos} flipped={false} canMove={!res && pos.turn === 'w'} lastMove={last} onMove={move} />
      <p className="status">{res ? (res === 'draw' ? 'Durang' : res === 'w' ? 'Siz yutdingiz 🎉' : 'Bot yutdi') : pos.turn === 'w' ? 'Sizning navbatingiz' : 'Bot o\'ylamoqda…'}</p>
      {res && <div className="actions"><button className="btn primary" onClick={() => { setPos(draughtsInitial()); setLast(undefined); }}>Yana o'ynash</button></div>}
    </div>
  );
}

/** Demo: billiard botga qarshi (bot o'z shariga qarab uradi) */
function BilliardVsBot() {
  const [pos, setPos] = useState<BilliardPosition>(billiardInitial());
  useEffect(() => {
    if (pos.turn !== 1 || pos.winner !== null) return;
    const t = setTimeout(() => {
      const cue = pos.balls.find((b) => b.id === 0)!;
      const mine = pos.groups[1];
      const targets = pos.balls.filter((b) => !b.in && b.id !== 0 && (mine ? groupOf(b.id) === mine : b.id !== 8));
      const t8 = targets.length ? targets : pos.balls.filter((b) => b.id === 8 && !b.in);
      const tg = t8[Math.floor(Math.random() * t8.length)] ?? cue;
      setPos(billiardShoot(pos, 1, Math.atan2(tg.y - cue.y, tg.x - cue.x) + (Math.random() - 0.5) * 0.06, 0.55 + Math.random() * 0.3));
    }, 3500);
    return () => clearTimeout(t);
  }, [pos]);
  const over = pos.winner !== null;
  return (
    <div className="game-screen">
      <p className="fine">Demo: botga qarshi. Siz 1-o'yinchisiz. {groupInfo(pos, 0)}</p>
      <BilliardTable pos={pos} canShoot={!over && pos.turn === 0} onShoot={(a, p) => { haptic.tap(); setPos(billiardShoot(pos, 0, a, p)); }} />
      <p className="status">{over ? (pos.winner === 0 ? 'Siz yutdingiz 🎉' : 'Bot yutdi') : pos.turn === 0 ? 'Sizning navbatingiz' : 'Bot zarba bermoqda…'}
        {pos.lastShot && (pos.lastShot.foul || pos.lastShot.note) ? ` — ${[pos.lastShot.foul, pos.lastShot.note].filter(Boolean).join(', ')}` : ''}</p>
      {over && <div className="actions"><button className="btn primary" onClick={() => setPos(billiardInitial())}>Yana o'ynash</button></div>}
    </div>
  );
}
