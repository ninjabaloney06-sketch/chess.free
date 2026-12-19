// Run with node --test test-ui.js. CHROME_PATH can point to another installed Chrome.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');

let chrome, profile, closed, nextId = 0;
const pending = new Map();

before(() => {
  profile = mkdtempSync(join(tmpdir(), 'stone-chess-'));
  const binary = process.env.CHROME_PATH || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  chrome = spawn(binary, ['--headless', '--disable-background-networking', '--no-first-run',
    '--remote-debugging-pipe', '--window-size=1280,900', '--user-data-dir=' + profile],
  { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let buffer = '', stderr = '';
  chrome.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000); });
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const reply = pending.get(msg.id);
      if (reply) {
        pending.delete(msg.id);
        msg.error ? reply.reject(Error(msg.error.message)) : reply.resolve(msg.result);
      }
    }
  });
  chrome.once('error', err => { stderr = err.message; });
  closed = new Promise(resolve => chrome.once('close', (code, signal) => {
    for (const reply of pending.values()) reply.reject(Error(`Chrome closed (${signal || code}): ${stderr}`));
    pending.clear();
    resolve();
  }));
});

after(async () => {
  chrome.kill();
  await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
});

async function send(method, params = {}, sessionId) {
  assert.ok(chrome.exitCode === null && chrome.signalCode === null && chrome.stdio[3].writable, 'Chrome pipe closed');
  const id = ++nextId;
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      timer = setTimeout(() => reject(Error('Chrome timed out on ' + method)), 10000);
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0', err => { if (err) reject(err); });
    });
  } finally { clearTimeout(timer); pending.delete(id); }
}

async function openGame(t) {
  const { targetId } = await send('Target.createTarget', { url: pathToFileURL(join(__dirname, 'index.html')).href });
  t.after(() => send('Target.closeTarget', { targetId }));
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  async function read(expression) {
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  async function waitFor(expression) {
    const end = Date.now() + 10000;
    while (!await read(expression)) {
      assert.ok(Date.now() < end, 'Timed out waiting for ' + expression);
      await delay(25);
    }
  }
  await waitFor("document.querySelectorAll('#board .sq').length === 64");
  const el = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const click = selector => read(el(selector) + '.click()');
  const square = name => '.sq[data-i="' + ((8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0])) + '"]';
  async function tap(name) {
    const { x, y, width, height } = await read(el(square(name)) + '.getBoundingClientRect().toJSON()');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await call('Input.dispatchMouseEvent', { type, x: x + width / 2, y: y + height / 2, button: 'left', clickCount: 1 });
    }
  }
  async function key(key) {
    const windowsVirtualKeyCode = { Enter: 13, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key];
    const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode, text });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode });
  }
  return { sessionId, read, el, click, square, tap, key, waitFor,
    focus: selector => read(el(selector) + '.focus()'),
    label: name => read(el(square(name)) + '.getAttribute("aria-label")'),
    moves: () => read("Array.from(document.querySelectorAll('#moves .mv'), e => e.textContent)"),
    text: selector => read(el(selector) + '.textContent'),
    player: () => click('#opponent [data-v=human]'),
  };
}

test('switching opponent mid-game hands the side to move to the bot; side applies on New game', async t => {
  const p = await openGame(t);
  await p.player();
  await p.tap('e2'); await p.tap('e4');
  assert.deepEqual(await p.moves(), ['e4']);
  await p.click('#opponent [data-v=bot]');
  await p.waitFor("document.querySelectorAll('#moves .mv').length === 2");
  assert.equal((await p.moves())[0], 'e4', 'the bot continued the same game');
  assert.match(await p.text('#plTop .pname'), /^Computer/);
  assert.equal(await p.text('#plBottom .pname'), 'You');
  await p.click('#opponent [data-v=human]');
  assert.equal(await p.text('#plTop .pname'), 'Black');
  assert.equal(await p.text('#plBottom .pname'), 'White');
  await p.click('#opponent [data-v=bot]');
  await p.waitFor("document.querySelectorAll('#moves .mv').length === 3");
  assert.equal(await p.read(p.el('.sq') + '.dataset.i'), '63', 'board flipped: you play Black');
  await p.click('#side [data-v=b]');
  assert.equal(await p.moves().then(m => m.length), 3, 'staging a side kept the move history');
  assert.equal(await p.text('#side [aria-checked=true]'), 'Black');
  assert.match(await p.read(p.el('#pane-play .pane-body') + '.innerText'), /New game/);
  await p.click('#newGame');
  await p.waitFor("document.querySelectorAll('#moves .mv').length === 1");
  assert.equal(await p.read(p.el('.sq') + '.dataset.i'), '63');
  assert.match(await p.text('#plTop .pname'), /^Computer/);
  assert.equal(await p.text('#plBottom .pname'), 'You');
});

