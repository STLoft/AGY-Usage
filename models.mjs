export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const levels = EFFORT_LEVELS;
export function modelGroups(models = []) {
    const groups = new Map();
    for (const model of models) {
        if (!model?.id || model.id === 'agy-default') continue;
        const match = model.id.match(/-(low|medium|high|xhigh|max)$/);
        const effort = match?.[1] || null;
        const key = effort ? model.id.slice(0, -effort.length - 1) : model.id;
        const name = String(model.name || model.id).replace(/\s*\((?:low|medium|high|xhigh|max)\)\s*$/i, '').replace(new RegExp(`-${effort || '(?!)'}$`), '').trim();
        if (!groups.has(key)) groups.set(key, { key, name, variants: [] });
        groups.get(key).variants.push({ id: model.id, effort });
    }
    return [...groups.values()];
}
export function effortOptions(group) {
    const available = group?.variants.map(value => value.effort).filter(Boolean) || [];
    return available.length ? levels.filter(value => available.includes(value)) : ['auto', ...levels];
}
export function modelForm(state) {
    const groups = modelGroups(state.models);
    const saved = groups.find(group => group.variants.some(variant => variant.id === state.status?.defaultModel));
    const group = groups.find(value => value.key === state.modelSelection?.key) || saved || groups[0];
    const options = effortOptions(group);
    const variantEffort = group?.variants.find(value => value.id === state.status?.defaultModel)?.effort;
    const requested = state.modelSelection && state.modelSelection.key === group?.key ? state.modelSelection.effort : state.status?.thinkingLevel;
    const effort = options.includes(requested) ? requested : options.includes(variantEffort) ? variantEffort : options.includes('high') ? 'high' : options[0];
    return { groups, group, options, effort };
}
export function resolveSelection(models, key, effort) {
    const group = modelGroups(models).find(value => value.key === key);
    if (!group || !effortOptions(group).includes(effort)) throw new Error('사용 가능한 모델과 추론 단계를 선택하세요.');
    const variant = group.variants.find(value => value.effort === effort) || group.variants.find(value => value.effort === null);
    if (!variant) throw new Error('이 모델은 선택한 추론 단계를 지원하지 않습니다.');
    return { defaultModel: variant.id, thinkingLevel: effort };
}
