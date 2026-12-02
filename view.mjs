export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = value => Number.isFinite(value) ? value.toLocaleString('ko-KR') : '—';
export const pct = value => value == null ? '—' : `${Math.round(value)}%`;
export const icon = (name, extra = '') => `<i class="fa-solid ${name} ${extra}" aria-hidden="true"></i>`;
// 잔량 단계: 40% 이하 주황, 15% 이하 빨강 (Codex Usage와 같은 기준)
export const level = value => value == null ? '' : value <= 15 ? 'low' : value <= 40 ? 'mid' : '';
const HOUR = 3600_000;

export function duration(ms) {
    const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
    return seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`;
}
export function clock(value, now = new Date()) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.valueOf())) return '—';
    const time = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date(now).toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}
export function relTime(value, now = Date.now()) {
    const ms = new Date(value).getTime() - now;
    if (!Number.isFinite(ms)) return '';
    if (ms <= 0) return '곧 리셋';
    const mins = Math.round(ms / 60000), days = Math.floor(mins / 1440), hours = Math.floor((mins % 1440) / 60), rest = mins % 60;
    return `${days ? `${days}일 ` : ''}${hours ? `${hours}시간 ` : ''}${!days && rest ? `${rest}분 ` : ''}후 리셋`.replace(/^후/, '1분 후');
}
export const alertBox = (msg, kind = 'warn') => `<div class="ag-alert ${kind}" role="alert">${icon(kind === 'warn' ? 'fa-triangle-exclamation' : 'fa-circle-info')}<div>${msg}</div></div>`;
export const loading = () => `<div class="ag-muted ag-loading">${icon('fa-circle-notch', 'fa-spin')} 불러오는 중…</div>`;
export const section = (iconName, title, content, aside = '') => `<section class="ag-section">
    <header class="ag-sec-head">${icon(iconName)}<span class="ag-sec-title">${title}</span>${aside ? `<span class="ag-sec-aside">${aside}</span>` : ''}</header>${content}</section>`;

// ── 공식 잔량 ─────────────────────────────────────────────────
export const quotaGroups = quota => {
    const groups = (quota?.data?.command?.data ?? quota?.data?.data ?? quota?.data)?.groups;
    return Array.isArray(groups) ? groups : null;
};
export function bucketInfo(bucket) {
    const raw = bucket?.remainingFraction ?? bucket?.remaining_fraction;
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) * 100 : null;
    const hint = String(bucket?.window || bucket?.id || bucket?.name || '');
    const label = /week/i.test(hint) ? '주간' : /5h|five.hour/i.test(hint) ? '5시간' : bucket?.displayName || bucket?.name || '잔량';
    const resetValue = bucket?.resetTime || bucket?.reset_time;
    const reset = resetValue && new Date(resetValue).valueOf() > 0 ? resetValue : null;
    return { value, label, reset };
}
export function quotaRow({ value, label, reset }, now = Date.now()) {
    const lv = level(value);
    return `<div class="ag-q"><span class="ag-q-label">${esc(label)}</span>
        <div class="ag-bar" role="meter" aria-label="${esc(label)} 잔량" aria-valuemin="0" aria-valuemax="100" ${value == null ? '' : `aria-valuenow="${Math.round(value)}"`}><i class="${lv}" style="width:${value ?? 0}%"></i></div>
        <b class="ag-q-pct ${lv}">${pct(value)}</b>
        ${reset ? `<span class="ag-q-foot">${esc(relTime(reset, now))} · ${esc(clock(reset, now))}</span>` : ''}</div>`;
}
const ORDER = info => info.label === '5시간' ? 0 : info.label === '주간' ? 1 : 2;
export function quotaHtml(quota, now = Date.now()) {
    if (!quota) return loading();
    const groups = quotaGroups(quota);
    if (!groups) return alertBox(esc(quota.error || '이 잔량 형식은 아직 표시할 수 없습니다. PC에서 agy usage --json으로 확인하세요.'), quota.error ? 'warn' : 'info');
    if (!groups.length) return alertBox('계정에서 제공한 잔량 정보가 없습니다.', 'info');
    const title = group => (group.displayName || group.name || '구독 잔량').replace(/^Models within this group:\s*/i, '');
    return `${quota.error ? alertBox(`조회에 실패해 마지막으로 성공한 값을 보여 줍니다. ${esc(quota.error)}`, 'info') : ''}
        <div class="ag-box ag-quota">${groups.map(group => `<div class="ag-qgroup"><div class="ag-qgroup-title">${esc(title(group))}</div>
        ${(group.buckets || []).map(bucketInfo).sort((a, b) => ORDER(a) - ORDER(b)).map(info => quotaRow(info, now)).join('')}</div>`).join('')}</div>`;
}

// ── 토큰 사용량 ───────────────────────────────────────────────
export const RANGES = [['5h', '최근 5시간', 5 * HOUR], ['7d', '최근 7일', 168 * HOUR], ['all', '전체', Infinity]];
export function rangeRecords(usage, range, now = Date.now()) {
    const span = RANGES.find(([key]) => key === range)?.[2] ?? Infinity;
    return [...(usage?.history || [])].filter(row => span === Infinity || new Date(row.at).valueOf() >= now - span)
        .sort((a, b) => new Date(b.at) - new Date(a.at));
}
export function statsHtml(usage, open = null, now = Date.now()) {
    if (!usage) return loading();
    return `<div class="ag-stats">${RANGES.map(([key, label]) => {
        const rows = rangeRecords(usage, key, now), measured = rows.filter(row => Number.isFinite(row.totalTokens));
        // 실패·중지 요청은 원래 토큰이 없으므로 '미제공'은 완료됐는데 CLI가 토큰을 안 준 경우만 센다.
        const unknown = rows.filter(row => row.success && !Number.isFinite(row.totalTokens)).length, active = open === key;
        const value = unknown && !measured.length ? '미제공' : fmt(measured.reduce((sum, row) => sum + row.totalTokens, 0));
        return `<button type="button" class="ag-stat ${active ? 'active' : ''}" data-history="${key}" aria-expanded="${active}" title="눌러서 요청별 입력/출력 보기">
            <span class="ag-stat-label">${label}${icon(active ? 'fa-chevron-up' : 'fa-chevron-down', 'ag-stat-chev')}</span>
            <span class="ag-stat-value">${value}</span>
            <span class="ag-stat-sub">${fmt(rows.length)}회 요청${unknown ? ` · ${fmt(unknown)}회 미제공` : ''}</span></button>`;
    }).join('')}</div>`;
}
const stateOf = row => row.success ? 'completed' : row.canceled ? 'cancelled' : 'failed';
export function historyTableHtml(usage, range, now = Date.now()) {
    const list = rangeRecords(usage, range, now);
    const sum = list.reduce((acc, row) => {
        acc.in += row.promptTokens || 0; acc.out += row.completionTokens || 0;
        acc.think += row.thinkingTokens || 0; acc.cache += row.cachedTokens || 0; return acc;
    }, { in: 0, out: 0, think: 0, cache: 0 });
    const flag = row => {
        const state = stateOf(row);
        if (state === 'completed') return '';
        const title = state === 'cancelled' ? '요청 중지' : `요청 실패${row.error ? ` · ${row.error}` : ''}`;
        return `<span class="ag-fail" title="${esc(title)}">${icon(state === 'cancelled' ? 'fa-ban' : 'fa-xmark')}</span>`;
    };
    const rows = list.map(row => {
        const model = row.kind === 'image' ? `이미지 · ${row.model || ''}` : row.model || '모델 정보 없음';
        const title = `${model} · ${duration(row.durationMs)}${row.source === 'profile' ? ' · 연결프로필' : ''}`;
        return `<tr class="${row.success ? '' : 'fail'}">
            <td>${esc(clock(row.at, now))}</td><td class="ag-model-cell" title="${esc(title)}">${esc(model)}</td>
            <td>${fmt(row.promptTokens)}</td><td>${fmt(row.completionTokens)}</td><td>${fmt(row.thinkingTokens)}</td><td class="ag-flag">${flag(row)}</td></tr>`;
    }).join('');
    const clipped = range !== '5h' && (usage?.history?.length || 0) >= 1000 ? ' · 최신 1,000건만 보관' : '';
    return `<div class="ag-box ag-history">
        <div class="ag-sum"><span>입력 <b>${fmt(sum.in)}</b></span><span>출력 <b>${fmt(sum.out)}</b></span><span>추론 <b>${fmt(sum.think)}</b></span><span>캐시 <b>${fmt(sum.cache)}</b></span></div>
        ${list.length ? `<div class="ag-table-wrap"><table class="ag-table"><thead><tr><th>시각</th><th>모델</th><th>입력</th><th>출력</th><th>추론</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
            : '<div class="ag-muted ag-empty">이 기간의 요청 기록이 없습니다.</div>'}
        <div class="ag-note">이 서버의 AGY Bridge를 거친 요청 기준 · CLI가 알려 준 토큰${clipped}</div></div>`;
}

// ── 진행 중인 작업 ────────────────────────────────────────────
const PHASES = { starting: 'AGY 응답 기다리는 중', reading: '참고 자료 읽는 중', writing: '답변 작성 중', image: '이미지 생성 중', finishing: '완료 응답 정리 중' };
export function monitorHtml(status, usage, now = Date.now()) {
    const jobs = status?.activeTasks || [];
    if (jobs.length) return jobs.map(job => `<div class="ag-box ag-monitor" role="status"><span class="ag-pulse" aria-hidden="true"></span>
        <div class="ag-monitor-text"><b>${esc(PHASES[job.phase] || 'AGY 실행 중')}</b><span class="ag-note">${job.kind === 'image' ? '이미지 생성' : job.source === 'profile' ? '연결프로필' : 'AGY 요청'} · ${esc(job.model)} · 완료 후 답변 전달</span></div>
        <strong>${duration(now - new Date(job.startedAt).valueOf())}</strong></div>`).join('');
    if (status?.active) return '<div class="ag-box ag-monitor" role="status"><span class="ag-pulse" aria-hidden="true"></span><div class="ag-monitor-text"><b>AGY 작업 진행 중</b><span class="ag-note">완료 후 답변 전달</span></div></div>';
    const last = rangeRecords(usage, 'all', now)[0];
    if (last && !last.success && !last.canceled) return alertBox(`최근 요청 실패 · ${esc(clock(last.at, now))}<br>${esc(last.error || '오류 정보가 없습니다.')}`);
    return '';
}