test('one board tab stop supports moves, flipping, edges and local arrow keys', async t => {
  const p = await openGame(t);
  await p.player();
  const tabStops = () => p.read("Array.from(document.querySelectorAll('.sq')).filter(e => e.tabIndex === 0).length");
  assert.equal(await tabStops(), 1);
  assert.equal(await p.read("document.querySelectorAll('.sq:is(button,[role=button])').length"), 64);
  assert.match(await p.label('e4'), /empty/i);
  assert.match(await p.label('e4'), /e4/);
  await p.focus(p.square('e2'));
  await p.key('Enter'); await p.key('ArrowUp'); await p.key('ArrowUp'); await p.key(' ');
  assert.deepEqual(await p.moves(), ['e4']);
  const focused = name => p.read('document.activeElement.matches(' + JSON.stringify(p.square(name)) + ')');
  assert.ok(await focused('e4'));
  await p.key('ArrowLeft');
  assert.ok(await focused('d4'));
  assert.match(await p.label('e4'), /white pawn/i);
  await p.focus('#flip'); await p.click('#flip');
  assert.equal(await p.read('document.activeElement.id'), 'flip');
  await p.focus(p.square('g2')); await p.key('ArrowLeft'); await p.key('ArrowLeft');
  assert.ok(await focused('h2'));
  await p.key('ArrowUp'); await p.key('ArrowUp');
  assert.ok(await focused('h1'));
  assert.equal(await tabStops(), 1);
  await p.focus('#flip'); await p.key('ArrowLeft');
  assert.match(await p.label('e2'), /white pawn/i);
  await p.focus(p.square('e2')); await p.key('Enter');
  assert.equal(await p.read("document.querySelector('.sq.sel') === null"), true);

  await p.click('#newGame');
  for (const name of ['a2', 'a4', 'h7', 'h5', 'a4', 'a5', 'h5', 'h4', 'a5', 'a6', 'h4', 'h3', 'a6', 'b7', 'h3', 'g2']) {
    await p.tap(name);
  }
  await p.focus(p.square('b7')); await p.key('Enter');
  await p.key('ArrowLeft'); await p.key('ArrowUp'); await p.key('Enter');
  assert.ok(await p.read("document.activeElement.matches('#promoChoices button[title=Queen]')"));
  await p.key('Enter');
  assert.match(await p.label('a8'), /white queen/i);
  assert.ok(await focused('a8'));
});

test('the Review tab starts analysis and reopens the selected step', async t => {
  const p = await openGame(t);
  assert.equal(await p.read(p.el('#reviewTab') + '.disabled'), true);
  await p.player(); await p.tap('e2'); await p.tap('e4');
  assert.equal(await p.read(p.el('#reviewTab') + '.disabled'), false);
  await p.click('#reviewTab');
  await p.waitFor("document.querySelector('#reviewProgressText').textContent.startsWith('Analyzed')");
  assert.match(await p.text('#engineLabel'), /Stockfish 19 Lite/);
  await p.click('#startSteps'); await p.click('#navFirst');
  await p.tap('d2'); await p.tap('d4'); await p.click('#navFirst');
  await p.click('[data-tab=play]'); await p.click('#reviewTab');
  assert.ok(await p.read(p.el('#rvSteps') + '.checkVisibility()'));
  assert.match(await p.label('e2'), /white pawn/i);
  assert.ok(await p.read(p.el('#navFirst') + '.disabled'));
  assert.match(await p.text('#rvMoves .var'), /d4/);
  assert.ok(!await p.read("Array.from(document.querySelectorAll('#pane-play .pane-foot button')).some(b => b.textContent === 'Review')"));
});

test('Play history shows the viewed turn and returns to the intact live game', async t => {
  const p = await openGame(t);
  await p.player(); await p.tap('e2'); await p.tap('e4'); await p.tap('e7'); await p.tap('e5');
  await p.focus('#flip'); await p.key('ArrowLeft');
  assert.match(await p.text('#status'), /After 1\.\s*e4/);
  assert.doesNotMatch(await p.text('#status'), /White to move/i);
  assert.equal(await p.text('#plTop .turn.on'), 'To move');
  await p.key('ArrowLeft');
  assert.match(await p.text('#status'), /Starting position/);
  const returnButton = '#status button';
  assert.equal(await p.text(returnButton), 'Return to live game');
  await p.tap('e2');
  assert.match(await p.label('e5'), /black pawn/i);
  assert.ok(!await p.read(p.el('#status') + '.checkVisibility()'));
  await p.focus('#flip'); await p.key('ArrowLeft'); await p.key('ArrowLeft');
  await p.click(returnButton);
  assert.deepEqual(await p.moves(), ['e4', 'e5']);
  assert.equal(await p.text('#plBottom .turn.on'), 'To move');
  await p.click('#resign'); await p.click('#resign');
  await p.waitFor("document.querySelector('#endModal').classList.contains('open')");
  await p.click('#endClose'); await p.focus('#flip'); await p.key('ArrowLeft');
  assert.match(await p.text('#status'), /After 1\.\s*e4/);
  assert.doesNotMatch(await p.text('#status'), /resigned|wins/i);
  assert.equal(await p.text('#plTop .turn.on'), 'To move');
  await p.click(returnButton);
  assert.match(await p.text('#status'), /White resigned\. Black wins/);
});

