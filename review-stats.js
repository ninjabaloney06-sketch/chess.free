// Game-review statistics: win chances, move and game accuracy, and game rating.
(function (root) {
  'use strict';

  const MATE_BOUND = 29000;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const sigmoid = (cp, k) => (cp >= MATE_BOUND ? 100 : cp <= -MATE_BOUND ? 0 : 50 + 50 * (2 / (1 + Math.exp(-k * cp)) - 1));

  // Win chance (0..100) for eval bar, graph, and decided positions (lichess curve).
  const winPct = (cp) => sigmoid(cp, 0.00368208);
  // Expected points (0..100) for move labels and accuracy (fitted to chess.com).
  const expectedPoints = (cp) => sigmoid(cp, 0.0019);
  const moveAccuracy = (loss) => clamp(103.1668 * Math.exp(-0.055 * loss) - 3.1669, 0, 100);
  const cpClamp = (cp) => clamp(cp, -1000, 1000);

  // Harmonic-mean accuracy per color; each move floors at 25, book and decided moves are skipped.
  // whiteWin is unused and kept for caller compatibility.
  function gameAccuracy(whiteWin, moves, color) {
    if (!moves.length) return null;
    let inv = 0, cnt = 0;
    moves.forEach((m, k) => {
      if (!m || !m.counted || m.decided || (k % 2 === 0) !== (color === 'w')) return;
      inv += 1 / Math.max(m.acc, 25);
      cnt++;
    });
    return cnt ? clamp(cnt / inv, 0, 100) : null;
  }

  const RATING_CURVE = [[0, 100], [25, 100], [35, 150], [45, 250], [55, 450], [65, 750], [72, 1100], [77, 1500], [82, 2000],
    [88, 2080], [93, 2150], [96, 2200], [98, 2350], [100, 2700]];
  const MIN_MOVES_FOR_RATING = 8;
  function gameRating(accuracy, counted) {
    if (accuracy === null || counted < MIN_MOVES_FOR_RATING) return null;
    let i = 1;
    while (i < RATING_CURVE.length - 1 && accuracy > RATING_CURVE[i][0]) i++;
    const [x0, y0] = RATING_CURVE[i - 1], [x1, y1] = RATING_CURVE[i];
    return Math.round((y0 + (y1 - y0) * clamp((accuracy - x0) / (x1 - x0), 0, 1)) / 50) * 50;
  }

  const DECIDED = 95;
  const decided = (wpBefore, wpAfter) => (wpBefore >= DECIDED && wpAfter >= DECIDED) || (wpBefore <= 100 - DECIDED && wpAfter <= 100 - DECIDED);

  function acpl(cpLoss, color) {
    let sum = 0, cnt = 0;
    cpLoss.forEach((x, k) => {
      if (x !== null && x !== undefined && (k % 2 === 0) === (color === 'w')) { sum += x; cnt++; }
    });
    return cnt ? sum / cnt : null;
  }

  // Performance rating from average centipawn loss (decided positions left out): a least-squares
  // fit of the true rating on ln(ACPL) over 358 sides of games between this app's bots, same and
  // mixed levels (calibrate-review.js, README). Fitting rating on ACPL, rather than the other way
  // round, pulls single-game estimates toward the middle, which is right for so noisy a measure.
  const ELO_FIT = { a: 3490, b: 463 };
  const MIN_MOVES_FOR_ELO = 8;
  function estimateElo(avgLoss, counted) {
    if (avgLoss === null || counted < MIN_MOVES_FOR_ELO) return null;
    return Math.round(clamp(ELO_FIT.a - ELO_FIT.b * Math.log(Math.max(avgLoss, 5)), 100, 3000) / 25) * 25;
  }

  const api = { MATE_BOUND, winPct, expectedPoints, moveAccuracy, gameRating, MIN_MOVES_FOR_RATING, cpClamp, gameAccuracy, decided, acpl, estimateElo, ELO_FIT, MIN_MOVES_FOR_ELO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReviewStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
