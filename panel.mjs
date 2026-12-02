import { esc, pct, icon, level, clock, alertBox, loading, section, quotaHtml, statsHtml, historyTableHtml, monitorHtml } from './view.mjs?v=2.2.0';
import { modelGroups, effortOptions, resolveSelection } from './models.mjs?v=2.2.0';
import { mountFloating, quotaPeriods, quotaGroupChoices } from './floating.mjs?v=2.2.0';
import { suffixEffort } from './profiles.mjs?v=2.2.0';

export const VERSION = '2.2.0';
const effortLabel = value => value === 'auto' ? '자동' : value || '—';
const groupOf = (models, id) => modelGroups(models).find(group => group.variants.some(variant => variant.id === id));
function pickEffort(group, wanted) {
    const options = effortOptions(group);
    return options.includes(wanted) ? wanted : options.includes('high') ? 'high' : options[0];
}

export function mount({ api, connect, connectImage, profiles = null, target = document.body }) {
    const state = { status: null, usage: null, models: [], quota: null, error: '', busy: false, modelsBusy: false, modelsError: '', modelsAt: null,
        historyOpen: null, openDetails: new Set(), profileBusy: false, profileForm: null, listEffort: null };

    // 확장 설정 서랍: 요약 + 자세히 보기
    const drawer = document.createElement('div'); drawer.id = 'ag_usage_drawer'; drawer.className = 'inline-drawer ag-drawer';
    drawer.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header"><b class="ag-drawer-title"><span class="ag-dot" data-ag-dot></span>AGY Usage</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
        <div class="inline-drawer-content"><div class="ag-mini">
            <div class="ag-mini-head"><span data-ag-mini-state>연결 확인 중…</span><small data-ag-mini-group></small></div>
            <div class="ag-mini-meters" data-ag-mini-meters></div>
            <small class="ag-mini-time" data-ag-mini-time></small>
            <div class="ag-mini-actions"><button type="button" class="menu_button" data-ag-open>자세히 보기</button><button type="button" class="menu_button" data-ag-refresh>새로고침</button></div>
            <label class="checkbox_label ag-mini-check"><input type="checkbox" data-ag-floating><span>플로팅 잔량 표시</span></label>
        </div></div>`;
    (document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings') || target).append(drawer);

    // 마법봉 메뉴: 다른 항목과 같은 div 구조
    const menu = document.createElement('div'); menu.id = 'ag_menu_item'; menu.className = 'list-group-item flex-container flexGap5 interactable'; menu.tabIndex = 0;
    menu.innerHTML = '<div class="fa-solid fa-gauge extensionsMenuExtensionButton"></div><span>AGY Usage</span><span class="ag-menu-val"></span>';
    document.querySelector('#extensionsMenu')?.append(menu);

    const dialog = document.createElement('dialog'); dialog.id = 'ag_overlay'; dialog.className = 'ag-dialog'; dialog.setAttribute('aria-label', 'AGY Usage');
    dialog.innerHTML = `<div class="ag-modal-head"><span class="ag-dot" data-ag-dot></span><b>AGY Usage</b><span class="ag-ver" data-ag-ver>v${VERSION}</span>
        <button class="menu_button ag-icon ag-close" id="ag_cli_close" title="닫기" aria-label="닫기">${icon('fa-xmark')}</button></div><div class="ag-modal-body"></div>`;
    target.append(dialog);
    const content = dialog.querySelector('.ag-modal-body');

    // mountFloating은 저장된 잔량이 있으면 만드는 도중에 onQuota를 부르므로, 할당 전에는 그리지 않는다.
    let floating = null;
    floating = mountFloating({ api, canFetch: () => Boolean(state.status?.available), onOpen: () => open(),
        onQuota: quota => { state.quota = quota; if (floating) render(); } });

    // ── 현재 값 ───────────────────────────────────────────────
    const profileState = () => profiles?.snapshot();
    function currentModel() {
        const current = profileState()?.current;
        return current?.isAgy && current.model ? current.model : state.status?.defaultModel || '';
    }
    function currentEffort() {
        const current = profileState()?.current;
        if (current?.isAgy && current.model) return current.effort || suffixEffort(current.model) || state.status?.thinkingLevel || 'auto';
        return suffixEffort(state.status?.defaultModel) || state.status?.thinkingLevel || 'auto';
    }
    function floatValues() {
        const settings = floating.settings();
        const { values, group } = quotaPeriods(state.quota, settings.group);
        return { settings, values, group, shown: ['5h', '7d'].filter(key => settings.period === 'both' || settings.period === key) };
    }

    // ── 화면 조각 ─────────────────────────────────────────────
    function viewHero(s) {
        const ok = s?.available && s.authState !== 'check-required';
        const title = !s ? '연결 확인 중…' : !s.available ? '공식 AGY CLI 확인 필요' : s.authState === 'check-required' ? 'AGY 계정 확인 필요' : 'AGY CLI 연결됨';
        const p = profileState();
        const meta = [p?.current.name ? esc(p.current.name) : '', currentModel() ? `<span class="ag-mono">${esc(currentModel())}</span>` : '',
            `추론 ${esc(effortLabel(currentEffort()))}`, s?.cliVersion ? `CLI ${esc(s.cliVersion)}` : ''].filter(Boolean).join(' · ');
        const image = s?.apiUrl?.replace(/\/v1$/, '') || '';
        return `<div class="ag-box ag-hero ${ok ? 'ok' : ''}">
            <div class="ag-hero-top">
                <span class="ag-dot" data-level="${ok ? 'ok' : s?.available ? 'idle' : s ? 'down' : 'idle'}"></span>
                <div class="ag-hero-text"><b>${title}</b><span class="ag-hero-meta">${meta}</span></div>
                <button class="menu_button ag-icon" data-action="refresh" title="새로고침" aria-label="새로고침" ${state.busy ? 'disabled' : ''}>${icon('fa-rotate', state.busy ? 'fa-spin' : '')}</button>
            </div>
            ${s?.profileError ? alertBox(esc(s.profileError)) : ''}
            ${s?.apiUrl ? `<div class="ag-endpoints">
                <span class="ag-ep-label">대화</span><code id="ag_chat_url" title="${esc(s.apiUrl)}">${esc(s.apiUrl)}</code>
                <button class="menu_button ag-btn" data-action="connect" title="API 연결 화면에 Custom(OpenAI 호환)·주소·모델을 자동 입력">${icon('fa-plug')}연결</button>
                <span class="ag-ep-label">이미지</span><code id="ag_image_url" title="${esc(image)}">${esc(image)}</code>
                <button class="menu_button ag-btn" data-action="image-connect" title="이미지 생성 확장에 AUTOMATIC1111 주소 입력" ${s.capabilities?.images ? '' : 'disabled'}>${icon('fa-plug')}연결</button>
            </div>` : ''}
        </div>`;
    }
    function viewModels() {
        if (state.modelsBusy && !state.models.length) return loading();
        const groups = modelGroups(state.models), current = groupOf(state.models, currentModel());
        const effort = pickEffort(current, state.listEffort || currentEffort());
        const list = groups.map(group => {
            const on = group.key === current?.key;
            const efforts = effortOptions(group).filter(value => value !== 'auto');
            return `<button type="button" class="ag-model ${on ? 'is-current' : ''}" data-model="${esc(group.key)}" role="radio" aria-checked="${on}" title="${on ? '사용 중' : '눌러서 현재 대화 연결에 입력'}">
                <span class="ag-radio"></span><span class="ag-model-id">${esc(group.name)}</span>
                <span class="ag-model-badges">${efforts.length ? `<span class="ag-badge">${esc(efforts.join(' · '))}</span>` : ''}</span></button>`;
        }).join('');
        const note = `${state.modelsAt ? `CLI 목록 · ${esc(clock(state.modelsAt))}` : 'CLI 목록 조회 전'} · 눌러서 현재 대화 연결에 입력`;
        return `${state.modelsError ? alertBox(`모델 조회 실패: ${esc(state.modelsError)}${groups.length ? ' · 마지막 목록을 유지합니다.' : ''}`) : ''}
            ${list ? `<div class="ag-models" role="radiogroup" aria-label="모델">${list}</div>` : '<div class="ag-muted ag-empty">아직 모델 목록이 없습니다. CLI 로그인 후 새로고침하세요.</div>'}
            ${current ? `<label class="ag-field ag-inline-field"><span>추론 단계</span><select class="text_pole" id="ag-model-effort">${effortOptions(current).map(value => `<option value="${esc(value)}" ${value === effort ? 'selected' : ''}>${esc(effortLabel(value))}</option>`).join('')}</select></label>` : ''}
            ${currentModel() && !current ? `<div class="ag-note">목록에 없는 모델 사용 중: <span class="ag-mono">${esc(currentModel())}</span></div>` : ''}
            <div class="ag-note">${note}</div>`;
    }
    function profileForm(p) {
        const groups = modelGroups(state.models), saved = groupOf(state.models, p.model);
        const key = state.profileForm?.key ?? saved?.key ?? (p.model || '');
        const group = groups.find(value => value.key === key);
        const effort = group ? pickEffort(group, state.profileForm?.effort ?? (p.effort || state.status?.thinkingLevel)) : (state.profileForm?.effort ?? (p.effort || 'auto'));
        return { groups, key, group, effort, options: group ? effortOptions(group) : suffixEffort(key) ? [suffixEffort(key)] : ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] };
    }
    function viewProfiles() {
        const p = profileState(), f = profileForm(p);
        const disabled = !p.id || state.profileBusy;
        return `<div class="ag-profile-box"><div class="ag-sub-head">${icon('fa-sliders')}연결 프로필별 설정</div>
            <label class="ag-field"><span>연결 프로필</span><select class="text_pole" id="ag-profile" ${state.profileBusy || !p.profiles.length ? 'disabled' : ''}>
                <option value="" disabled ${!p.id ? 'selected' : ''}>${p.profiles.length ? 'AGY 연결 프로필 선택' : '저장된 AGY 연결 프로필 없음'}</option>
                ${p.profiles.map(v => `<option value="${esc(v.id)}" ${v.id === p.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
            <div class="ag-form2">
                <label class="ag-field"><span>모델</span><select class="text_pole" id="ag-profile-model" ${disabled || !f.groups.length ? 'disabled' : ''}>
                    ${f.group || !f.key ? '' : `<option value="${esc(f.key)}" selected>${esc(f.key)}</option>`}
                    ${f.groups.map(group => `<option value="${esc(group.key)}" ${group.key === f.key ? 'selected' : ''}>${esc(group.name)}</option>`).join('')}</select></label>
                <label class="ag-field"><span>추론 단계</span><select class="text_pole" id="ag-profile-effort" ${disabled ? 'disabled' : ''}>
                    ${f.options.map(value => `<option value="${esc(value)}" ${value === f.effort ? 'selected' : ''}>${esc(effortLabel(value))}</option>`).join('')}</select></label>
            </div>
            <button class="menu_button ag-btn ag-profile-save" data-action="profile-save" ${disabled ? 'disabled' : ''}>${state.profileBusy ? '프로필 전환 중…' : '이 프로필에 저장'}</button>
            <div class="ag-note">${p.profiles.length ? '선택한 프로필에만 저장되고 바로 적용됩니다. 프로필을 바꾸면 모델과 추론이 함께 바뀝니다.' : '위의 대화 연결을 누른 뒤 SillyTavern API 화면에서 연결 프로필로 한 번 저장하세요.'}</div></div>
            <div class="ag-profile-active"><b>현재 적용</b><div>${p.current.isAgy ? `${esc(p.current.name || '프로필 없이 연결')}<small>${esc(p.current.model)} · 추론 ${esc(effortLabel(p.current.effort || currentEffort()))}</small>` : '다른 API 연결 사용 중'}</div></div>
            ${p.id && p.current.isAgy && !p.current.matches ? '<div class="ag-note">현재 API 설정의 모델이 프로필과 다릅니다. 이 프로필에 저장하거나 SillyTavern에서 프로필을 다시 불러오세요.</div>' : ''}`;
    }
    function viewSettings(s) {
        const f = floating.settings();
        return `<details class="ag-details" data-section="settings" ${state.openDetails.has('settings') ? 'open' : ''}>
            <summary>${icon('fa-gear')}설정${icon('fa-chevron-down', 'ag-chev')}</summary>
            <div class="ag-details-body">
                ${profiles ? viewProfiles() + '<div class="ag-divider"></div>' : ''}
                <div class="ag-sub-head">${icon('fa-thumbtack')}플로팅 잔량</div>
                <label class="ag-check"><input id="ag_cli_floating" type="checkbox" ${f.enabled ? 'checked' : ''}>화면에 잔량 표시</label>
                <div class="ag-form2">
                    <label class="ag-field"><span>표시할 잔량</span><select class="text_pole" id="ag_cli_float_group">${quotaGroupChoices.map(group => `<option value="${group.id}" ${group.id === f.group ? 'selected' : ''}>${esc(group.name)}</option>`).join('')}</select></label>
                    <label class="ag-field"><span>기간</span><select class="text_pole" id="ag_cli_float_period">${[['both', '5h + 7d'], ['5h', '5h만'], ['7d', '7d만']].map(([v, l]) => `<option value="${v}" ${f.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
                    <label class="ag-field"><span>위치</span><select class="text_pole" id="ag_cli_float_corner">${[['rt', '오른쪽 위'], ['lt', '왼쪽 위'], ['rb', '오른쪽 아래'], ['lb', '왼쪽 아래']].map(([v, l]) => `<option value="${v}" ${f.corner === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
                </div>
                <div class="ag-note">Claude와 GPT는 같은 잔량을 공유합니다 · 플로팅은 끌어서 옮길 수 있어요 · 이 브라우저에만 저장 · 마법봉 메뉴 숫자도 같은 설정을 따름</div>
                <div class="ag-divider"></div>
                <div class="ag-actions">
                    <button class="menu_button ag-btn" data-action="reset" ${!s?.canManage ? 'disabled title="SillyTavern 관리자 계정만 초기화할 수 있습니다"' : 'title="이 확장의 토큰 사용 기록만 지웁니다 (공식 잔량·CLI 대화는 유지)"'}>${icon('fa-eraser')}사용량 기록 초기화</button>
                </div>
            </div></details>`;
    }
    function draw() {
        const s = state.status, { settings, values, group, shown } = floatValues();
        const failed = Boolean(state.quota?.error) || (s && !s.available);
        // 머리글·서랍·마법봉 메뉴
        const head = !s ? 'idle' : !s.available ? 'down' : s.authState === 'check-required' ? 'idle' : 'ok';
        for (const dot of [...dialog.querySelectorAll('.ag-modal-head [data-ag-dot]'), drawer.querySelector('[data-ag-dot]')]) dot.dataset.level = head;
        dialog.querySelector('[data-ag-ver]').textContent = `v${VERSION}`;
        menu.querySelector('.ag-menu-val').textContent = s?.active ? '실행 중' : !s?.available ? (s ? '미연결' : '') : shown.map(key => `${key} ${pct(values[key])}`).join(' · ');
        drawer.querySelector('[data-ag-mini-state]').textContent = state.busy && !s ? '연결 확인 중…' : !s ? '연결 확인 필요' : !s.available ? 'CLI 확인 필요' : s.active ? 'AGY 작업 진행 중' : 'AGY CLI 연결됨';
        drawer.querySelector('[data-ag-mini-group]').textContent = group;
        const bar = (label, value) => `<div class="ag-q"><span class="ag-q-label">${label}</span><div class="ag-bar"><i class="${level(value)}" style="width:${value ?? 0}%"></i></div><b class="ag-q-pct ${level(value)}">${pct(value)}</b></div>`;
        drawer.querySelector('[data-ag-mini-meters]').innerHTML = bar('5시간', values['5h']) + bar('주간', values['7d']);
        drawer.querySelector('[data-ag-mini-time]').textContent = state.quota?.checkedAt ? `${state.quota.error ? '마지막 성공 값 · ' : ''}조회 ${clock(state.quota.checkedAt)}` : '';
        drawer.querySelector('[data-ag-refresh]').disabled = state.busy;
        drawer.querySelector('[data-ag-floating]').checked = settings.enabled;
        if (!dialog.open) return;
        const err = state.error || s?.error;
        content.innerHTML = `${viewHero(s)}
            <div class="ag-live-monitor">${monitorHtml(s, state.usage)}</div>
            ${err ? alertBox(esc(err)) : ''}
            ${s?.available && s.authState === 'check-required' ? alertBox('PC 터미널에서 <code>agy usage --json</code>을 실행해 로그인·계정 확인을 완료한 뒤 새로고침하세요.') : ''}
            ${section('fa-gauge-high', '공식 구독 잔량', `<div class="ag-quota-content">${quotaHtml(state.quota)}</div>`,
                `${state.quota?.checkedAt ? `조회 ${esc(clock(state.quota.checkedAt))}` : ''}<button class="menu_button ag-icon" data-action="quota" title="잔량 새로고침" aria-label="잔량 새로고침">${icon('fa-rotate')}</button>`)}
            ${section('fa-coins', '토큰 사용량', `<div class="ag-live-totals">${statsHtml(state.usage, state.historyOpen)}</div><div class="ag-live-history">${state.historyOpen && state.usage ? historyTableHtml(state.usage, state.historyOpen) : ''}</div>`, '눌러서 상세 보기')}
            ${section('fa-microchip', '모델', viewModels(), `<button class="menu_button ag-icon" data-action="models" title="모델 목록 다시 조회" aria-label="모델 다시 조회">${icon('fa-rotate', state.modelsBusy ? 'fa-spin' : '')}</button>`)}
            ${viewSettings(s)}`;
    }
    // innerHTML을 다시 쓰므로 스크롤 위치와 포커스를 보존한다.
    function render() {
        // 펼침 상태는 화면에서 직접 읽는다 (toggle 이벤트보다 다시 그리기가 먼저 올 수 있음).
        for (const details of content.querySelectorAll('details[data-section]')) state.openDetails[details.open ? 'add' : 'delete'](details.dataset.section);
        const focused = content.contains(document.activeElement) ? document.activeElement.id : '';
        const scroll = content.scrollTop, tableScroll = content.querySelector('.ag-table-wrap')?.scrollTop, modelScroll = content.querySelector('.ag-models')?.scrollTop;
        draw();
        if (focused) content.querySelector(`#${CSS.escape(focused)}`)?.focus({ preventScroll: true });
        content.scrollTop = scroll;
        if (tableScroll != null && content.querySelector('.ag-table-wrap')) content.querySelector('.ag-table-wrap').scrollTop = tableScroll;
        if (modelScroll != null && content.querySelector('.ag-models')) content.querySelector('.ag-models').scrollTop = modelScroll;
    }
    async function refresh(force = false) {
        if (state.busy) return;
        state.busy = true; render();
        try {
            const [status, usage] = await Promise.all([api('/status' + (force ? '?refresh=1' : '')), api('/usage')]);
            profiles?.setEndpoint(status.apiUrl);
            state.status = status; state.usage = usage; state.error = '';
        } catch (error) { state.error = error.message; }
        finally { state.busy = false; render(); }
        if (state.status?.available && (force || !state.quota)) void floating.refresh(force);
    }
    async function loadModels(force = false) {
        if (state.modelsBusy || !state.status?.available) return;
        state.modelsBusy = true; render();
        try {
            const data = await api('/models' + (force ? '?refresh=1' : ''));
            state.models = data.models || []; state.modelsError = data.error || ''; state.modelsAt = data.fetchedAt || Date.now();
        } catch (error) { state.modelsError = error.message; }
        finally { state.modelsBusy = false; render(); }
    }
    let syncing = false;
    async function sync() {
        if (syncing || state.busy || document.hidden || !dialog.open) return;
        syncing = true;
        try { [state.status, state.usage] = await Promise.all([api('/status'), api('/usage')]); partial(); }
        catch { /* 다음 주기에 다시 시도 */ } finally { syncing = false; }
    }
    function partial() {
        const monitor = content.querySelector('.ag-live-monitor'), totals = content.querySelector('.ag-live-totals'), history = content.querySelector('.ag-live-history');
        if (monitor) monitor.innerHTML = monitorHtml(state.status, state.usage);
        if (totals) totals.innerHTML = statsHtml(state.usage, state.historyOpen);
        if (history) {
            const scroll = history.querySelector('.ag-table-wrap')?.scrollTop;
            history.innerHTML = state.historyOpen && state.usage ? historyTableHtml(state.usage, state.historyOpen) : '';
            if (scroll != null && history.querySelector('.ag-table-wrap')) history.querySelector('.ag-table-wrap').scrollTop = scroll;
        }
        const { values, shown } = floatValues(), s = state.status;
        menu.querySelector('.ag-menu-val').textContent = s?.active ? '실행 중' : !s?.available ? '미연결' : shown.map(key => `${key} ${pct(values[key])}`).join(' · ');
    }

    // 모델 목록 선택: 현재 대화 연결에 입력하고, 관리자면 브리지 기본 모델·추론도 저장
    async function useModel(key, effort) {
        const group = modelGroups(state.models).find(value => value.key === key);
        if (!group) throw new Error('모델을 다시 선택하세요.');
        const choice = resolveSelection(state.models, key, pickEffort(group, effort));
        state.listEffort = null;
        if (state.status?.canManage) state.status = await api('/settings', choice);
        if (!state.status?.apiUrl) throw new Error('AGY 연결 주소를 확인하지 못했습니다. 새로고침하세요.');
        connect(state.status.apiUrl, choice.defaultModel);
        render();
    }

    async function open() {
        if (!dialog.open) dialog.showModal();
        render();
        await refresh();
        await loadModels();
    }
    for (const el of [menu, drawer.querySelector('[data-ag-open]')]) el.addEventListener('click', open);
    menu.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
    drawer.querySelector('[data-ag-refresh]').addEventListener('click', () => refresh(true));
    drawer.querySelector('[data-ag-floating]').addEventListener('change', event => { floating.configure({ enabled: event.target.checked }); render(); });
    dialog.querySelector('.ag-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    content.addEventListener('toggle', event => {
        const d = event.target; if (!d.matches?.('details[data-section]')) return;
        if (d.open) state.openDetails.add(d.dataset.section); else state.openDetails.delete(d.dataset.section);
    }, true);
    content.addEventListener('change', async event => {
        const id = event.target.id, value = event.target.value;
        try {
            if (id === 'ag-model-effort') { state.listEffort = value; return await useModel(groupOf(state.models, currentModel())?.key, value); }
            if (id === 'ag-profile' && value) {
                state.profileBusy = true; state.profileForm = null; render();
                try { await profiles.select(value); } finally { state.profileBusy = false; render(); }
                return;
            }
            if (id === 'ag-profile-model') {
                const group = modelGroups(state.models).find(g => g.key === value);
                state.profileForm = { key: value, effort: group ? pickEffort(group, content.querySelector('#ag-profile-effort')?.value) : 'auto' }; render(); return;
            }
            if (id === 'ag-profile-effort') { state.profileForm = { key: content.querySelector('#ag-profile-model')?.value, effort: value }; return; }
            if (id === 'ag_cli_floating') floating.configure({ enabled: event.target.checked });
            if (id === 'ag_cli_float_group') floating.configure({ group: value });
            if (id === 'ag_cli_float_period') floating.configure({ period: value });
            if (id === 'ag_cli_float_corner') floating.configure({ corner: value });
            if (id.startsWith('ag_cli_float')) render();
        } catch (error) { state.error = error.message; render(); }
    });
    content.addEventListener('click', async event => {
        const history = event.target.closest('[data-history]');
        if (history) { state.historyOpen = state.historyOpen === history.dataset.history ? null : history.dataset.history; render(); return; }
        try {
            const modelButton = event.target.closest('[data-model]');
            if (modelButton) {
                if (modelButton.getAttribute('aria-checked') !== 'true') await useModel(modelButton.dataset.model, state.listEffort || currentEffort());
                return;
            }
            const button = event.target.closest('[data-action]'); if (!button || button.disabled) return;
            const action = button.dataset.action;
            if (action === 'refresh') { await refresh(true); return await loadModels(true); }
            if (action === 'models') return await loadModels(true);
            if (action === 'quota') { await floating.refresh(true); return render(); }
            if (action === 'connect') {
                if (!currentModel()) throw new Error('모델 목록에서 모델을 먼저 선택하세요.');
                return connect(state.status.apiUrl, currentModel());
            }
            if (action === 'image-connect') return connectImage(state.status.apiUrl.replace(/\/v1$/, ''));
            if (action === 'profile-save') {
                const model = profiles.save(content.querySelector('#ag-profile').value, content.querySelector('#ag-profile-model').value, content.querySelector('#ag-profile-effort').value, state.models);
                state.profileForm = null; state.error = '';
                window.toastr?.success(`선택한 연결 프로필에 ${model}을(를) 저장했습니다.`, 'AGY Usage');
                return render();
            }
            if (action === 'reset') {
                if (!confirm('이 확장의 토큰 사용 기록을 초기화할까요? (공식 잔량·CLI 대화는 유지)')) return;
                state.usage = await api('/usage/reset', {}); state.historyOpen = null; return render();
            }
        } catch (error) { state.error = error.message; render(); }
    });

    const stopProfiles = profiles?.subscribe(() => { state.profileForm = null; state.error = ''; render(); });
    const timer = setInterval(sync, 5000);
    draw(); refresh();
    return { open, refresh, state, destroy() { stopProfiles?.(); clearInterval(timer); dialog.remove(); drawer.remove(); menu.remove(); document.getElementById('ag_float')?.remove(); } };
}