test('UI regressions: progress, round graph dots, book summary, save retry, narrow promo, Stockfish levels', async t => {
  const p = await openGame(t);
  // 3f480f9: all 8 bot rating stops are Stockfish
  const levels = await p.read(`(() => {
    const el = document.getElementById('level'), out = [];
    for (let i = 0; i <= +el.max; i++) { el.value = String(i); el.dispatchEvent(new Event('input')); out.push([document.getElementById('levelVal').textContent, el.getAttribute('aria-valuetext')]); }
    el.value = '2'; el.dispatchEvent(new Event('input'));
    return out;
  })()`);
  assert.equal(levels.length, 8);
  for (const [elo, label] of levels) assert.match(label, new RegExp(`^${elo} · .+\\(Stockfish\\)$`));

  // 9e9b2fd (#7, #8, #11, #12): no #endEmoji, dark ink on primary & armed red, transform fills
  assert.equal(await p.read("document.querySelector('#endEmoji') === null"), true);
  const styles = await p.read(`(() => {
    const pBtn = document.querySelector('button.primary'), rBtn = document.querySelector('button.danger');
    const pColor = getComputedStyle(pBtn).color;
    rBtn.classList.add('armed');
    const rColor = getComputedStyle(rBtn).color;
    rBtn.classList.remove('armed');
    return { pColor, rColor };
  })()`);
  assert.equal(styles.pColor, 'rgb(27, 27, 27)');
  assert.equal(styles.rColor, 'rgb(20, 19, 17)');

  // 9e9b2fd (#3): narrow 320px screen fits all four promotion buttons inside the modal
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true }, p.sessionId);
  await p.player();
  for (const sq of ['a2', 'a4', 'h7', 'h5', 'a4', 'a5', 'h5', 'h4', 'a5', 'a6', 'h4', 'h3', 'a6', 'b7', 'h3', 'g2']) await p.tap(sq);
  await p.tap('b7'); await p.tap('a8');
  const promoInfo = await p.read(`(() => {
    const modal = document.querySelector('#promoModal .box').getBoundingClientRect();
    const btns = [...document.querySelectorAll('#promoChoices button')].map(b => b.getBoundingClientRect());
    return { open: document.getElementById('promoModal').classList.contains('open'), l: modal.left, r: modal.right, btns: btns.map(r => ({ l: r.left, r: r.right, w: r.width, h: r.height })) };
  })()`);
  assert.ok(promoInfo.open && promoInfo.btns.length === 4 && promoInfo.btns.every(b => b.l >= promoInfo.l && b.r <= promoInfo.r + 1 && b.w > 30 && Math.abs(b.w - promoInfo.btns[0].w) < 1), JSON.stringify(promoInfo));
  await send('Emulation.clearDeviceMetricsOverride', {}, p.sessionId);
  await p.click('#newGame');

  // 925ae2b + 0f42592 + f909343 + 9e9b2fd (#1, #5, #11, #12) + 5007496 (no duplicate saves, PGN ends with *)
  await p.click('[data-tab=import]');
  // Intercept GameDB.save once to verify failure notice + retry flow (9e9b2fd #5)
  await p.read(`(() => { const orig = GameDB.save; GameDB.save = () => { GameDB.save = orig; return Promise.reject(new Error('quota')); }; })()`);
  await p.read(`(() => { document.getElementById('pgnInput').value = '1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0'; })()`);
  await p.click('#pgnReview');
  await p.waitFor("!document.getElementById('retryImportSave').hidden");
  assert.match(await p.text('#importSaveMessage'), /Couldn’t save/);
  await p.click('#retryImportSave');
  await p.waitFor("!document.getElementById('importSaveNotice').hidden && document.getElementById('retryImportSave').hidden");
  assert.equal(await p.text('#importSaveMessage'), 'Game saved under My games.');

  // Observe live progress percentage (925ae2b + 0f42592) until completion
  let sawAnalyzingPct = false;
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    const txt = await p.text('#reviewProgressText');
    if (/^Analyzing… \d+%$/.test(txt)) sawAnalyzingPct = true;
    if (txt.startsWith('Analyzed')) break;
    await delay(20);
  }
  assert.equal(sawAnalyzingPct, true, 'progress text showed percentage while analyzing');
  assert.equal(await p.text('#reviewProgressText'), 'Analyzed 5 moves.');
  assert.match(await p.read("document.getElementById('reviewProgress').style.transform"), /^scaleX\(1\)$/);
  assert.match(await p.read("document.getElementById('evalfill').style.transform"), /^scaleY\(/);
  assert.equal(await p.read("document.querySelector('#sumtab .rating-help[popovertarget=ratingHelp]') !== null && document.getElementById('ratingHelp').hasAttribute('popover')"), true);
  assert.match(await p.text('#comment'), /largest drop in expected points/);
  assert.doesNotMatch(await p.text('#comment'), /turning point|kept the game under control/i);

  // f909343: classification dots on the stretched graph are counter-scaled round ellipses (never <circle>)
  const dots = await p.read(`(() => {
    const g = document.getElementById('graph');
    if (g.querySelector('circle')) return { circle: true };
    const rect = g.getBoundingClientRect(), sx = rect.width / 300, sy = rect.height / 76;
    return [...g.querySelectorAll('ellipse')].map(e => ({ rx: +e.getAttribute('rx') * sx, ry: +e.getAttribute('ry') * sy }));
  })()`);
  assert.equal(dots.circle, undefined);
  assert.ok(dots.length >= 1, 'blunder dot rendered on graph');
  for (const d of dots) assert.ok(Math.abs(d.rx - 4) < 0.3 && Math.abs(d.ry - 4) < 0.3, `dot stays round: ${JSON.stringify(d)}`);

  // 5007496: re-reviewing the same PGN does not save a duplicate
  await p.click('#pgnReview');
  await p.waitFor("document.getElementById('reviewProgressText').textContent.startsWith('Analyzed')");
  await delay(50);
  assert.equal(await p.read("document.querySelectorAll('#gamesList .game').length"), 1);

  // 9e9b2fd (#1): book-only game reports book-only summary instead of fake turning point
  await p.read(`(() => { document.getElementById('pgnInput').value = '1. e4 e5 *'; })()`);
  await p.click('#pgnReview');
  await p.waitFor("document.getElementById('reviewProgressText').textContent === 'Analyzed 2 moves.'");
  assert.match(await p.text('#comment'), /All moves were in the opening book\./);

  // 5007496: saved PGN for an unfinished played game still ends with '*'
  await p.click('#exitReview'); await p.click('#newGame'); await p.player();
  await p.tap('e2'); await p.tap('e4');
  await p.click('#reviewTab');
  await p.waitFor("document.getElementById('reviewProgressText').textContent.startsWith('Analyzed')");
  await p.click('#savePgn');
  await p.read(`(() => { document.getElementById('saveName').value = 'Unfinished test'; })()`);
  await p.read(`document.getElementById('saveBar').requestSubmit()`);
  await p.waitFor("document.getElementById('saveBar').hidden");
  const savedPgns = await p.read(`GameDB.list().then(rows => rows.map(r => r.pgn.trim()))`);
  assert.ok(savedPgns.some(s => s.endsWith(' *')), 'unfinished game PGN ends with *');
});

