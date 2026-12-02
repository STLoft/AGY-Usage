// Mock-server browser check: real panel, fake AGY Bridge API and fake SillyTavern page.
// Usage: npm run test:browser  (uses Playwright Chromium, or installed Edge/Chrome with AGY_BROWSER_CHANNEL)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(root, 'artifacts'); await fs.mkdir(artifacts, { recursive: true });

const models = [{ id: 'agy-default', name: 'AGY CLI 기본 모델' },
    ...['low', 'medium', 'high', 'xhigh'].map(level => ({ id: 'gemini-4-neon-' + level, name: `Gemini 4 Neon (${level})` })),
    ...['low', 'medium', 'high'].map(level => ({ id: 'claude-opus-5-5-' + level, name: `Claude Opus 5.5 (${level})` })), { id: 'gemini-pro-orchestrator', name: 'Orchestrator' }];
const status = { ok: true, available: true, active: 0, activeTasks: [], version: '2.1.3', cliVersion: '1.5.22', authState: 'ready', capabilities: { images: true },
    defaultModel: 'gemini-4-neon-low', thinkingLevel: 'low', canManage: true, apiUrl: 'http://127.0.0.1:7860/v1' };
const now = Date.now(), at = ms => new Date(now - ms).toISOString();
const history = [
    { at: at(60000), source: 'profile', kind: 'draft', model: 'gemini-4-neon-high', durationMs: 9000, success: true, promptTokens: 12400, completionTokens: 820, thinkingTokens: 310, cachedTokens: 9000, totalTokens: 13530 },
    { at: at(3 * 3600000), source: 'profile', kind: 'draft', model: 'claude-opus-5-5-low', durationMs: 6000, success: false, error: '선택한 모델의 서버 용량 부족 (HTTP 503)' },
    { at: at(30 * 3600000), source: 'profile', kind: 'image', model: 'gemini-4-neon-high', durationMs: 44000, success: true, promptTokens: 900, completionTokens: 40, totalTokens: 940 },
    { at: at(10 * 86400000), source: 'profile', kind: 'draft', model: 'gemini-4-neon-low', durationMs: 4000, success: true, promptTokens: 5000, completionTokens: 300, totalTokens: 5300 },
];
const claudePool = { name: 'Claude and GPT models', buckets: [{ id: '3p-5h', window: '5h', remaining_fraction: .6, reset_time: new Date(now + 2 * 3600000).toISOString() }, { id: '3p-weekly', window: 'weekly', remaining_fraction: .3 }] };
const quota = { ok: true, data: { groups: [{ name: 'Gemini Models', buckets: [{ window: 'weekly', remaining_fraction: .99 }, { window: '5h', remaining_fraction: .9, reset_time: new Date(now + 3600000).toISOString() }] }, claudePool] } };
let saved = [];

