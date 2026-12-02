const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem('ag-cli-' + key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem('ag-cli-' + key, JSON.stringify(value)); } catch {} };
const groupsOf = quota => (quota?.data?.command?.data ?? quota?.data?.data ?? quota?.data)?.groups;
export const quotaGroupChoices = [{ id: 'gemini', name: 'Gemini' }, { id: 'claude-gpt', name: 'Claude · GPT (공유 잔량)' }];
export function quotaPeriods(quota, selected = 'gemini') {
    const group = groupsOf(quota)?.find(value => {
        const key = `${value.name || ''} ${value.displayName || ''} ${(value.buckets || []).map(bucket => bucket.id || '').join(' ')}`;
        return selected === 'gemini' ? /gemini/i.test(key) : /claude|gpt|\b3p-/i.test(key);
    });
    const values = {};
    for (const bucket of group?.buckets || []) {
        const hint = String(bucket.window || bucket.id || bucket.name || '');
        const period = /week/i.test(hint) ? '7d' : /5h|five.hour/i.test(hint) ? '5h' : '';
        const raw = bucket.remainingFraction ?? bucket.remaining_fraction;
        if (period && typeof raw === 'number' && Number.isFinite(raw)) values[period] = Math.round(Math.max(0, Math.min(1, raw)) * 100);
    }
    return { group: group?.displayName || group?.name || quotaGroupChoices.find(value => value.id === selected)?.name || '', values };
}
export function mountFloating({ api, canFetch, onOpen, onQuota }) {
    let enabled = read('floating', true) !== false;
    let selectedGroup = read('float-group', 'gemini'); if (!quotaGroupChoices.some(value => value.id === selectedGroup)) selectedGroup = 'gemini';
    let period = read('float-period', 'both'); if (!['both', '5h', '7d'].includes(period)) period = 'both';
    let position = read('float-position', { corner: 'rb', dx: 16, dy: 160 });
    if (!['rb', 'rt', 'lb', 'lt'].includes(position?.corner) || !Number.isFinite(position.dx) || !Number.isFinite(position.dy)) position = { corner: 'rb', dx: 16, dy: 160 };
    let quota = read('quota-cache', null), error = '', busy = false, dragging = null, moved = false;
    if (!Array.isArray(groupsOf(quota))) quota = null;
    const element = document.createElement('div'); element.id = 'ag_float'; element.tabIndex = 0;
    element.setAttribute('role', 'button'); element.setAttribute('aria-label', 'AGY 잔량 보기');
    document.body.appendChild(element);
    function place(x, y) {
        if (element.hidden) return;
        const r = element.getBoundingClientRect(), viewport = window.visualViewport;
        const vw = viewport?.width || innerWidth, vh = viewport?.height || innerHeight;
        const ox = viewport?.offsetLeft || 0, oy = viewport?.offsetTop || 0;
        if (x == null) x = ox + (position.corner.includes('r') ? vw - r.width - position.dx : position.dx);
        if (y == null) y = oy + (position.corner.includes('b') ? vh - r.height - position.dy : position.dy);
        x = Math.max(ox + 8, Math.min(x, ox + vw - r.width - 8));
        y = Math.max(oy + 8, Math.min(y, oy + vh - r.height - 8));
        element.style.left = `${x}px`; element.style.top = `${y}px`;
        return { x: x - ox, y: y - oy, w: r.width, h: r.height, vw, vh };
    }
    function draw() {
        const { values, group } = quotaPeriods(quota, selectedGroup);
        const shown = ['5h', '7d'].filter(value => period === 'both' || period === value);
        const known = shown.map(key => values[key]).filter(value => value != null);
        const min = known.length ? Math.min(...known) : null;
        const level = error ? 'down' : min == null ? 'idle' : min <= 15 ? 'low' : min <= 40 ? 'mid' : 'ok';
        element.hidden = !enabled;
        element.innerHTML = `<span class="ag-float-dot" data-level="${level}"></span>${shown.map(key => `<span class="ag-float-window">${key}</span><span>${values[key] == null ? '—' : values[key] + '%'}</span>`).join('<span class="ag-float-sep">·</span>')}${error ? '<span aria-label="마지막 성공 값">↻</span>' : ''}`;
        element.classList.toggle('is-stale', Boolean(error));
        const checked = quota?.checkedAt ? new Date(quota.checkedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '미조회';
        element.title = `${group || 'AGY'} · 5시간 ${values['5h'] ?? '—'}% · 주간 ${values['7d'] ?? '—'}% 남음\n${error ? '마지막 성공 값 · ' + error : min == null ? '선택한 그룹의 잔량 정보 없음' : '조회 ' + checked}\n눌러서 현황 보기 · 끌어서 이동`;
        if (!dragging) place();
    }
    async function refresh(force = false) {
        if (busy || (!force && (!enabled || document.hidden)) || !canFetch()) return;
        busy = true;
        try {
            const next = await api('/quota' + (force ? '?refresh=1' : ''));
            if (next.error) throw new Error(next.error);
            const groups = groupsOf(next); if (!Array.isArray(groups)) throw new Error('잔량 형식을 확인할 수 없습니다.');
            // Persist quota metadata only, never CLI credentials or writing contents.
            quota = { data: { groups: groups.map(group => ({ name: group.name, displayName: group.displayName, buckets: (group.buckets || []).map(bucket => ({ name: bucket.name, window: bucket.window, id: bucket.id, remaining_fraction: bucket.remainingFraction ?? bucket.remaining_fraction, reset_time: bucket.resetTime || bucket.reset_time })) })) }, checkedAt: Date.now() };
            write('quota-cache', quota); error = ''; onQuota(quota);
        } catch (failure) { error = failure.message; onQuota({ error, ...(quota || {}) }); }
        finally { busy = false; draw(); }
    }
    function configure(update) {
        if ('enabled' in update) { enabled = Boolean(update.enabled); write('floating', enabled); }
        if (quotaGroupChoices.some(value => value.id === update.group)) { selectedGroup = update.group; write('float-group', selectedGroup); }
        if (['both', '5h', '7d'].includes(update.period)) { period = update.period; write('float-period', period); }
        if (['rb', 'rt', 'lb', 'lt'].includes(update.corner)) { position = { corner: update.corner, dx: 16, dy: update.corner.includes('b') ? 160 : 70 }; write('float-position', position); }
        draw(); if (enabled) void refresh();
    }
    element.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        moved = false; const r = element.getBoundingClientRect();
        dragging = { sx: event.clientX, sy: event.clientY, x: event.clientX - r.left, y: event.clientY - r.top };
        element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove', event => {
        if (!dragging || (!moved && Math.hypot(event.clientX - dragging.sx, event.clientY - dragging.sy) < 5)) return;
        moved = true; element.classList.add('is-dragging'); dragging.at = place(event.clientX - dragging.x, event.clientY - dragging.y);
    });
    const end = () => {
        if (!dragging) return;
        const p = dragging.at; dragging = null; element.classList.remove('is-dragging'); if (!p) return;
        const right = p.x + p.w / 2 > p.vw / 2, bottom = p.y + p.h / 2 > p.vh / 2;
        position = { corner: (right ? 'r' : 'l') + (bottom ? 'b' : 't'), dx: Math.round(right ? p.vw - p.w - p.x : p.x), dy: Math.round(bottom ? p.vh - p.h - p.y : p.y) };
        write('float-position', position);
    };
    element.addEventListener('pointerup', end); element.addEventListener('pointercancel', () => { end(); moved = false; });
    element.addEventListener('click', () => { if (moved) { moved = false; return; } onOpen(); });
    element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(); } });
    window.addEventListener('resize', () => place()); window.visualViewport?.addEventListener('resize', () => place());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
    setInterval(() => void refresh(), 60000);
    if (quota) onQuota(quota); draw(); void refresh();
    return { refresh, configure, settings: () => ({ enabled, period, group: selectedGroup, corner: position.corner }) };
}
