import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createProfiles, mergeEffort, installProfileRequests, suffixEffort } from '../profiles.mjs';

const url = 'http://127.0.0.1:7860/v1';
const models = [...['low', 'medium', 'high'].map(level => ({ id: 'gemini-x-' + level, name: `Gemini X (${level})` })), { id: 'plain-model', name: 'Plain' }];
function setup() {
    let writes = 0; const connected = [];
    const a = { id: 'a', name: '일상 대화', mode: 'cc', api: 'custom', 'api-url': url, model: 'gemini-x-low', preset: 'shared', 'secret-id': 'untouched' };
    const b = { ...a, id: 'b', name: '긴 서사', model: 'plain-model' };
    const other = { ...a, id: 'other', name: '다른 연결', 'api-url': 'https://example.com/v1' };
    const context = { extensionSettings: { connectionManager: { profiles: [a, b, other], selectedProfile: 'a' } }, saveSettingsDebounced() { writes++; } };
    const connection = { main: 'openai', source: 'custom', url: 'http://localhost:7860/v1/', model: a.model };
    const profiles = createProfiles({ getContext: () => context, getConnection: () => connection,
        connect: (_url, model) => { connected.push(model); connection.model = model; },
        async activate(id) { context.extensionSettings.connectionManager.selectedProfile = id; connection.model = context.extensionSettings.connectionManager.profiles.find(p => p.id === id).model; } });
    return { profiles, context, connection, a, b, other, connected, writes: () => writes };
}

test('variant effort comes from the model ID; save stores the variant on the profile and applies it', async () => {
    const s = setup();
    assert.equal(suffixEffort('gemini-x-xhigh'), 'xhigh'); assert.equal(suffixEffort('plain-model'), '');
    assert.deepEqual(s.profiles.snapshot().profiles.map(p => [p.id, p.effort]), [['a', 'low'], ['b', '']]);
    assert.equal(s.profiles.snapshot().current.matches, true);
    assert.equal(s.profiles.save('a', 'gemini-x', 'high', models), 'gemini-x-high');
    assert.equal(s.a.model, 'gemini-x-high'); assert.deepEqual(s.a.agyUsage, { model: 'gemini-x-high', effort: 'high' });
    assert.deepEqual(s.connected, ['gemini-x-high']);
    assert.equal(s.profiles.snapshot().current.effort, 'high'); assert.equal(s.profiles.snapshot().current.matches, true);
    assert.equal(s.a['secret-id'], 'untouched'); assert.equal(s.a.preset, 'shared'); assert.equal(s.writes(), 1);
});

test('plain models keep a per-profile effort that survives reload and drops when the model changes', async () => {
    const s = setup(); await s.profiles.select('b');
    s.profiles.save('b', 'plain-model', 'xhigh', models);
    assert.equal(s.profiles.snapshot().current.effort, 'xhigh');
    s.context.extensionSettings = JSON.parse(JSON.stringify(s.context.extensionSettings));
    assert.equal(s.profiles.snapshot().effort, 'xhigh');
    s.context.extensionSettings.connectionManager.profiles[1].model = 'other-plain';
    assert.equal(s.profiles.snapshot().effort, '');
});

test('save rejects wrong profile, unsupported effort and other APIs without writing', () => {
    const s = setup();
    assert.throws(() => s.profiles.save('b', 'plain-model', 'high', models), /현재 선택/);
    assert.throws(() => s.profiles.save('a', 'gemini-x', 'ultra', models), /지원하지/);
    assert.throws(() => s.profiles.save('a', 'gemini-x', 'xhigh', models));
    assert.throws(() => s.profiles.save('other', 'gemini-x', 'low', models), /현재 선택/);
    assert.equal(s.writes(), 0); assert.equal(s.a.agyUsage, undefined); assert.equal(s.a.model, 'gemini-x-low');
    assert.deepEqual(s.profiles.snapshot().profiles.map(p => p.id), ['a', 'b']);
    s.connection.main = 'textgenerationwebui'; assert.equal(s.profiles.snapshot().current.isAgy, false);
    s.context.extensionSettings.disabledExtensions = ['connection-manager']; assert.deepEqual(s.profiles.snapshot().profiles, []);
});

test('request merge preserves JSON and YAML mappings, list bodies and unrelated fields', () => {
    const yaml = { parse(text) { assert.equal(text, 'top_k: 20 # comment'); return { top_k: 20 }; } };
    assert.deepEqual(JSON.parse(mergeEffort('{"top_k":20,"agy_bridge":{"keep":true}}', 'low')), { top_k: 20, agy_bridge: { keep: true, effort: 'low' } });
    assert.deepEqual(JSON.parse(mergeEffort('top_k: 20 # comment', 'high', yaml)), { top_k: 20, agy_bridge: { effort: 'high' } });
    assert.deepEqual(JSON.parse(mergeEffort('[{"top_k":20},{"keep":true}]', 'medium')), { top_k: 20, keep: true, agy_bridge: { effort: 'medium' } });
    assert.throws(() => mergeEffort('[1]', 'low'), /객체/);
});

test('chat and background requests carry their own effort; other endpoints are untouched', async () => {
    const s = setup(); await s.profiles.select('b'); s.profiles.save('b', 'plain-model', 'max', models);
    const events = new EventEmitter(), types = { CHAT_COMPLETION_SETTINGS_READY: 'settings', CONNECTION_PROFILE_LOADED: 'loaded' };
    const chatService = { async sendRequest(data) { return data; } };
    const connectionService = { async sendRequest(id, prompt, maxTokens, custom, overrides) {
        const profile = s.context.extensionSettings.connectionManager.profiles.find(p => p.id === id);
        return chatService.sendRequest({ chat_completion_source: 'custom', custom_url: profile['api-url'], model: profile.model, custom_include_body: '{"keep":true}', ...overrides });
    } };
    const dispose = installProfileRequests({ profiles: s.profiles, eventSource: events, eventTypes: types, connectionService, chatService });
    const normal = { chat_completion_source: 'custom', custom_url: url, model: 'plain-model', custom_include_body: '' };
    events.emit('settings', normal); assert.equal(JSON.parse(normal.custom_include_body).agy_bridge.effort, 'max');
    const [a, b, other] = await Promise.all(['a', 'b', 'other'].map(id => connectionService.sendRequest(id, '', 10)));
    assert.deepEqual(JSON.parse(a.custom_include_body), { keep: true, agy_bridge: { effort: 'low' } });
    assert.equal(JSON.parse(b.custom_include_body).agy_bridge.effort, 'max');
    assert.equal(other.custom_include_body, '{"keep":true}');
    assert.ok([a, b, other].every(x => Object.getOwnPropertySymbols(x).length === 0));
    // An unsaved plain model sends nothing extra, so the bridge default still applies.
    const unsaved = { chat_completion_source: 'custom', custom_url: url, model: 'plain-unknown', custom_include_body: '' };
    events.emit('settings', unsaved); assert.equal(unsaved.custom_include_body, '');
    dispose();
});
