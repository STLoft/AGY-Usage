import { getRequestHeaders, eventSource, event_types } from '../../../../script.js';
import { getContext } from '../../../extensions.js';
import { oai_settings } from '../../../openai.js';
import { ConnectionManagerRequestService } from '../../shared.js';
import { ChatCompletionService } from '../../../custom-request.js';
import { mount } from './panel.mjs?v=2.2.0';
import { createProfiles, activateProfile, installProfileRequests } from './profiles.mjs?v=2.2.0';

const API = '/api/plugins/ag-bridge';
async function api(route, body) {
    const res = await fetch(API + route, { method: body === undefined ? 'GET' : 'POST', headers: getRequestHeaders(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    let data; try { data = await res.json(); } catch { throw new Error('AGY Bridge 서버 플러그인을 설치하고 SillyTavern을 재시작하세요.'); }
    if (!res.ok || data.ok === false) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
}
function set(selector, value) {
    const input = window.$(selector);
    if (!input.length) throw new Error('API 연결 화면을 찾지 못했습니다. 연결 안내의 주소와 모델을 직접 입력하세요.');
    input.val(value).trigger('input').trigger('change');
}
function connect(url, model) {
    set('#main_api', 'openai'); set('#chat_completion_source', 'custom'); set('#custom_api_url_text', url); set('#custom_model_id', model);
    window.toastr?.success('API 연결 설정을 입력했습니다. 연결 프로필을 저장하거나 설정의 프로필별 저장을 사용하세요.', 'AGY Usage');
}
function connectImage(url) {
    if (!window.$('#sd_auto_url').length || !window.$('#sd_source').length) throw new Error('실리태번의 이미지 생성 확장을 먼저 켜세요.');
    window.$('#sd_auto_url').val(url).trigger('input');
    window.$('#sd_source').val('auto').trigger('change');
    window.toastr?.success('이미지 생성 확장의 AUTOMATIC1111 주소를 입력했습니다. 연결 확인 후 모델 agy-image를 사용하세요.', 'AGY Usage');
}

if (!document.getElementById('ag_usage_drawer')) {
    const profiles = createProfiles({ getContext,
        getConnection: () => ({ main: getContext().mainApi, source: oai_settings.chat_completion_source, url: oai_settings.custom_url, model: oai_settings.custom_model }),
        activate: id => activateProfile(id, { eventSource, eventTypes: event_types }),
        connect: (url, model) => { set('#custom_model_id', model); },
    });
    installProfileRequests({ profiles, eventSource, eventTypes: event_types, connectionService: ConnectionManagerRequestService,
        chatService: ChatCompletionService, yaml: () => globalThis.SillyTavern?.libs?.yaml });
    mount({ api, connect, connectImage, profiles });
}