test('UI invariants: piece/capture conservation, material lead, and review label totals', async t => {
  const p = await openGame(t);
  await p.player();
  for (const sq of ['e2', 'e4', 'd7', 'd5', 'e4', 'd5', 'd8', 'd5']) await p.tap(sq);
  const counts = await p.read(`(() => ({
    board: document.querySelectorAll('#board .sq > svg.piece').length,
    caps: document.querySelectorAll('.captured svg').length,
    leadW: document.querySelector('#plBottom .lead')?.textContent || '',
    leadB: document.querySelector('#plTop .lead')?.textContent || '',
  }))()`);
  assert.equal(counts.board + counts.caps, 32, 'pieces on board + captured icons always equals 32');
  assert.equal(counts.leadW, '', 'equal material after symmetric captures');
  assert.equal(counts.leadB, '');

  // Review summary label counts must sum to total plies (2 White + 2 Black = 4)
  await p.click('#reviewTab');
  await p.waitFor("document.getElementById('reviewProgressText').textContent === 'Analyzed 4 moves.'");
  const totals = await p.read(`(() => {
    const vals = [...document.querySelectorAll('#sumtab .v')].map(e => +e.textContent);
    let w = 0, b = 0;
    for (let i = 0; i < vals.length; i += 2) { w += vals[i]; b += vals[i + 1]; }
    return { w, b };
  })()`);
  assert.deepEqual(totals, { w: 2, b: 2 });
});
