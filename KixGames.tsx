// All KIX games except chess. Every game is a pure replay of the moves sent in the chat,
// so every phone shows the same board without new tables. A move is stored as "playerIndex|payload".
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type KixGameData = { g: string; kind?: string; inviter: string; players: string[]; seats: number; moves: string[]; accepted: boolean | null };

export type GameDef = { k: string; e: string; n: string; d: string; g: string; min: number; max: number; cards?: boolean };
export const KIX_GAMES: GameDef[] = [
  { k: 'cn', e: '🕵️', n: 'كود نيمز', d: 'فريقين وشفرات سرية', g: 'from-red-700 to-blue-800', min: 2, max: 10 },
  { k: 'ludo', e: '🎯', n: 'ليدو', d: 'طلّع قطعك وكُل خصمك', g: 'from-green-700 to-yellow-600', min: 2, max: 4 },
  { k: 'snakes', e: '🐍', n: 'السلم والتعبان', d: 'حظك يطلعك أو ينزلك', g: 'from-lime-700 to-emerald-800', min: 2, max: 6 },
  { k: 'memory', e: '🧠', n: 'لعبة الذاكرة', d: 'اقلب ولاقي الأزواج', g: 'from-fuchsia-700 to-indigo-800', min: 2, max: 6 },
  { k: 'dice', e: '🍀', n: 'حظ النرد', d: '5 رميات لكل لاعب', g: 'from-emerald-700 to-teal-800', min: 2, max: 8 },
  { k: 'xo', e: '❌', n: 'إكس أو', d: 'جولة سريعة', g: 'from-sky-700 to-indigo-700', min: 2, max: 2 },
  { k: 'c4', e: '🔴', n: 'Connect Four', d: 'وصّل 4 ورا بعض', g: 'from-blue-700 to-violet-800', min: 2, max: 2 },
  { k: 'bg', e: '🎲', n: 'طاولة', d: 'خشب ونرد', g: 'from-amber-700 to-orange-900', min: 2, max: 2 },
  { k: 'uno', e: '🟥', n: 'أونو', d: 'خلّص ورقك الأول', g: 'from-red-600 to-yellow-600', min: 2, max: 6, cards: true },
  { k: 'basra', e: '🂡', n: 'بصرة', d: 'لمّ الورق', g: 'from-rose-700 to-pink-800', min: 2, max: 2, cards: true },
  { k: 'old', e: '🤴', n: 'الشايب', d: 'أوعى تفضل بيه', g: 'from-purple-700 to-slate-800', min: 2, max: 6, cards: true },
];
export const gameDef = (k?: string) => KIX_GAMES.find(x => x.k === k);

// ---------- shared helpers ----------
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return h >>> 0;
}
function shuffle<T>(seed: string, items: T[]): T[] {
  const d = items.slice();
  let h = hash(seed);
  for (let i = d.length - 1; i > 0; i--) {
    h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5) >>> 0;
    const j = h % (i + 1); [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}
const die = (g: string, n: number) => (hash(`${g}:${n}`) % 6) + 1;
const split = (mv: string): [number, string] => { const i = mv.indexOf('|'); return [Number(mv.slice(0, i)), mv.slice(i + 1)]; };

let actx: AudioContext | null = null;
function tone(freq: number, ms = 90, delay = 0) {
  try {
    actx = actx ?? new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + delay;
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + ms / 1000);
  } catch { /* no sound on this device */ }
}

const CSS = `
@keyframes kgBar{from{transform:scaleY(1)}to{transform:scaleY(0)}}
@keyframes kgTitle{0%{opacity:0;transform:scale(2.4);letter-spacing:.3em;filter:blur(12px)}45%{opacity:1;transform:scale(1);filter:blur(0)}100%{transform:scale(1.06)}}
@keyframes kgIntro{0%,82%{opacity:1}100%{opacity:0;visibility:hidden}}
@keyframes kgRise{from{opacity:0;transform:translateY(30px)}to{opacity:1;transform:none}}
@keyframes kgPop{0%{opacity:0;transform:scale(.3)}70%{transform:scale(1.15)}100%{opacity:1;transform:scale(1)}}
@keyframes kgDrop{0%{transform:translateY(-260px)}70%{transform:translateY(0)}85%{transform:translateY(-10px)}100%{transform:translateY(0)}}
@keyframes kgRoll{0%{transform:rotate(-540deg) scale(.3) translateY(-60px)}100%{transform:none}}
@keyframes kgDeal{from{opacity:0;transform:translateY(-120px) rotate(-25deg) scale(.6)}to{opacity:1;transform:none}}
@keyframes kgFall{from{transform:translateY(-10vh) rotate(0)}to{transform:translateY(110vh) rotate(720deg)}}
@keyframes kgBeam{0%,100%{opacity:.35;transform:translateX(-12%)}50%{opacity:.7;transform:translateX(12%)}}
@keyframes kgPulse{0%,100%{box-shadow:0 0 0 2px #fde68a,0 0 14px #f59e0b}50%{box-shadow:0 0 0 4px #fde68a,0 0 28px #f59e0b}}
.kg-flip{transform-style:preserve-3d;transition:transform .55s cubic-bezier(.3,.8,.3,1.2);position:relative}
.kg-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;display:flex;align-items:center;justify-content:center}
.kg-btn{transition:transform .12s}.kg-btn:active{transform:scale(.94)}
`;

const THEMES: Record<string, string> = {
  felt: 'radial-gradient(ellipse at 50% 35%,#1f7a4d 0%,#0d4a2e 45%,#04170f 100%)',
  wood: 'radial-gradient(ellipse at 50% 35%,#7c4a21 0%,#3f220d 50%,#140a03 100%)',
  night: 'radial-gradient(ellipse at 50% 30%,#31356e 0%,#12142e 50%,#05060f 100%)',
  noir: 'radial-gradient(ellipse at 50% 30%,#3b2a2a 0%,#15100f 55%,#050404 100%)',
};
const SEAT_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899', '#14b8a6', '#f97316', '#64748b', '#84cc16'];

