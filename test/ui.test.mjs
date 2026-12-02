import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { modelGroups, modelForm, resolveSelection } from '../models.mjs';
import { quotaPeriods } from '../floating.mjs';
import { statsHtml, historyTableHtml, quotaHtml, monitorHtml, rangeRecords } from '../view.mjs';
const models = ['high', 'medium', 'low', 'xhigh'].map(level => ({ id: 'gemini-example-' + level, name: 'Gemini Example (' + level + ')' }));
test('model families and reasoning resolve to valid CLI IDs', () => {
    assert.equal(modelGroups([{ id: 'agy-default' }, ...models]).length, 1);
    assert.equal(modelGroups(models)[0].name, 'Gemini Example');
    assert.equal(modelForm({ models, status: { defaultModel: 'gemini-example-low', thinkingLevel: 'auto' } }).effort, 'low');
    assert.deepEqual(resolveSelection(models, 'gemini-example', 'xhigh'), { defaultModel: 'gemini-example-xhigh', thinkingLevel: 'xhigh' });
    assert.throws(() => resolveSelection(models, 'gemini-example', 'max'));
    assert.equal(modelForm({ models: [], status: null }).group, undefined);
});
test('quota selection never uses another pool when selected data is absent', () => {
    const claude = { name: 'Claude and GPT models', buckets: [{ window: '5h', remaining_fraction: .6 }] };
    const gemini = { name: 'Gemini Models', buckets: [{ window: '5h', remaining_fraction: .9 }] };
    assert.deepEqual(quotaPeriods({ data: { groups: [claude, gemini] } }).values, { '5h': 90 });
    assert.deepEqual(quotaPeriods({ data: { groups: [claude, gemini] } }, 'claude-gpt').values, { '5h': 60 });
    assert.deepEqual(quotaPeriods({ data: { groups: [gemini] } }, 'claude-gpt').values, {});
});
test('period cards total retained records and open a per-request table like Codex Usage', () => {
    const now = Date.now();
    const history = [
        { at: new Date(now - 60000).toISOString(), model: 'gemini-a-high', success: true, promptTokens: 80, completionTokens: 20, thinkingTokens: 5, cachedTokens: 40, totalTokens: 100 },
        { at: new Date(now - 6 * 3600000).toISOString(), model: 'claude-b-low', success: true, promptTokens: 150, completionTokens: 50, totalTokens: 200 },
        { at: new Date(now - 8 * 86400000).toISOString(), model: 'gemini-a-high', success: false, error: '<script>bad</script>' },
        { at: new Date(now - 9 * 86400000).toISOString(), model: 'gemini-a-high', success: true, totalTokens: 300 },
    ];
    const values = [...statsHtml({ history }, null, now).matchAll(/ag-stat-value">([^<]+)</g)].map(match => match[1]);
    assert.deepEqual(values, ['100', '300', '600']);
    assert.match(statsHtml({ history }, '7d', now), /data-history="7d" aria-expanded="true"/);
    assert.equal(rangeRecords({ history }, '5h', now).length, 1);
    const table = historyTableHtml({ history }, 'all', now);
    assert.equal((table.match(/<tr class/g) || []).length, 4);
    assert.match(table, /입력 <b>230<\/b>.*출력 <b>70<\/b>.*추론 <b>5<\/b>.*캐시 <b>40<\/b>/s);
    assert.doesNotMatch(table, /<script>/);
    assert.match(historyTableHtml({ history }, '5h', now), /gemini-a-high/);
    assert.match(historyTableHtml({ history: [] }, '5h', now), /요청 기록이 없습니다/);
    assert.match(statsHtml({ history: [{ at: new Date(now).toISOString(), success: true }] }, null, now), /미제공/);
    assert.doesNotMatch(statsHtml({ history: [{ at: new Date(now).toISOString(), success: false }] }, null, now), /미제공/);
});
test('quota, running task and failure summaries render safely', () => {
    const quota = { data: { groups: [{ displayName: 'Gemini <Models>', buckets: [{ window: '5h', remaining_fraction: .12, reset_time: new Date(Date.now() + 3600000).toISOString() }, { window: 'weekly', remaining_fraction: .5 }] }] } };
    const html = quotaHtml(quota);
    assert.match(html, /Gemini &lt;Models&gt;/); assert.match(html, /12%/); assert.match(html, /class="low"/); assert.match(html, /후 리셋/);
    assert.match(quotaHtml({ error: '조회 실패', ...quota }), /마지막으로 성공한 값/);
    assert.match(monitorHtml({ activeTasks: [{ phase: 'writing', model: 'm', startedAt: new Date().toISOString() }] }, null), /답변 작성 중/);
    assert.match(monitorHtml({}, { history: [{ at: new Date().toISOString(), success: false, error: '<b>x</b>' }] }), /&lt;b&gt;x/);
    assert.equal(monitorHtml({}, { history: [{ at: new Date().toISOString(), success: true }] }), '');
});
test('installable manifest files exist and Usage has no standalone generation controls', async () => {
    const manifest = JSON.parse(await fs.readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
    assert.equal(manifest.display_name, 'AGY Usage');
    for (const file of [manifest.js, manifest.css]) await fs.access(new URL('../' + file.split('?')[0], import.meta.url));
    const panel = await fs.readFile(new URL('../panel.mjs', import.meta.url), 'utf8');
    const index = await fs.readFile(new URL('../index.js', import.meta.url), 'utf8');
    assert.doesNotMatch(panel + index, /images\/generate|images\/upload/);
    assert.match(panel, /data-action="image-connect"/);
    assert.match(index, /sd_auto_url/);
    assert.match(panel, /aria-label="닫기"/);
    for (const file of ['index.js', 'panel.mjs', 'profiles.mjs', 'view.mjs', 'models.mjs', 'floating.mjs']) {
        const text = await fs.readFile(new URL('../' + file, import.meta.url), 'utf8');
        for (const match of text.matchAll(/\?v=([\d.]+)/g)) assert.equal(match[1], manifest.version, `${file} cache version`);
    }
});
