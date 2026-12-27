import test from 'node:test';
import assert from 'node:assert/strict';
import { isForeignError } from '../js3d/errorreport.js';

/* ブラウザの代わり: script を足すと、名前で決めたとおり読めた・読めなかったにする */
function fakeBrowser(search, { failConfig }) {
  const scripts = [];
  const replaced = [];
  const head = {
    appendChild(el) {
      scripts.push(el);
      setTimeout(() => {
        if (el.src.includes('secure-room-config') && failConfig) { el.onerror(); return; }
        if (el.src.includes('supabase')) globalThis.window.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) };
        if (el.src.includes('secure-room-config')) globalThis.window.COMPILE_ROOM_CONFIG = { url: 'https://x.supabase.co', anonKey: 'k'.repeat(40) };
        el.onload();
      }, 0);
    }
  };
  const mkEl = () => {
    const el = { src: '', remove() { const i = scripts.indexOf(el); if (i >= 0) scripts.splice(i, 1); } };
    return el;
  };
  globalThis.window = {};
  globalThis.document = { get scripts() { return scripts; }, head, title: '', createElement: mkEl };
  globalThis.location = { search, hash: '', href: 'https://example.com/three-play.html' + search, pathname: '/three-play.html' };
  globalThis.history = { replaceState: (a, b, url) => replaced.push(url) };
  globalThis.sessionStorage = { setItem() {} };
  globalThis.localStorage = { setItem() {}, getItem() { return null; }, removeItem() {} };
  return { scripts, replaced, setConfigOk: () => { failConfig = false; } };
}

test('ログインの戻りで設定を読めないとき: 分かる文で止まり、code を消さず、通信が戻れば読み直せる', async () => {
  const fb = fakeBrowser('?code=abc', { failConfig: true });
  const ROOM = await import('../js3d/room.js?oauth');
  /* 前は cfg.url の TypeError で起動ごと落ち、code も消えていた (2026-11-28 の報告) */
  await assert.rejects(ROOM.roomRestoreOAuthRedirect(), /ログインを完了できませんでした/);
  assert.equal(fb.replaced.length, 0, 'code を残す (再読み込みでやり直せるように)');
  /* 失敗した script を残さないので、2回目はちゃんと読みに行く */
  assert.ok(!fb.scripts.some(s => s.src.includes('secure-room-config')));
  fb.setConfigOk();
  await ROOM.roomLoadDeps();
  assert.ok(ROOM.roomConfigured());
});

test('ゲームのものではないエラー (拡張機能・別ドメイン) は送らない', () => {
  assert.ok(isForeignError("undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')", 'https://x/three-play.html:1'));
  assert.ok(isForeignError("Can't find variable: __firefox__", 'three-play.html:1'));
  assert.ok(isForeignError('Script error.', ':'));
  assert.ok(!isForeignError("undefined is not an object (evaluating 'cfg.url')", 'room.js:44'));
  assert.ok(!isForeignError('Script error.', 'main.js:10'));
});
