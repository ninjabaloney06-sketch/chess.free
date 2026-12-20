// Run with: node test.js — perft, rules, AI, PGN, openings, review stats, regressions, and invariants.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('./engine.js');
const AI = require('./ai.js');
require('./openings.js');
const OB = require('./openings-core.js');
const RS = require('./review-stats.js');

const cases = [
  [E.START_FEN, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

test('engine and ai perft counts', () => {
  for (const [fen, counts] of cases) {
    const s = E.fromFEN(fen);
    counts.forEach((want, i) => {
      assert.equal(E.perft(s, i + 1), want, `engine ${fen} d${i + 1}`);
      assert.equal(AI.perft(fen, i + 1), want, `ai ${fen} d${i + 1}`);
    });
  }
});

test('rules, game-end, SAN, built-in bestMove, ai search and levels', () => {
  const check = (fen, result) => assert.equal(E.status(E.fromFEN(fen)).result, result, fen);
  check('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 'checkmate');
  check('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'stalemate');
  check('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1', 'material');
  check('8/8/4k3/8/8/8/4K3/7R w - - 100 80', 'fifty');
  let g = E.newGame();
  const play = (from, to) => { g = E.makeMove(g, E.legalMoves(g).find((m) => E.squareName(m.from) === from && E.squareName(m.to) === to)); };
  for (let i = 0; i < 2; i++) { play('g1', 'f3'); play('g8', 'f6'); play('f3', 'g1'); play('f6', 'g8'); }
  assert.equal(E.status(g).result, 'repetition');
  g = E.newGame(); play('e2', 'e4');
  assert.equal(E.san(g, E.legalMoves(g).find((x) => E.squareName(x.to) === 'f6')), 'Nf6');
  const mate = E.fromFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  assert.equal(E.status(E.makeMove(mate, E.bestMove(mate, 2))).result, 'checkmate');
  assert.equal(AI.think({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', timeMs: 500 }).move, 'a1a8');
  assert.equal(AI.think({ fen: E.START_FEN, moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'], timeMs: 500 }).move, 'h5f7');
  const afterE4 = E.makeMove(E.newGame(), E.legalMoves(E.newGame()).find((m) => E.squareName(m.to) === 'e4'));
  const e4Legal = E.legalMoves(afterE4).map((m) => E.squareName(m.from) + E.squareName(m.to));
  for (const level of AI.LEVELS) assert.ok(e4Legal.includes(AI.think({ fen: E.START_FEN, moves: ['e2e4'], ...level }).move));
});

test('PGN import, opening book, ECOUrl, and script cache headers', () => {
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
  assert.equal(imp.moves.length, 92);
  assert.equal(E.toFEN(ps).split(' ')[0], '8/p7/2p3p1/1pP3p1/1P3k2/PK5p/8/8');
  assert.equal(imp.tags.Black, 'ehabou');
  const imp2 = E.parsePGN('1. e4 { [%clk 0:01:00] } 1... e5 (1... c5 2. Nf3) 2. Nf3?! $6 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 *');
  assert.equal(imp2.moves.length, 9);
  assert.ok(imp2.moves[8].castle);
  assert.throws(() => E.parsePGN('1. e4 e5 2. Ke3'), /2\. Ke3/);

  const qga = 'd4 d5 c4 dxc4 e4 e5 Nf3 Bb4+ Nc3 exd4 Qxd4'.split(' ');
  assert.equal(OB.ecoUrlPlies('https://www.chess.com/openings/Queens-Gambit-Accepted-Central-Variation-McDonnell-Defense-4.Nf3-Bb4-5.Nc3-exd4', qga), 10);
  assert.equal(OB.ecoUrlPlies('https://www.chess.com/openings/Ruy-Lopez-Opening-3...a6-4.O-O', 'e4 e5 Nf3 Nc6 Bb5 a6 O-O'.split(' ')), 7);
  assert.equal(OB.ecoUrlPlies('https://www.chess.com/openings/Sicilian-Defense-2.Nf3', qga), 0);
  assert.equal(OB.ecoUrlPlies('https://www.chess.com/openings/Queens-Gambit-Declined-3.Nc3-O-O', 'd4 d5 c4 e6 Nc3 O-O'.split(' ')), 6);
  assert.equal(OB.ecoUrlPlies('https://www.chess.com/openings/Slav-Defense-3.Nf3-O-O-O', 'd4 d5 c4 c6 Nf3 O-O-O'.split(' ')), 6);
  assert.equal(OB.ecoUrlPlies('', qga), 0);
  let bk = E.newGame();
  const inBook = qga.map((s) => { bk = E.makeMove(bk, E.legalMoves(bk).find((m) => E.san(bk, m) === s)); return OB.inBook(E.toFEN(bk)); });
  assert.equal(inBook.slice(0, 6).includes(false), false);
  assert.equal(inBook[10], false);
  let transp = E.newGame();
  for (const s of ['c4', 'e6', 'd4', 'd5']) transp = E.makeMove(transp, E.legalMoves(transp).find((m) => E.san(transp, m) === s));
  assert.equal(OB.inBook(E.toFEN(transp)), true);

  const headersTxt = fs.readFileSync(path.join(__dirname, '_headers'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const scriptSrcs = [...indexHtml.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  assert.match(headersTxt, /\/\*\.js\s+Cache-Control:\s*no-cache/);
  assert.ok(scriptSrcs.length && scriptSrcs.every((s) => /\?v=\d+$/.test(s)));
});

test('review stats, regressions, and mathematical invariants', () => {
  const accMoves = [{ acc: 100, counted: true }, { acc: 50, counted: true }, { acc: 50, counted: true }, { acc: 0, counted: false }];
  assert.ok(Math.abs(RS.gameAccuracy(null, accMoves, 'w') - 2 / (1 / 100 + 1 / 50)) < 1e-9);
  assert.equal(RS.gameAccuracy(null, accMoves, 'b'), 50);
  const decMoves = [{ acc: 100, counted: true }, { acc: 25, counted: true, decided: true }, { acc: 40, counted: true }];
  assert.ok(Math.abs(RS.gameAccuracy(null, decMoves, 'w') - 2 / (1 / 100 + 1 / 40)) < 1e-9);
  assert.equal(RS.gameRating(95.7, 20), 2200);
  assert.equal(RS.gameRating(82.3, 20), 2000);
  assert.equal(RS.gameRating(90, 5), null);
  assert.equal(RS.gameRating(60, 20), 600);
  assert.equal(RS.gameRating(61.8, 10), 650);
  assert.ok(Math.abs(RS.gameAccuracy(null, [{ acc: 0, counted: true }], 'w') - 25) < 1e-9);
  assert.ok(Math.abs(RS.moveAccuracy(0) - 100) < 1e-3);
  assert.equal(RS.moveAccuracy(1000), 0);
  assert.equal(RS.gameAccuracy(null, [{ acc: 100, counted: true, decided: true }], 'w'), null);
  assert.equal(RS.gameRating(null, 0), null);

  const cps = [-35000, -29000, -5000, -1000, -100, 0, 100, 1000, 5000, 29000, 35000];
  for (let i = 0; i < cps.length; i++) for (const fn of [RS.winPct, RS.expectedPoints]) {
    assert.ok(Math.abs(fn(cps[i]) + fn(-cps[i]) - 100) < 1e-9);
    if (i > 0) assert.ok(fn(cps[i]) >= fn(cps[i - 1]) - 1e-12);
  }
  for (const loss of [0, 0.5, 2, 5, 10, 20, 50, 100, 1000]) {
    const a = RS.moveAccuracy(loss);
    assert.ok(a >= 0 && a <= 100);
    if (loss > 0) assert.ok(a <= RS.moveAccuracy(loss - (loss === 0.5 ? 0.5 : loss / 2)) + 1e-9);
  }
  let prevRt = -Infinity;
  for (let a = 0; a <= 100; a += 0.5) {
    const rt = RS.gameRating(a, 10);
    assert.ok(rt >= 100 && rt <= 2700 && rt % 50 === 0 && rt >= prevRt);
    assert.equal(RS.gameRating(a, 7), null);
    prevRt = rt;
  }
  for (let w1 = 0; w1 <= 100; w1 += 5) for (let w2 = 0; w2 <= 100; w2 += 5) assert.equal(RS.decided(w1, w2), RS.decided(100 - w1, 100 - w2));
});

test('engine/openings/AI/CSP implicit invariants', () => {
  for (const fen of [E.START_FEN, cases[1][0], 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', '8/8/4k3/8/8/2B5/4K3/8 b - - 42 85']) {
    assert.equal(E.toFEN(E.fromFEN(fen)), fen);
  }
  let ws = E.newGame(), lcg = 123456789, capsW = 0, capsB = 0, capCount = 0;
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  for (let ply = 0; ply < 30; ply++) {
    const fen = E.toFEN(ws), lm = E.legalMoves(ws);
    if (!lm.length || E.status(ws).over) break;
    assert.equal(AI.perft(fen, 2), E.perft(ws, 2));
    lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
    const m = lm[lcg % lm.length], next = E.makeMove(ws, m);
    assert.notEqual(next.turn, ws.turn);
    assert.equal(next.fullmove, ws.fullmove + (ws.turn === 'b' ? 1 : 0));
    assert.equal(next.halfmove, (ws.board[m.from].t === 'p' || next.captured) ? 0 : ws.halfmove + 1);
    assert.equal(E.inCheck(next, ws.turn), false);
    assert.ok(next.board.some((p) => p?.t === 'k' && p.c === 'w') && next.board.some((p) => p?.t === 'k' && p.c === 'b'));
    if (next.captured) { capCount++; if (ws.turn === 'w') capsW += VAL[next.captured.t]; else capsB += VAL[next.captured.t]; }
    const mat = next.board.reduce((s, p) => s + (p ? (p.c === 'w' ? 1 : -1) * VAL[p.t] : 0), 0);
    assert.equal(mat, capsW - capsB);
    assert.equal(next.board.filter(Boolean).length + capCount, 32);
    ws = next;
  }
  const aiStart = AI.think({ fen: E.START_FEN, nodes: 1, maxDepth: 5 });
  const aiNoisy = AI.think({ fen: E.START_FEN, moves: ['e2e4'], maxDepth: 2, noise: 150 });
  assert.ok(aiStart.move && aiStart.depth >= 1 && aiNoisy.move && aiNoisy.score >= aiNoisy.bestScore - 150);

  const codes = require('./openings.js').split(',').map((c) => parseInt(c, 36));
  assert.ok(codes.every((n, i) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff && (i === 0 || n > codes[i - 1])));
  assert.equal(OB.hash('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'), OB.hash('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 99 120'));
  const headersTxt = fs.readFileSync(path.join(__dirname, '_headers'), 'utf8');
  assert.ok(headersTxt.includes("worker-src 'self' blob:") && headersTxt.includes("connect-src 'self' https://unpkg.com") && fs.existsSync(path.join(__dirname, '404.html')));
});

// ---- Page-wiring and no-mutation invariants (node only, no browser) ----
const pageHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const pageJs = [...pageHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
const pageMarkup = pageHtml.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');

test('index.html script compiles and every element id it looks up exists', () => {
  assert.doesNotThrow(() => new Function(pageJs), 'inline script does not compile');
  const defined = new Set([...pageMarkup.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  for (const m of pageJs.matchAll(/\bid="([\w-]+)"/g)) defined.add(m[1]); // ids built by the page itself
  const used = new Set([...pageJs.matchAll(/\$\('([\w-]+)'\)|getElementById\('([\w-]+)'\)/g)].map((m) => m[1] || m[2]));
  for (const m of pageJs.matchAll(/querySelector(?:All)?\('#([\w-]+)/g)) used.add(m[1]);
  assert.ok(used.size > 40, 'expected the page to look up element ids');
  assert.deepEqual([...used].filter((id) => !defined.has(id)), [], 'unknown element ids');
  const pop = [...(pageMarkup + pageJs).matchAll(/popovertarget="([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(pop.length, 'expected popover targets in the markup');
  for (const t of pop) {
    assert.ok(defined.has(t), `popovertarget ${t} has no element`);
    assert.match(pageMarkup + pageJs, new RegExp(`<[^>]+id="${t}"[^>]*\\bpopover\\b`), `${t} lacks the popover attribute`);
  }
});

test('bot level table: 8 Stockfish stops, each with a usable fallback and a name', () => {
  const pick = (name) => {
    const at = pageJs.indexOf(`const ${name} = `);
    assert.ok(at >= 0, `${name} not found in index.html`);
    const open = at + `const ${name} = `.length;
    const close = pageJs.indexOf(pageJs[open] === '[' ? '];' : '};', open);
    assert.ok(close > open, `${name} is not a literal`);
    return new Function('AI', 'return ' + pageJs.slice(open, close + 1))(AI);
  };
  const LEVELS = pick('LEVELS'), LEVEL_NAMES = pick('LEVEL_NAMES');
  assert.equal(LEVELS.length, 8);
  assert.ok(/<input[^>]*id="level"/.test(pageMarkup), 'level slider missing');
  assert.match(pageJs, /levelEl\.max = LEVELS\.length - 1;/, 'slider range is not tied to the level table');
  const def = /levelEl\.value = '(\d+)';/.exec(pageJs);
  assert.ok(def && +def[1] < LEVELS.length, 'default level index is out of range');
  LEVELS.forEach((l, i) => {
    assert.equal(l.engine, 'stockfish', `level ${l.elo} is not a Stockfish stop`);
    assert.ok(l.elo >= 1000 && l.elo <= 2400 && l.elo % 200 === 0 && LEVEL_NAMES[l.elo], `level ${l.elo} has no name`);
    assert.ok(l.uciElo >= 1320, `level ${l.elo} is below Stockfish's UCI_Elo floor`);
    assert.ok(l.movetime >= 100 && l.movetime <= 5000, `level ${l.elo} has no sane movetime`);
    const fb = l.fallback;
    assert.ok(AI.LEVELS.includes(fb) || (fb && fb.maxDepth >= 1 && fb.timeMs >= 100 && fb.timeMs <= 5000), `level ${l.elo} has no usable ai.js fallback`);
    if (i) assert.ok(l.elo > LEVELS[i - 1].elo && l.movetime >= LEVELS[i - 1].movetime, 'levels must ascend');
    assert.ok(!l.blunder || i === 0, 'only the weakest level may play random moves');
  });
});

test('formatting and searching never mutate the position they are given', () => {
  const snapshot = (s) => [E.toFEN(s), JSON.stringify(Object.entries(s.positions).sort())];
  let g = E.newGame(), lcg = 424242;
  const rnd = (n) => { lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0; return lcg % n; };
  for (let ply = 0; ply < 60 && !E.status(g).over; ply++) {
    const before = snapshot(g);
    const ms = E.legalMoves(g);
    E.status(g);
    E.perft(g, 2);
    ms.forEach((m) => E.san(g, m));
    ms.forEach((m) => E.san(g, m, ms));
    E.inCheck(g);
    AI.perft(E.toFEN(g), 2);
    assert.deepEqual(snapshot(g), before, 'state changed while it was only being read, ply ' + ply);
    for (let i = 0; i < ms.length; i++) assert.deepEqual(snapshot(g), before, 'legalMoves left the board modified, ply ' + ply);
    g = E.makeMove(g, ms[rnd(ms.length)]);
  }
});

test('every played game round-trips through its own PGN text', () => {
  let lcg = 20261220;
  const rnd = (n) => { lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0; return lcg % n; };
  for (let game = 0; game < 8; game++) {
    let s = E.newGame();
    const sans = [];
    while (!E.status(s).over && sans.length < 120) {
      const ms = E.legalMoves(s), m = ms[rnd(ms.length)];
      sans.push(E.san(s, m));
      s = E.makeMove(s, m);
    }
    const result = { checkmate: '1-0', stalemate: '1/2-1/2', fifty: '1/2-1/2', repetition: '1/2-1/2', material: '1/2-1/2' }[E.status(s).result] || '*';
    const body = sans.reduce((acc, sn, i) => acc + (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + sn + ' ', '') + result;
    const imp = E.parsePGN('[Result "' + result + '"]\n\n' + body);
    assert.equal(imp.moves.length, sans.length, body.slice(0, 60));
    assert.equal(E.toFEN(imp.moves.reduce((p, m) => E.makeMove(p, m), E.newGame())).split(' ')[0], E.toFEN(s).split(' ')[0]);
    assert.equal(imp.tags.Result, result);
  }
});
