import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { modelGroups, modelForm, resolveSelection } from '../models.mjs';
import { quotaPeriods } from '../floating.mjs';
import { usageSummaryHtml, historyHtml } from '../view.mjs';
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
test('usage periods and recent history reflect retained records without invented totals', () => {
    const now = Date.now(), history = [0, 6 * 3600000, 8 * 86400000].map((age, index) => ({ at: new Date(now - age).toISOString(), totalTokens: [100, 200, 300][index] }));
    assert.deepEqual([...usageSummaryHtml({ history }, now).matchAll(/<b>([^<]+)<\/b>/g)].map(match => match[1]), ['100', '300', '600']);
    assert.match(usageSummaryHtml({ history: [{ at: new Date().toISOString() }] }), />—</);
    assert.equal((historyHtml({ history: Array.from({ length: 12 }, () => ({ at: new Date().toISOString(), error: '<script>bad</script>' })) }).match(/<article/g) || []).length, 8);
    assert.doesNotMatch(historyHtml({ history: [{ error: '<script>bad</script>' }] }), /<script>/);
});
test('installable manifest files exist and Usage has no standalone generation controls', async () => {
    const manifest = JSON.parse(await fs.readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
    assert.equal(manifest.display_name, 'AGY Usage');
    for (const file of [manifest.js, manifest.css]) await fs.access(new URL('../' + file.split('?')[0], import.meta.url));
    const layout = await fs.readFile(new URL('../layout.mjs', import.meta.url), 'utf8');
    const index = await fs.readFile(new URL('../index.js', import.meta.url), 'utf8');
    assert.doesNotMatch(layout + index, /data-ag-image|images\/generate|images\/upload/);
    assert.match(layout, /data-ag-cli="image-connect"/);
    assert.match(index, /sd_auto_url/);
    assert.match(index, /aria-label="닫기"/);
});