type ShellProps = { title: string; emoji: string; theme: string; names: string[]; turn: number; status: string; winText?: string; onClose: () => void; children: ReactNode; notes?: (i: number) => string };
function Shell({ title, emoji, theme, names, turn, status, winText, onClose, children, notes }: ShellProps) {
  const [intro, setIntro] = useState(true);
  const [hideWin, setHideWin] = useState(false);
  useEffect(() => { tone(220, 200); tone(330, 200, 0.18); tone(440, 350, 0.36); const t = window.setTimeout(() => setIntro(false), 2000); return () => window.clearTimeout(t); }, []);
  useEffect(() => { if (winText) { [523, 659, 784, 1046].forEach((f, i) => tone(f, 260, i * 0.14)); try { navigator.vibrate?.([80, 50, 160]); } catch { /* unsupported */ } } }, [winText]);
  return createPortal(
    <div dir="rtl" className="fixed inset-0 z-[160] text-white overflow-hidden flex flex-col" style={{ background: THEMES[theme] }}>
      <style>{CSS}</style>
      <div className="pointer-events-none absolute -top-1/4 inset-x-0 h-[80%]" style={{ background: 'radial-gradient(ellipse at 50% 0,rgba(255,240,200,.22),transparent 65%)', animation: 'kgBeam 7s ease-in-out infinite' }} />
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 120px 40px rgba(0,0,0,.65)' }} />
      <div className="relative flex items-center justify-between gap-2 px-3 pt-[max(12px,env(safe-area-inset-top))]">
        <h2 className="text-lg font-black drop-shadow">{emoji} {title}</h2>
        <button onClick={onClose} className="kg-btn px-4 py-1.5 rounded-full bg-black/40 ring-1 ring-white/20 text-sm font-bold">إغلاق</button>
      </div>
      <div className="relative flex gap-2 overflow-x-auto px-3 py-2 shrink-0" style={{ scrollbarWidth: 'none' }}>
        {names.map((n, i) => (
          <div key={i} className="shrink-0 flex items-center gap-2 rounded-full bg-black/40 ps-1 pe-3 py-1 ring-1 ring-white/10" style={turn === i ? { animation: 'kgPulse 1.4s infinite' } : undefined}>
            <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ring-2 ring-white/60" style={{ background: SEAT_COLORS[i % 10] }}>{n.slice(0, 1)}</span>
            <span className="text-xs font-bold max-w-[7rem] truncate">{n}</span>
            {notes && <span className="text-[11px] text-amber-200 tabular-nums">{notes(i)}</span>}
          </div>
        ))}
      </div>
      <p key={status} className="relative text-center text-base font-extrabold px-3 drop-shadow" style={{ animation: 'kgRise .35s ease both' }}>{status}</p>
      <div className="relative flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-3 px-2 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="my-auto w-full flex flex-col items-center gap-3">{children}</div>
      </div>

      {intro && (
        <button onClick={() => setIntro(false)} aria-label="تخطي المقدمة" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5" style={{ background: THEMES[theme], animation: 'kgIntro 2s ease forwards' }}>
          <span className="absolute top-0 inset-x-0 h-[22%] bg-black origin-top" style={{ animation: 'kgBar .7s 1.2s ease-in forwards' }} />
          <span className="absolute bottom-0 inset-x-0 h-[22%] bg-black origin-bottom" style={{ animation: 'kgBar .7s 1.2s ease-in forwards' }} />
          <span className="text-8xl drop-shadow-2xl" style={{ animation: 'kgPop .6s ease both' }}>{emoji}</span>
          <span className="text-4xl font-black" style={{ animation: 'kgTitle 1.6s ease both', textShadow: '0 0 24px rgba(253,230,138,.8)' }}>{title}</span>
          <span className="flex flex-wrap justify-center gap-2 px-6">
            {names.map((n, i) => <span key={i} className="px-3 py-1 rounded-full text-sm font-bold" style={{ background: SEAT_COLORS[i % 10], animation: `kgRise .4s ${0.45 + i * 0.12}s ease both` }}>{n}</span>)}
          </span>
        </button>
      )}

      {winText && !hideWin && (
        <div className="absolute inset-0 z-20 bg-black/70 flex flex-col items-center justify-center gap-4 p-6 text-center">
          {Array.from({ length: 30 }, (_, i) => <span key={i} className="pointer-events-none absolute top-0 text-2xl" style={{ left: `${(i * 37) % 100}%`, animation: `kgFall ${2 + (i % 5) * 0.4}s ${(i % 9) * 0.15}s linear infinite` }}>{['🎉', '✨', '⭐', '🎊', '🏆'][i % 5]}</span>)}
          <span className="text-8xl" style={{ animation: 'kgPop .7s ease both' }}>🏆</span>
          <p className="text-3xl font-black" style={{ animation: 'kgTitle 1.2s ease both', textShadow: '0 0 24px #f59e0b' }}>{winText}</p>
          <button onClick={() => setHideWin(true)} className="kg-btn px-6 py-2.5 rounded-full bg-white text-black font-extrabold">شوف اللوحة</button>
        </div>
      )}
    </div>, document.body);
}

type GP = { game: KixGameData; me: number; names: string[]; play: (m: string) => void; onClose: () => void; busy: boolean };
const whose = (turn: number, me: number, names: string[]) => (turn === me ? 'دورك' : `دور ${names[turn]}`);
const winnerText = (w: number, me: number, names: string[]) => (w === me ? 'كسبت! 🎉' : `${names[w]} كسب`);

