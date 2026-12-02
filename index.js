import { modelForm, effortOptions, resolveSelection } from './models.mjs?v=2.1.3';

import { renderBody } from './layout.mjs?v=2.1.3';
import { monitorHtml, historyHtml, quotaHtml, usageSummaryHtml } from './view.mjs?v=2.1.3';

import { mountFloating } from './floating.mjs?v=2.1.3';

const API = '/api/plugins/ag-bridge';
const state = { tab: 'status', status: null, models: [], usage: null, quota: null, error: '', checking: false, modelSelection: null };
const ctx = () => SillyTavern.getContext();
const headers = () => ctx().getRequestHeaders();
const message = (kind, text) => window.toastr?.[kind]?.(text, 'AGY Usage');
const panel = () => document.getElementById('ag_usage_panel');
let floating;

async function api(route, body) {
    const res = await fetch(API + route, { method: body === undefined ? 'GET' : 'POST', headers: headers(), body: body === undefined ? undefined : JSON.stringify(body) });
    let data; try { data = await res.json(); } catch { throw new Error('서버 응답을 읽지 못했습니다.'); }
    if (!res.ok || data.ok === false) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
}

function renderLive() {
    const root = panel(); if (!root) return;
    const monitor = root.querySelector('.ag-live-monitor'), history = root.querySelector('.ag-live-history');
    if (monitor) monitor.innerHTML = monitorHtml(state.status, state.usage);
    if (history) history.innerHTML = historyHtml(state.usage);
    const totals = root.querySelector('.ag-live-totals'), historyCount = root.querySelector('.ag-history-count');
    if (totals) totals.innerHTML = usageSummaryHtml(state.usage);
    if (historyCount) historyCount.textContent = (state.usage?.history?.length || 0) + '건';
    const menuValue = document.querySelector('#ag_menu_item .ag-menu-val');
    if (menuValue) menuValue.textContent = state.status?.active ? '실행 중' : state.status?.available ? 'CLI' : '미연결';
}
function render() {
    const root = panel(); if (!root) return;
    const details = new Set([...root.querySelectorAll('details[open]')].map(item => item.dataset.section));
    state.floating = floating?.settings() || { enabled: true, period: 'both', corner: 'rb' };
    root.querySelector('.ag-body').innerHTML = renderBody(state, details);
    renderLive();
}
let syncing = false;
async function syncLocal() {
    if (syncing || state.checking || document.hidden || !panel()?.getClientRects().length) return;
    syncing = true;
    try {
        [state.status, state.usage] = await Promise.all([api('/status'), api('/usage')]);
        renderLive();
        const note = panel()?.querySelector('.ag-sync-note'); if (note) note.textContent = '방금 갱신 · 5초 간격';
    } catch {
        const note = panel()?.querySelector('.ag-sync-note'); if (note) note.textContent = '상태 갱신 실패 · 다시 시도 중';
    } finally { syncing = false; }
}

async function refresh(force = false) {
    if (state.checking) return;
    state.checking = true; render();
    try {
        state.status = await api('/status' + (force ? '?refresh=1' : ''));
        state.usage = await api('/usage');
        if (state.status.available && (!state.models.length || force)) {
            const data = await api('/models' + (force ? '?refresh=1' : '')); state.models = data.models;
            if (data.error) state.error = data.error;
        }

    } catch (error) { state.error = error.message; }
    finally { state.checking = false; render(); }
}

function chosenSettings() {
    return resolveSelection(state.models, document.getElementById('ag_cli_model').value, document.getElementById('ag_cli_effort').value);
}
async function saveSettings() {
    const choice = chosenSettings();
    state.checking = true; render();
    try { state.status = await api('/settings', choice); state.modelSelection = null; return choice; }
    finally { state.checking = false; }
}

