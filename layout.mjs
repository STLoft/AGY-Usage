import { esc, quotaHtml, historyHtml, monitorHtml, usageSummaryHtml } from './view.mjs?v=2.1.3';
import { modelForm } from './models.mjs?v=2.1.3';
import { quotaGroupChoices } from './floating.mjs?v=2.1.3';
const disabled = value => value ? 'disabled' : '';
export function renderBody(state, open = new Set()) {
    const st = state.status;
    const form = modelForm(state);
    const tab = state.tab || 'status';
    return `<div class="ag-topline"><span class="ag-connection ${st?.available ? 'is-ready' : ''}">${st?.available ? 'CLI 연결됨' : 'CLI 확인 필요'}</span><span class="ag-note">${st?.available ? `v${esc(st.cliVersion)} · ` : ''}AGY Usage 2.1.3</span><button class="menu_button ag-icon" data-ag-cli="refresh" title="새로고침" aria-label="새로고침" ${disabled(state.checking)}><i class="fa-solid fa-rotate-right ${state.checking ? 'fa-spin' : ''}" aria-hidden="true"></i></button></div>
        <nav class="ag-tabs" aria-label="AGY Usage 메뉴">${[['status', '현황'], ['settings', '연결 설정']].map(([id, label]) => `<button class="menu_button ${tab === id ? 'is-active' : ''}" data-ag-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</nav>
        ${state.error ? `<div class="ag-alert" role="alert">${esc(state.error)}</div>` : ''}
        <div class="ag-tabpanel" data-ag-page="status" ${tab === 'status' ? '' : 'hidden'}>
            <div class="ag-live-monitor">${monitorHtml(st, state.usage)}</div>
            <section class="ag-section"><header><b>공식 구독 잔량</b><button class="menu_button ag-icon" data-ag-cli="quota" title="잔량 새로고침" aria-label="잔량 새로고침" ${disabled(state.checking)}><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button></header><div class="ag-quota-content">${quotaHtml(state.quota)}</div></section>
            <section class="ag-section"><header><b>토큰 사용량</b><span class="ag-note">이 연결의 저장 기록 기준</span></header><div class="ag-live-totals">${usageSummaryHtml(state.usage)}</div></section>
            <details class="ag-history-details" data-section="history" ${open.has('history') ? 'open' : ''}><summary><b>최근 요청</b><span class="ag-history-count ag-note">${state.usage?.history?.length || 0}건</span></summary><p class="ag-note ag-retention-note">최근 8건 표시 · 최신 1,000건 보관 · 기간 제한 없음</p><div class="ag-live-history">${historyHtml(state.usage)}</div><p class="ag-sync-note ag-note">창을 보는 동안 5초마다 갱신</p></details>
        </div>
        <div class="ag-tabpanel" data-ag-page="settings" ${tab === 'settings' ? '' : 'hidden'}>
            <section class="ag-section ag-connections"><header><b>연결</b></header>
                ${st?.profileError ? `<div class="ag-alert">${esc(st.profileError)}</div>` : ''}
                <div class="ag-endpoint-row"><span>대화</span><code id="ag_chat_url" title="${esc(st?.apiUrl || '')}">${esc(st?.apiUrl || '서버 확인 중…')}</code><button class="menu_button" data-ag-cli="connect" aria-label="대화 연결 설정 입력" ${disabled(state.checking || !st?.apiUrl)}><i class="fa-solid fa-plug" aria-hidden="true"></i><span>연결</span></button></div>
                <div class="ag-endpoint-row"><span>이미지</span><code id="ag_image_url" title="${esc(st?.apiUrl?.replace(/\/v1$/, '') || '')}">${esc(st?.apiUrl?.replace(/\/v1$/, '') || '서버 확인 중…')}</code><button class="menu_button" data-ag-cli="image-connect" aria-label="이미지 생성 확장 연결 설정 입력" ${disabled(!st?.capabilities?.images || !st?.apiUrl)}><i class="fa-solid fa-plug" aria-hidden="true"></i><span>연결</span></button></div>
                <p class="ag-note">대화는 연결프로필로 저장하세요. 이미지는 AUTOMATIC1111 연결을 사용합니다.</p>
            </section>
            ${!st?.available ? '<div class="ag-alert">실리태번 서버 PC에 공식 AGY CLI를 설치하고 로그인한 뒤 새로고침하세요.</div>' : ''}
            ${st?.available && st.authState !== 'ready' ? '<p class="ag-note">PC에서 agy usage --json으로 계정을 확인할 수 있습니다.</p>' : ''}
            <section class="ag-section"><header><b>모델 · 추론</b><button class="menu_button ag-icon" data-ag-cli="models" title="모델 목록 새로고침" aria-label="모델 목록 새로고침" ${disabled(state.checking)}><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button></header><label for="ag_cli_model">모델</label><select class="text_pole" id="ag_cli_model" ${disabled(state.checking || !form.groups.length)}>${form.groups.length ? form.groups.map(group => `<option value="${esc(group.key)}" ${group.key === form.group?.key ? 'selected' : ''}>${esc(group.name)}</option>`).join('') : '<option value="">모델 목록 확인 필요</option>'}</select><label for="ag_cli_effort">추론 단계</label><select class="text_pole" id="ag_cli_effort" ${disabled(state.checking || !form.group)}>${form.options.map(value => `<option value="${value}" ${value === form.effort ? 'selected' : ''}>${value === 'auto' ? '자동' : value}</option>`).join('')}</select><div class="ag-actions"><button class="menu_button ag-primary" data-ag-cli="save" ${disabled(state.checking || !st?.canManage || !form.group)}><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>저장</span></button></div><p class="ag-note">모델별로 사용 가능한 추론 단계만 표시합니다. 저장한 연결프로필에 적용하려면 API 연결 설정을 다시 입력하고 프로필을 저장하세요.</p></section>
            <section class="ag-section"><header><b>잔량 플로팅</b></header>
                <label class="ag-auto-label"><input type="checkbox" id="ag_cli_floating" ${state.floating?.enabled !== false ? 'checked' : ''}><span>화면에 잔량 표시</span></label>
                <label for="ag_cli_float_group">표시할 잔량</label><select class="text_pole" id="ag_cli_float_group">${quotaGroupChoices.map(group => `<option value="${group.id}" ${group.id === (state.floating?.group || 'gemini') ? 'selected' : ''}>${group.name}</option>`).join('')}</select>
                <p class="ag-note">AGY의 Claude와 GPT는 같은 잔량을 공유합니다. 선택은 플로팅에 표시할 수치만 바꿉니다.</p>
                <label for="ag_cli_float_period">표시 기간</label><select class="text_pole" id="ag_cli_float_period">${[['both', '5h + 7d'], ['5h', '5h만'], ['7d', '7d만']].map(([value, label]) => `<option value="${value}" ${value === (state.floating?.period || 'both') ? 'selected' : ''}>${label}</option>`).join('')}</select>
                <label for="ag_cli_float_corner">위치</label><select class="text_pole" id="ag_cli_float_corner">${[['rb', '오른쪽 아래'], ['lb', '왼쪽 아래'], ['rt', '오른쪽 위'], ['lt', '왼쪽 위']].map(([value, label]) => `<option value="${value}" ${value === (state.floating?.corner || 'rb') ? 'selected' : ''}>${label}</option>`).join('')}</select>
                <p class="ag-note">끌어서 이동 · 누르면 현황 열기 · 1분마다 갱신합니다. 서버는 최대 5분간 잔량을 캐시하며, 잔량 확인 버튼으로 바로 갱신할 수 있습니다. 표시 설정은 이 브라우저에 저장됩니다.</p>
            </section>
            <details data-section="records" ${open.has('records') ? 'open' : ''}><summary>로컬 기록 관리</summary><p class="ag-note">사용 기록만 지웁니다. 구독 잔량에는 영향을 주지 않습니다.</p><button class="menu_button" data-ag-cli="reset" ${disabled(!st?.canManage || state.busy)}><i class="fa-solid fa-eraser" aria-hidden="true"></i><span>기록 초기화</span></button></details>
        </div>`;
}
