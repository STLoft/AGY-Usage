export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = value => Number.isFinite(value) ? value.toLocaleString('ko-KR') : '—';
export function duration(ms) {
    const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
    return seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`;
}
function date(value) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.valueOf()) ? '' : parsed.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function quotaHtml(quota) {
    if (!quota) return '<p class="ag-note">잔량 확인을 누르면 공식 CLI에서 조회합니다.</p>';
    if (quota.error) return `<div class="ag-alert" role="alert">${esc(quota.error)}</div>`;
    const data = quota.data;
    const groups = (data?.command?.data ?? data?.data ?? data)?.groups;
    if (!Array.isArray(groups)) return '<p class="ag-note">이 잔량 형식은 아직 표시할 수 없습니다. PC에서 agy usage로 확인하세요.</p>';
    return groups.map(group => `<div class="ag-quota-group"><b>${esc((group.displayName || group.name || '구독 잔량').replace(/^Models within this group:\s*/i, ''))}</b><div class="ag-quota-grid">${(group.buckets || []).map(bucket => {
        const raw = bucket.remainingFraction ?? bucket.remaining_fraction;
        const pct = typeof raw === 'number' ? Math.round(Math.max(0, Math.min(1, raw)) * 100) : null;
        const hint = String(bucket.window || bucket.id || bucket.name || '');
        const label = /week/i.test(hint) ? '주간' : /5h|five.hour/i.test(hint) ? '5시간' : bucket.displayName || bucket.name || '잔량';
        const resetValue = bucket.resetTime || bucket.reset_time;
        const reset = new Date(resetValue).valueOf() > 0 ? date(resetValue) : '';
        return `<div class="ag-quota-row"><span>${esc(label)}</span><div class="ag-quota-track" role="meter" aria-label="${esc(label)} 잔량" aria-valuemin="0" aria-valuemax="100" ${pct == null ? '' : `aria-valuenow="${pct}"`}><i style="width:${pct ?? 0}%"></i></div><strong>${pct == null ? '—' : pct + '%'}</strong>${reset ? `<small>${esc(reset)} 갱신</small>` : ''}</div>`;
    }).join('')}</div></div>`).join('');
}
export function usageSummaryHtml(usage, now = Date.now()) {
    const history = usage?.history || [];
    return `<div class="ag-usage-grid">${[['최근 5시간', 5 * 3600000], ['최근 7일', 7 * 86400000], ['저장 기록 합계', Infinity]].map(([label, span]) => {
        const rows = history.filter(row => span === Infinity || new Date(row.at).valueOf() >= now - span);
        const measured = rows.filter(row => Number.isFinite(row.totalTokens));
        return `<div class="ag-usage-stat"><span>${label}</span><b>${measured.length ? count(measured.reduce((sum, row) => sum + row.totalTokens, 0)) : '—'}</b><small>${count(rows.length)}건 · 토큰</small></div>`;
    }).join('')}</div>`;
}
export function historyHtml(usage) {
    const history = usage?.history || [];
    if (!history.length) return '<p class="ag-note">아직 요청 기록이 없습니다.</p>';
    return `<div class="ag-request-list">${history.slice(0, 8).map(row => `<article class="ag-request ${row.success ? 'is-success' : row.canceled ? 'is-canceled' : 'is-failed'}"><div class="ag-request-head"><b>${row.success ? '응답 완료' : row.canceled ? '요청 중지' : '요청 실패'}</b><time>${esc(date(row.at))}</time></div><div class="ag-note">${row.kind === 'image' ? '이미지 생성' : row.source === 'profile' ? '연결프로필' : 'AGY 요청'} · ${duration(row.durationMs)} · ${esc(row.model || '모델 정보 없음')}</div>${row.success ? `<div class="ag-note">입력 ${count(row.promptTokens)} · 출력 ${count(row.completionTokens)} 토큰</div>` : `<p class="ag-request-error">${esc(row.error || '오류 정보가 없습니다.')}</p>`}</article>`).join('')}</div><p class="ag-note">최근 ${Math.min(8, history.length)}건 / 총 ${count(history.length)}건 · 응답 완료는 CLI 작업 기준입니다.</p>`;
}
export function monitorHtml(status, usage, now = Date.now()) {
    const jobs = status?.activeTasks || [];
    const last = usage?.history?.[0];
    const phase = { starting: 'AGY 응답 기다리는 중', reading: '참고 자료 읽는 중', writing: '답변 작성 중', image: '이미지 생성 중', finishing: '완료 응답 정리 중' };
    if (jobs.length) return jobs.map(job => `<div class="ag-monitor is-running" role="status"><div class="ag-monitor-head"><span class="ag-pulse" aria-hidden="true"></span><b>${esc(phase[job.phase] || 'AGY 실행 중')}</b><strong>${duration(now - new Date(job.startedAt).valueOf())}</strong></div><p>${job.kind === 'image' ? '이미지 생성 요청' : job.source === 'profile' ? '연결프로필 요청' : 'AGY 요청'} · ${esc(job.model)}</p><p class="ag-note">완료 후 실행한 채팅·확장에 답변을 전달합니다. 완료 전까지 텍스트가 안 보일 수 있습니다.</p></div>`).join('');
    if (status?.active) return '<div class="ag-monitor is-running" role="status"><b>AGY 작업 진행 중</b><p>완료 후 실행한 채팅·확장에 답변을 전달합니다.</p></div>';
    if (last && !last.success && !last.canceled) return `<div class="ag-monitor is-failed" role="status"><b>최근 요청이 실패했습니다</b><p>${esc(last.error)}</p><p class="ag-note">${esc(date(last.at))} · ${duration(last.durationMs)} · 이 요청의 답변은 전달되지 않았습니다.</p></div>`;
    return `<div class="ag-monitor" role="status"><b>${last?.success ? '최근 요청 응답 완료' : '새 요청을 기다리는 중'}</b><p class="ag-note">${last?.success ? `${esc(date(last.at))} · ${duration(last.durationMs)} · 답변은 실행한 채팅·확장에서 확인하세요.` : '채팅이나 다른 확장에서 연결프로필을 선택해 요청하세요.'}</p></div>`;
}