async function action(name) {
    try {
        switch (name) {
            case 'image-connect': {
                if (!$('#sd_auto_url').length || !$('#sd_source').length) throw new Error('실리태번의 이미지 생성 확장을 먼저 켜세요.');
                $('#sd_auto_url').val(state.status.apiUrl.replace(/\/v1$/, '')).trigger('input');
                $('#sd_source').val('auto').trigger('change');
                message('success', '이미지 생성 확장의 AUTOMATIC1111 주소를 입력했습니다. 연결 확인 후 사용하세요.'); break;
            }
            case 'connect': {
                const choice = state.modelSelection ? await saveSettings() : chosenSettings();
                const set = (selector, value) => { const input = $(selector); if (!input.length) throw new Error('API 연결 화면을 찾지 못했습니다.'); input.val(value).trigger('input').trigger('change'); };
                set('#main_api', 'openai'); set('#chat_completion_source', 'custom');
                set('#custom_api_url_text', state.status.apiUrl); set('#custom_model_id', choice.defaultModel);
                render(); message('success', 'API 연결 설정을 입력했습니다. 연결한 뒤 연결프로필로 저장하세요.'); break;
            }
            case 'refresh': state.error = ''; await refresh(true); break;
            case 'quota': state.checking = true; render(); await floating.refresh(true); state.status = await api('/status'); state.checking = false; render(); break;
            case 'models': { const result = await api('/models?refresh=1'); state.models = result.models; state.error = result.error || ''; render(); break; }
            case 'save': await saveSettings(); render(); message('success', '모델과 추론 설정을 저장했습니다.'); break;
            case 'reset': if (confirm('이 확장의 로컬 작업 기록만 초기화할까요? 공식 잔량과 CLI 대화는 유지됩니다.')) { state.usage = await api('/usage/reset', {}); render(); } break;
        }
    } catch (error) { state.checking = false; state.error = error.message; render(); message('error', error.message); }
}

function openPopup() {
    const root = panel(); let dialog = document.getElementById('ag_overlay');
    if (!dialog) {
        dialog = document.createElement('dialog'); dialog.id = 'ag_overlay'; dialog.setAttribute('aria-label', 'AGY Usage');
        dialog.innerHTML = '<div class="ag-modal"><div class="ag-modal-head"><b>AGY Usage</b><button class="menu_button ag-icon" id="ag_cli_close" title="닫기" aria-label="닫기"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><div class="ag-modal-body"></div></div>';
        document.body.appendChild(dialog);
        dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('#ag_cli_close')) dialog.close(); });
        dialog.addEventListener('close', () => { document.getElementById('ag_cli_home').appendChild(root); root.classList.remove('in-modal'); });
    }
    if (!dialog.open) { dialog.querySelector('.ag-modal-body').appendChild(root); root.classList.add('in-modal'); dialog.showModal(); }
    refresh();
}

jQuery(async () => {
    $('#extensions_settings2').append('<div class="inline-drawer ag-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>AGY Usage</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content" id="ag_cli_home"><div id="ag_usage_panel"><div class="ag-body"></div></div></div></div>');
    const root = panel();
    root.addEventListener('click', event => { const tab = event.target.closest('[data-ag-tab]'); if (tab) { state.tab = tab.dataset.agTab; render(); return; } const button = event.target.closest('[data-ag-cli]'); if (button && !button.disabled) action(button.dataset.agCli); });
    root.addEventListener('change', event => {
        if (event.target.id === 'ag_cli_model') {
            const form = modelForm(state), group = form.groups.find(value => value.key === event.target.value), options = effortOptions(group);
            state.modelSelection = { key: group.key, effort: options.includes(form.effort) ? form.effort : options.includes('high') ? 'high' : options[0] }; render();
        }
        if (event.target.id === 'ag_cli_effort') state.modelSelection = { key: document.getElementById('ag_cli_model').value, effort: event.target.value };
        if (event.target.id === 'ag_cli_floating') floating.configure({ enabled: event.target.checked });
        if (event.target.id === 'ag_cli_float_group') floating.configure({ group: event.target.value });
        if (event.target.id === 'ag_cli_float_period') floating.configure({ period: event.target.value });
        if (event.target.id === 'ag_cli_float_corner') floating.configure({ corner: event.target.value });
    });
    const menu = $('<div class="list-group-item flex-container flexGap5 interactable" tabindex="0" id="ag_menu_item"><div class="fa-solid fa-gauge extensionsMenuExtensionButton"></div><span>AGY Usage</span><span class="ag-menu-val"></span></div>');
    menu.on('click', openPopup); menu.on('keydown', event => { if (event.key === 'Enter' || event.key === ' ') openPopup(); }); $('#extensionsMenu').append(menu);
    $('#ag_cli_home').parent().find('.inline-drawer-toggle').on('click', () => { if (!state.busy) refresh(); });
    // Quota is polled only for the user-enabled floating display; no generation is started here.
    await refresh();
    floating = mountFloating({ api, canFetch: () => Boolean(state.status?.available), onOpen: () => { state.tab = 'status'; render(); openPopup(); }, onQuota: quota => { state.quota = quota; const target = panel()?.querySelector('.ag-quota-content'); if (target) target.innerHTML = quotaHtml(quota); } });
    render();
    setInterval(syncLocal, 5000);
});
