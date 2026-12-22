import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { xoBotMove, xoInitial, xoMove, getGame, type XoState, type ChessPublicState, miniAppLink } from '@bilimdon/shared';
import { api, isDemo } from '../lib/api';
import { useSession } from '../lib/useSession';
import { haptic, openLink } from '../lib/telegram';
import { XoBoard } from './XoBoard';
import { ChessBoard } from './ChessBoard';
import { GameOver, type Outcome } from './GameOver';

/** O'yin tugagach: o'yinlar sahifasiga qaytish va shu o'yindan yangisini boshlash */
export interface EndActions { onGames: () => void; onNew: () => void }

const BOT = (import.meta.env.VITE_BOT_USERNAME as string) || 'BilimdonArenaBot';
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Duel: demo'da bot bilan, aks holda server sessiyasi yaratiladi va do'stga havola yuboriladi. */
export function Duel({ gameSlug, onGames, onNew }: { gameSlug: string } & EndActions) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (isDemo) return;
    api<{ id: string }>('/api/sessions', { method: 'POST', body: { gameSlug } }).then((r) => setSessionId(r.id)).catch((e) => setErr(e.message));
  }, [gameSlug]);
  if (isDemo) return gameSlug === 'xo' ? <XoVsBot /> : <ChessVsBot onGames={onGames} />;
  if (err) return <p className="error">{err}</p>;
  return sessionId ? <OnlineGame sessionId={sessionId} gameSlug={gameSlug} onGames={onGames} onNew={onNew} /> : <p className="muted">Sessiya yaratilmoqda…</p>;
}

export function OnlineGame({ sessionId, gameSlug, spectate = false, onGames, onNew }: { sessionId: string; gameSlug: string; spectate?: boolean } & EndActions) {
  const { snap, error, me, send } = useSession(sessionId, spectate);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(t); }, []);
  if (!snap) return <p className="muted">Ulanmoqda…</p>;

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
            <span>{gameSlug === 'xo' ? (seat === 0 ? '❌' : '⭕') : seat === 0 ? '♙' : '♟'} {name(seat)}</span>
            {clocks && <b className="clock">{fmt(clocks[seat]!)}</b>}
          </div>
        ))}
      </div>
      {board}
      <p className="status" role="status">
        {snap.status === 'waiting' && 'Raqib kutilmoqda. Havolani do\'stingizga yuboring.'}
        {snap.status === 'active' && (isPlayer ? (mySeat === turnSeat ? 'Sizning navbatingiz' : 'Raqib o\'ylamoqda') : `Kuzatuvchi rejimi, ${snap.spectators} kishi kuzatmoqda`)}
        {snap.status === 'finished' && (winnerName ? `G'olib: ${winnerName}` : 'Durang')}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {outcome && <GameOver outcome={outcome} detail={detail} reason={snap.result?.reason} winnerName={winnerName} onGames={onGames} onNew={onNew} />}
      <div className="actions">
        {snap.status === 'waiting' && <button className="btn primary" onClick={() => openLink(`https://t.me/share/url?url=${encodeURIComponent(share)}&text=${encodeURIComponent(`${getGame(gameSlug)?.title} o'ynaymizmi?`)}`)}>Do'stni chaqirish</button>}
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