const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root{--SmartThemeBodyColor:#e8e7e4;--SmartThemeEmColor:#a3a09a;--SmartThemeQuoteColor:#c7ac85;--SmartThemeBlurTintColor:#242322}
body{font:16px system-ui;background:#181817;color:#eee}.menu_button{cursor:pointer;border:1px solid #555;border-radius:6px;padding:4px 8px;background:#2a2a28;color:inherit}
.text_pole{background:#111;color:#eee;border:1px solid #555;border-radius:5px}#extensions_settings2{max-width:520px}</style>
<link rel="stylesheet" href="/fa.css"><link rel="stylesheet" href="/ui/tasks.css">
<div hidden><select id="main_api"><option>openai</option></select><select id="chat_completion_source"><option>custom</option></select><input id="custom_api_url_text"><input id="custom_model_id">
<select id="sd_source"><option>auto</option></select><input id="sd_auto_url"><select id="connection_profiles"><option value="a">a</option><option value="b">b</option></select></div>
<div id="extensionsMenu"></div><div id="extensions_settings2"></div><script src="/jquery.js"></script>
<script type="module">
import { mount } from '/ui/panel.mjs?v=test';
import { createProfiles, installProfileRequests } from '/ui/profiles.mjs?v=test';
const url = 'http://127.0.0.1:7860/v1';
const context = window.ctx = { extensionSettings: { connectionManager: { selectedProfile: 'a', profiles: [
    { id: 'a', name: '일상 대화', mode: 'cc', api: 'custom', 'api-url': url, model: 'gemini-4-neon-low' },
    { id: 'b', name: '긴 서사', mode: 'cc', api: 'custom', 'api-url': url, model: 'claude-opus-5-5-high' },
    { id: 'c', name: '다른 API', mode: 'cc', api: 'custom', 'api-url': 'https://example.com/v1', model: 'x' }] } }, writes: 0, saveSettingsDebounced() { this.writes++; } };
const $f = id => document.getElementById(id);
const connection = () => ({ main: $f('main_api').value, source: $f('chat_completion_source').value, url: $f('custom_api_url_text').value, model: $f('custom_model_id').value });
$f('custom_api_url_text').value = url; $f('custom_model_id').value = 'gemini-4-neon-low';
const listeners = new Map(), eventSource = { on: (n, f) => listeners.set(n, [...(listeners.get(n) || []), f]), removeListener: (n, f) => listeners.set(n, (listeners.get(n) || []).filter(x => x !== f)), emit: (n, ...a) => (listeners.get(n) || []).forEach(f => f(...a)) };
const eventTypes = { CHAT_COMPLETION_SETTINGS_READY: 'ready', CONNECTION_PROFILE_LOADED: 'loaded' };
const profiles = createProfiles({ getContext: () => context, getConnection: connection,
    activate: async id => { context.extensionSettings.connectionManager.selectedProfile = id; $f('custom_model_id').value = context.extensionSettings.connectionManager.profiles.find(p => p.id === id).model; setTimeout(() => eventSource.emit('loaded'), 30); await new Promise(r => setTimeout(r, 40)); },
    connect: (_u, model) => { $f('custom_model_id').value = model; } });
installProfileRequests({ profiles, eventSource, eventTypes });
window.emitReady = data => { eventSource.emit('ready', data); return data; };
const api = async (route, body) => { const res = await fetch('/api/plugins/ag-bridge' + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); const data = await res.json(); if (!res.ok || data.ok === false) throw new Error(data.error); return data; };
const connect = (u, model) => { $f('custom_api_url_text').value = u; $f('custom_model_id').value = model; };
const connectImage = u => { $f('sd_auto_url').value = u; };
window.panel = mount({ api, connect, connectImage, profiles });
</script>`;

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
    if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(page); }
    if (url.pathname === '/fa.css') { res.setHeader('Content-Type', 'text/css'); return res.end(await fs.readFile(require.resolve('@fortawesome/fontawesome-free/css/all.min.css'))); }
    if (/^\/webfonts\/[a-zA-Z0-9-]+\.(?:woff2|ttf)$/.test(url.pathname)) { res.setHeader('Content-Type', 'font/woff2'); return res.end(await fs.readFile(path.join(path.dirname(require.resolve('@fortawesome/fontawesome-free/css/all.min.css')), '..', 'webfonts', path.basename(url.pathname)))); }
    if (url.pathname === '/jquery.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(await fs.readFile(require.resolve('jquery/dist/jquery.min.js'))); }
    if (/^\/ui\/[a-z-]+\.(?:js|mjs|css)$/.test(url.pathname)) { res.setHeader('Content-Type', url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript'); return res.end(await fs.readFile(path.join(root, path.basename(url.pathname)))); }
    if (url.pathname.endsWith('/status')) return json(status);
    if (url.pathname.endsWith('/models')) return json({ ok: true, models, fetchedAt: new Date().toISOString() });
    if (url.pathname.endsWith('/usage')) return json({ ok: true, history });
    if (url.pathname.endsWith('/quota')) return json(quota);
    if (req.method === 'POST' && url.pathname.endsWith('/settings')) { let raw = ''; for await (const chunk of req) raw += chunk; saved.push(JSON.parse(raw)); Object.assign(status, JSON.parse(raw)); return json(status); }
    res.statusCode = 404; res.end('{}');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const channel = process.env.AGY_BROWSER_CHANNEL;
const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
const checks = [];
try {
    for (const viewport of [{ width: 1280, height: 960 }, { width: 390, height: 844 }]) {
        const mobile = viewport.width < 500;
        const p = await browser.newPage({ viewport, deviceScaleFactor: mobile ? 2 : 1 });
        const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
        await p.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
        await p.goto(base);
        await p.waitForFunction(() => /5h 90% · 7d 99%/.test(document.querySelector('#ag_menu_item .ag-menu-val')?.textContent || ''));
        checks.push('wand menu shows 5h/7d remaining for the selected pool');
        await p.locator('#ag_menu_item').click();
        await p.locator('.ag-model').first().waitFor();
        const box = await p.locator('#ag_overlay').boundingBox();
        if (!mobile) assert.equal(Math.round(box.width), 540); else assert.ok(box.width <= viewport.width - 20);
        // 기간 카드 → 요청별 표 (Codex Usage와 같은 동작)
        assert.equal(await p.locator('.ag-table').count(), 0);
        await p.locator('[data-history="7d"]').click();
        assert.equal(await p.locator('.ag-table tbody tr').count(), 3);
        assert.match(await p.locator('.ag-sum').textContent(), /입력 13,300.*출력 860/);
        assert.equal(await p.locator('[data-history="7d"]').getAttribute('aria-expanded'), 'true');
        await p.locator('[data-history="all"]').click();
        assert.equal(await p.locator('.ag-table tbody tr').count(), 4);
        assert.equal(await p.locator('.ag-table tr.fail').count(), 1);
        checks.push('period cards open a per-request table, switch period and highlight failures');
        await p.screenshot({ path: path.join(artifacts, `usage-${viewport.width}.png`) });
        await p.locator('[data-history="all"]').click();
        assert.equal(await p.locator('.ag-table').count(), 0);
        // 모델 목록 → 연결 입력 + 기본 저장
        await p.locator('.ag-model', { hasText: 'Claude Opus 5.5' }).click();
        await p.waitForFunction(() => document.getElementById('custom_model_id').value.startsWith('claude-opus-5-5-'));
        assert.equal(await p.inputValue('#custom_model_id'), 'claude-opus-5-5-low');
        await p.selectOption('#ag-model-effort', 'high');
        await p.waitForFunction(() => document.getElementById('custom_model_id').value === 'claude-opus-5-5-high');
        assert.deepEqual(saved.at(-1), { defaultModel: 'claude-opus-5-5-high', thinkingLevel: 'high' });
        checks.push('model list click and effort select fill the connection and save the bridge default');
        // 연결 프로필별 저장
        await p.locator('details[data-section="settings"] > summary').click();
        assert.deepEqual(await p.locator('#ag-profile option:not([disabled])').allTextContents(), ['일상 대화', '긴 서사']);
        await p.selectOption('#ag-profile', 'b');
        await p.waitForFunction(() => !document.querySelector('#ag-profile')?.disabled && document.getElementById('custom_model_id').value === 'claude-opus-5-5-high');
        assert.equal(await p.inputValue('#ag-profile-model'), 'claude-opus-5-5');
        assert.equal(await p.inputValue('#ag-profile-effort'), 'high');
        await p.selectOption('#ag-profile-model', 'gemini-4-neon');
        await p.selectOption('#ag-profile-effort', 'xhigh');
        await p.locator('[data-action="profile-save"]').click();
        const stored = await p.evaluate(() => window.ctx.extensionSettings.connectionManager.profiles[1]);
        assert.equal(stored.model, 'gemini-4-neon-xhigh'); assert.deepEqual(stored.agyUsage, { model: 'gemini-4-neon-xhigh', effort: 'xhigh' });
        assert.equal(await p.inputValue('#custom_model_id'), 'gemini-4-neon-xhigh');
        assert.match(await p.locator('.ag-profile-active').textContent(), /긴 서사.*gemini-4-neon-xhigh.*xhigh/);
        const body = await p.evaluate(() => JSON.parse(window.emitReady({ chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:7860/v1', model: 'gemini-4-neon-xhigh', custom_include_body: '' }).custom_include_body));
        assert.deepEqual(body, { agy_bridge: { effort: 'xhigh' } });
        checks.push('profile select switches profile; save stores model+effort on that profile and the request carries it');
        // 플로팅 그룹 선택
        await p.selectOption('#ag_cli_float_group', 'claude-gpt');
        await p.waitForFunction(() => /5h 60% · 7d 30%/.test(document.querySelector('#ag_menu_item .ag-menu-val').textContent));
        assert.match(await p.locator('#ag_float').textContent(), /60%.*30%/);
        checks.push('floating/menu follow the Claude·GPT shared pool');
        await p.locator('.ag-modal-body').evaluate(el => { el.scrollTop = 0; });
        await p.screenshot({ path: path.join(artifacts, `top-${viewport.width}.png`) });
        await p.locator('details[data-section="settings"]').scrollIntoViewIfNeeded();
        await p.screenshot({ path: path.join(artifacts, `settings-${viewport.width}.png`) });
        await p.locator('#ag_cli_close').click();
        assert.equal(await p.locator('#ag_overlay').evaluate(el => el.open), false);
        // 저장된 잔량이 있는 상태로 다시 불러와도 바로 표시돼야 한다.
        await p.reload();
        await p.waitForFunction(() => /5h 60% · 7d 30%/.test(document.querySelector('#ag_menu_item .ag-menu-val')?.textContent || ''));
        await p.locator('#ag_menu_item').click();
        await p.locator('.ag-q-label').first().waitFor();
        assert.deepEqual((await p.locator('.ag-qgroup').first().locator('.ag-q-label').allTextContents()), ['5시간', '주간']);
        await p.locator('#ag_cli_close').click();
        checks.push('reload with cached quota renders immediately');
        assert.deepEqual(errors, []);
        await p.evaluate(() => localStorage.clear());
        await p.close();
        checks.push(`no console errors at ${viewport.width}px`);
    }
    console.log(checks.map(check => '✔ ' + check).join('\n'));
} finally { await browser.close(); server.close(); }
