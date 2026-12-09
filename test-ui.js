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
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true });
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
  return { read, el, click, square, tap, key, waitFor,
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
  await p.click(returnButton);
  assert.match(await p.label('e5'), /black pawn/i);
  assert.deepEqual(await p.moves(), ['e4', 'e5']);
  assert.equal(await p.text('#plBottom .turn.on'), 'To move');
  assert.ok(!await p.read(p.el('#status') + '.checkVisibility()'));
  await p.click('#resign'); await p.click('#resign');
  await p.waitFor("document.querySelector('#endModal').classList.contains('open')");
  await p.click('#endClose'); await p.focus('#flip'); await p.key('ArrowLeft');
  assert.match(await p.text('#status'), /After 1\.\s*e4/);
  assert.doesNotMatch(await p.text('#status'), /resigned|wins/i);
  assert.equal(await p.text('#plTop .turn.on'), 'To move');
  await p.click(returnButton);
  assert.match(await p.text('#status'), /White resigned\. Black wins/);
});