const PIPS: number[][] = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
function Die({ v, size = 64, id }: { v: number; size?: number; id: string | number }) {
  return (
    <span key={id} dir="ltr" className="grid grid-cols-3 grid-rows-3 rounded-2xl p-1.5 shrink-0" style={{ width: size, height: size, background: 'linear-gradient(145deg,#fff,#cfd3da)', boxShadow: '0 8px 0 #8b919c,0 14px 18px rgba(0,0,0,.5)', animation: 'kgRoll .6s cubic-bezier(.2,.8,.3,1) both' }}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className="flex items-center justify-center">{PIPS[v - 1]?.includes(i) && <span className="w-[70%] aspect-square rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%,#555,#000)' }} />}</span>)}
    </span>
  );
}
const bigBtn = 'kg-btn px-8 py-3 rounded-full font-black text-black bg-gradient-to-b from-amber-200 to-amber-500 shadow-lg shadow-black/50 disabled:opacity-40';
const disc = (i: number): CSSProperties => ({ background: `radial-gradient(circle at 35% 28%,#fff8,${SEAT_COLORS[i % 10]} 45%,#0006 110%),${SEAT_COLORS[i % 10]}`, boxShadow: '0 3px 6px rgba(0,0,0,.6),inset 0 -3px 5px rgba(0,0,0,.35)' });

// ---------- Codenames ----------
const WORDS = 'أسد,نيل,هرم,قمر,شمس,بحر,جبل,صحراء,مطر,ثلج,نار,تاج,ملك,ملكة,قلعة,سيف,درع,سفينة,طيارة,قطار,عربية,عجلة,صاروخ,فضاء,نجمة,كوكب,ساعة,مفتاح,باب,شباك,مراية,كتاب,قلم,ورقة,مدرسة,مستشفى,دكتور,ظابط,حرامي,جاسوس,محكمة,بنك,دهب,فضة,ماس,فلوس,سوق,مطعم,قهوة,شاي,لبن,عسل,سكر,ملح,فلفل,تفاحة,موز,بطيخة,مانجة,عنب,جزرة,بصلة,سمكة,حوت,قرش,تمساح,فيل,زرافة,قرد,حصان,جمل,خروف,ديك,صقر,بومة,تعبان,عقرب,نحلة,فراشة,شجرة,وردة,ورق,جذر,غابة,جزيرة,كهف,بركان,زلزال,كاميرا,تليفون,شاشة,نت,لعبة,كورة,ملعب,هدف,كأس,ميدالية,طبلة,عود,أغنية,فيلم,مسرح,مهرج,ساحر,شبح,وحش,روبوت,عين,إيد,قلب,دماغ,سنان,شعر,دم,ظل,حلم,سر,خريطة,كنز,جسر,برج,أنبوبة,مصنع'.split(',');
function cnState(g: string, moves: string[], n: number) {
  const coop = n < 4;
  const words = shuffle(g + 'w', WORDS).slice(0, 25);
  const key = shuffle(g + 'k', [...Array(9).fill('r'), ...Array(coop ? 0 : 8).fill('b'), ...Array(coop ? 15 : 7).fill('n'), 'x'] as string[]);
  const open: boolean[] = Array(25).fill(false);
  let team = 0, winner = -1, clue: { w: string; n: number; left: number } | null = null, clues = 0;
  const log: string[] = [];
  const left = (c: string) => key.filter((k, i) => k === c && !open[i]).length;
  const isSpy = (p: number) => (coop ? p === 0 : p < 2);
  const teamOf = (p: number) => (coop ? 0 : p % 2);
  const endTurn = () => { clue = null; team = coop ? 0 : 1 - team; };
  for (const mv of moves) {
    const [p, pl] = split(mv);
    if (winner >= 0 || teamOf(p) !== team) continue;
    if (pl.startsWith('c:') && isSpy(p) && !clue) {
      const [, w, num] = pl.split(':');
      const k = Math.max(1, Math.min(9, Number(num) || 1));
      clue = { w, n: k, left: k + 1 }; clues++; log.push(`${team ? 'الأزرق' : 'الأحمر'}: ${w} ${k}`);
    } else if (pl.startsWith('g:') && !isSpy(p) && clue) {
      const i = Number(pl.slice(2));
      if (!(i >= 0 && i < 25) || open[i]) continue;
      open[i] = true;
      const c = key[i];
      if (c === 'x') { winner = coop ? 1 : 1 - team; break; }
      if (!left('r')) { winner = 0; break; }
      if (!coop && !left('b')) { winner = 1; break; }
      clue.left--;
      if (c !== (team ? 'b' : 'r') || clue.left <= 0) endTurn();
    } else if (pl === 'p' && !isSpy(p) && clue) endTurn();
    if (coop && !clue && clues >= 8 && left('r') && winner < 0) winner = 1; // out of clues
  }
  return { words, key, open, team, winner, clue: clue as { w: string; n: number; left: number } | null, clues, log, coop, isSpy, teamOf, red: left('r'), blue: left('b') };
}
const CN_BG: Record<string, string> = { r: 'linear-gradient(145deg,#f87171,#991b1b)', b: 'linear-gradient(145deg,#60a5fa,#1e3a8a)', n: 'linear-gradient(145deg,#e7d3b0,#a98d5f)', x: 'linear-gradient(145deg,#3f3f46,#000)' };
const CN_ICON: Record<string, string> = { r: '🕵️', b: '🕵️‍♀️', n: '🧍', x: '💀' };
function Codenames({ game, me, names, play, onClose, busy }: GP) {
  const st = cnState(game.g, game.moves, game.players.length);
  const [word, setWord] = useState('');
  const [num, setNum] = useState(1);
  const spy = st.isSpy(me), mine = st.teamOf(me) === st.team && st.winner < 0;
  const canClue = mine && spy && !st.clue && !busy, canGuess = mine && !spy && !!st.clue && !busy;
  const teamName = (t: number) => (t ? 'الأزرق' : 'الأحمر');
  const win = st.winner < 0 ? undefined : st.coop ? (st.winner === 0 ? 'كسبتوا المهمة! 🎉' : 'المهمة فشلت 💀') : st.winner === st.teamOf(me) ? `فريقك (${teamName(st.winner)}) كسب!` : `الفريق ${teamName(st.winner)} كسب`;
  const clean = word.trim().replace(/[:|\s]+/g, '');
  const status = st.winner >= 0 ? 'انتهت اللعبة' : st.clue ? `الشفرة: «${st.clue.w}» × ${st.clue.n}${mine && !spy ? ' · خمّن' : ''}` : mine && spy ? 'اكتب شفرتك' : st.coop ? 'مستنيين الشفرة' : `مستنيين شفرة الفريق ${teamName(st.team)}`;
  return (
    <Shell title="كود نيمز" emoji="🕵️" theme="noir" names={names} turn={-1} status={status} winText={win} onClose={onClose}
      notes={i => `${st.coop ? '' : st.teamOf(i) ? '🔵' : '🔴'}${st.isSpy(i) ? ' قائد' : ''}`}>
      <div className="flex gap-3 text-sm font-black">
        <span className="px-3 py-1 rounded-full" style={{ background: CN_BG.r }}>باقي {st.red}</span>
        {!st.coop && <span className="px-3 py-1 rounded-full" style={{ background: CN_BG.b }}>باقي {st.blue}</span>}
        {st.coop && <span className="px-3 py-1 rounded-full bg-black/40">شفرات {st.clues}/8</span>}
      </div>
      <div className="grid grid-cols-5 gap-1.5 w-full max-w-xl" style={{ perspective: 900 }}>
        {st.words.map((w, i) => {
          const c = st.key[i], shown = st.open[i], peek = !shown && (spy || st.winner >= 0);
          return (
            <button key={i} disabled={!canGuess || shown} onClick={() => { tone(500); play(`g:${i}`); }} className="kg-btn aspect-[4/3]" style={{ animation: `kgDeal .4s ${i * 0.03}s ease both` }}>
              <span className="kg-flip block w-full h-full" style={{ transform: shown ? 'rotateY(180deg)' : 'none' }}>
                <span className="kg-face rounded-lg px-0.5 text-[12px] sm:text-base font-black text-stone-900" style={{ background: 'linear-gradient(160deg,#fbf3e0,#d9c49a)', boxShadow: peek ? `inset 0 0 0 3px ${c === 'r' ? '#dc2626' : c === 'b' ? '#2563eb' : c === 'x' ? '#000' : '#a98d5f'},0 4px 8px #0008` : '0 4px 8px #0008' }}>
                  {w}{peek && c === 'x' ? ' 💀' : ''}
                </span>
                <span className="kg-face rounded-lg flex-col" style={{ background: CN_BG[c], transform: 'rotateY(180deg)' }}>
                  <span className="text-xl">{CN_ICON[c]}</span><span className="text-[10px] font-bold opacity-80">{w}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {canClue && (
        <form onSubmit={e => { e.preventDefault(); if (!clean || st.words.includes(clean)) return; play(`c:${clean}:${num}`); setWord(''); }} className="flex gap-2 w-full max-w-md">
          <input value={word} onChange={e => setWord(e.target.value)} maxLength={20} placeholder="كلمة واحدة" className="flex-1 min-w-0 rounded-full bg-black/50 ring-1 ring-white/20 px-4 py-2 text-[16px]" />
          <select value={num} onChange={e => setNum(Number(e.target.value))} aria-label="عدد الكلمات" className="rounded-full bg-black/60 px-3">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map(x => <option key={x} value={x}>{x}</option>)}</select>
          <button className={bigBtn} style={{ paddingInline: 18 }} disabled={!clean || st.words.includes(clean)}>ابعت</button>
        </form>
      )}
      {canGuess && <button onClick={() => play('p')} className="kg-btn px-5 py-2 rounded-full bg-black/50 ring-1 ring-white/20 font-bold">إنهاء الدور</button>}
      {st.log.length > 0 && <p className="text-xs text-white/60 text-center">{st.log.slice(-4).join(' · ')}</p>}
    </Shell>
  );
}

// ---------- Ludo ----------
const range = (a: number, b: number) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a < b ? a + i : a - i));
const TRACK: [number, number][] = [
  ...range(1, 5).map(c => [6, c] as [number, number]), ...range(5, 0).map(r => [r, 6] as [number, number]), [0, 7],
  ...range(0, 5).map(r => [r, 8] as [number, number]), ...range(9, 14).map(c => [6, c] as [number, number]), [7, 14],
  ...range(14, 9).map(c => [8, c] as [number, number]), ...range(9, 14).map(r => [r, 8] as [number, number]), [14, 7],
  ...range(14, 9).map(r => [r, 6] as [number, number]), ...range(5, 0).map(c => [8, c] as [number, number]), [7, 0], [6, 0],
];
const LANES: [number, number][][] = [range(1, 5).map(c => [7, c]), range(1, 5).map(r => [r, 7]), range(13, 9).map(c => [7, c]), range(13, 9).map(r => [r, 7])];
const YARDS: [number, number][] = [[0, 0], [0, 9], [9, 9], [9, 0]];
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
const LUDO_COLORS = ['#dc2626', '#16a34a', '#eab308', '#2563eb'];
function ludoState(g: string, moves: string[], n: number) {
  const color = (p: number) => (n === 2 ? p * 2 : p);
  const pos = Array.from({ length: n }, () => [-1, -1, -1, -1]);
  let turn = 0, step = 0, winner = -1, last = 0;
  const can = (p: number, t: number, d: number) => (pos[p][t] === -1 ? d === 6 : pos[p][t] + d <= 56);
  const abs = (p: number, rel: number) => (rel + color(p) * 13) % 52;
  for (const mv of moves) {
    const [p, pl] = split(mv);
    if (winner >= 0 || p !== turn) continue;
    const d = die(g, step);
    const options = [0, 1, 2, 3].filter(t => can(p, t, d));
    const t = Number(pl);
    if (pl === '-' ? options.length > 0 : !options.includes(t)) continue;
    step++; last = d;
    if (pl !== '-') {
      pos[p][t] = pos[p][t] === -1 ? 0 : pos[p][t] + d;
      const rel = pos[p][t];
      if (rel <= 50 && !SAFE.includes(abs(p, rel))) {
        pos.forEach((list, q) => { if (q !== p) list.forEach((r, i) => { if (r >= 0 && r <= 50 && abs(q, r) === abs(p, rel)) pos[q][i] = -1; }); });
      }
      if (pos[p].every(r => r === 56)) winner = p;
    }
    if (d !== 6) turn = (turn + 1) % n;
  }
  const next = die(g, step);
  return { pos, turn, winner, last, next, step, color, options: [0, 1, 2, 3].filter(t => can(turn, t, next)) };
}
function Ludo({ game, me, names, play, onClose, busy }: GP) {
  const st = ludoState(game.g, game.moves, game.players.length);
  const myTurn = st.winner < 0 && st.turn === me;
  const [rolled, setRolled] = useState(-1);
  const shown = myTurn && rolled === st.step;
  const at = (r: number, c: number, w = 1): CSSProperties => ({ position: 'absolute', top: `${(r / 15) * 100}%`, left: `${(c / 15) * 100}%`, width: `${(w / 15) * 100}%`, height: `${(w / 15) * 100}%` });
  const cells = new Map<string, number>();
  const tokens = st.pos.flatMap((list, p) => list.map((rel, t) => {
    const col = st.color(p);
    let rc: [number, number];
    if (rel === -1) rc = [YARDS[col][0] + 1.5 + Math.floor(t / 2) * 2, YARDS[col][1] + 1.5 + (t % 2) * 2];
    else if (rel <= 50) rc = TRACK[(rel + col * 13) % 52];
    else if (rel <= 55) rc = LANES[col][rel - 51];
    else rc = [[7, 6], [6, 7], [7, 8], [8, 7]][col] as [number, number];
    const k = rc.join(), stack = cells.get(k) ?? 0; cells.set(k, stack + 1);
    return { p, t, rc, stack };
  }));
  return (
    <Shell title="ليدو" emoji="🎯" theme="wood" names={names} turn={st.winner < 0 ? st.turn : -1} status={st.winner >= 0 ? 'انتهت اللعبة' : whose(st.turn, me, names)} winText={st.winner >= 0 ? winnerText(st.winner, me, names) : undefined} onClose={onClose}
      notes={i => `${st.pos[i].filter(r => r === 56).length}/4`}>
      <div dir="ltr" className="relative w-full max-w-[min(94vw,56vh)] aspect-square rounded-2xl overflow-hidden" style={{ background: '#f3ead7', boxShadow: '0 0 0 8px #5b3413,0 24px 40px #000a' }}>
        {YARDS.map(([r, c], i) => <span key={i} style={{ ...at(r, c, 6), background: LUDO_COLORS[i], boxShadow: 'inset 0 0 0 14px #0002' }}><span className="absolute inset-[18%] rounded-2xl bg-[#f3ead7] shadow-inner" /></span>)}
        {TRACK.map(([r, c], i) => <span key={i} className="flex items-center justify-center text-[10px] text-stone-500" style={{ ...at(r, c), background: i % 13 === 0 ? LUDO_COLORS[i / 13] : '#fffaf0', border: '1px solid #a8977a' }}>{SAFE.includes(i) ? '★' : ''}</span>)}
        {LANES.map((lane, col) => lane.map(([r, c]) => <span key={`${col}-${r}-${c}`} style={{ ...at(r, c), background: LUDO_COLORS[col], border: '1px solid #fff8' }} />))}
        <span style={{ ...at(6, 6, 3), background: `conic-gradient(from -45deg,${LUDO_COLORS[1]} 0 25%,${LUDO_COLORS[2]} 0 50%,${LUDO_COLORS[3]} 0 75%,${LUDO_COLORS[0]} 0)` }} />
        {tokens.map(({ p, t, rc, stack }) => {
          const ok = shown && p === me && st.options.includes(t) && !busy;
          return (
            <button key={`${p}-${t}`} disabled={!ok} onClick={() => { tone(600); play(String(t)); }} className="rounded-full border-2 border-white"
              style={{ ...at(rc[0] + 0.08 - stack * 0.14, rc[1] + 0.08 + stack * 0.1, 0.84), background: `radial-gradient(circle at 35% 30%,#fff9,${LUDO_COLORS[st.color(p)]} 50%,#0008 120%)`, boxShadow: '0 4px 6px #0009', zIndex: ok ? 5 : 2, transition: 'top .35s,left .35s', ...(ok ? { animation: 'kgPulse 1s infinite' } : {}) }} aria-label={`قطعة ${t + 1}`} />
          );
        })}
      </div>
      <div className="flex items-center gap-5 pb-2">
        {shown ? <Die v={st.next} id={st.step} /> : st.last ? <Die v={st.last} id={'l' + st.step} /> : null}
        {myTurn && !shown && <button onClick={() => { tone(300); tone(450, 90, 0.1); setRolled(st.step); }} className={bigBtn}>ارمي 🎲</button>}
        {shown && st.options.length === 0 && <button disabled={busy} onClick={() => play('-')} className={bigBtn}>مفيش حركة، عدّي</button>}
        {shown && st.options.length > 0 && <span className="font-bold text-sm">اختار قطعة</span>}
      </div>
    </Shell>
  );
}

// ---------- Snakes and ladders ----------
const JUMPS: Record<number, number> = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92, 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };
function snakeState(g: string, moves: string[], n: number) {
  const pos: number[] = Array(n).fill(0);
  let turn = 0, step = 0, winner = -1, last = 0;
  for (const mv of moves) {
    const [p] = split(mv);
    if (winner >= 0 || p !== turn) continue;
    const d = die(g, step); step++; last = d;
    if (pos[p] + d <= 100) pos[p] += d;
    pos[p] = JUMPS[pos[p]] ?? pos[p];
    if (pos[p] === 100) winner = p;
    else if (d !== 6) turn = (turn + 1) % n;
  }
  return { pos, turn, winner, last, step };
}
// centre of square 1..100 in a 100x100 drawing
const xy = (sq: number): [number, number] => { const i = sq - 1, row = Math.floor(i / 10), col = row % 2 ? 9 - (i % 10) : i % 10; return [col * 10 + 5, 95 - row * 10]; };
function Snakes({ game, me, names, play, onClose, busy }: GP) {
  const st = snakeState(game.g, game.moves, game.players.length);
  const myTurn = st.winner < 0 && st.turn === me;
  return (
    <Shell title="السلم والتعبان" emoji="🐍" theme="felt" names={names} turn={st.winner < 0 ? st.turn : -1} status={st.winner >= 0 ? 'انتهت اللعبة' : whose(st.turn, me, names)} winText={st.winner >= 0 ? winnerText(st.winner, me, names) : undefined} onClose={onClose}
      notes={i => String(st.pos[i])}>
      <div dir="ltr" className="relative w-full max-w-[min(94vw,56vh)] aspect-square rounded-xl overflow-hidden" style={{ boxShadow: '0 0 0 8px #5b3413,0 24px 40px #000a' }}>
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          {range(1, 100).map(s => { const [x, y] = xy(s); return <g key={s}><rect x={x - 5} y={y - 5} width="10" height="10" fill={['#fde68a', '#bbf7d0', '#bae6fd', '#fbcfe8'][(s + Math.floor((s - 1) / 10)) % 4]} /><text x={x - 4} y={y - 1.8} fontSize="2.6" fill="#57534e" fontWeight="bold">{s}</text></g>; })}
          {Object.entries(JUMPS).map(([a, b]) => {
            const [x1, y1] = xy(Number(a)), [x2, y2] = xy(b);
            if (b > Number(a)) {
              const len = Math.hypot(x2 - x1, y2 - y1), ox = (-(y2 - y1) / len) * 1.6, oy = ((x2 - x1) / len) * 1.6;
              return <g key={a} stroke="#7c4a21" strokeWidth=".9" strokeLinecap="round"><line x1={x1 + ox} y1={y1 + oy} x2={x2 + ox} y2={y2 + oy} /><line x1={x1 - ox} y1={y1 - oy} x2={x2 - ox} y2={y2 - oy} />{range(1, Math.floor(len / 4)).map(i => { const k = (i * 4) / (len + 2), x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k; return <line key={i} x1={x + ox} y1={y + oy} x2={x - ox} y2={y - oy} />; })}</g>;
            }
            const color = ['#16a34a', '#dc2626', '#7c3aed', '#ea580c'][Number(a) % 4];
            const path = `M${x1} ${y1} C ${x1 + 14} ${y1 + (y2 - y1) * 0.3}, ${x2 - 14} ${y1 + (y2 - y1) * 0.7}, ${x2} ${y2}`;
            return <g key={a} fill="none" strokeLinecap="round"><path d={path} stroke={color} strokeWidth="2.6" opacity=".9" /><path d={path} stroke="#fde047" strokeWidth=".7" strokeDasharray="1 2" /><circle cx={x1} cy={y1} r="2.2" fill={color} /><circle cx={x1 - 0.7} cy={y1 - 0.5} r=".5" fill="#fff" /><circle cx={x1 + 0.7} cy={y1 - 0.5} r=".5" fill="#fff" /></g>;
          })}
        </svg>
        {st.pos.map((s, p) => { if (!s) return null; const [x, y] = xy(s); return <span key={p} className="absolute w-[6%] h-[6%] rounded-full border-2 border-white" style={{ left: `${x - 3 + (p % 3) * 1.6 - 1.6}%`, top: `${y - 3 + Math.floor(p / 3) * 2}%`, transition: 'left .7s,top .7s', ...disc(p) }} />; })}
      </div>
      <div className="flex items-center gap-5 pb-2">
        {st.last > 0 && <Die v={st.last} id={st.step} />}
        {myTurn && <button disabled={busy} onClick={() => { tone(300); tone(450, 90, 0.1); play('r'); }} className={bigBtn}>ارمي 🎲</button>}
      </div>
    </Shell>
  );
}

// ---------- Memory ----------
function memState(g: string, moves: string[], n: number) {
  const faces = ['🦁', '🐬', '🦋', '🌵', '🍉', '🚀', '🎸', '👑', '⚽', '🌙', '🔥', '💎'];
  const deck = shuffle(g, [...faces, ...faces]);
  const done: boolean[] = Array(24).fill(false), score: number[] = Array(n).fill(0);
  let turn = 0, open: number[] = [], miss: number[] = [];
  for (const mv of moves) {
    const [p, pl] = split(mv), i = Number(pl);
    if (p !== turn || !(i >= 0 && i < 24) || done[i] || open.includes(i)) continue;
    miss = []; open.push(i);
    if (open.length === 2) {
      const [a, b] = open;
      if (deck[a] === deck[b]) { done[a] = done[b] = true; score[p]++; }
      else { miss = open; turn = (turn + 1) % n; }
      open = [];
    }
  }
  return { deck, done, score, turn, open, miss, over: done.every(Boolean) };
}
function Memory({ game, me, names, play, onClose, busy }: GP) {
  const st = memState(game.g, game.moves, game.players.length);
  const best = Math.max(...st.score), leaders = st.score.filter(s => s === best).length;
  const win = !st.over ? undefined : leaders > 1 ? 'تعادل 🤝' : winnerText(st.score.indexOf(best), me, names);
  return (
    <Shell title="لعبة الذاكرة" emoji="🧠" theme="night" names={names} turn={st.over ? -1 : st.turn} status={st.over ? 'خلصت' : whose(st.turn, me, names)} winText={win} onClose={onClose} notes={i => String(st.score[i])}>
      <div dir="ltr" className="grid grid-cols-4 gap-2 w-full max-w-[min(92vw,44vh)]" style={{ perspective: 900 }}>
        {st.deck.map((f, i) => {
          const up = st.done[i] || st.open.includes(i) || st.miss.includes(i);
          return (
            <button key={i} disabled={st.over || st.turn !== me || busy || st.done[i] || st.open.includes(i)} onClick={() => { tone(520); play(String(i)); }} className="kg-btn aspect-[3/4]" style={{ animation: `kgDeal .4s ${i * 0.03}s ease both` }}>
              <span className="kg-flip block w-full h-full" style={{ transform: up ? 'rotateY(180deg)' : 'none' }}>
                <span className="kg-face rounded-xl text-2xl" style={{ background: 'repeating-linear-gradient(45deg,#6d28d9 0 6px,#4c1d95 6px 12px)', boxShadow: 'inset 0 0 0 3px #fde68a,0 5px 8px #0008' }}>✨</span>
                <span className="kg-face rounded-xl text-3xl bg-white" style={{ transform: 'rotateY(180deg)', boxShadow: st.done[i] ? 'inset 0 0 0 4px #22c55e,0 0 14px #22c55e' : '0 5px 8px #0008' }}>{f}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Shell>
  );
}

// ---------- Dice luck ----------
function DiceLuck({ game, me, names, play, onClose, busy }: GP) {
  const n = game.players.length, total: number[] = Array(n).fill(0);
  let step = 0, last: number[] = [];
  for (const mv of game.moves) {
    const [p] = split(mv);
    if (step >= n * 5 || p !== step % n) continue;
    last = [die(game.g, step * 2), die(game.g, step * 2 + 1)];
    total[p] += last[0] + last[1]; step++;
  }
  const over = step >= n * 5, turn = step % n, best = Math.max(...total);
  const win = !over ? undefined : total.filter(t => t === best).length > 1 ? 'تعادل 🤝' : winnerText(total.indexOf(best), me, names);
  return (
    <Shell title="حظ النرد" emoji="🍀" theme="felt" names={names} turn={over ? -1 : turn} status={over ? 'خلصت' : `${whose(turn, me, names)} · جولة ${Math.floor(step / n) + 1}/5`} winText={win} onClose={onClose} notes={i => String(total[i])}>
      <div dir="ltr" className="flex gap-6 min-h-[110px] items-center">{last.map((v, i) => <Die key={`${step}-${i}`} id={`${step}-${i}`} v={v} size={96} />)}</div>
      {!over && turn === me && <button disabled={busy} onClick={() => { tone(300); tone(450, 90, 0.1); play('r'); }} className={bigBtn}>ارمي 🎲</button>}
    </Shell>
  );
}

// ---------- XO ----------
function XO({ game, me, names, play, onClose, busy }: GP) {
  const board: number[] = Array(9).fill(-1);
  let turn = 0, winner = -1, line: number[] = [];
  for (const mv of game.moves) {
    const [p, pl] = split(mv), i = Number(pl);
    if (winner >= 0 || p !== turn || board[i] !== -1) continue;
    board[i] = p; turn = 1 - turn;
    const hit = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]].find(l => l.every(x => board[x] === p));
    if (hit) { winner = p; line = hit; }
  }
  const full = board.every(v => v >= 0), over = winner >= 0 || full;
  return (
    <Shell title="إكس أو" emoji="❌" theme="night" names={names} turn={over ? -1 : turn} status={over ? (winner < 0 ? 'تعادل 🤝' : winnerText(winner, me, names)) : whose(turn, me, names)} winText={winner >= 0 ? winnerText(winner, me, names) : undefined} onClose={onClose}>
      <div dir="ltr" className="grid grid-cols-3 gap-3 w-full max-w-xs p-3 rounded-3xl bg-black/40 ring-1 ring-white/15 shadow-2xl">
        {board.map((v, i) => (
          <button key={i} disabled={over || turn !== me || v !== -1 || busy} onClick={() => { tone(v ? 440 : 520); play(String(i)); }} className="kg-btn aspect-square rounded-2xl text-6xl font-black" style={{ background: line.includes(i) ? '#10b98166' : '#ffffff12' }}>
            {v >= 0 && <span className="inline-block" style={{ animation: 'kgPop .35s ease both', color: v ? '#67e8f9' : '#f0abfc', textShadow: `0 0 18px ${v ? '#06b6d4' : '#d946ef'}` }}>{v ? '◯' : '✕'}</span>}
          </button>
        ))}
      </div>
    </Shell>
  );
}

// ---------- Connect Four ----------
function Connect4({ game, me, names, play, onClose, busy }: GP) {
  const cols: number[][] = Array.from({ length: 7 }, () => []);
  let turn = 0, winner = -1, line: string[] = [];
  for (const mv of game.moves) {
    const [p, pl] = split(mv), c = Number(pl), col = cols[c];
    if (winner >= 0 || p !== turn || !col || col.length >= 6) continue;
    const r = col.length; col.push(p); turn = 1 - turn;
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const run = [`${c},${r}`];
      for (const d of [1, -1]) for (let k = 1; cols[c + dc * k * d]?.[r + dr * k * d] === p; k++) run.push(`${c + dc * k * d},${r + dr * k * d}`);
      if (run.length >= 4) { winner = p; line = run; }
    }
  }
  const over = winner >= 0 || cols.every(c => c.length === 6);
  return (
    <Shell title="Connect Four" emoji="🔴" theme="night" names={names} turn={over ? -1 : turn} status={over ? (winner < 0 ? 'تعادل 🤝' : winnerText(winner, me, names)) : whose(turn, me, names)} winText={winner >= 0 ? winnerText(winner, me, names) : undefined} onClose={onClose}>
      <div dir="ltr" className="grid grid-cols-7 gap-1.5 p-3 rounded-3xl w-full max-w-md" style={{ background: 'linear-gradient(160deg,#3b82f6,#1e3a8a)', boxShadow: '0 10px 0 #172554,0 24px 36px #000a' }}>
        {cols.map((col, c) => (
          <button key={c} disabled={over || turn !== me || col.length >= 6 || busy} onClick={() => { tone(300); tone(200, 120, 0.25); play(String(c)); }} className="flex flex-col-reverse gap-1.5">
            {[0, 1, 2, 3, 4, 5].map(r => (
              <span key={r} className="relative aspect-square w-full rounded-full" style={{ background: '#0b1437', boxShadow: 'inset 0 4px 8px #000c' }}>
                {col[r] !== undefined && <span className={`absolute inset-0 rounded-full ${line.includes(`${c},${r}`) ? 'ring-4 ring-white animate-pulse' : ''}`} style={{ animation: 'kgDrop .5s ease-in both', ...disc(col[r]) }} />}
              </span>
            ))}
          </button>
        ))}
      </div>
    </Shell>
  );
}

// ---------- Backgammon ----------
type BgPos = number[][];
const bgStart = (): BgPos => [0, 1].map(() => [0, 0, 11, 11, 11, 11, 11, 16, 16, 16, 18, 18, 18, 18, 18]);
const bgDice = (g: string, n: number): number[] => { const h = hash(`${g}:${n}`), a = (h % 6) + 1, b = ((h >>> 8) % 6) + 1; return a === b ? [a, a, a, a] : [a, b]; };
function bgTarget(pos: BgPos, p: number, from: number, d: number): number | null {
  const mine = pos[p], opp = pos[1 - p];
  if (!mine.includes(from) || from === 24 || (mine.includes(-1) && from !== -1)) return null;
  const to = from + d;
  if (to <= 23) return opp.filter(x => x === 23 - to).length < 2 ? to : null;
  if (mine.some(x => x < 18)) return null;
  return to === 24 || from === Math.min(...mine) ? 24 : null;
}
function bgApply(pos: BgPos, p: number, from: number, to: number): BgPos {
  const next = [pos[0].slice(), pos[1].slice()];
  next[p][next[p].indexOf(from)] = to;
  if (to < 24) { const i = next[1 - p].indexOf(23 - to); if (i >= 0) next[1 - p][i] = -1; }
  return next;
}
function bgLegal(pos: BgPos, p: number, dice: number[]): { from: number; to: number; d: number; depth: number }[] {
  const all: { from: number; to: number; d: number; depth: number }[] = [];
  for (const d of new Set(dice)) for (const from of new Set(pos[p])) {
    const to = bgTarget(pos, p, from, d);
    if (to === null) continue;
    const rest = dice.slice(); rest.splice(rest.indexOf(d), 1);
    all.push({ from, to, d, depth: 1 + (bgLegal(bgApply(pos, p, from, to), p, rest)[0]?.depth ?? 0) });
  }
  const best = Math.max(0, ...all.map(m => m.depth));
  let out = all.filter(m => m.depth === best);
  if (best === 1 && dice.length === 2) { const big = Math.max(...out.map(m => m.d)); out = out.filter(m => m.d === big); }
  return out;
}
function Backgammon({ game, me, names, play, onClose, busy }: GP) {
  let base = bgStart(), n = 0;
  for (const mv of game.moves) {
    const [p, pl] = split(mv);
    if (p !== n % 2) continue;
    if (pl !== '-') for (const s of pl.split(',')) { const [f, t] = s.split('>').map(Number); base = bgApply(base, p, f, t); }
    n++;
  }
  const turn = n % 2;
  const [draft, setDraft] = useState<{ n: number; steps: { from: number; to: number; d: number }[] }>({ n, steps: [] });
  const [sel, setSel] = useState<number | null>(null);
  const steps = draft.n === n ? draft.steps : [];
  let pos = base; const dice = bgDice(game.g, n), rolled = dice.slice();
  for (const s of steps) { pos = bgApply(pos, turn, s.from, s.to); dice.splice(dice.indexOf(s.d), 1); }
  const winner = [0, 1].find(p => pos[p].every(x => x === 24));
  const sentWinner = [0, 1].find(p => base[p].every(x => x === 24));
  const myTurn = sentWinner === undefined && turn === me && !busy;
  const legal = myTurn ? bgLegal(pos, me, dice) : [];
  const targets = legal.filter(m => m.from === sel);
  const tap = (x: number) => {
    const hit = targets.find(m => m.to === x);
    if (hit) { tone(380); setDraft({ n, steps: [...steps, hit] }); setSel(null); }
    else setSel(legal.some(m => m.from === x) ? x : null);
  };
  const count = (p: number, x: number) => pos[p].filter(v => v === x).length;
  const checker = (p: number): CSSProperties => (p === 0
    ? { background: 'radial-gradient(circle at 35% 30%,#fff,#e7d9bd 55%,#a8946c)', boxShadow: '0 3px 4px #0009,inset 0 0 0 3px #c9b791' }
    : { background: 'radial-gradient(circle at 35% 30%,#777,#222 55%,#000)', boxShadow: '0 3px 4px #0009,inset 0 0 0 3px #444' });
  const point = (x: number, top: boolean) => {
    const a = count(me, x), b = count(1 - me, 23 - x), c = a || b, hot = targets.some(m => m.to === x);
    return (
      <button key={x} onClick={() => tap(x)} className={`relative flex items-center h-[22vh] max-h-44 ${top ? 'flex-col' : 'flex-col-reverse'}`}>
        <span className="absolute inset-x-0 h-[88%]" style={{ [top ? 'top' : 'bottom']: 0, clipPath: top ? 'polygon(0 0,100% 0,50% 100%)' : 'polygon(50% 0,100% 100%,0 100%)', background: hot ? '#10b981' : sel === x ? '#fde68a' : x % 2 ? '#7f1d1d' : '#e9d5a1' }} />
        {Array.from({ length: Math.min(c, 5) }, (_, i) => <span key={i} className="relative w-[92%] aspect-square rounded-full -mb-0.5" style={checker(a ? me : 1 - me)} />)}
        {c > 5 && <span className="relative text-[11px] font-black bg-black/60 rounded px-1">{c}</span>}
      </button>
    );
  };
  const done = myTurn && legal.length === 0;
  return (
    <Shell title="طاولة" emoji="🎲" theme="wood" names={names} turn={sentWinner === undefined ? turn : -1} status={winner !== undefined ? winnerText(winner, me, names) : whose(turn, me, names)} winText={sentWinner !== undefined ? winnerText(sentWinner, me, names) : undefined} onClose={onClose}>
      <div dir="ltr" className="w-full max-w-lg rounded-2xl p-2 space-y-2" style={{ background: 'repeating-linear-gradient(92deg,#b7793e 0 14px,#a96c33 14px 30px)', boxShadow: '0 0 0 8px #4a2a10,0 24px 40px #000a' }}>
        <div className="grid grid-cols-12 gap-0.5">{Array.from({ length: 12 }, (_, i) => point(12 + i, true))}</div>
        <div className="flex justify-center items-center gap-4 py-1" dir="ltr">{rolled.map((d, i) => <Die key={`${n}-${i}`} id={`${n}-${i}`} v={d} size={40} />)}</div>
        <div className="grid grid-cols-12 gap-0.5">{Array.from({ length: 12 }, (_, i) => point(11 - i, false))}</div>
      </div>
      <div className="flex flex-wrap justify-center gap-2 text-sm font-bold">
        <button onClick={() => tap(-1)} className={`kg-btn px-4 py-2 rounded-full ${sel === -1 ? 'bg-amber-500' : 'bg-black/50'}`}>البار ({count(me, -1)})</button>
        <button onClick={() => tap(24)} className={`kg-btn px-4 py-2 rounded-full ${targets.some(m => m.to === 24) ? 'bg-emerald-500' : 'bg-black/50'}`}>خروج ({count(me, 24)})</button>
        {steps.length > 0 && !busy && <button onClick={() => { setDraft({ n, steps: [] }); setSel(null); }} className="kg-btn px-4 py-2 rounded-full bg-black/50">تراجع</button>}
        {(done || (myTurn && winner === me)) && <button onClick={() => play(steps.map(s => `${s.from}>${s.to}`).join(',') || '-')} className={bigBtn}>{steps.length ? 'تأكيد' : 'مفيش نقلة، عدّي'}</button>}
      </div>
    </Shell>
  );
}

// ---------- Playing cards ----------
const UNO_BG: Record<string, string> = { r: '#dc2626', y: '#eab308', g: '#16a34a', b: '#2563eb', w: '#18181b' };
const UNO_LABEL: Record<string, string> = { S: '⊘', R: '⇄', D: '+2', W: '★', F: '+4' };
function Card({ c, uno, back, onClick, i = 0, glow }: { c?: string; uno?: boolean; back?: boolean; onClick?: () => void; i?: number; glow?: boolean }) {
  const red = !!c && /[♥♦]/.test(c), suit = c?.slice(-1), rank = c?.slice(0, -1);
  const label = uno && c ? UNO_LABEL[c[1]] ?? c[1] : '';
  return (
    <button disabled={!onClick} onClick={onClick} className="kg-btn relative shrink-0 w-14 h-[5.25rem] rounded-xl font-black overflow-hidden enabled:-translate-y-1"
      style={{ animation: `kgDeal .35s ${i * 0.04}s ease both`, boxShadow: glow ? '0 0 0 2px #fde68a,0 8px 14px #000a' : '0 6px 10px #000a', background: back ? 'repeating-linear-gradient(45deg,#991b1b 0 5px,#7f1d1d 5px 10px)' : uno && c ? UNO_BG[c[0]] : 'linear-gradient(160deg,#fff,#e7e5e4)', border: back ? '3px solid #fafaf9' : uno ? '3px solid #fff' : '1px solid #a8a29e' }}>
      {back ? <span className="text-xl">✦</span> : uno ? (
        <><span className="absolute inset-x-1 inset-y-3 rounded-[50%] bg-white/90 -rotate-12" /><span className="relative text-2xl" style={{ color: UNO_BG[c![0]] }}>{label}</span></>
      ) : (
        <span className={`absolute inset-0 ${red ? 'text-red-600' : 'text-stone-900'}`} dir="ltr">
          <span className="absolute top-0.5 left-1 text-sm leading-none">{rank}<br />{suit}</span>
          <span className="absolute inset-0 flex items-center justify-center text-3xl">{rank === 'K' ? '🤴' : rank === 'Q' ? '👸' : rank === 'J' ? '💂' : suit}</span>
          <span className="absolute bottom-0.5 right-1 text-sm leading-none rotate-180">{rank}<br />{suit}</span>
        </span>
      )}
    </button>
  );
}
const Hand = ({ children }: { children: ReactNode }) => <div dir="ltr" className="flex gap-1 max-w-full overflow-x-auto px-2 pt-3 pb-3" style={{ scrollbarWidth: 'none' }}>{children}</div>;

function unoState(g: string, moves: string[], n: number) {
  const cards = [...'rygb'].flatMap(c => ['0', ...[...'123456789SRD'].flatMap(v => [v, v])].map(v => c + v)).concat(Array(4).fill('wW'), Array(4).fill('wF'));
  let pile = shuffle(g, cards), turn = 0, dir = 1, winner = -1;
  const hands = Array.from({ length: n }, () => pile.splice(0, 7));
  const used = pile.splice(pile.findIndex(c => /^[rygb][0-9]/.test(c)), 1);
  let color = used[0][0];
  const next = (k = 1) => (((turn + dir * k) % n) + n) % n;
  const draw = (p: number, k: number) => { for (let i = 0; i < k; i++) { if (!pile.length) pile = used.splice(0, used.length - 1); const c = pile.shift(); if (c) hands[p].push(c); } };
  for (const mv of moves) {
    const [p, pl] = split(mv);
    if (winner >= 0 || p !== turn) continue;
    if (pl === 'd') { draw(turn, 1); turn = next(); continue; }
    const [idx, pick] = pl.split(':');
    const c = hands[turn][Number(idx)];
    if (!c || !(c[0] === 'w' || c[0] === color || c[1] === used[used.length - 1][1])) continue;
    hands[turn].splice(Number(idx), 1); used.push(c); color = c[0] === 'w' ? pick || 'r' : c[0];
    if (!hands[turn].length) { winner = turn; break; }
    if (c[1] === 'R') dir = -dir;
    if (c[1] === 'D') draw(next(), 2);
    if (c[1] === 'F') draw(next(), 4);
    const skips = 'SDF'.includes(c[1]) || (c[1] === 'R' && n === 2);
    turn = next(skips ? 2 : 1);
  }
  return { hands, turn, winner, top: used[used.length - 1], color };
}
function Uno({ game, me, names, play, onClose, busy }: GP) {
  const st = unoState(game.g, game.moves, game.players.length);
  const [wild, setWild] = useState<number | null>(null);
  const myTurn = st.winner < 0 && st.turn === me && !busy;
  const fits = (c: string) => c[0] === 'w' || c[0] === st.color || c[1] === st.top[1];
  return (
    <Shell title="أونو" emoji="🟥" theme="felt" names={names} turn={st.winner < 0 ? st.turn : -1} status={st.winner >= 0 ? 'انتهت' : whose(st.turn, me, names)} winText={st.winner >= 0 ? winnerText(st.winner, me, names) : undefined} onClose={onClose} notes={i => `🂠${st.hands[i].length}`}>
      <div className="flex items-center gap-6" dir="ltr">
        <Card back onClick={myTurn ? () => { tone(260); play('d'); } : undefined} />
        <Card key={st.top + game.moves.length} c={st.top} uno />
        <span className="w-9 h-9 rounded-full ring-4 ring-white/70" style={{ background: UNO_BG[st.color], boxShadow: `0 0 24px ${UNO_BG[st.color]}` }} />
      </div>
      {myTurn && <p className="text-xs text-white/70">دوس على الورقة المقلوبة عشان تسحب</p>}
      {wild !== null && <div className="flex gap-3">{[...'rygb'].map(c => <button key={c} onClick={() => { play(`${wild}:${c}`); setWild(null); }} className="kg-btn w-12 h-12 rounded-full ring-2 ring-white" style={{ background: UNO_BG[c] }} aria-label={c} />)}</div>}
      <Hand>{st.hands[me].map((c, i) => <Card key={`${c}-${i}`} c={c} uno i={i} glow={myTurn && fits(c)} onClick={myTurn && fits(c) ? () => { tone(420); if (c[0] === 'w') setWild(i); else play(String(i)); } : undefined} />)}</Hand>
    </Shell>
  );
}

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const DECK = [...'♠♥♦♣'].flatMap(u => RANKS.map(v => v + u));
function basraState(g: string, moves: string[]) {
  const pile = shuffle(g, DECK);
  let table = pile.splice(0, 4), turn = 0, last = 0;
  const hands = [pile.splice(0, 4), pile.splice(0, 4)], won: string[][] = [[], []], basra = [0, 0];
  const val = (c: string) => RANKS.indexOf(c.slice(0, -1)) + 1;
  for (const mv of moves) {
    const [p, pl] = split(mv), c = hands[turn][Number(pl)];
    if (p !== turn || !c) continue;
    hands[turn].splice(Number(pl), 1);
    const v = val(c), sweep = v === 11 || c === '7♦';
    let take = sweep ? table.slice() : table.filter(x => val(x) === v);
    if (!sweep && v <= 10) {
      let rest = table.filter(x => !take.includes(x) && val(x) <= 10);
      for (;;) {
        let best: string[] = [];
        for (let m = 1; m < 1 << rest.length; m++) { const set = rest.filter((_, i) => m & (1 << i)); if (set.length > best.length && set.reduce((a, x) => a + val(x), 0) === v) best = set; }
        if (!best.length) break;
        take = take.concat(best); rest = rest.filter(x => !best.includes(x));
      }
    }
    if (take.length) {
      if (!sweep && take.length === table.length) basra[turn]++;
      won[turn].push(c, ...take); table = table.filter(x => !take.includes(x)); last = turn;
    } else table.push(c);
    turn = 1 - turn;
    if (!hands[0].length && !hands[1].length && pile.length) { hands[0] = pile.splice(0, 4); hands[1] = pile.splice(0, 4); }
  }
  const over = !pile.length && !hands[0].length && !hands[1].length;
  if (over) won[last].push(...table.splice(0));
  const score = [0, 1].map(p => basra[p] * 10 + (won[p].length > 26 ? 30 : 0) + won[p].reduce((a, c) => a + (c[0] === 'J' || c[0] === 'A' ? 1 : c === '2♣' ? 2 : c === '10♦' ? 3 : 0), 0));
  return { hands, turn, table, over, score };
}
function Basra({ game, me, names, play, onClose, busy }: GP) {
  const st = basraState(game.g, game.moves);
  const myTurn = !st.over && st.turn === me && !busy;
  const win = !st.over ? undefined : st.score[0] === st.score[1] ? 'تعادل 🤝' : winnerText(st.score[0] > st.score[1] ? 0 : 1, me, names);
  return (
    <Shell title="بصرة" emoji="🂡" theme="felt" names={names} turn={st.over ? -1 : st.turn} status={st.over ? 'انتهت' : whose(st.turn, me, names)} winText={win} onClose={onClose} notes={i => `${st.score[i]} نقطة`}>
      <Hand>{st.hands[1 - me].map((_, i) => <Card key={i} back i={i} />)}</Hand>
      <div dir="ltr" className="flex flex-wrap justify-center content-center gap-2 min-h-[12rem] w-full max-w-md rounded-[40%] p-4" style={{ boxShadow: 'inset 0 0 0 3px #fde68a44,inset 0 0 40px #0006' }}>
        {st.table.map((c, i) => <Card key={c} c={c} i={i} />)}
      </div>
      <Hand>{st.hands[me].map((c, i) => <Card key={c} c={c} i={i} glow={myTurn} onClick={myTurn ? () => { tone(420); play(String(i)); } : undefined} />)}</Hand>
    </Shell>
  );
}

// الشايب (Old Maid): three kings are removed; whoever is left with the last one loses.
function oldState(g: string, moves: string[], n: number) {
  const deck = shuffle(g, DECK.filter(c => !['K♠', 'K♥', 'K♦'].includes(c)));
  const hands: string[][] = Array.from({ length: n }, () => []);
  deck.forEach((c, i) => hands[i % n].push(c));
  const rank = (c: string) => c.slice(0, -1);
  const drop = (h: string[]) => { for (let i = 0; i < h.length; i++) { const j = h.findIndex((c, k) => k > i && rank(c) === rank(h[i])); if (j > 0) { h.splice(j, 1); h.splice(i, 1); i--; } } };
  hands.forEach(drop);
  const from = (p: number) => { for (let k = 1; k < n; k++) if (hands[(p + k) % n].length) return (p + k) % n; return p; };
  const active = () => hands.filter(h => h.length).length;
  let turn = hands.findIndex(h => h.length), step = 0;
  for (const mv of moves) {
    const [p, pl] = split(mv), i = Number(pl);
    if (active() < 2 || p !== turn) continue;
    const src = from(p);
    if (!(i >= 0 && i < hands[src].length)) continue;
    const [c] = hands[src].splice(i, 1);
    hands[p].push(c); drop(hands[p]);
    hands[p] = shuffle(g + step, hands[p]); step++;
    if (active() > 1) { do turn = (turn + 1) % n; while (!hands[turn].length); }
  }
  const over = active() < 2;
  return { hands, turn, from: from(turn), over, loser: over ? hands.findIndex(h => h.length) : -1 };
}
function OldMaid({ game, me, names, play, onClose, busy }: GP) {
  const st = oldState(game.g, game.moves, game.players.length);
  const myTurn = !st.over && st.turn === me && !busy;
  const end = !st.over ? undefined : st.loser === me ? 'إنت الشايب! 😂' : `${names[st.loser]} هو الشايب 😂`;
  return (
    <Shell title="الشايب" emoji="🤴" theme="felt" names={names} turn={st.over ? -1 : st.turn} status={st.over ? 'انتهت' : `${whose(st.turn, me, names)} · يسحب من ${st.from === me ? 'ورقك' : names[st.from]}`} winText={end} onClose={onClose} notes={i => `🂠${st.hands[i].length}`}>
      {!st.over && st.from !== me && <Hand>{st.hands[st.from].map((_, i) => <Card key={i} back i={i} glow={myTurn} onClick={myTurn ? () => { tone(420); play(String(i)); } : undefined} />)}</Hand>}
      <p className="text-xs text-white/60">ورقك</p>
      <Hand>{st.hands[me].map((c, i) => <Card key={c} c={c} i={i} />)}</Hand>
    </Shell>
  );
}

const VIEWS: Record<string, (p: GP) => ReactNode> = { cn: Codenames, ludo: Ludo, snakes: Snakes, memory: Memory, dice: DiceLuck, xo: XO, c4: Connect4, bg: Backgammon, uno: Uno, basra: Basra, old: OldMaid };

export function KixGame({ game, meId, nameOf, onMove, onClose }: { game: KixGameData; meId: string; nameOf: (id: string) => string; onMove: (m: string) => void; onClose: () => void }) {
  const [sentAt, setSentAt] = useState(-1);
  const View = VIEWS[game.kind ?? ''];
  const me = game.players.indexOf(meId);
  const busy = sentAt === game.moves.length;
  // if a move never arrives (no network), let the player try again
  useEffect(() => { if (sentAt < 0) return; const t = window.setTimeout(() => setSentAt(-1), 6000); return () => window.clearTimeout(t); }, [sentAt]);
  if (!View || me < 0) return null;
  return <View game={game} me={me} names={game.players.map(nameOf)} busy={busy} onClose={onClose} play={(m: string) => { if (busy) return; setSentAt(game.moves.length); onMove(m); }} />;
}

export function KixInvite({ game, meId, nameOf, onAccept, onDecline, onStart, onOpen }: { game: KixGameData; meId: string; nameOf: (id: string) => string; onAccept: () => void; onDecline?: () => void; onStart: () => void; onOpen: () => void }) {
  const def = gameDef(game.kind);
  if (!def) return null;
  const inside = game.players.includes(meId);
  return (
    <div dir="rtl" className={`w-64 rounded-2xl p-3 bg-gradient-to-br ${def.g} text-white shadow-xl ring-1 ring-white/20`}>
      <div className="flex items-center gap-2">
        <span className="w-12 h-12 rounded-xl bg-black/30 flex items-center justify-center text-3xl">{def.e}</span>
        <div className="min-w-0"><p className="font-black">{def.n}</p><p className="text-[11px] text-white/80">{game.players.length}/{game.seats} لاعبين</p></div>
      </div>
      <p className="text-xs text-white/85 mt-2 truncate">{game.players.map(nameOf).join('، ')}</p>
      <div className="mt-2 flex gap-2">
        {game.accepted === true ? (
          inside ? <button onClick={onOpen} className="flex-1 py-2 rounded-full bg-white text-black text-sm font-black">ادخل اللعبة</button> : <span className="text-xs">اللعبة شغالة</span>
        ) : game.accepted === false ? <span className="text-xs">الدعوة اترفضت</span> : (
          <>
            {!inside && <button onClick={onAccept} className="flex-1 py-2 rounded-full bg-white text-black text-sm font-black">انضم</button>}
            {!inside && onDecline && <button onClick={onDecline} className="flex-1 py-2 rounded-full bg-black/30 text-sm font-bold">رفض</button>}
            {meId === game.inviter && game.seats > def.min && game.players.length >= def.min && <button onClick={onStart} className="flex-1 py-2 rounded-full bg-white text-black text-sm font-black">ابدأ دلوقتي</button>}
            {inside && <span className="text-xs self-center">مستنيين اللاعبين...</span>}
          </>
        )}
      </div>
    </div>
  );
}
