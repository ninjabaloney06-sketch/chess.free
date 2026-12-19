// Run with: node test.js — verifies move generation against known perft counts.
const E = require('./engine.js');
const cases = [
  [E.START_FEN, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
let ok = true;
for (const [fen, counts] of cases) {
  const s = E.fromFEN(fen);
  counts.forEach((want, i) => {
    const got = E.perft(s, i + 1);
    if (got !== want) { ok = false; console.log(`FAIL ${fen} d${i + 1}: got ${got}, want ${want}`); }
  });
}
// Game-end detection
const check = (fen, result) => {
  const st = E.status(E.fromFEN(fen));
  if (st.result !== result) { ok = false; console.log(`FAIL status ${fen}: ${st.result} != ${result}`); }
};
check('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 'checkmate');
check('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'stalemate');
check('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1', 'material');
check('8/8/4k3/8/8/8/4K3/7R w - - 100 80', 'fifty');
let g = E.newGame();
const play = (from, to) => { g = E.makeMove(g, E.legalMoves(g).find((m) => E.squareName(m.from) === from && E.squareName(m.to) === to)); };
for (let i = 0; i < 2; i++) { play('g1', 'f3'); play('g8', 'f6'); play('f3', 'g1'); play('f6', 'g8'); }
if (E.status(g).result !== 'repetition') { ok = false; console.log('FAIL repetition'); }
// SAN
g = E.newGame(); play('e2', 'e4');
const m = E.legalMoves(g).find((x) => E.squareName(x.to) === 'f6');
if (E.san(g, m) !== 'Nf6') { ok = false; console.log('FAIL san'); }
// AI returns a legal move and finds mate in one
const mate = E.fromFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
const bm = E.bestMove(mate, 2);
if (E.status(E.makeMove(mate, bm)).result !== 'checkmate') { ok = false; console.log('FAIL ai mate-in-1'); }
// Search engine (ai.js): its own move generator must agree with perft, and it must find mates.
const AI = require('./ai.js');
for (const [fen, counts] of cases) {
  counts.forEach((want, i) => {
    const got = AI.perft(fen, i + 1);
    if (got !== want) { ok = false; console.log(`FAIL ai perft ${fen} d${i + 1}: got ${got}, want ${want}`); }
  });
}
const aiMate = AI.think({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', timeMs: 500 });
if (aiMate.move !== 'a1a8') { ok = false; console.log('FAIL ai back-rank mate', aiMate.move); }
const scholar = AI.think({ fen: E.START_FEN, moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'], timeMs: 500 });
if (scholar.move !== 'h5f7') { ok = false; console.log('FAIL ai scholar mate', scholar.move); }
for (const level of AI.LEVELS) {
  const r = AI.think({ fen: E.START_FEN, moves: ['e2e4'], ...level });
  if (!E.legalMoves(E.makeMove(E.newGame(), E.legalMoves(E.newGame()).find((m) => E.squareName(m.to) === 'e4')))
    .some((m) => E.squareName(m.from) + E.squareName(m.to) === r.move)) { ok = false; console.log('FAIL level', level.elo, r.move); }
}
// PGN import: a chess.com export, and lichess-style comments, variations and annotations
const pgn = `[Event "Live Chess"]
[White "notmagnussquared"]
[Black "ehabou"]
[Result "0-1"]
[CurrentPosition "8/p7/2p3p1/1pP3p1/1P3k2/PK5p/8/8 w - - 0 47"]

1. d4 e5 2. c4 exd4 3. Qxd4 Nc6 4. Qd1 Bb4+ 5. Nc3 Qe7 6. Bd2 Nf6 7. Nf3 d6 8.
a3 Bxc3 9. Bxc3 Ne5 10. Bxe5 dxe5 11. e4 Nxe4 12. Bd3 Nc5 13. Bc2 e4 14. Nd2 e3
15. Nf3 exf2+ 16. Kxf2 O-O 17. Re1 Qf6 18. b4 Na6 19. c5 Bg4 20. h3 Bh5 21. g4
Bg6 22. Bxg6 fxg6 23. Kg2 Qb2+ 24. Re2 Qf6 25. Rf2 c6 26. Rc1 Nc7 27. Rc4 Nd5
28. Re4 Nf4+ 29. Kg3 g5 30. Rxf4 Qxf4+ 31. Kg2 Rad8 32. Qe1 Rd3 33. Qe2 Rxf3 34.
Rxf3 Qxf3+ 35. Qxf3 Rxf3 36. Kxf3 Kf7 37. Ke4 Ke6 38. Kd4 b6 39. Ke4 b5 40. Kd4
g6 41. Ke4 Kf6 42. Kf3 h5 43. Ke3 hxg4 44. Kd3 Ke5 45. Kc3 Kf4 46. Kb3 gxh3 0-1`;
const imp = E.parsePGN(pgn);
let ps = E.newGame();
for (const m of imp.moves) ps = E.makeMove(ps, m);
if (imp.moves.length !== 92 || E.toFEN(ps).split(' ')[0] !== '8/p7/2p3p1/1pP3p1/1P3k2/PK5p/8/8' || imp.tags.Black !== 'ehabou') {
  ok = false; console.log('FAIL pgn chess.com', imp.moves.length, E.toFEN(ps));
}
const imp2 = E.parsePGN('1. e4 { [%clk 0:01:00] } 1... e5 (1... c5 2. Nf3) 2. Nf3?! $6 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 *');
if (imp2.moves.length !== 9 || !imp2.moves[8].castle) { ok = false; console.log('FAIL pgn lichess', imp2.moves.length); }
let threw = false;
try { E.parsePGN('1. e4 e5 2. Ke3'); } catch (e) { threw = /2\. Ke3/.test(e.message); }
if (!threw) { ok = false; console.log('FAIL pgn illegal move'); }
// Opening book: lichess's list (by position) and chess.com's [ECOUrl] line
require('./openings.js');
const OB = require('./openings-core.js');
const qga = 'd4 d5 c4 dxc4 e4 e5 Nf3 Bb4+ Nc3 exd4 Qxd4'.split(' ');
if (OB.ecoUrlPlies('https://www.chess.com/openings/Queens-Gambit-Accepted-Central-Variation-McDonnell-Defense-4.Nf3-Bb4-5.Nc3-exd4', qga) !== 10
  || OB.ecoUrlPlies('https://www.chess.com/openings/Ruy-Lopez-Opening-3...a6-4.O-O', 'e4 e5 Nf3 Nc6 Bb5 a6 O-O'.split(' ')) !== 7
  || OB.ecoUrlPlies('https://www.chess.com/openings/Sicilian-Defense-2.Nf3', qga) !== 0) { ok = false; console.log('FAIL ecoUrl'); }
let bk = E.newGame(), inBook = [];
for (const s of qga) { bk = E.makeMove(bk, E.legalMoves(bk).find((m) => E.san(bk, m) === s)); inBook.push(OB.inBook(E.toFEN(bk))); }
if (inBook.slice(0, 6).includes(false) || inBook[10]) { ok = false; console.log('FAIL opening book', inBook); }
// Review stats: harmonic-mean accuracy and the chess.com-style game rating
const RS = require('./review-stats.js');
const accMoves = [{ acc: 100, counted: true }, { acc: 50, counted: true }, { acc: 50, counted: true }, { acc: 0, counted: false }];
if (Math.abs(RS.gameAccuracy(null, accMoves, 'w') - 2 / (1 / 100 + 1 / 50)) > 1e-9 || RS.gameAccuracy(null, accMoves, 'b') !== 50) { ok = false; console.log('FAIL accuracy'); }
// Moves in decided positions are left out of the accuracy (they say little about strength)
const decMoves = [{ acc: 100, counted: true }, { acc: 25, counted: true, decided: true }, { acc: 40, counted: true }];
if (Math.abs(RS.gameAccuracy(null, decMoves, 'w') - 2 / (1 / 100 + 1 / 40)) > 1e-9) { ok = false; console.log('FAIL decided accuracy', RS.gameAccuracy(null, decMoves, 'w')); }
// Rating curve: the chess.com anchors hold, and the low end sinks disaster games
// (deliberately throwing still reads 60-75% accuracy — the curve must not read that as club level)
if (RS.gameRating(95.7, 20) !== 2200 || RS.gameRating(82.3, 20) !== 2000 || RS.gameRating(90, 5) !== null) {
  ok = false; console.log('FAIL game rating anchors', RS.gameRating(95.7, 20), RS.gameRating(82.3, 20));
}
if (RS.gameRating(60, 20) !== 600 || RS.gameRating(61.8, 10) !== 650) {
  ok = false; console.log('FAIL game rating low end', RS.gameRating(60, 20), RS.gameRating(61.8, 10));
}
// Regression (01b791b, 900f714): transposed opening-book lookup, castling ECOUrl, accuracy floor at 25, all-decided null rating
let transp = E.newGame();
for (const s of ['c4', 'e6', 'd4', 'd5']) transp = E.makeMove(transp, E.legalMoves(transp).find((m) => E.san(transp, m) === s));
if (!OB.inBook(E.toFEN(transp))) { ok = false; console.log('FAIL opening transposition'); }
if (OB.ecoUrlPlies('https://www.chess.com/openings/Queens-Gambit-Declined-3.Nc3-O-O', 'd4 d5 c4 e6 Nc3 O-O'.split(' ')) !== 6
  || OB.ecoUrlPlies('https://www.chess.com/openings/Slav-Defense-3.Nf3-O-O-O', 'd4 d5 c4 c6 Nf3 O-O-O'.split(' ')) !== 6
  || OB.ecoUrlPlies('', qga) !== 0) { ok = false; console.log('FAIL ecoUrl castling/empty'); }
if (Math.abs(RS.gameAccuracy(null, [{ acc: 0, counted: true }], 'w') - 25) > 1e-9
  || Math.abs(RS.moveAccuracy(0) - 100) > 1e-3 || RS.moveAccuracy(1000) !== 0
  || RS.gameAccuracy(null, [{ acc: 100, counted: true, decided: true }], 'w') !== null
  || RS.gameRating(null, 0) !== null) { ok = false; console.log('FAIL review-stats floor/decided'); }
// Regression (3ad2695): _headers revalidates .js scripts and index.html versions local script URLs
const fs = require('node:fs');
const headersTxt = fs.readFileSync(require('node:path').join(__dirname, '_headers'), 'utf8');
const indexHtml = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
const scriptSrcs = [...indexHtml.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
if (!/\/\*\.js\s+Cache-Control:\s*no-cache/.test(headersTxt) || !scriptSrcs.length || !scriptSrcs.every((s) => /\?v=\d+$/.test(s))) {
  ok = false; console.log('FAIL script cache busting', scriptSrcs);
}
// Implicit invariants (Goal 4)
// 1. FEN round-trip, move-state monotonicity, piece/capture/material conservation
const invFens = [
  E.START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', '8/8/4k3/8/8/2B5/4K3/8 b - - 42 85',
];
for (const fen of invFens) if (E.toFEN(E.fromFEN(fen)) !== fen) { ok = false; console.log('FAIL FEN round-trip', fen); }
// 2. Deterministic pseudo-random walk: cross-engine E.perft === AI.perft, conservation, state monotonicity
let ws = E.newGame(), lcg = 123456789, capsW = 0, capsB = 0, capCount = 0;
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
for (let ply = 0; ply < 30; ply++) {
  const fen = E.toFEN(ws), lm = E.legalMoves(ws);
  if (!lm.length || E.status(ws).over) break;
  if (E.perft(ws, 2) !== AI.perft(fen, 2)) { ok = false; console.log('FAIL cross-engine perft at ply', ply, fen); break; }
  lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
  const m = lm[lcg % lm.length];
  const next = E.makeMove(ws, m);
  if (next.turn === ws.turn || next.fullmove !== ws.fullmove + (ws.turn === 'b' ? 1 : 0)
    || next.halfmove !== ((ws.board[m.from].t === 'p' || next.captured) ? 0 : ws.halfmove + 1)
    || E.inCheck(next, ws.turn) || !next.board.some((p) => p?.t === 'k' && p.c === 'w') || !next.board.some((p) => p?.t === 'k' && p.c === 'b')) {
    ok = false; console.log('FAIL move state invariant at ply', ply); break;
  }
  if (next.captured) { capCount++; if (ws.turn === 'w') capsW += VAL[next.captured.t]; else capsB += VAL[next.captured.t]; }
  const mat = next.board.reduce((s, p) => s + (p ? (p.c === 'w' ? 1 : -1) * VAL[p.t] : 0), 0);
  if (mat !== capsW - capsB || next.board.filter(Boolean).length + capCount !== 32) {
    ok = false; console.log('FAIL material/piece conservation at ply', ply); break;
  }
  ws = next;
}
// 3. ai.js depth-1 guarantee and noise window invariant
const aiStart = AI.think({ fen: E.START_FEN, nodes: 1, maxDepth: 5 });
const aiNoisy = AI.think({ fen: E.START_FEN, moves: ['e2e4'], maxDepth: 2, noise: 150 });
if (!aiStart.move || aiStart.depth < 1 || !aiNoisy.move || aiNoisy.score < aiNoisy.bestScore - 150) {
  ok = false; console.log('FAIL ai invariants', aiStart, aiNoisy);
}
// 4. review-stats.js mathematical properties (monotonicity, bounds, antisymmetry, rounding)
const cps = [-35000, -29000, -5000, -1000, -100, 0, 100, 1000, 5000, 29000, 35000];
for (let i = 0; i < cps.length; i++) {
  for (const fn of [RS.winPct, RS.expectedPoints]) {
    if (Math.abs(fn(cps[i]) + fn(-cps[i]) - 100) > 1e-9 || (i > 0 && fn(cps[i]) < fn(cps[i - 1]) - 1e-12)) {
      ok = false; console.log('FAIL sigmoid property', cps[i]);
    }
  }
}
for (const loss of [0, 0.5, 2, 5, 10, 20, 50, 100, 1000]) {
  const a = RS.moveAccuracy(loss);
  if (a < 0 || a > 100 || (loss > 0 && a > RS.moveAccuracy(loss - (loss === 0.5 ? 0.5 : loss / 2)) + 1e-9)) {
    ok = false; console.log('FAIL moveAccuracy monotonicity', loss, a);
  }
}
let prevRt = -Infinity;
for (let a = 0; a <= 100; a += 0.5) {
  const rt = RS.gameRating(a, 10);
  if (rt < 100 || rt > 2700 || rt % 50 !== 0 || rt < prevRt || RS.gameRating(a, 7) !== null) {
    ok = false; console.log('FAIL gameRating invariant', a, rt, prevRt);
  }
  prevRt = rt;
}
for (let w1 = 0; w1 <= 100; w1 += 5) for (let w2 = 0; w2 <= 100; w2 += 5) {
  if (RS.decided(w1, w2) !== RS.decided(100 - w1, 100 - w2)) { ok = false; console.log('FAIL decided symmetry', w1, w2); }
}
// 5. openings.js uniqueness, uint32 sortedness, and hash invariance to ep/clocks
const codes = require('./openings.js').split(',').map((c) => parseInt(c, 36));
if (codes.some((n, i) => !Number.isInteger(n) || n < 0 || n > 0xffffffff || (i > 0 && n <= codes[i - 1]))) {
  ok = false; console.log('FAIL openings.js unique sorted uint32');
}
if (OB.hash('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1') !== OB.hash('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 99 120')
  || !headersTxt.includes("worker-src 'self' blob:") || !headersTxt.includes("connect-src 'self' https://unpkg.com") || !fs.existsSync(require('node:path').join(__dirname, '404.html'))) {
  ok = false; console.log('FAIL openings hash / CSP static invariant');
}
console.log(ok ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED');
process.exit(ok ? 0 : 1);
