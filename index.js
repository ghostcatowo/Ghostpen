// Ghostpen v1.0.2 - SillyTavern 대필 확장 (버전을 올릴 때 이 주석과 아래 VERSION 두 곳을 같이 고칠 것)
const MODULE = 'ghostpen';
const VERSION = '1.0.2';
const RULES_TITLE = '대필 설정'; // 이름을 바꾸려면 여기만 고치면 됨
// 레이아웃을 추가할 때 고칠 곳: 여기 / buildBar의 레이아웃 분기와 클래스 지우기 / 설정 화면의 레이아웃 버튼 목록 / style.css의 #send_form.gpen-<값> 규칙
const LAYOUTS = ['row', 'custom', 'ded1', 'ded2']; // ded1 = 전용1(비행기 윗줄), ded2 = 전용2(비행기 아랫줄). 목록에 없는 값은 'row'로 처리

const LENGTH_PRESETS = { short: [300, 500], normal: [500, 800], long: [800, 1200] }; // 글자 수 (공백 포함)
const INT_LABEL = { weak: '약', mid: '중', strong: '강' };
// 시점을 추가할 때 고칠 곳: 여기 MODE / DEFAULTS의 flag 키 / 설정 화면의 시점 버튼(chip 목록) / 아이콘 꾸미기 선택 줄(decoHtml) / 클릭 처리(onIconClick)
const MODE = {
    first: { label: '1인칭', icon: 'fa-user', flag: 'showFirst' },
    third: { label: '3인칭', icon: 'fa-users', flag: 'showThird' },
    keep:  { label: '고정X', icon: 'fa-ghost', flag: 'showKeep' },
    character: { label: '캐릭터', icon: 'fa-feather-pointed', flag: 'showCharacter' }, // 초안을 방향 지시로 주입해 채팅 모델이 응답 (고펜 프롬프트·강도·분량 안 씀)
    unified: { label: '올인원', icon: 'fa-layer-group', flag: 'showUnified' }, // 고른 시점(unifiedPick)으로 대필 (캐릭터도 고를 수 있음)
};
const DEFAULTS = {
    showFirst: true, showThird: true, showKeep: true,
    showUnified: false,
    showCharacter: true,
    unifiedPick: 'first',
    intensity: 'mid',     // weak | mid | strong
    minChars: 500, maxChars: 800,
    maxTokens: 5000,
    recent: 4,
    profileId: '',        // '' = 선택 안 함
    timeoutSec: 120,
    reviseMsg: 'off',     // 응답 수정: 마지막 AI 메시지에 수정 아이콘을 붙일지 (on | off | true)
    reviseBar: false,     // 응답 수정: 입력창 아이콘 줄에 수정 아이콘을 둘지 (true | false)
    sendDir: 'on',        // 응답 방향 지시: 전송한 메시지의 // 줄을 캐릭터 반응 지시로 쓸지 (on | off)
    sheetRef: 'on',       // 캐릭터·페르소나 시트: 대필 시 캐릭터 설명과 페르소나를 포함할지 (on | off)
    loreRef: 'on',        // 로어북 참고: 대필 시 로어북(월드 인포)을 포함할지 (on | off)
    punct: 'off',         // 문장 부호: 대필 결과에서 따옴표가 빠진 대사(" ")·속마음(' ')에 따옴표를 붙일지 (on | off). 1·3인칭·고정X 대필에만 적용, 캐릭터는 제외
    banned: [],           // 금지어 목록: [{ id, text, on }] 위에서부터 보이는 순서. 켜진 것만 대필 프롬프트에 들어감 (대필 3개 시점 전용)
    standing: [],         // 상시 요청 목록: [{ id, text, on }]. 켜진 것만 [Request]에 합쳐짐 (대필 3개 시점 전용)
    revStanding: [],      // 상시 수정 목록: [{ id, text, on }]. 켜진 것만 응답 수정 지시에 합쳐짐 (응답 수정 전용)
    logs: [],
    icons: {},            // 아이콘 꾸미기 (바꾼 것만 저장)
    align: 'right',
    place: 'row',         // 아이콘 줄 레이아웃 (LAYOUTS 참고)
};
const MAX_LOGS = 11, MAX_INFO = 1, MAX_CANCEL = 1; // 정상 기록은 대필·응답 수정 각각 최신 1건, 취소 기록은 합쳐서 최신 1건만 보관하고 전체 기록은 최대 11건 (경고·실패 기록 8건이 밀려나지 않게)
let curTab = 'set';
let banOpen = false, stdOpen = false; // 대필 규칙 접이식 칸 펼침 상태 (ban = 금지어 / std = 상시 요청)
let revStandOpen = false; // 상시 수정 접이식 칸 펼침 상태
let lenOpen = false, dirOpen = false, genOpen = false, punctOpen = false, revFoldOpen = false;
let lastOriginal = null; // 직전 원문 (메모리에만 보관)
let origKind = ''; // 원문의 종류: 'ghost'(대필) | 'char'(캐릭터) | 'dir'(방향 지시). char·dir 원문은 전송·생성 시작으로 지우지 않고, 응답이 온 뒤 그다음 새 응답이 올 때 지움 (dir은 스와이프·재생성을 응답으로 세지 않음)
let respSeen = 0; // (예비) 응답 위치 번호를 못 받는 환경에서만 쓰는 응답 수
let firstRespIdx = -1; // char·dir 원문에 대한 첫 응답이 들어갈 채팅 위치. 이 위치(와 그 스와이프·재생성·중복 신호)는 세지 않고, 그보다 뒤에 새 응답이 오면 지움

const ctx = () => SillyTavern.getContext();
function S() {
    const es = ctx().extensionSettings;
    if (!es[MODULE]) es[MODULE] = {};
    const st = es[MODULE];
    if (st.minChars === undefined) { // 구버전(단어 수 기준) 설정을 글자 수로 변환
        const OLD_WORDS = { short: [60, 100], normal: [130, 200], long: [230, 350] };
        const byLength = { short: 'short', medium: 'normal', long: 'long' }[st.length];
        const byWords = Object.entries(OLD_WORDS).find(([, [x, y]]) => x === st.minWords && y === st.maxWords)?.[0];
        const key = byLength || byWords;
        if (key) { st.minChars = LENGTH_PRESETS[key][0]; st.maxChars = LENGTH_PRESETS[key][1]; }
        else if (st.minWords && st.maxWords) { st.minChars = Math.round(st.minWords * 4 / 50) * 50; st.maxChars = Math.round(st.maxWords * 4 / 50) * 50; }
    }
    for (const k of Object.keys(DEFAULTS)) if (st[k] === undefined) st[k] = structuredClone(DEFAULTS[k]);
    if (!LAYOUTS.includes(st.place)) st.place = 'row'; // 없어진 레이아웃 값은 기본으로
    for (const k of ['banned', 'standing', 'revStanding']) if (!Array.isArray(st[k])) st[k] = []; // 목록 설정이 깨져 있으면 빈 목록으로
    if (st.maxTokens === 4096) st.maxTokens = 5000; // 구 기본값(4096)을 새 기본값으로
    return st;
}
const save = () => ctx().saveSettingsDebounced();
const isRevMsgOn = st => st.reviseMsg === 'on' || st.reviseMsg === true; // 예전에 true로 저장한 설정도 켜진 것으로 봄
const activeTexts = list => (Array.isArray(list) ? list : []).filter(i => i && i.on && String(i.text || '').trim()).map(i => String(i.text).trim());
const matchPreset = st => Object.entries(LENGTH_PRESETS).find(([, [a, b]]) => a === st.minChars && b === st.maxChars)?.[0];
const LEN_LABEL = { short: '짧게', normal: '보통', long: '길게' }; // 분량 버튼(짧게/보통/길게)과 같은 이름
const lengthLabel = st => `${LEN_LABEL[matchPreset(st)] || '직접 설정'} (${Number(st.minChars) || 0}~${Number(st.maxChars) || 0}자)`; // 기록용 분량 표시

/* 프롬프트 */
const priorityLine = (punct, banned) => ['[Request]', '[Rules]', ...(banned ? ['[Banned words]'] : []), '[Output language]', ...(punct ? ['[Punctuation]'] : []), '[Description]', '[Point of view]', '[Intensity]', '[Length]'].join(' -> ');
const PRIORITY_LINE = priorityLine(false, false); // SYSTEM_PROMPT 안의 기본 줄 (buildMessages에서 설정에 맞는 줄로 바꿔 끼움)
// 출력 언어 (대필 시스템 프롬프트의 맨 끝, [Output] 바로 뒤에 항상 들어감. 언어 규칙은 여기 한 곳에만 둔다. SYSTEM_PROMPT보다 먼저 선언해야 함)
const OUTPUT_LANGUAGE = [
    `[Output language]`,
    `- If the <request> directly specifies an output language, follow that language.`,
    `- If there is a draft, use the main language of the draft as the output language. The language of the <request>, the chat history, the character settings, and the persona does not affect the choice of output language.`,
    `- If there is no draft, write in Korean.`,
    `- Do not translate or change dialogue and expressions in another language that were used on purpose; keep them as they are.`,
].join('\n');
const SYSTEM_PROMPT = [
    `[Purpose]`,
    `Ghostwrite the <draft> into a finished passage that can be sent to the RP as is.`,
    ``,
    `[Priority]`,
    `- If rules conflict, follow this order.`,
    PRIORITY_LINE,
    ``,
    `- If a [Request] is present, it applies before every rule and section in this prompt.`,
    `- If the draft is empty, [Empty draft] applies before [Rules].`,
    ``,
    `[Rules]`,
    `- Reflect every action in the draft, and every line of dialogue inside double quotes (" ") or curly double quotes (“ ”), in the original order, without omitting any. Do not change their content, order, meaning, or cause-and-effect.`,
    `- Keep every line of dialogue inside double quotes (" ") or curly double quotes (“ ”) exactly as it appears in the draft. Do not change or drop any word, punctuation mark, or spacing.`,
    `- Do not add new dialogue, events, characters, or results that are not in the draft.`,
    `- Use only what is in the draft for the dialogue, actions, reactions, emotions, and sensations of {{char}} and NPCs.`,
    ``,
    `What you may supplement:`,
    `- How an existing action is carried out, sensations that fit the context, atmosphere, and detailed description`,
    `  Example: "He opened the door" -> he turned the handle and pushed the door open (allowed) / "He went out into the hallway" (forbidden).`,
    `- {{user}}'s actions, reactions, emotions, and sensations`,
    `- Concrete description of those actions, reactions, and sensations of {{char}} and NPCs that are written in the draft`,
    `- Narration that connects one line of dialogue to the next`,
    `- Narration that closes the end of the draft`,
    ``,
    `[Description]`,
    `- The amount and depth of description follow the selected intensity.`,
    `- Fix repeated wording, information, and emotions, spelling, spacing, and other grammar errors, and awkward transitions. However, keep dialogue inside double quotes (" ") or curly double quotes (“ ”) and any expression the draft explicitly says was used on purpose as they are.`,
    `- Describe {{user}}'s emotions, sensations, and inner psychology only when the draft, what actually happened in [Recent chat], and the current scene support them and the selected point of view allows them. Use [Character description] and [Persona of {{user}}] to reflect personality and speech style, and do not invent emotions or attitudes that have not yet formed in the current relationship or situation based solely on character settings or genre conventions.`,
    `- Write {{user}}'s inner-thought lines in single quotes (' ') only when they are already in the draft or the request asks for them, and if there is no draft, follow [Empty draft].`,
    `- Make the draft concrete in line with the existing context. You may add light, sound, temperature, and atmosphere for a place that has already appeared to suit the scene, but do not invent appearance, belongings, backstory, or new objects or places not in the context.`,
    `- Use [Character description], [Persona of {{user}}], and [Recent chat] only to understand the context and to reflect personality and speech style. Do not copy or summarize them, and do not retell what has already happened.`,
    `- If there is a draft, supplement {{user}}'s emotions and sensations and the atmosphere contained in the draft's last dialogue, action, or narration so the scene closes naturally, but do not write any new action or event after the last scene.`,
    `- Between one line of dialogue and the next, you must write at least one sentence of action, gaze, sensation, or atmosphere narration that follows from the previous line so they connect naturally.`,
    ``,
    `[Output]`,
    `- Output only the finished passage. Do not add reasoning, information blocks, or the like.`,
    `- End any narration you newly write with a complete sentence. Dialogue inside double or curly double quotes stays exactly as in the draft, even if the sentence is unfinished.`,
    `- Even when you restructure sentences and paragraphs, separate dialogue and narration with line breaks so they do not run together on one line. Split narration into paragraphs at points where the action, gaze, emotion, or setting shifts, and do not pack several different flows into one paragraph.`,
    `- Write dialogue inside double or curly double quotes to match the draft, and include actions, reactions, emotions, and sensations of {{char}} or NPCs only if they are in the draft.`,
    ``,
    OUTPUT_LANGUAGE,
].join('\n');

// 로어북([World Info])이 실제로 들어온 요청에만 [Output] 바로 앞에 끼움 (buildMessages)
const WORLD_INFO_RULES = [
    `[World Info]`,
    `- When [World Info] is present, treat its facts, settings, timeline, character relationships, and terminology as established background information and follow them consistently. Do not arbitrarily alter them or invent details that contradict [World Info].`,
    `- When <draft> or [Request] relates to events, characters, places, items, or background recorded in [World Info], refer to that information to verify facts and context, and reflect it within the scope of the content and intent of <draft> and [Request]. Do not guess or distort details that are stated in [World Info].`,
    `- Use [World Info] as reference material to support the factual accuracy and context of <draft> and [Request]. Do not add events, actions, dialogue, emotions, or new developments that are not in <draft> or [Request] just because you are reflecting [World Info], and do not use details unrelated to the current scene.`,
].join('\n');

// 문장 부호 보정 (설정에서 켰을 때만 사용자 메시지의 [Point of view] 바로 뒤에 끼움. 1·3인칭·고정X 대필 전용이고 캐릭터는 이 경로를 쓰지 않음)
const PUNCTUATION = [
    `[Punctuation]`,
    `- Add quotation marks only to dialogue and inner thoughts that are missing them in the finished ghostwritten passage. Do not create, remove, or change any dialogue or inner thought.`,
    ``,
    `[Dialogue]`,
    `- Wrap what a character says aloud in double quotes (" ").`,
    `- Judge from speech expressions such as "said", "answered", "asked", "asked back", "muttered", "whispered", "shouted", "yelled", "spat out", "added" and from the context.`,
    `- Keep the speech verb outside the quotes, and wrap only the words actually spoken.`,
    `- Treat dialogue written in the draft without quotation marks as dialogue from the start, and do not change its wording.`,
    ``,
    `[Inner thoughts]`,
    `- Wrap what a character thinks silently in single quotes (' ').`,
    `- Judge from expressions such as "thought", "recalled", "repeated to oneself", "guessed", "wondered", "muttered inwardly" that show thought or an inner reaction, and from the context.`,
    `- Keep the thought verb outside the quotes, and wrap only the words actually thought.`,
    `- Add single quotes only to inner thoughts that are already in the draft, asked for by the request, or newly written in an empty draft.`,
    ``,
    `[Exceptions]`,
    `- Do not conclude something is dialogue or an inner thought merely because a reporting verb appears; add quotation marks only when it is clear from the context. If it is unclear, or used for another purpose such as a quotation, do not add them.`,
    `- Leave parts already wrapped in quotation marks (" ", “ ”, ' '), as well as narration, description, sound effects, and onomatopoeia, untouched.`,
].join('\n');


const PERSPECTIVE = {
    first: [
        `[Point of view: first person]`,
        `- Rewrite all narration outside double or curly double quotes from {{user}}'s first-person point of view.`,
        `- Do not narrate other characters' inner thoughts or sensations.`,
    ].join('\n'),
    third: [
        `[Point of view: third person]`,
        `- Write all narration outside double or curly double quotes in third person.`,
        `- Do not lock the point of view to any one character.`,
        `- If there is no clue for judging the point of view, narrate centered on externally observable actions, gestures, sounds, and space.`,
        `- Narrate other characters' inner thoughts or sensations only if they are in the draft.`,
    ].join('\n'),
    keep: [
        `[Point of view: no fixed person]`,
        `- Keep the draft's person and point of view exactly as they are. Even if they are mixed, do not unify or change them.`,
        `- Rewrite the narration naturally in line with the draft's person and point of view.`,
        `- Newly written narration follows the person and point of view of the sentence immediately before it.`,
        `- Narrate other characters' inner thoughts or sensations only if they are in the draft.`,
    ].join('\n'),
};

const INTENSITY = {
    weak: [
        `[Intensity: Light]`,
        `- Keep the draft's wording. However, fix spelling and spacing errors in narration outside double or curly double quotes.`,
        `- Supplement the process, sensation, and setting of actions only a little.`,
        `- Describe emotions only to the extent the draft shows them.`,
        `- Close the passage in one or two sentences.`,
    ].join('\n'),
    mid: [
        `[Intensity: Medium]`,
        `- Restructure sentences and paragraphs naturally.`,
        `- Expand the process, sensation, and setting of actions in concrete terms.`,
        `- Supplement {{user}}'s core emotion and psychology within what the context supports.`,
    ].join('\n'),
    strong: [
        `[Intensity: Strong]`,
        `- Actively restructure sentences and paragraphs.`,
        `- Expand the process, sensation, and setting of actions richly.`,
        `- Describe the flow of {{user}}'s emotion and psychology in depth, within what the context supports.`,
    ].join('\n'),
};

const EMPTY_INSTRUCTION = [
    `[Empty draft]`,
    `- Based on the recent chat, write {{user}}'s next turn, once. Only in this case may you add new dialogue, actions, and inner thoughts.`,
    `- The intensity applies to the amount and depth of description.`,
    `- Person and point of view follow the selected point-of-view rule. Under "no fixed person", follow {{user}}'s recent chat messages; if there are none, write in third person.`,
    `- Do not write {{char}}'s actions, dialogue, inner thoughts, or reactions.`,
].join('\n');

// 줄 맨 앞이 //인 첫 줄부터 끝까지를 요청으로, 그 앞을 초안으로 나눈다
function splitRequest(text) {
    const m = /(^|\n)\/\/[^\S\n]?/.exec(text);
    if (!m) return { draft: text, request: '' };
    return { draft: text.slice(0, m.index), request: text.slice(m.index + m[0].length).trim() };
}

const REQUEST_INSTRUCTION = [
    `[Request]`,
    `The user attached a request to this ghostwriting. This request takes priority over all the rules and instructions above. Where it conflicts with a rule, follow the request all the way; do not reflect only part of it or skip it because of a rule. Follow the usual rules only for what the request does not mention.`,
    `The request is an instruction for how to write, not part of the story content. Do not mention the request wording itself or any element the request tells you to leave out anywhere in the passage, and do not reveal them through negative statements ("did not...", "there was no..."). Instead, write the scene as if that element did not exist from the start, and for any state or attitude set by the request, show it through actions and reactions rather than declaring it. Implement any content the request asks you to include naturally through actions and dialogue in the scene.`,
].join('\n');

// 캐릭터·방향 지시(// 줄)이 같이 쓰는, 채팅 모델에게 임시로 끼워 넣는 안내문 (고펜 시스템/사용자 프롬프트와 별개)
const CHARACTER_DIRECTION = [
    `[Response direction]`,
    `- Treat the <direction> as the development guideline for this response, and reflect every stated action, line of dialogue, event, emotion, and mood without omitting any.`,
    `- Interpret the <direction> in the output language specified in the existing instructions, regardless of the input language. All dialogue and narration, including the dialogue stated in the <direction>, are written in that output language while keeping their meaning and tone; the response length, writing style, narrative approach, and output format also follow the existing instructions.`,
    `- Arrange the scene in a natural order that fits the overall context and cause-and-effect, but where a time order is clearly given, follow it as it is.`,
    `- If the <direction> specifies a scene, time, place, or situation different from the previous scene, switch the development to the specified content rather than continuing the previous scene. Naturally supplement the connecting narration needed for the transition, but do not linger in the previous scene or alter or omit the specified scene.`,
    `- While keeping the intent and core of the given content, compose it naturally to fit each character's personality, speech style, relationships, and the flow of previous responses.`,
    `- Give the <direction> priority over any existing rule against writing {{user}}'s actions or dialogue. If {{user}}'s actions or dialogue are included, reflect them in this response.`,
    `- Supplement the details and connecting steps that are not stated so that they fit the existing context and cause-and-effect. Do not contradict established facts or characters' personalities.`,
    `- After reflecting all the content to be developed, continue the scene through the characters' natural reactions, follow-up actions, and dialogue, and lead into the next interaction. Do not end the response mechanically at the last sentence or close the scene on your own.`,
    `- Even if the input is written as an instruction or a summary, do not explain or summarize it; carry it out as the actual actions, dialogue, and narration of the characters.`,
    `- Do not mention the existence of the <direction> or related instructions within the scene.`,
].join('\n');
const CHARACTER_LANG_CHECK = [
    `[Language check]`,
    `Respond in the output language specified in the existing instructions, not in the language of the <direction>.`,
].join('\n');

const directionText = d => `${CHARACTER_DIRECTION}\n\n<direction>\n${d}\n</direction>\n\n${CHARACTER_LANG_CHECK}`;

// 캐릭터: 빈 초안일 때는 방향 지시 대신 이 안내문을 끼워 넣는다 (캐릭터가 먼저 능동적으로 전개)
const CHARACTER_INITIATIVE_HEADER = `[{{char}}'s POV]`;
const CHARACTER_INITIATIVE = [
    CHARACTER_INITIATIVE_HEADER,
    `- Continue from the last message in the chat history, writing the scene from {{char}}'s POV.`,
    `- Do not react again to messages before the last message, and do not repeat content or dialogue that has already been described.`,
    `- Keep {{char}}'s personality, speech style, relationships, and emotional state consistent.`,
    `- Continue the story naturally, in line with the flow of the current scene.`,
    `- Based on the character's personality and judgment, act voluntarily and proactively to drive the story forward.`,
    `- Keep the existing settings and the cause-and-effect of events consistent, and build any new events or developments only within what fits the current context.`,
    `- Do not make up {{user}}'s actions, dialogue, emotions, thoughts, or reactions on your own.`,
    `- The response length, writing style, narrative approach, output format, and output language follow the existing instructions.`,
    `- Do not end the response mechanically at the last sentence or close the scene on your own; wrap up naturally, in line with the flow of the scene.`,
].join('\n');

// 금지어 (켜진 금지어가 1개 이상일 때만 사용자 메시지에 끼움. 대필 3개 시점 전용이고 캐릭터는 이 경로를 쓰지 않음)
// 초안에 이미 있는 단어는 건드리지 않고, 고펜이 새로 쓰는 문장에서만 금지. '비슷한 말로 바꿔라'는 일부러 넣지 않음 (그냥 안 쓰게 해서 모델이 알아서 다른 표현을 고르게 함)
const bannedText = list => [
    `[Banned words]`,
    `- Do not use any of the words or phrases listed in <banned> in the text that you newly write for this ghostwriting. This includes forms with inflections, conjugations, or particles attached.`,
    `- This section covers only the text that you write yourself. If the draft already contains one of these words, you may leave it as it is in the draft.`,
    `- If there is no draft, everything you write is new, so the whole passage is covered.`,
    `- The priority is after [Request] and [Rules]. Do not mention this list or point out the avoided words in the output.`,
    `<banned>`,
    ...list.map(w => `- ${w}`),
    `</banned>`,
].join('\n');

// 상시 요청: 켜진 항목을 한 [Request] 안에 목록 순서대로 먼저 쓰고, 이번만 쓴 요청(// 줄)을 뒤에 붙임. 둘이 충돌하면 이번 요청이 이김
const STANDING_HEAD = `Standing requests (these apply to every ghostwriting):`;
const ONCE_HEAD = `Request for this time only (if it conflicts with a standing request above, follow this one):`;
function composeRequest(once, standing) {
    if (!standing.length) return once;
    const list = standing.map(t => `- ${t}`).join('\n');
    return once ? `${STANDING_HEAD}\n${list}\n\n${ONCE_HEAD}\n${once}` : `${STANDING_HEAD}\n${list}`;
}

const recentChatText = (c, st) => { // buildMessages가 붙이는 최근 채팅 문자열 (문자열은 그대로, 글자수 측정에도 같은 식을 씀)
    const recentN = Math.max(0, Number(st.recent) || 0); // 0이면 채팅을 보내지 않음 (slice(-0)은 전체를 가져오므로 따로 처리)
    return (c.chat || []).filter(m => !m.is_system && m.mes).slice(recentN ? -recentN : Infinity)
        .map(m => `${m.name}: ${m.mes}`).join('\n\n');
};
function buildMessages(input, mode, st, request = '', subInput = null, loreText = '') {
    const c = ctx();
    const ch = (c.characterId !== undefined && c.characters) ? c.characters[c.characterId] : null;
    const persona = c.powerUserSettings?.persona_description || '';
    const recent = recentChatText(c, st);
    const sub = t => c.substituteParams ? c.substituteParams(t) : t;
    const draftText = subInput !== null ? subInput : sub(input);
    const hasInput = !!draftText.trim();
    const banned = activeTexts(st.banned), standing = activeTexts(st.standing); // 대필 전용 (캐릭터는 buildMessages를 쓰지 않음)
    const reqAll = composeRequest(request, standing);
    const beforeDraft = [
        ...(st.sheetRef !== 'off' ? [
            `[Character description: ${ch?.name || c.name2 || ''}]\n${ch?.description || '(none)'}`,
            `[Persona of {{user}}: ${c.name1 || ''}]\n${persona || '(none)'}`,
        ] : []),
        ...(loreText ? [`[World Info]\n${loreText}`] : []),
        `[Recent chat]\n${recent || '(none)'}`,
        PERSPECTIVE[mode],
        ...(st.punct === 'on' ? [PUNCTUATION] : []),
        ...(banned.length ? [bannedText(banned)] : []),
        INTENSITY[st.intensity] || INTENSITY.mid,
        ...(hasInput ? [] : [EMPTY_INSTRUCTION]),
        `[Length]\n- ${st.minChars} to ${st.maxChars} characters, including spaces.\n- If there is a draft, do not add new events or dialogue.\n- Reach the length by describing in concrete detail the process, sensation, setting, atmosphere, and emotion of the actions that are already there. Do not repeat the same content.`,
    ];
    const userChunks = [
        sub(beforeDraft.join('\n\n')),
        `<draft>\n${hasInput ? draftText : ''}\n</draft>`,
        ...(reqAll ? [sub(`${REQUEST_INSTRUCTION}\n<request>\n${reqAll}\n</request>`)] : []),
    ];
    let sysPrompt = SYSTEM_PROMPT.replace(PRIORITY_LINE, priorityLine(st.punct === 'on', banned.length > 0));
    if (loreText) {
        sysPrompt = sysPrompt
            .replace('what actually happened in [Recent chat]', 'what actually happened in [Recent chat] and [World Info]')
            .replace('\n\n[Output]\n', `\n\n${WORLD_INFO_RULES}\n\n[Output]\n`);
    }
    return [
        { role: 'system', content: sub(sysPrompt) },
        { role: 'user', content: userChunks.join('\n\n') },
    ];
}

/* 유틸 */
const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const maskSecrets = t => String(t ?? '')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi, '$1[가림]')
    .replace(/\b(?:sk-|AIza|ghp_|xox[bap]-)[A-Za-z0-9_-]{8,}/g, '[가림]')
    .replace(/[A-Za-z0-9_-]{32,}/g, '[가림]');
// 큰따옴표 안의 내용만 보존 대상
function extractQuoted(text) {
    return text.match(/"[^"\n]+"|“[^”\n]+”/g) || [];
}

function classifyError(detail, timedOut = false) {
    if (timedOut) return { title: '', hint: '' }; // 시간 초과 문구의 숫자(예: 500초)를 상태 코드로 오해하지 않도록
    const t = detail;
    // 숫자는 HTTP 429, status: 500, "code": 429 처럼 상태 코드로 표시된 것만 본다 (문장 속 우연한 숫자 제외)
    const codes = [];
    for (const m of detail.matchAll(/(?:HTTP|status(?: code)?|code)\W{0,3}([1-5]\d\d)\b/gi)) codes.push(m[1]);
    const has = re => codes.some(c => re.test(c));
    if (has(/^429$/) || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(t)) return { title: '사용량 한도 초과', hint: '서버(제공사)의 사용량 한도 초과예요. 확장 문제가 아니에요. 잠시 후 다시 시도하거나 할당량/모델/지역 설정을 확인하세요.' };
    if (has(/^40[13]$/) || /UNAUTHENTICATED|PERMISSION_DENIED|api key|credential/i.test(t)) return { title: '인증 또는 권한 오류', hint: '인증 또는 권한 문제예요. API 키, 프로젝트, 권한 설정을 확인하세요.' };
    if (has(/^404$/) || /NOT_FOUND/i.test(t)) return { title: '모델 또는 지역을 찾을 수 없음', hint: '모델 또는 지역(엔드포인트)을 찾을 수 없어요. 모델 이름과 지역 설정을 확인하세요.' };
    if (has(/^400$/) || /INVALID_ARGUMENT/i.test(t)) return { title: '요청 형식 거절', hint: '요청 형식이 거절됐어요. 모델이 지원하지 않는 설정이 있을 수 있어요.' };
    if (has(/^5\d\d$/) || /UNAVAILABLE|INTERNAL/i.test(t)) return { title: '서버 오류', hint: '서버 쪽 오류예요. 잠시 후 다시 시도하세요.' };
    return { title: '', hint: '' };
}

/* 기록 */
function addLog(entry) {
    const st = S();
    const clean = {};
    for (const [k, v] of Object.entries(entry)) clean[k] = typeof v === 'string' ? maskSecrets(v) : v;
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    st.logs.unshift({ time: `${String(d.getFullYear()).slice(-2)}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`, ...clean });
    let nInfo = 0, nRev = 0, nCancel = 0; // 정상(대필 / 응답 수정)·취소를 따로 세어 정상은 종류별 1건, 취소는 1건만 남김
    st.logs = st.logs.filter(l => l.level === 'info' ? (l.kind === 'revise' ? ++nRev : ++nInfo) <= MAX_INFO : l.level === 'cancel' ? ++nCancel <= MAX_CANCEL : true).slice(0, MAX_LOGS);
    save();
    refreshLogViews();
}
const HEAD = { info: '정상', warn: '경고', fail: '오류', cancel: '취소' };
const NA = '해당 없음', NOAPI = 'API 미제공'; // 해당 없음 = 이 상황엔 필요 없는 칸 / API 미제공 = 받으려 했는데 응답에 없던 칸
const WARN_NOTE = {
    length: '오류 아님. 결과가 중간에 끊겼을 수 있으니 확인해 보세요.',
    safety: '오류 아님. 안전 필터 때문에 결과가 막혔거나 잘렸을 수 있으니 확인해 보세요.',
    other: '오류 아님. 이 확장이 모르는 종료 사유예요. 결과를 확인해 보세요.',
    unknown: '오류 아님. 종료 사유를 받지 못했고, 결과가 마무리 부호 없이 끝났어요. 중간에 끊겼을 수 있으니 확인해 보세요.',
};
// 정상·경고·오류·취소가 모두 같은 틀과 같은 순서를 씀. 값이 없으면 칸을 지우지 않고 '해당 없음'으로 표시
function formatLog(l) {
    if (l.v !== 2) return formatLogOld(l);
    const val = v => (v === undefined || v === null || v === '' ? NA : v);
    const row = (k, v) => `- ${k}: ${val(v)}`;
    const out = [`[${HEAD[l.level] || '오류'}] ${l.title} (${l.time})`];
    if (l.note) out.push(`※ ${l.note}`);
    out.push('', '▸ 결과', row('종료 사유', l.finish), row('결과 글자수', l.chars), row('소요 시간', l.timeText),
        row('토큰', l.tokens), row('오류 내용', l.error), row('취소 원인', l.cancelBy));
    out.push('', '▸ 진단', row('특이사항', l.fact), row('추정 원인', l.guess), row('원문 대사 유지', l.quote),
        row('지시 전달 방식', l.inject), row('응답 시작 방식', l.trigger), row('지시 포함 확인', l.prompt),
        row('채팅 추가 확인', l.chat), row('응답 형식', l.shape));
    out.push('', '▸ 요청', row('시점 / 강도 / 분량', l.modeText), row('최근 채팅', l.recentText), row('문장 부호', l.punctText),
        row('참고 자료', l.refText), row('규칙', l.ruleText), row('입력', l.inputText),
        row('연결 대상', l.source), row('API / 모델', l.apiModel), row('보낸 글자수', l.request),
        row('상한', l.limits), row('수정 지시', l.instruction));
    out.push('', '▸ 진행', `- ${val(l.steps)}`);
    out.push('', '▸ 환경', `- ${val(l.env)}`);
    return out.join('\n');
}
function formatLogOld(l) {
    const lines = [`[${l.time}] ${l.result}`];
    const map = [['status', '종료 상태'], ['stage', '단계'], ['steps', '진행 단계'], ['reason', '원인'], ['detail', '상세'], ['hint', '해석'],
        ['fact', '확인된 사실'], ['guess', '추정 (확정 아님)'], ['note', '참고'], ['cancelBy', '취소 경로'], 
        ['mode', '시점'], ['intensity', '강도'], ['length', '권장 분량'], ['source', '요청 대상'], ['api', 'API'], ['model', '모델'], 
        ['inputChars', '원문 글자수'], ['outputChars', '결과 글자수'], 
        ['finish', '종료 사유 원본'], ['usage', '토큰 사용량'], ['shape', '응답 구조'], ['request', '요청 정보'],
        ['inject', '주입 경로'], ['trigger', '생성 시작'], ['prompt', '프롬프트 확인'], ['chat', '채팅 변화'], ['end', '종료'], ['cause', '상세 원인(cause)'], ['elapsed', '경과 시간'], ['env', '환경']];
    for (const [k, label] of map) if (l[k] !== undefined && l[k] !== '' && !(k === 'reason' && l.level !== 'fail')) lines.push(`  ${label}: ${l[k]}`); // 진단 기록은 원인이 제목과 같아 생략
    return lines.join('\n');
}
function renderLogItems() {
    const logs = S().logs;
    if (!logs.length) return '<div class="gpen-empty gpen-muted">기록이 없어요.</div>';
    const sum = l => `[${HEAD[l.level] || '오류'}] ${l.time}`;
    const cls = l => ({ warn: 'warn', info: 'info', cancel: 'cancel' }[l.level] || 'fail');
    // 응답 수정 기록은 [복사] 옆에 [지시 복사]를 나란히 둔다 (일반 기록은 [복사] 하나로 전체 너비)
    const btns = (l, i) => `<div class="gpen-logbtns"><button type="button" class="gpen-btn gpen-copy-one" data-i="${i}"><i class="fa-solid fa-copy"></i><span>복사</span></button>`
        + (l.instruction ? `<button type="button" class="gpen-btn gpen-copy-instr" data-i="${i}"><i class="fa-solid fa-quote-left"></i><span>지시 복사</span></button>` : '') + '</div>';
    return logs.map((l, i) => `<details class="gpen-log ${cls(l)}"><summary>${esc(sum(l))}</summary><div class="gpen-logbody"><pre>${esc(formatLog(l))}</pre>${btns(l, i)}</div></details>`).join('');
}
function refreshLogViews() {
    $('.gpen-loglist').html(renderLogItems());
}

/* 연결 */
function resolveConnection(st) {
    if (st.profileId) {
        const profiles = ctx().extensionSettings.connectionManager?.profiles || [];
        const profile = profiles.find(p => p.id === st.profileId);
        return { kind: 'profile', profileId: st.profileId, profile, missing: !profile };
    }
    return { kind: 'raw', profileId: '', profile: null, missing: false };
}

/* 생성 */
let run = null;
let runCounter = 0;

/* 환경 정보 (기기 종류·브라우저·접속 방식. 실제 주소는 저장하지 않고 분류만 함) */
function envText() { // 기기 종류만 기록 (주소·브라우저·화면 크기는 남기지 않음)
    try {
        const ua = navigator.userAgent || '';
        const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'Mac' : '기타';
        return `확장 v${VERSION} / ${os}`;
    } catch { return `확장 v${VERSION}`; }
}
function currentModel() { try { return ctx().getChatCompletionModel?.() || ''; } catch { return ''; } }

/* 응답 해석: API마다 모양이 달라 여러 위치를 확인한다. 못 찾은 값은 비워 두고 추정하지 않음 */
function parseResponse(res) {
    if (typeof res === 'string') return { apiError: '', text: res, finish: '', usage: null, model: '', block: '', shape: '문자열 (이 경로는 종료 사유·토큰 정보를 주지 않아요)' };
    const src = [res, res?.data, res?.responseData].filter(x => x && typeof x === 'object');
    const pick = f => { for (const s of src) { const v = f(s); if (v !== undefined && v !== null && v !== '') return v; } return undefined; };
    const choice = res?.choices?.[0];
    let text = res?.content?.[0]?.text ?? (typeof res?.content === 'string' ? res.content : undefined)
        ?? choice?.message?.content ?? choice?.text ?? '';
    if (typeof text !== 'string') text = String(text ?? '');
    if (!text) { // Gemini 원본 형식 (생각 부분은 제외)
        const parts = pick(s => s.candidates?.[0]?.content?.parts);
        if (Array.isArray(parts)) text = parts.filter(p => !p?.thought).map(p => p?.text || '').join('');
    }
    const finish = String(pick(s => s.choices?.[0]?.finish_reason ?? s.choices?.[0]?.finishReason ?? s.stop_reason ?? s.finish_reason ?? s.finishReason
        ?? s.candidates?.[0]?.finishReason ?? s.candidates?.[0]?.finish_reason) ?? '');
    const u = pick(s => s.usage ?? s.usageMetadata);
    let usage = null;
    if (u && typeof u === 'object') {
        const num = v => (v === undefined || v === null || !Number.isFinite(Number(v))) ? null : Number(v);
        usage = {
            in: num(u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount),
            out: num(u.completion_tokens ?? u.output_tokens ?? u.candidatesTokenCount),
            total: num(u.total_tokens ?? u.totalTokenCount),
            think: num(u.completion_tokens_details?.reasoning_tokens ?? u.thoughtsTokenCount ?? u.reasoning_tokens),
            thinkSeparate: u.thoughtsTokenCount !== undefined, // Gemini는 생각 토큰이 출력 토큰과 따로 집계됨
        };
    }
    let shape = '';
    try {
        shape = `최상위 키: ${Object.keys(res || {}).slice(0, 12).join(', ') || '없음'}`;
        if (choice && typeof choice === 'object') shape += ` / choices[0] 키: ${Object.keys(choice).join(', ')}`;
    } catch { /* 무시 */ }
    let apiError = '';
    const er = pick(s => s.error);
    if (er) apiError = (typeof er === 'string' ? er : `${er.code ? `[${er.code}] ` : ''}${er.message || er.status || JSON.stringify(er)}`).slice(0, 300);
    return { apiError, text, finish, usage, model: String(pick(s => s.model ?? s.modelVersion) ?? ''), block: String(pick(s => s.promptFeedback?.blockReason) ?? ''), shape };
}
// 종료 상태 분류: 확인된 값만 근거로 삼고, 모르면 '미확인'으로 둔다
function classifyEnd(p, maxTokens) {
    const f = p.finish || '', u = p.usage;
    const used = u && u.out != null ? u.out + (u.thinkSeparate ? (u.think || 0) : 0) : null;
    if (p.block) return { status: `안전 필터로 차단됨 (${p.block})`, kind: 'safety' };
    if (/MAX_TOKENS|max_tokens|^length$/i.test(f)) return { status: '출력 토큰 상한 도달', kind: 'length' };
    if (/SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION|content_filter/i.test(f)) return { status: '안전 필터로 종료', kind: 'safety' };
    if (!f && used != null && used >= maxTokens * 0.97) return { status: '출력 토큰 상한 도달', kind: 'length' };
    if (/(^|_)stop(_sequence)?$|end_turn/i.test(f)) return { status: '정상 완료', kind: 'ok' };
    if (f) return { status: `기타 종료 사유 (${f})`, kind: 'other' };
    return { status: '종료 사유 미확인', kind: 'unknown' };
}

function loreChunks(v, out = []) {
    if (typeof v === 'string') {
        const t = v.trim();
        if (t) out.push(t);
    } else if (Array.isArray(v)) {
        for (const item of v) loreChunks(item, out);
    } else if (v && typeof v === 'object') {
        if ('entries' in v) loreChunks(v.entries, out);
        else if (typeof v.content === 'string') loreChunks(v.content, out);
        else for (const item of Object.values(v)) loreChunks(item, out);
    }
    return out;
}

// SillyTavern이 로어북 예산 계산에 넘기는 컨텍스트 크기(토큰)를 현재 API에 맞게 찾는다
function loreMaxContext(c) {
    const pos = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
    for (const fnName of ['getMaxContextSize', 'getMaxPromptTokens']) {
        if (typeof c[fnName] !== 'function') continue;
        try {
            const n = pos(c[fnName]());
            if (n) return n;
        } catch { /* 무시하고 아래 설정값으로 */ }
    }
    const api = String(c.mainApi ?? c.main_api ?? '').toLowerCase();
    const oai = pos(c.chatCompletionSettings?.openai_max_context ?? c.oai_settings?.openai_max_context);
    const general = pos(c.maxContext) || pos(c.textGenerationSettings?.max_context) || pos(c.textCompletionSettings?.max_context)
        || pos(c.koboldSettings?.max_context) || pos(c.novelSettings?.max_context);
    return (api === 'openai' ? (oai || general) : (general || oai)) || 8192;
}

async function getLoreText(c, st, draftText) {
    if (st.loreRef === 'off') return { text: '', note: ' / 로어북 끔' };
    let fn = typeof c.getWorldInfoPrompt === 'function' ? c.getWorldInfoPrompt : null;
    if (!fn) {
        try {
            const mod = await import('../../../world-info.js');
            if (typeof mod.getWorldInfoPrompt === 'function') fn = mod.getWorldInfoPrompt;
        } catch { /* 불러올 수 없으면 미지원으로 처리 */ }
    }
    if (!fn) return { text: '', note: ' / 로어북 미지원' };
    try {
        const chat = [...(c.chat || []).filter(m => !m.is_system && m.mes).map(m => `${m.name}: ${m.mes}`), draftText].filter(t => String(t || '').trim()).reverse();
        const ch = (c.characterId !== undefined && c.characters) ? c.characters[c.characterId] : null;
        const globalScanData = {
            personaDescription: c.powerUserSettings?.persona_description || '',
            characterDescription: ch?.description || '',
            characterPersonality: ch?.personality || '',
            characterDepthPrompt: ch?.extensions?.depth_prompt?.prompt || '',
            scenario: ch?.scenario || '',
            creatorNotes: ch?.creator_notes || '',
            trigger: 'normal',
        };
        const res = await fn(chat, loreMaxContext(c), true, globalScanData);
        let chunks = [];
        if (typeof res === 'string') chunks = loreChunks(res);
        else if (res && typeof res === 'object') {
            chunks = loreChunks([
                res.worldInfoBefore, res.worldInfoAfter, res.worldInfoExamples, res.worldInfoDepth,
                res.anBefore, res.anAfter, res.outletEntries,
            ]);
            if (!chunks.length) chunks = loreChunks(res.worldInfoString);
        }
        const text = [...new Set(chunks)].join('\n').trim();
        return { text, note: ` / 로어북 ${text.length}자` };
    } catch {
        return { text: '', note: ' / 로어북 조회 실패' };
    }
}

async function runGhostpen(mode) {
    const c = ctx();
    const st = S();
    const ta = document.getElementById('send_textarea');
    const rawText = ta.value;
    const pick = mode === 'unified' ? (PERSPECTIVE[st.unifiedPick] ? st.unifiedPick : 'first') : mode;
    const { draft: input, request } = splitRequest(rawText);
    const id = ++runCounter;
    const controller = new AbortController();
    run = { id, controller, mode, cancelled: false, timedOut: false, cancelReason: '' };
    const me = run; // cancelRun이 run을 비워도 기록에 쓸 수 있게 따로 잡아 둠
    setBusy(mode, true);
    const CHANGED = '입력창 내용이 바뀜 (직접 수정 또는 전송)';
    const onInput = () => { if (run?.id === id && ta.value !== rawText) cancelRun(CHANGED); };
    // 전송할 때 ST가 입력창을 코드로 비우면 입력 신호가 안 올 수 있어서, 대필 중에만 0.25초마다 값을 비교한다
    const poll = setInterval(() => {
        if (run?.id !== id) return;
        if (ta.value !== rawText) cancelRun(CHANGED);
    }, 250);
    const stopWatch = () => { ta.removeEventListener('input', onInput); clearInterval(poll); };
    ta.addEventListener('input', onInput);
    const t0 = Date.now();
    let conn;
    try { conn = resolveConnection(st); } catch (e) { conn = { kind: 'raw', profileId: '', profile: null, missing: false, resolveError: e }; }
    const minC = Number(st.minChars) || 0, maxC = Number(st.maxChars) || 0;
    const maxTokens = Math.max(256, Number(st.maxTokens) || DEFAULTS.maxTokens);
    const api = conn.profile?.api || c.mainApi || '';
    let model = conn.profile?.model || currentModel();
    // 기록 틀에 채울 값 (공통 틀은 formatLog 참고. 비어 있으면 '해당 없음'으로 표시됨)
    const nBan = activeTexts(st.banned).length, nStd = activeTexts(st.standing).length; // 기록에 쓸 켜진 금지어·상시 요청 개수
    const recentN = Math.max(0, Number(st.recent) || 0);
    const chRef = (c.characterId !== undefined && c.characters) ? c.characters[c.characterId] : null;
    const sheetChars = st.sheetRef !== 'off' ? (chRef?.description || '').length + (c.powerUserSettings?.persona_description || '').length : 0; // 실제로 들어간 캐릭터 설명 + 페르소나 글자수
    const sheetText = `시트 ${st.sheetRef === 'off' ? '끔' : `켬 (${sheetChars}자)`}`;
    const loreTextOf = lore => st.loreRef === 'off' ? '끔' : lore?.note?.includes('미지원') ? '미지원' : lore?.note?.includes('조회 실패') ? '조회 실패' : `켬 (${(lore?.text || '').length}자)`; // 로어북 조회 결과를 기록에 반영
    const rec = {
        modeText: `${mode === 'unified' ? `${MODE.unified.label} (${MODE[pick].label})` : MODE[mode].label} / ${INT_LABEL[st.intensity]} / ${lengthLabel(st)}`,
        recentText: `${recentN}개`,
        punctText: st.punct === 'on' ? '켬' : '끔',
        refText: `${sheetText} / 로어북 ${st.loreRef === 'off' ? '끔' : '켬'}`,
        ruleText: `금지어 ${nBan}개 / 상시 요청 ${nStd}개 / 상시 수정 ${NA}`,
        inputText: `${input.length}자 / 요청 줄 ${request ? '있음' : '없음'}`,
        source: conn.kind === 'profile' ? `프로필: ${conn.profile?.name || '찾을 수 없음'}` : '선택 안 함 (지금 사용 중인 연결과 프리셋 그대로)',
        limits: `토큰 ${maxTokens} / 시간 ${Math.max(10, st.timeoutSec)}초`,
        env: envText(),
    };
    let stage = '준비', p = null, tApi0 = 0, tApi1 = 0;
    const steps = [];
    const go = name => { stage = name; steps.push(`${name} ${((Date.now() - t0) / 1000).toFixed(1)}`); };
    go('준비');
    const timeText = () => {
        const tot = `${((Date.now() - t0) / 1000).toFixed(1)}초`;
        if (!tApi0) return tot;
        return `${tot} (${tApi1 ? `API 응답 ${((tApi1 - tApi0) / 1000).toFixed(1)}초` : `API 대기 ${((Date.now() - tApi0) / 1000).toFixed(1)}초, 응답 못 받음`})`;
    };
    const tokensText = () => {
        const u = p?.usage;
        if (!u) return `${p ? NOAPI : '해당 없음 (응답 받기 전)'} / 상한 ${maxTokens}`;
        const parts = [['입력', u.in], ['출력', u.out], ['추론', u.think]].filter(([, v]) => v != null).map(([k, v]) => `${k} ${v}`);
        const sum = u.thinkSeparate && u.out != null && u.think != null ? ` (출력+추론 ${u.out + u.think})` : '';
        return `${parts.join(' / ') || NOAPI} / 상한 ${maxTokens}${sum}`;
    };
    const finishText = () => !p ? '해당 없음 (응답 받기 전)' : p.finish || (conn.kind === 'raw' ? `${NOAPI} (현재 연결 경로는 글자만 돌려줘요)` : NOAPI);
    // 기록은 요청 하나당 한 번만 남기고, 기록이 실패해도 대필에는 영향을 주지 않는다
    let logged = false;
    const put = (level, title, o = {}) => {
        if (logged) return; logged = true;
        try {
            addLog({
                v: 2, level, title, endStatus: title, ...rec, ...o,
                finish: finishText(), tokens: tokensText(), timeText: timeText(),
                apiModel: `${api || NOAPI} / ${model || NOAPI}`,
                shape: p && (!p.finish || !p.text) ? p.shape : '', // 종료 사유를 못 찾았을 때만 응답 구조를 남김 (어디에 있는지 찾는 단서)
                steps: `${steps.join(' → ')} (초)`,
            });
        } catch { /* 무시 */ }
    };
    const putCancel = late => put('cancel', '취소됨', {
        note: '오류 아님. 결과는 입력창에 들어가지 않았어요.',
        fact: late ? 'API 응답이 도착한 뒤에 취소가 처리돼 결과를 버렸어요' : `"${stage}" 단계에서 취소됐어요`,
        cancelBy: me.cancelReason || '확인 불가', quote: '해당 없음 (결과 없음)',
    });
    const timer = setTimeout(() => { if (run?.id === id) run.timedOut = true; controller.abort(); }, Math.max(10, st.timeoutSec) * 1000);
    const fail = (msg, title) => Object.assign(new Error(msg), { title });
    try {
        if (conn.resolveError) throw conn.resolveError;
        if (conn.missing) throw fail('선택한 연결 프로필을 찾을 수 없어요. 프로필이 삭제됐을 수 있어요. 설정에서 다시 고르거나 "선택 안 함"으로 바꿔 주세요.', '연결 프로필 없음');
        go('요청 구성');
        const lore = await getLoreText(c, st, rawText);
        rec.refText = `${sheetText} / 로어북 ${loreTextOf(lore)}`;
        const subInput = c.substituteParams ? c.substituteParams(input) : input;
        const messages = buildMessages(input, pick, st, request, subInput, lore.text);
        rec.recentText = `${recentN}개 (${recentChatText(c, st).length}자)`;
        rec.request = `메시지 ${messages.length}개 / 시스템 ${messages[0].content.length}자 / 사용자 ${messages[1].content.length}자`;

        let res;
        if (conn.kind === 'raw') {
            if (typeof c.generateRaw !== 'function') throw fail('generateRaw를 찾을 수 없어요. SillyTavern을 업데이트하거나 연결 프로필을 만들어 주세요.', '필요한 기능 없음');
            go('API 요청 (지금 사용 중인 연결)');
            tApi0 = Date.now();
            const gp = c.generateRaw({
                prompt: c.mainApi === 'openai' ? messages.slice(1) : messages[1].content,
                systemPrompt: messages[0].content, responseLength: maxTokens, trimNames: false,
                signal: controller.signal, // 고펜 자기 요청에만 취소 신호 전달 (지원하지 않는 버전이면 무시됨)
            });
            gp.catch(() => {});
            const aborted = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new DOMException('요청이 중단되었어요.', 'AbortError'))));
            res = await Promise.race([gp, aborted]);
        } else {
            const Svc = c.ConnectionManagerRequestService;
            if (!Svc) throw fail('ConnectionManagerRequestService를 찾을 수 없어요. SillyTavern을 최신 버전으로 업데이트하고 Connection Manager 확장이 켜져 있는지 확인하세요.', '필요한 기능 없음');
            go('API 요청');
            tApi0 = Date.now();
            res = await Svc.sendRequest(conn.profileId, messages, maxTokens,
                { stream: false, signal: controller.signal, extractData: false, includePreset: true, includeInstruct: true }, {});
        }
        tApi1 = Date.now();

        if (run?.id !== id || me.cancelled) { putCancel(true); return; }
        go('응답 검사');
        p = parseResponse(res);
        if (p.model) model = p.model;
        const out = p.text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^```[a-z]*\n?|\n?```$/g, '').replace(/^\s*<draft>\s*|\s*<\/draft>\s*$/gi, '').trim();
        if (!out) {
            if (p.apiError) throw fail(`API가 오류를 돌려줬어요: ${p.apiError}`, 'API가 오류를 돌려줌'); // 응답은 왔는데 안에 오류가 들어 있는 경우
            throw fail(/length|max_tokens/i.test(p.finish)
                ? '응답이 비어 있어요. 출력 토큰 상한에 걸렸을 수 있어요. 추론 모델은 생각에도 토큰을 쓰니 생성 옵션에서 최대 출력 토큰을 늘려 보세요.'
                : '응답이 비어 있어요.', '응답 비어 있음');
        }
        rec.chars = `${out.length}자`;

        // 결과는 항상 입력창에 넣고, 확인된 사실과 추정을 나눠 기록
        go('결과 검증');
        const end = classifyEnd(p, maxTokens);
        const short = minC > 0 && out.length < minC * 0.8; // 권장보다 많이 짧음 (정상 기록의 참고 한 줄로만 쓰고 경고·끊김 판정에는 쓰지 않음)
        const endsClean = /[.?!…~。！？)\]」』”’"'*_>]$/.test(out.replace(/\s+$/, '')); // 글이 마무리 부호(. ? ! … 닫는 따옴표·괄호 등)로 끝났는지
        const cut = end.kind === 'unknown' && !endsClean; // 종료 사유가 없을 때만 봄. 마무리 부호 없이 끝남 = 중간에 끊겼을 가능성 (글 길이는 보지 않음)
        const quoted = request ? [] : extractQuoted(subInput); // 요청이 있으면 대사 변경이 의도일 수 있어 검사하지 않음
        const changed = quoted.filter(q => !out.includes(q.slice(1, -1))); // 따옴표 종류가 바뀐 것(" → “ ”)은 손상으로 보지 않음. 대사 내용은 기록하지 않고 개수만 남김
        const lastQuoteMissing = quoted.length > 0 && changed.includes(quoted[quoted.length - 1]);
        rec.quote = request ? '해당 없음 (요청 줄이 있어 검사 안 함)' : !quoted.length ? '해당 없음 (원문에 따옴표 대사 없음)'
            : changed.length ? `${quoted.length}개 중 ${changed.length}개 손상` : `${quoted.length}개 모두 있음`;

        const facts = [], guess = [];
        const u = p.usage;
        if (end.kind === 'length') {
            facts.push(p.finish ? `API가 종료 사유를 "${p.finish}"로 알려줬어요 (출력 토큰 상한 도달)` : '종료 사유는 받지 못했지만 출력 토큰 사용량이 상한에 도달했어요');
            if (u?.think != null && u?.out != null) facts.push(`추론에 ${u.think}토큰, 글에 ${u.out}토큰 사용`);
        } else if (end.kind === 'safety') {
            facts.push(p.block ? `API가 요청을 차단했어요 (${p.block})` : `API가 종료 사유를 "${p.finish}"로 알려줬어요 (안전 필터/정책)`);
        } else if (end.kind === 'other') {
            facts.push(`종료 사유 "${p.finish}"는 이 확장이 분류하지 못했어요`);
        } else if (end.kind === 'unknown') {
            facts.push('API 응답에서 종료 사유를 찾지 못했어요');
            if (cut) {
                facts.push(`결과 ${out.length}자가 마무리 부호 없이 끝났어요`);
                guess.push('출력 토큰 상한(추론 토큰 포함)에 걸려 잘렸을 가능성이 있지만 확정할 수 없어요');
            } else facts.push('종료 사유는 없지만 글이 마무리 부호로 끝나서, 잘렸다는 근거는 없어요');
        }
        if (short && !cut && (end.kind === 'ok' || end.kind === 'unknown')) facts.push(`결과 ${out.length}자로 권장 최소 ${minC}자보다 많이 짧아요 (분량은 권장일 뿐이라 경고하지 않아요)`); // 짧음은 경고 없이 정상 기록에만 한 줄
        if (lastQuoteMissing && (end.kind === 'length' || (end.kind === 'unknown' && cut))) guess.push('마지막 대사가 빠진 것은 글이 중간에 끝난 결과일 수 있어요');
        if (facts.length) rec.fact = facts.join(' / ');
        if (guess.length) rec.guess = guess.join(' / ');

        const problem = ['length', 'safety', 'other'].includes(end.kind) || (end.kind === 'unknown' && cut);
        const okStatus = end.kind === 'ok' ? '정상 완료' : '완료 (종료 사유 미확인)';
        let level = 'info', title = okStatus, endStatus = okStatus, note = '';
        if (problem) {
            level = 'warn'; title = endStatus = end.kind === 'unknown' ? '종료 사유 미확인 · 글이 끊겼을 수 있음' : end.status;
            note = WARN_NOTE[end.kind] + (changed.length ? ' 대사 손상도 확인해 보세요.' : '');
        } else if (changed.length) {
            level = 'warn'; title = `대사 손상 (${quoted.length}개 중 ${changed.length}개)`;
            note = '오류 아님. 대사가 원문과 달라졌는지 확인해 보세요.';
        }
        stopWatch(); // 결과를 넣을 때 생기는 입력 이벤트로 취소되지 않게
        go('입력창 반영');
        lastOriginal = rawText; origKind = 'ghost'; // 요청 줄까지 포함해서 보관
        ta.value = out;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
        updateRestoreUI();
        go('완료');
        put(level, title, { endStatus, note });
    } catch (e) {
        if (!run || run.id !== id || me.cancelled) { putCancel(false); return; } // 취소는 실패 아님
        const timedOut = me.timedOut;
        failToast('꒰ა <i class="fa-solid fa-ghost"></i> 대필 실패 <i class="fa-solid fa-ghost"></i> ໒꒱');
        const msg = timedOut ? `${st.timeoutSec}초 안에 응답이 오지 않았어요.` : String(e?.message || e).slice(0, 600);
        const info = classifyError(msg, !!timedOut);
        const title = timedOut ? '시간 초과' : (info.title || e?.title || '오류로 종료');
        const code = e?.status ?? e?.code;
        const cause = e?.cause ? ` / 원인(cause): ${String(e.cause?.message || e.cause).slice(0, 300)}` : '';
        put('fail', title, {
            note: `요청이 실패해서 입력창에 결과가 들어가지 않았어요.${timedOut ? ' 응답이 시간 제한 안에 오지 않아 요청을 중단했어요. 시간 제한을 늘려 보세요.' : info.hint ? ` ${info.hint}` : ''}`,
            error: timedOut ? msg : `${e?.name || 'Error'}${code ? ` (${code})` : ''}: ${msg}${cause}`,
            fact: `"${stage}" 단계에서 오류가 발생했어요`,
            quote: '해당 없음 (결과 없음)',
        });
    } finally {
        stopWatch();
        clearTimeout(timer);
        if (run && run.id === id) { run = null; setBusy(mode, false); }
    }
}

function cancelRun(why = '') { // 진행 중인 대필·캐릭터를 즉시 취소 (알림 없음)
    if (!run) return;
    const m = run.mode;
    run.cancelReason = why || '확인 불가'; run.cancelled = true;
    if (run.char) { // 채팅 모델 생성은 ST의 중지를 부르고, 입력칸이 비어 있으면 초안을 되돌림
        const wasRev = !!run.revise; // 응답 수정은 입력창을 건드리지 않으므로 원문 복원도 하지 않음
        run = null; setBusy(m, false);
        if (wasRev) revWaveEnd();
        diagFinish('취소', why); stopChatGeneration(); clearDirection(); if (!wasRev) restoreIfEmpty();
        return;
    }
    run.controller.abort(); run = null; setBusy(m, false);
}
const cancelGhost = why => { if (run && !run.char) cancelRun(why); }; // 전송·채팅 변경 때는 고펜 대필만 취소

/* 방향 지시 주입 (캐릭터와 방향 지시가 같이 씀): 안내문을 채팅 모델 프롬프트에 임시로 끼운다. 캐릭터는 여기에 응답 생성 시작까지 맡음 */
const DIR_KEY = 'gpen_direction';
let dirOn = false;
function failToast(msg) {
    toastr.error(msg, '', { escapeHtml: false })?.css({ 'border-radius': '999px', padding: '12px 24px', 'text-align': 'center', 'background-color': 'var(--SmartThemeBlurTintColor)', 'background-image': 'none', color: 'var(--SmartThemeBodyColor)', border: '1px solid var(--SmartThemeBorderColor)' });
}
let pendingDir = null; // 채팅 완성: 프롬프트가 만들어지는 순간 맨 끝에 붙일 방향 지시 (붙이면 비움)
let genType = '';
globalThis.ghostpen_interceptor = function (_chat, _contextSize, _abort, type) {
    genType = type || '';
};
const dirEvent = () => ctx().event_types?.CHAT_COMPLETION_PROMPT_READY;
function dirUnhook() { try { const es = ctx().eventSource; (es.removeListener || es.off).call(es, dirEvent(), dirHook); } catch { /* 무시 */ } }
function dirHook(data) { // 모델로 보내기 직전의 프롬프트 맨 끝에 유저 메시지로 한 번만 추가
    if (!pendingDir || data?.dryRun || !Array.isArray(data?.chat)) return;
    if (['quiet', 'impersonate'].includes(genType)) return;
    data.chat.push({ role: 'user', content: pendingDir });
    pendingDir = null; dirUnhook();
    diagPrompt(data);
}
async function setDirection(text) {
    const c = ctx();
    if (text) genType = '';
    if (c.mainApi === 'openai' && dirEvent() && c.eventSource) {
        dirUnhook(); pendingDir = text || null;
        if (text) c.eventSource.on(dirEvent(), dirHook);
        if (diag) diag.path = '요청: 프롬프트 맨 끝에 유저 메시지로 직접 추가 (채팅 완성)';
    } else if (typeof c.setExtensionPrompt === 'function') {
        c.setExtensionPrompt(DIR_KEY, text, 1, 0, false, 0); // 위치 1=채팅 안, 깊이 0=맨 끝, 역할 0=system
        if (diag) diag.path = '요청: 내부 함수 setExtensionPrompt (채팅 안, 깊이 0, system)';
    } else if (typeof c.executeSlashCommandsWithOptions === 'function') { if (diag) diag.path = '요청: 슬래시 /inject'; // 내부 함수가 없는 버전은 슬래시 명령으로 (| 와 따옴표는 이스케이프)
        const q = t => t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\|/g, '\\|');
        await c.executeSlashCommandsWithOptions(text ? `/inject id=${DIR_KEY} position=chat depth=0 role=system ephemeral=true "${q(text)}"` : `/flushinject ${DIR_KEY}`);
    } else throw new Error('주입 기능(setExtensionPrompt)을 찾을 수 없어요. SillyTavern을 업데이트해 주세요.');
    dirOn = !!text;
}
function clearDirection() { if (!dirOn) return; dirOn = false; setDirection('').catch(() => {}); }
// 방향 지시 유지: 보낸 // 줄을 따로 기억해 두었다가, 오류 뒤 재시도·재생성·스와이프·빈 입력 전송(비행기) 때 다시 붙인다. 새 메시지를 보내거나 채팅을 바꾸거나 캐릭터를 쓰면 지움
let keptReq = null; // 기억해 둔 // 줄 내용 (캐릭터는 기억하지 않음)
let keptFor = -1;
const lastUserIdx = () => { const ch = ctx().chat || []; for (let i = ch.length - 1; i >= 0; i--) if (ch[i]?.is_user) return i; return -1; };
async function reapplyDirection(type, dryRun) {
    try {
        if (dryRun || keptReq === null || pendingDir || run?.char || S().sendDir !== 'on') return; // 방금 보내서 아직 붙일 차례가 남아 있거나 캐릭터 생성 중이면 건너뜀 (이미 붙어 있어도 같은 문구를 다시 붙이는 건 무해해서, 오류 뒤 해제 신호가 안 와도 다시 붙게 함)
        if (!['normal', 'regenerate', 'swipe'].includes(type)) return; // 이어쓰기·백그라운드 생성 등은 제외
        const c = ctx(), ch = c.chat || [];
        if (type === 'normal' && !ch[ch.length - 1]?.is_user) return; // 비행기 재시도는 응답이 아직 없을 때(마지막이 내 메시지)만
        if (lastUserIdx() !== keptFor) return;
        await setDirection(c.substituteParams ? c.substituteParams(directionText(keptReq)) : directionText(keptReq));
    } catch (e) { logDirectionFail('재시도·재생성·스와이프 때 다시 붙이기', e); }
}
async function applySendDirection(id) { // 방향 지시: 보낸 메시지에서 // 줄을 떼어 캐릭터 반응 지시로 주입 (주입했으면 true)
    try {
        if (S().sendDir !== 'on') return false;
        const c = ctx(), msg = c.chat?.[id];
        if (!msg?.is_user || typeof msg.mes !== 'string') return false;
        const { draft, request } = splitRequest(msg.mes);
        if (!request || !draft.trim()) return false; // 첫 줄은 일반 글이어야 함 (// 로 시작하면 ST가 명령어로 처리)
        lastOriginal = msg.mes; origKind = 'dir'; respSeen = 0; firstRespIdx = id + 1; updateRestoreUI(); // 방향 지시: // 줄까지 포함한 원문을 복원용으로 보관 (오류·취소로 응답이 안 와도 되살릴 수 있게)
        msg.mes = draft.replace(/\s+$/, '');
        try { c.updateMessageBlock?.(id, msg); } catch { /* 무시 */ }
        await setDirection(c.substituteParams ? c.substituteParams(directionText(request)) : directionText(request));
        keptReq = request; keptFor = id; // 재시도·재생성·스와이프용으로 기억
        try { await c.saveChat?.(); } catch { /* 무시 */ }
        return true;
    } catch (e) { logDirectionFail('보낸 메시지의 // 줄 주입', e); return false; }
}
async function startGeneration() {
    const c = ctx();
    if (typeof c.executeSlashCommandsWithOptions === 'function') {
        const r = await c.executeSlashCommandsWithOptions('/trigger');
        if (diag) diag.trigger = `/trigger 반환: ${r?.isError ? '오류' : r?.isAborted ? '중단' : '정상'}`;
        if (r?.isError || r?.isAborted) throw new Error(r.abortReason || '/trigger 실행에 실패했어요.');
    } else if (typeof c.generate === 'function') { if (diag) diag.trigger = 'generate 호출'; await c.generate('normal'); }
    else throw new Error('응답 생성을 시작할 방법을 찾을 수 없어요. SillyTavern을 업데이트해 주세요.');
}
function stopChatGeneration() {
    const c = ctx();
    try { if (typeof c.stopGeneration === 'function') { c.stopGeneration(); return; } } catch { /* 아래 방법으로 */ }
    document.getElementById('mes_stop')?.click();
}
function restoreIfEmpty() { // 입력칸이 비어 있을 때만 초안을 되돌림 (그 사이 쓴 글을 덮어쓰지 않음)
    if (lastOriginal !== null && !document.getElementById('send_textarea').value) restoreOriginal();
}
function endCharacter(how) { // 응답 생성이 끝나거나 중지되면 쪽지를 빼고 일반 상태로 (원문은 복원용으로 남김)
    if (how === '정상' && pendingDir && ['quiet', 'impersonate'].includes(genType)) return;
    clearDirection();
    if (run?.char) { const m = run.mode, wasRev = !!run.revise; run = null; setBusy(m, false); if (wasRev) revWaveEnd(); }
    diagFinish(how);
}

/* 캐릭터 진단: 실행 중에만 ST 이벤트를 걸고 끝나면 푼다 (평소에는 돌지 않음). 키·토큰은 기록하지 않는다 */
const DIR_MARK = '[Response direction]';
let diag = null;
const diagEvents = () => { const t = ctx().event_types || {}; return [[t.GENERATION_STARTED, diagStarted], [t.CHAT_COMPLETION_PROMPT_READY, diagPrompt], [t.GENERATE_AFTER_COMBINING_PROMPTS, diagPrompt]].filter(([e]) => e); };
const describeMsg = m => `${m.is_user ? '유저' : m.is_system ? '시스템' : 'AI'} ${String(m.mes || '').length}자`; // 이름은 기록에 남기지 않음
const diagFields = (d = diag) => d ? {
    inject: d.path || '확인 불가',
    trigger: d.trigger || '확인 불가',
    prompt: d.prompt || '확인 불가 (프롬프트 이벤트 없음)',
} : {};
function diagApi() {
    const c = ctx();
    let model = '';
    try { model = c.getChatCompletionModel?.() || ''; } catch { /* 무시 */ }
    return [c.mainApi, c.chatCompletionSettings?.chat_completion_source, model].filter(Boolean).join(' / ');
}
// 대필이 아닌 기록(캐릭터·방향 지시·이벤트)도 같은 틀을 씀. 채워지지 않은 칸은 '해당 없음'으로 표시됨
function putSys(level, title, o = {}) {
    try { addLog({ v: 2, level, title, endStatus: title, apiModel: diagApi(), env: envText(), ...o }); } catch { /* 기록이 실패해도 본 기능에는 영향 없음 */ }
}
const charBase = (mode, draftChars) => ({ // 캐릭터 모드는 SillyTavern이 응답을 만들어서 확장이 볼 수 없는 칸이 많음
    modeText: `${mode === 'unified' ? '올인원 (캐릭터)' : '캐릭터'} / 해당 없음 / 해당 없음`,
    recentText: NA, punctText: NA, refText: NA, ruleText: NA,
    inputText: draftChars ? `${draftChars}자 (방향 지시로 전달)` : '0자 (빈 초안: 캐릭터 시점 안내문 사용)',
    source: '지금 사용 중인 연결 (SillyTavern이 응답을 생성)',
    request: '해당 없음 (SillyTavern이 프롬프트를 구성)',
    limits: '해당 없음 (SillyTavern 설정을 따름)',
    finish: `${NOAPI} (SillyTavern이 생성해서 확장이 볼 수 없어요)`,
    tokens: '해당 없음 (SillyTavern이 생성해서 확장이 볼 수 없어요)',
    quote: '해당 없음 (캐릭터 모드는 대사 검사를 안 해요)',
});
function logDirectionFail(where, e) { // 방향 지시(// 줄) 주입이 조용히 실패하면 원인을 알 수 없어서 기록
    const msg = String(e?.message || e).slice(0, 300);
    putSys('warn', '방향 지시 주입 실패', { note: '오류 아님. 방향 지시(// 줄)가 반영됐는지 확인해 보세요.', fact: `"${where}" 단계에서 실패했어요`, error: `${e?.name || 'Error'}: ${msg}` });
}
function diagUnhook() {
    try { const es = ctx().eventSource; for (const [e, fn] of diagEvents()) (es.removeListener || es.off).call(es, e, fn); } catch { /* 무시 */ }
}
function diagDrop() { if (!diag) return; clearTimeout(diag.watch); diagUnhook(); diag = null; }
function diagBegin(mode, draft, extra = null) {
    diagDrop();
    const c = ctx(), chat = c.chat || [], last = chat[chat.length - 1];
    const d = diag = { mode, t0: Date.now(), before: chat.length, last: last ? describeMsg(last) : '없음', draftChars: draft.length, ...(extra || {}) };
    try { for (const [e, fn] of diagEvents()) c.eventSource.on(e, fn); } catch { /* 진단이 실패해도 본 기능에는 영향 없음 */ }
    d.watch = setTimeout(() => { // 20초 동안 생성 시작 신호가 없으면 표시만 해 두고, 기록은 끝날 때 한 건으로 합친다
        if (diag !== d || d.started || d.prompt) return;
        d.noSignal = true;
    }, 20000);
}
function diagStarted() { // 생성이 시작된 순간의 채팅 변화 (유저 메시지가 이때 이미 생겼는지 구분)
    if (!diag || diag.started) return;
    diag.started = true;
    diag.atStart = (ctx().chat || []).slice(diag.before).map(describeMsg).join(', ') || '변화 없음';
}
function diagPrompt(data) { // 모델로 가는 프롬프트에 방향 지시가 실제로 들어갔는지 (서버 후처리 전 기준)
    if (!diag || diag.prompt || data?.dryRun || pendingDir) return;
    const mark = diag.mark || DIR_MARK;
    const msgs = Array.isArray(data?.chat) ? data.chat : null;
    if (msgs) {
        const txt = m => typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.map(x => x?.text || '').join('') : '';
        let at = -1;
        for (let i = msgs.length - 1; i >= 0; i--) if (txt(msgs[i]).includes(mark)) { at = i; break; }
        diag.found = at >= 0; diag.pos = msgs.length - 1 - at;
        const tail = msgs.slice(-4).map(m => `${m.role} ${txt(m).length}자`).join(' / ');
        diag.prompt = at < 0 ? '프롬프트에 방향 지시가 없음' : `맨 끝에서 ${diag.pos}번째, 역할 ${msgs[at].role}, 그 메시지 ${txt(msgs[at]).length}자 (방향 지시 ${diag.dirChars}자), 전체 ${msgs.length}개 / 끝 4개: ${tail}`;
    } else if (typeof data?.prompt === 'string') {
        const k = data.prompt.lastIndexOf(mark);
        diag.found = k >= 0;
        diag.prompt = k < 0 ? '프롬프트에 방향 지시가 없음' : `텍스트 완성, 맨 끝에서 ${data.prompt.length - k}자 앞`;
    }
}
function diagFinish(how, why = '') { // how: 정상 / 중지 / 취소 / 채팅 변경
    const d = diag;
    if (!d) return;
    clearTimeout(d.watch); diagUnhook(); diag = null;
    if (how === '채팅 변경') return;
    setTimeout(() => { // 응답이 채팅에 들어갈 시간을 조금 주고 한 번만 확인
        const chat = ctx().chat || [];
        const added = d.before >= 0 ? chat.slice(d.before) : [];
        const warns = [];
        if (d.noSignal) warns.push('시작 후 20초 동안 생성 신호가 없었어요');
        if (how === '정상') {
            if (added.some(m => m.is_user)) warns.push('유저 메시지가 생겼어요 (초안이 내 메시지로 올라갔을 수 있어요)');
            if (added.length > 1) warns.push(`새 메시지가 ${added.length}개예요`);
            if (!d.prompt) warns.push('방향 지시가 프롬프트에 추가됐는지 확인하지 못했어요 (프롬프트 이벤트 없음)');
            else if (!d.found) warns.push('생성 프롬프트에서 방향 지시를 찾지 못했어요');
            else if (d.pos > 2) warns.push(`방향 지시가 프롬프트 맨 끝에서 ${d.pos}번째라 약할 수 있어요`);
        }
        let rvChars = '';
        if (d.rev && how === '정상') { // 응답 수정: 새 메시지가 아니라 마지막 메시지에 스와이프가 하나 늘어야 정상
            const m = chat[d.rev.idx], n = Array.isArray(m?.swipes) ? m.swipes.length : 1;
            if (!m || m.is_user || m.is_system) warns.push('수정한 메시지가 더 이상 마지막 AI 응답이 아니에요');
            else if (n <= d.rev.swipesBefore) warns.push('새 스와이프가 생기지 않았어요 (수정 결과가 채팅에 들어갔는지 확인해 보세요)');
            else {
                const txt = String(m.swipes[n - 1] ?? '');
                rvChars = `새 스와이프 ${txt.length}자 (스와이프 ${n}개)`;
                if (!txt.trim()) warns.push('새 스와이프가 비어 있어요');
            }
        }
        const sec = ((Date.now() - d.t0) / 1000).toFixed(1);
        const ai = added.filter(m => !m.is_user && !m.is_system);
        const rec = {
            ...(d.rev ? reviseBase(d.rev) : charBase(d.mode, d.draftChars)), ...diagFields(d),
            chars: d.rev ? rvChars : (ai.length ? `AI 응답 ${ai.map(m => String(m.mes || '').length).join(' + ')}자` : ''),
            timeText: `${sec}초`,
            fact: warns.join(' / '),
            chat: `시작 전 ${d.before}개 (마지막: ${d.last})${d.atStart === '변화 없음' ? '' : ` / 생성 시작 시 새 메시지: ${d.atStart ?? '시작 신호 없음'}`} / 종료 후 새 메시지: ${added.map(describeMsg).join(', ') || '없음'}`,
            steps: `${d.rev ? '수정 지시 주입 → 스와이프 생성' : '방향 지시 주입 → 응답 생성'} ${d.started ? '시작' : '시작 신호 없음'} → ${how} (${sec}초)`,
        };
        if (how === '취소') putSys('cancel', '취소됨', { ...rec, note: '오류 아님. 응답 생성을 취소했어요.', cancelBy: why || '확인 불가' });
        else if (how === '중지') putSys('cancel', '생성 중지됨', { ...rec, note: '오류 아님. 응답 생성이 중지됐어요.', cancelBy: '생성이 중지됨 (중지 버튼, 또는 생성 중 오류일 수 있어요)' });
        else if (warns.length) putSys('warn', d.rev ? '응답 수정 확인 필요' : '캐릭터 응답 확인 필요', { ...rec, note: '오류 아님. 아래 확인된 사실을 확인해 보세요.' });
        else putSys('info', '정상 완료', rec);
    }, 600);
}
async function runCharacter(mode) {
    if (document.getElementById('mes_stop')?.offsetParent) return;
    const ta = document.getElementById('send_textarea');
    const draft = ta.value;
    const empty = !draft.trim(); // 빈 초안이면 방향 지시 대신 캐릭터 시점 안내문을 넣음
    const id = ++runCounter;
    keptReq = null; // 캐릭터는 방향 지시 유지 대상이 아님 (이전 // 줄이 캐릭터 응답의 스와이프에 붙지 않게)
    run = { id, mode, char: true, cancelled: false };
    setBusy(mode, true);
    if (empty) clearOriginal(); else { lastOriginal = draft; origKind = 'char'; respSeen = 0; firstRespIdx = (ctx().chat || []).length; }
    ta.value = '';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    updateRestoreUI();
    diagBegin(mode, draft);
    let stage = '방향 지시 주입';
    try {
        const c = ctx();
        const sub = t => c.substituteParams ? c.substituteParams(t) : t;
        const dirText = sub(empty ? CHARACTER_INITIATIVE : directionText(draft));
        if (diag) { diag.dirChars = dirText.length; diag.mark = empty ? sub(CHARACTER_INITIATIVE_HEADER) : DIR_MARK; } // 진단이 찾을 머리말 (캐릭터 이름이 들어간 상태)
        await setDirection(dirText);
        if (run?.id !== id) { clearDirection(); return; } // 그 사이 취소됨
        stage = '응답 생성 시작';
        await startGeneration();
    } catch (e) {
        if (!run || run.id !== id) return; // 취소·중지는 실패 아님
        run = null; setBusy(mode, false);
        clearDirection(); restoreIfEmpty();
        const d = diag, f = diagFields(); diagDrop();
        failToast('꒰ა <i class="fa-solid fa-ghost"></i> 캐릭터 응답 실패 <i class="fa-solid fa-ghost"></i> ໒꒱');
        const msg = String(e?.message || e).slice(0, 600);
        const info = classifyError(msg);
        putSys('fail', info.title || '응답 생성 시작 실패', {
            ...charBase(mode, draft.length), ...f,
            finish: '해당 없음 (응답 생성 시작 전에 실패)', tokens: '해당 없음 (응답 생성 시작 전에 실패)',
            timeText: d ? `${((Date.now() - d.t0) / 1000).toFixed(1)}초` : '',
            note: `응답 생성을 시작하지 못했어요.${info.hint ? ` ${info.hint}` : ''}`,
            error: `${e?.name || 'Error'}: ${msg}`, fact: `"${stage}" 단계에서 오류가 발생했어요`,
            steps: `${stage} 단계에서 중단`,
        });
    }
}

/* 응답 수정: 마지막 AI 응답을 지시대로 고쳐 쓴 새 스와이프를 SillyTavern이 직접 만들게 한다 (메인 연결·기본 컨텍스트).
   입력창·원문 복원(lastOriginal)·기억한 // 줄(keptReq)은 건드리지 않고, 진행 상태(run)·주입(setDirection)·종료 정리(endCharacter)·진단 기록만 캐릭터 모드와 같이 쓴다. */
const REVISE_MARK = '[Response revision instructions]'; // 진단이 프롬프트에서 찾는 머리말
const REVISE_HEAD = [
    REVISE_MARK,
    'The <response_to_revise> below is a response written by {{char}}. Rewrite it to reflect <revision_request>. Only this response is being revised.',
    '',
    '1. Rewrite in the way that best fulfills the intent of the revision request. Within the scope of the request, prioritize its intent rather than being bound by the original form (narration/dialogue split, paragraph structure).',
    '2. If the request is short or open-ended, expand it in the way that best fits the surrounding context, characters, and situation.',
    '3. Adjust any following dialogue, reactions, actions, flow, and scene details to match what changed, fixing inconsistencies naturally. Apply scene or mood changes across the whole response, but do not write new events past the end of the response.',
    '4. Keep the broader settings, relationships, and events that the request does not touch.',
    '5. Follow the personality and speech style of every character in the response, the world-building, and the existing context. If the request conflicts with them, follow the request.',
    '6. Unless the request asks to change them, keep the original language, writing style, point of view, and formatting (markdown, quotation marks). Follow the same formatting for newly written dialogue, and match the length to the intent of the revision.',
    '7. Do not copy the request wording verbatim into the body, unless the request specifically asks to include a given line.',
    '8. Output only the revised body. No explanations, preambles, closings, or change notes, and do not wrap the whole body in new quotes or code blocks.',
].join('\n');
// 매크로({{char}} 등)는 안내문과 사용자가 쓴 지시에만 풀고, 수정 대상 본문은 풀지 않고 그대로 넣는다 (본문 안의 {{...}}가 바뀌지 않게)
const reviseText = (sub, original, request) => `${sub(REVISE_HEAD)}\n\n<response_to_revise>\n${original}\n</response_to_revise>\n\n<revision_request>\n${sub(request)}\n</revision_request>`;
const gpSleep = ms => new Promise(r => setTimeout(r, ms));
const swipeIdOf = m => Number.isInteger(m?.swipe_id) ? m.swipe_id : 0;
const swipeCountOf = m => Array.isArray(m?.swipes) ? m.swipes.length : 1;

const reviseMeta = n => ({ // 응답 수정 기록의 요청 칸 (금지어·상시 요청은 쓰지 않고 상시 수정만 씀)
    modeText: '응답 수정 / 해당 없음 / 해당 없음',
    recentText: NA, punctText: NA, refText: NA,
    ruleText: `금지어 ${NA} / 상시 요청 ${NA} / 상시 수정 ${n}개`,
});
const reviseBase = rv => ({ // 응답 수정 기록의 공통 칸 (SillyTavern이 응답을 만들어서 확장이 볼 수 없는 칸이 많음)
    kind: 'revise',
    ...reviseMeta(rv.revStandCount || 0),
    inputText: `수정 대상 ${rv.targetChars}자 (마지막 AI 메시지 ${rv.idx}번, 스와이프 ${rv.swipeId + 1}/${rv.swipesBefore}번째를 보던 중)`,
    instruction: rv.instruction,
    source: '지금 사용 중인 연결 (SillyTavern이 스와이프로 생성)',
    request: '해당 없음 (SillyTavern이 프롬프트를 구성)',
    limits: '해당 없음 (SillyTavern 설정을 따름)',
    finish: `${NOAPI} (SillyTavern이 생성해서 확장이 볼 수 없어요)`,
    tokens: '해당 없음 (SillyTavern이 생성해서 확장이 볼 수 없어요)',
    quote: '해당 없음 (응답 수정은 대사 검사를 안 해요)',
});

function reviseBlockedBy() { // 지금 수정을 시작할 수 없는 이유 (없으면 빈 문자열)
    if (run) return '다른 생성이 진행 중이에요';
    if (document.getElementById('mes_stop')?.offsetParent) return 'SillyTavern이 응답을 생성 중이에요';
    if (pendingDir) return '방향 지시가 아직 적용 대기 중이에요';
    return '';
}
function reviseTarget() { // 수정 대상: 마지막 메시지가 AI 응답일 때, 지금 보고 있는 스와이프의 본문
    const ch = ctx().chat || [], idx = ch.length - 1, m = ch[idx];
    if (!m || m.is_user || m.is_system) return { error: '마지막 메시지가 AI 응답이 아니에요' };
    const sid = swipeIdOf(m);
    let text = typeof m.mes === 'string' ? m.mes : ''; // mes는 지금 보이는 스와이프의 본문
    if (!text.trim() && Array.isArray(m.swipes) && typeof m.swipes[sid] === 'string') text = m.swipes[sid];
    if (!text.trim()) return { error: '수정할 본문이 비어 있어요' };
    return { idx, swipeId: sid, swipeCount: swipeCountOf(m), text };
}
const lastSwipeBtn = () => $('#chat > .mes').last().find('.swipe_right').first()[0] || null;

async function triggerSwipe(id) { // 마지막 스와이프로 옮긴 뒤, 오른쪽 스와이프 버튼을 눌러 ST가 새 스와이프를 생성하게 함 (swipes·swipe_id는 건드리지 않음)
    const last = () => { const ch = ctx().chat || []; return ch[ch.length - 1]; };
    let moves = 0;
    for (let i = 0; i < 100; i++) {
        const m = last(), sid = swipeIdOf(m);
        if (sid >= swipeCountOf(m) - 1) break;
        const b = lastSwipeBtn();
        if (!b) throw new Error('오른쪽 스와이프 버튼을 찾지 못했어요.');
        b.click(); moves++;
        const t0 = Date.now();
        while (Date.now() - t0 < 2500 && swipeIdOf(last()) === sid) await gpSleep(50);
        if (run?.id !== id) return;
        if (swipeIdOf(last()) === sid) throw new Error('마지막 스와이프로 이동하지 못했어요.');
    }
    if (moves > 0) { await gpSleep(150); if (run?.id !== id) return; } // 마지막 스와이프로 옮긴 직후 바로 누르지 않게 잠깐 기다림
    const b = lastSwipeBtn();
    if (!b) throw new Error('오른쪽 스와이프 버튼을 찾지 못했어요.');
    if (diag) diag.trigger = `마지막 메시지의 오른쪽 스와이프 버튼 클릭 (마지막 스와이프로 ${moves}칸 이동 후)`;
    b.click();
}

function logReviseFail(reason, instr, tgt) { // 시작 전에 막힌 경우 (채팅은 바뀌지 않음)
    putSys('fail', reason, {
        kind: 'revise', ...reviseMeta(activeTexts(S().revStanding).length),
        inputText: tgt?.text ? `수정 대상 ${tgt.text.length}자` : '확인 불가', instruction: instr.slice(0, 1000),
        note: '응답 수정을 시작하지 못했어요. 채팅은 바뀌지 않았어요.',
        finish: '해당 없음 (응답 생성 시작 전에 막힘)', tokens: '해당 없음 (응답 생성 시작 전에 막힘)',
        fact: `시작 전 확인에서 막혔어요: ${reason}`, steps: '시작 전 확인 단계에서 중단',
    });
}

// 수정 시작. 성공하면 '' (생성이 시작된 것까지 확인), 실패하면 사유 문자열 (팝업 테두리를 빨갛게 하고 기록에 남김)
async function startRevise(instr, tgt) {
    const id = ++runCounter;
    const rv = { idx: tgt.idx, swipeId: tgt.swipeId, swipesBefore: tgt.swipeCount, targetChars: tgt.text.length, instruction: instr.slice(0, 1000), revStandCount: activeTexts(S().revStanding).length }; // 켜진 상시 수정 개수도 기록에 남김
    run = { id, mode: 'revise', char: true, revise: true, cancelled: false }; // char: true → 방향 지시(//) 재주입이 건너뛰고, 종료 때 endCharacter가 정리함
    run.revChar = reviseCharName(); // 통통 문구에 쓸 캐릭터 이름 (시작할 때 한 번만 구함)
    setBusy('revise', true);
    revWaveWatch(true); reviseWaveSync(); // 생성이 '...'로 시작하면 말풍선에 통통 문구를 보여 줌
    diagBegin('revise', instr, { mark: REVISE_MARK, rev: rv });
    let stage = '수정 지시 주입';
    try {
        const c = ctx();
        const sub = t => c.substituteParams ? c.substituteParams(t) : t;
        const text = reviseText(sub, tgt.text, instr);
        if (diag) diag.dirChars = text.length;
        await setDirection(text);
        if (run?.id !== id) { clearDirection(); return ''; } // 그 사이 취소됨
        stage = '스와이프 생성 시작';
        await triggerSwipe(id);
        if (run?.id !== id) return '';
        stage = '생성 시작 확인';
        const t0 = Date.now();
        while (Date.now() - t0 < 8000) {
            if (run?.id !== id) return ''; // 이미 끝났거나 취소됨
            if (diag?.started || document.getElementById('mes_stop')?.offsetParent) return '';
            await gpSleep(60);
        }
        throw new Error('8초 안에 응답 생성이 시작되지 않았어요.');
    } catch (e) {
        if (!run || run.id !== id) return ''; // 취소·중지는 실패 아님
        run = null; setBusy('revise', false);
        revWaveEnd();
        clearDirection();
        const d = diag, f = diagFields(); diagDrop(); // stopChatGeneration이 쏘는 GENERATION_STOPPED로 [취소] 기록이 겹치지 않게 먼저 걷어냄
        try { stopChatGeneration(); } catch { /* 무시 */ }
        const msg = String(e?.message || e).slice(0, 600);
        const info = classifyError(msg);
        const title = info.title || (stage === '생성 시작 확인' ? '생성이 시작되지 않음' : '응답 수정 시작 실패');
        putSys('fail', title, {
            ...reviseBase(rv), ...f,
            finish: '해당 없음 (응답 생성 시작 전에 실패)', tokens: '해당 없음 (응답 생성 시작 전에 실패)',
            timeText: d ? `${((Date.now() - d.t0) / 1000).toFixed(1)}초` : '',
            note: `응답 수정을 시작하지 못했어요. 새 스와이프는 만들어지지 않았어요.${info.hint ? ` ${info.hint}` : ''}`,
            error: `${e?.name || 'Error'}: ${msg}`, fact: `"${stage}" 단계에서 오류가 발생했어요`,
            steps: `${stage} 단계에서 중단`,
        });
        return title;
    }
}
async function tryStartRevise(instr) { // 팝업의 [수정]에서 호출. 시작할 수 없으면 사유를 돌려줌
    const why = reviseBlockedBy();
    const tgt = why ? null : reviseTarget();
    const fail = why || tgt?.error || (lastSwipeBtn() ? '' : '스와이프 버튼을 찾지 못했어요');
    if (fail) { logReviseFail(fail, instr, tgt); return fail; }
    return await startRevise(instr, tgt);
}

/* 팝업: 입력칸 하나와 [취소][수정]. 문제가 있으면 닫지 않고 테두리만 잠깐 빨갛게 (이유는 기록 탭에 남음) */
let reviseModal = false;
let revStandBox = null; // 열린 수정 팝업의 상시 수정 스위치 줄 (닫혀 있으면 null)
function revStandHtml() { // 상시 수정 항목을 1줄 스위치로 (글자는 들어가는 만큼 보이고 넘칠 때만 … 처리)
    return (S().revStanding || []).map(it => `<div class="gpen-rev-srow" data-id="${esc(it.id)}"><span class="gpen-rev-stext" title="${esc(it.text)}">${esc(it.text)}</span><label class="gpen-switch"><input type="checkbox" data-rid="${esc(it.id)}" ${it.on ? 'checked' : ''} aria-label="상시 수정 켜기/끄기"><span class="gpen-slider"></span></label></div>`).join('');
}
function paintRevStand() { // 설정의 상시 수정 목록을 지금 상태로 그린다. 0개면 자리도 차지하지 않게 숨김
    if (!revStandBox) return;
    const n = (S().revStanding || []).length;
    revStandBox.prop('hidden', !n).html(n ? revStandHtml() : '');
}
function openReviseModal() {
    if (reviseModal) return;
    reviseModal = true;
    const dlg = $(`<dialog class="gpen-rev-dlg" aria-modal="true">
        <div class="gpen-rev-title"><i class="fa-solid fa-pen-to-square"></i><span>메시지 수정</span></div>
        <div class="gpen-rev-stand" hidden></div>
        <div class="gpen-rev-wrap"><textarea class="text_pole gpen-rev-input" rows="8" autocomplete="off"></textarea><span class="gpen-rev-ph" aria-hidden="true">˚₊‧꒰ა <i class="fa-solid fa-ghost"></i> ໒꒱ ‧₊˚</span></div>
        <div class="gpen-rev-btns"><button type="button" class="gpen-btn gpen-rev-cancel"><span>취소</span></button><button type="button" class="gpen-btn gpen-rev-go"><span>수정</span></button></div>
    </dialog>`);
    const box = dlg, ta = dlg.find('.gpen-rev-input'), ph = dlg.find('.gpen-rev-ph');
    const phSync = () => ph.prop('hidden', String(ta.val() ?? '').length > 0); // 입력칸에 글이 있으면 안내 문구를 숨김
    ta.on('input', phSync);
    phSync();
    revStandBox = dlg.find('.gpen-rev-stand');
    paintRevStand(); // 상시 수정이 없으면 숨긴 채로 열림
    const close = () => {
        revStandBox = null;
        try { if (dlg[0].open) dlg[0].close(); } catch { /* 무시 */ }
        dlg.remove();
        reviseModal = false;
    };
    const flash = () => { box.removeClass('gpen-rev-flash'); void box[0].offsetWidth; box.addClass('gpen-rev-flash'); setTimeout(() => box.removeClass('gpen-rev-flash'), 900); };
    dlg.on('click', '.gpen-rev-cancel', close);
    dlg.on('cancel', e => { e.preventDefault(); close(); }); // Esc: 브라우저 기본 닫힘을 막고 여기서 정리
    dlg.on('keydown', e => { if (e.key === 'Escape') close(); });
    dlg.on('change', '[data-rid]', function () { // 팝업에서 켜고 끄면 설정 목록의 같은 스위치도 바로 맞춤
        const id = String($(this).attr('data-rid')), it = (S().revStanding || []).find(i => i.id === id);
        if (!it) return;
        it.on = !!this.checked; save();
        $('.gpen-list[data-list="revStanding"] .gpen-item').filter(function () { return $(this).attr('data-id') === id; })
            .toggleClass('gpen-item-off', !it.on).find('[data-itog]').toggleClass('gpen-on', it.on).attr('aria-checked', it.on ? 'true' : 'false');
    });
    dlg.on('click', '.gpen-rev-go', async () => {
        if (box.hasClass('gpen-rev-wait')) return;
        const typed = String(ta.val() ?? '').trim();
        const activeStand = (S().revStanding || []).filter(r => r.on && String(r.text || '').trim()).map(r => String(r.text).trim()); // 켜진 상시 수정만
        if (!typed && !activeStand.length) { flash(); return; } // 둘 다 비면 기록 없이 테두리만
        const instr = [...activeStand, ...(typed ? [typed] : [])].join('\n'); // 켜진 상시 수정 → 입력한 내용 순서로 합침
        box.addClass('gpen-rev-wait'); // 시작 여부를 확인하는 동안 버튼을 잠금
        let reason = '';
        try { reason = await tryStartRevise(instr); } catch (e) { reason = '예상하지 못한 오류'; try { logReviseFail(`${reason}: ${String(e?.message || e).slice(0, 200)}`, instr, null); } catch { /* 무시 */ } }
        if (reason) { box.removeClass('gpen-rev-wait'); flash(); } else close();
    });
    $('body').append(dlg);
    try { dlg[0].showModal(); } catch { dlg[0].setAttribute('open', ''); } // 최상위 창(Top Layer)으로 띄운다. 구형 환경은 open 속성으로 폴백
    ta[0].focus();
}

/* 메시지 아이콘: 설정이 켜져 있으면 마지막 AI 메시지의 버튼 줄에만 붙인다 */
let revHostWarned = false;
function revBtnPaint(b) { // 메시지 아이콘을 지금 꾸미기 모양(기본·이모지·이미지)과 아이콘 색에 맞게 그리고, 수정 중에는 스피너로 (테두리·크기는 메시지 버튼 줄에 어울리지 않아 적용하지 않음)
    const busy = !!run?.revise;
    b.toggleClass('gpen-rev-busy', busy)
        .removeClass('gpen-rev-custom fa-solid fa-pen-to-square fa-spinner fa-spin')
        .removeAttr('style').empty();
    if (busy) { b.addClass('fa-solid fa-spinner fa-spin'); return; }
    const c = ic('revise');
    if (c.kind === 'emoji' && c.emoji) { b.addClass('gpen-rev-custom').append(`<span class="gpen-rev-emo">${esc(c.emoji)}</span>`); return; }
    if (c.kind === 'image' && safeSrc(c.img)) { b.addClass('gpen-rev-custom').append(`<img src="${esc(c.img)}" alt="" draggable="false">`); return; }
    b.addClass('fa-solid fa-pen-to-square');
    if (safeColor(c.color)) b.attr('style', `color:${c.color};`);
}
function reviseIconSync() { // 수정 중이면 메시지 아이콘을 스피너로 (다시 누르면 취소), 끝나면 꾸민 아이콘으로 되돌림
    $('.gpen-rev-btn').each(function () { revBtnPaint($(this)); });
}

/* 응답 수정 중 말풍선: 실제 채팅 데이터(ctx().chat[i].mes)는 건드리지 않고,
   화면의 마지막 .mes_text가 '...'(또는 빈 값)인 동안만 글자마다 통통 튀는 문구로 덮어 보여 준다. */
let waveObs = null;
function iga(name) { // 이름 끝 받침에 따라 '이'/'가' (Ghost가, 벨이, 호랑이가)
    const s = String(name ?? '').replace(/[\s)\]}>'"”’」』】]+$/, ''); // 끝의 공백·닫는 괄호·따옴표는 건너뛴다
    const ch = s ? s[s.length - 1] : '';
    const code = ch.charCodeAt(0) || 0;
    if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 !== 0 ? '이' : '가'; // 한글 음절은 받침 있으면 '이'
    if (ch >= '0' && ch <= '9') return '013678'.includes(ch) ? '이' : '가'; // 영·일·삼·육·칠·팔은 '이'
    return '가'; // 영문·기타는 '가' (Ghost가)
}
const reviseCharName = () => {
    try { const n = ctx().substituteParams ? ctx().substituteParams('{{char}}') : ''; return String(n || '').trim() || ctx().name2 || '캐릭터'; }
    catch { return ctx().name2 || '캐릭터'; }
};
const revWaveText = name => `${name}${iga(name)} 다시 쓰는 중 ···`; // 마지막 가운데 점 3개(U+00B7)도 글자들과 같이 통통 튀게 개별 <span>으로 들어간다
const revXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function revWaveHtml(name) { // 글자마다 <span style="--i:N">, 공백은 gpen-rev-sp (마지막 가운데 점까지 모두 통통)
    const chars = Array.from(revWaveText(name));
    const inner = chars.map((ch, i) => ch === ' '
        ? '<span class="gpen-rev-sp">&nbsp;</span>'
        : `<span style="--i:${i}">${revXml(ch)}</span>`).join('');
    return `<span class="gpen-rev-wave" data-gpen-wave="1">${inner}</span>`;
}
const revPlaceholderOnly = t => { // 아직 본문이 없거나 '...'·'…'만 있는 상태인지
    const s = String(t ?? '').replace(/\u00a0/g, ' ').trim();
    return s === '' || /^(?:\.{2,}|…+)$/.test(s);
};
function revWaveStop(restore) { // 우리가 넣은 표시만 빼고, 자리가 비었으면 '...'를 되돌려 둔다
    try {
        const w = document.querySelector('#chat > .mes:last-child .mes_text .gpen-rev-wave');
        if (!w) return;
        const parent = w.parentElement;
        w.remove();
        if (restore && parent && parent.childElementCount === 0 && !parent.textContent.trim()) parent.textContent = '...';
    } catch { /* 무시 */ }
}
function revWaveWatch(on) { // 수정 중에만 #chat을 지켜본다 (평소에는 감시자 없음)
    try {
        if (!on) { if (waveObs) { waveObs.disconnect(); waveObs = null; } return; }
        if (waveObs) return;
        const chatEl = document.getElementById('chat');
        if (!chatEl || typeof MutationObserver !== 'function') return;
        waveObs = new MutationObserver(() => reviseWaveSync());
        waveObs.observe(chatEl, { childList: true, subtree: true, characterData: true });
    } catch { waveObs = null; }
}
function reviseWaveSync() { // run.revise일 때만 동작 — 일반 스와이프·다른 확장은 건드리지 않는다
    try {
        if (!run?.revise) { revWaveWatch(false); revWaveStop(true); return; }
        const txt = document.querySelector('#chat > .mes:last-child .mes_text');
        if (!txt) return;
        if (txt.querySelector('.gpen-rev-wave')) return; // 이미 표시 중
        if (!revPlaceholderOnly(txt.textContent)) { revWaveStop(true); return; } // 실제 응답이 들어오면 바로 원래대로 (감시는 run이 끝날 때까지 유지 — ST가 본문을 다시 비우면 또 보여 주기 위해)
        txt.innerHTML = revWaveHtml(run.revChar || ctx().name2 || '캐릭터');
    } catch { /* 표시만 실패해도 수정은 그대로 진행 */ }
}
function revWaveEnd() { revWaveWatch(false); revWaveStop(true); }
function syncReviseButton() {
    try {
        $('#chat .gpen-rev-btn').remove();
        if (!isRevMsgOn(S())) return;
        const ch = ctx().chat || [], m = ch[ch.length - 1];
        if (!m || m.is_user || m.is_system) return; // 마지막이 내 메시지면 어디에도 안 붙임
        const mes = $('#chat > .mes').last();
        if (!mes.length) return;
        let host = mes.find('.mes_buttons').first(); // 버튼 줄 맨 오른쪽(order: 999)에 붙이려고 .mes_buttons를 먼저 찾음
        if (!host.length) host = mes.find('.extraMesButtons').first();
        if (!host.length) {
            if (!revHostWarned) { revHostWarned = true; putSys('warn', '응답 수정 아이콘 자리를 찾지 못함', { note: '오류 아님. 메시지 버튼 줄을 찾지 못해 응답 수정 아이콘을 붙이지 못했어요. SillyTavern 버전을 확인해 보세요.', steps: '메시지 버튼 줄 검색' }); }
            return;
        }
        $('<div class="mes_button gpen-rev-btn interactable" title="메시지 수정" tabindex="0" role="button"></div>').appendTo(host);
        reviseIconSync();
    } catch { /* 아이콘이 안 붙어도 본 기능에는 영향 없음 */ }
}
let revTimer = null;
const revSchedule = () => { clearTimeout(revTimer); revTimer = setTimeout(() => { syncReviseButton(); reviseWaveSync(); }, 20); }; // 메시지가 그려진 뒤에 붙이도록 아주 잠깐만 기다림 (스와이프 반응 지연 방지)
function reviseUiInit() {
    $(document).on('click', '.gpen-rev-btn', () => { if (run?.revise) cancelRun('아이콘을 다시 눌러 취소'); else openReviseModal(); });
    try { const chatEl = document.getElementById('chat'); if (chatEl) new MutationObserver(revSchedule).observe(chatEl, { childList: true }); } catch { /* 무시 */ }
    revSchedule();
}

const UNIFIED_KEYS = ['first', 'third', 'keep', 'character', 'revise']; // 올인원 꾹 누르기 메뉴에서 고를 수 있는 값 (마지막은 응답 수정)
const unifiedKey = st => UNIFIED_KEYS.includes(st.unifiedPick) ? st.unifiedPick : 'first';
function onIconClick(mode) {
    const pick = mode === 'unified' ? unifiedKey(S()) : mode;
    if (pick === 'revise') { // 올인원이 '응답 수정'을 골라 둔 경우: 수정 중이면 취소, 아니면 수정 팝업
        if (run?.revise) cancelRun('아이콘을 다시 눌러 취소'); else if (!run) openReviseModal();
        return;
    }
    if (run) { if (run.mode === mode) cancelRun('아이콘을 다시 눌러 취소'); return; } // 같은 아이콘을 다시 누르면 취소 (알림 없음)
    if (pick === 'character') runCharacter(mode); else runGhostpen(mode);
}
function setBusy(mode, busy) {
    $('#ghostpen_bar').toggleClass('gpen-busy', busy).toggleClass('gpen-busychar', busy && !!run?.char);
    const revUnified = mode === 'revise' && unifiedKey(S()) === 'revise'; // 올인원으로 응답 수정을 고른 경우 올인원 아이콘도 스피너
    $('#ghostpen_bar .gpen-icon[data-mode]').each(function () {
        const m = $(this).data('mode');
        const active = busy && (m === mode || (revUnified && m === 'unified'));
        $(this).toggleClass('gpen-active', active);
        $(this).html(iconInner(m, active));
    });
    reviseIconSync(); // 응답 수정 중이면 메시지 아이콘도 스피너로
}

/* 원문 복원 */
function updateRestoreUI() {
    const has = lastOriginal !== null;
    $('#ghostpen_bar .gpen-restore').toggleClass('gpen-show', has);
    $('.gpen-restore-btn').toggleClass('gpen-dim', !has);
}
function restoreOriginal() {
    if (lastOriginal === null) return;
    const ta = document.getElementById('send_textarea');
    ta.value = lastOriginal;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    clearOriginal();
}
function clearOriginal() { lastOriginal = null; origKind = ''; respSeen = 0; firstRespIdx = -1; updateRestoreUI(); }


/* 아이콘 꾸미기 */
const ICON_KEYS = ['first', 'third', 'keep', 'character', 'unified', 'restore', 'revise'];
const ICON_DEF = { kind: 'default', emoji: '', img: '', size: 32, color: '', bcolor: '', shape: 'default' };
const SHAPES = { default: '기본', round: '원', square: '네모', none: '없음' };
const iconMeta = k => k === 'restore' ? { label: '복원', icon: 'fa-rotate-left' } : k === 'revise' ? { label: '메시지 수정', icon: 'fa-pen-to-square' } : MODE[k];
const pickLabel = k => k === 'revise' ? '메시지' : iconMeta(k).label; // 올인원 메뉴·툴팁에서만 '메시지' (꾸미기·설정은 '메시지 수정')
const ic = k => ({ ...ICON_DEF, ...(S().icons?.[k] || {}) });
function setIc(k, patch) { const s = S(); if (!s.icons) s.icons = {}; s.icons[k] = { ...ic(k), ...patch }; save(); }
const safeColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
const safeSrc = u => /^(https?:\/\/|data:image\/|\/(?!\/))/i.test(u || '') ? u : ''; // //host/ 형태는 외부 주소라 막음
function iconInner(k, spin = false) {
    const c = ic(k);
    const sz = Math.min(64, Math.max(20, Number(c.size) || 32));
    if (!spin && c.kind === 'emoji' && c.emoji) return `<span class="gpen-emo" style="font-size:${Math.round(sz * 0.55)}px">${esc(c.emoji)}</span>`;
    if (!spin && c.kind === 'image' && safeSrc(c.img)) return `<img src="${esc(c.img)}" alt="" draggable="false">`; // draggable="false": 꾹 누를 때 이미지가 끌려 나가 터치가 끊기는 것 방지
    const col = c.kind === 'default' && safeColor(c.color) ? `color:${c.color};opacity:1;` : '';
    const fs = sz !== 32 ? `font-size:${Math.round(sz * 0.5)}px;` : '';
    return `<i class="fa-solid ${spin ? 'fa-spinner fa-spin' : iconMeta(k).icon}"${fs || col ? ` style="${fs}${col}"` : ''}></i>`;
}
function iconStyle(k) {
    const c = ic(k);
    const sz = Math.min(64, Math.max(20, Number(c.size) || 32));
    let css = ''; // 바꾼 값만 적용 (기본값이면 인라인 스타일 없음 → 사용자 CSS가 그대로 먹음)
    if (sz !== 32) css += `width:${sz}px;height:${sz}px;font-size:${Math.round(sz * 0.5)}px;`;
    if (c.kind === 'default' && safeColor(c.color)) css += `color:${c.color};`;
    if (c.shape === 'none') css += 'border:none;background:transparent;';
    else {
        if (safeColor(c.bcolor)) css += `border-color:${c.bcolor};`;
        if (c.shape === 'round') css += 'border-radius:50%;';
        else if (c.shape === 'square') css += 'border-radius:0;';
    }
    return css;
}
function fileToIcon(file) { // 올린 이미지를 작게 줄여 저장
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onerror = reject;
        fr.onload = () => {
            const img = new Image();
            img.onerror = reject;
            img.onload = () => {
                const iw = img.naturalWidth || 96, ih = img.naturalHeight || 96;
                const r = Math.min(1, 96 / Math.max(iw, ih));
                const cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.round(iw * r)); cv.height = Math.max(1, Math.round(ih * r));
                cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                resolve(cv.toDataURL('image/png'));
            };
            img.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
}
const alignOf = st => ['left', 'center'].includes(st.align) ? st.align : 'right';
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.min(255, Math.max(0, Math.round(Number(v) || 0))).toString(16).padStart(2, '0')).join('');
function themeRGB(cssVar) {
    const el = document.createElement('span');
    el.style.color = `var(${cssVar})`;
    document.body.appendChild(el);
    const m = getComputedStyle(el).color.match(/\d+(\.\d+)?/g);
    el.remove();
    return m && m.length >= 3 ? m.slice(0, 3).map(n => Math.round(Number(n))) : [200, 200, 200];
}
const decoColorOpen = {};
let decoSel = 'first';
let iconPane = ''; // 설정에서 열린 칸: '' (모두 닫힘) | 'place' | 'deco'
function decoHtml() {
    const c = ic(decoSel);
    const seg = (attr, v, label, cur) => `<button type="button" class="gpen-btn gpen-seg ${cur === v ? 'gpen-on' : ''}" data-${attr}="${v}"><span>${label}</span></button>`;
    // 선택 줄: 위 3개(1인칭·3인칭·고정X) + 아래 3개(캐릭터·올인원·복원) + 3번째 줄 전체(응답 수정), 배치는 CSS .gpen-dselgrid
    const sels = ICON_KEYS.map(k => seg('dsel', k, iconMeta(k).label, decoSel)).join('');
    const colorRow = (key, label, val) => {
        const set = safeColor(val);
        const [r, g, b] = set ? hex2rgb(set) : themeRGB(key === 'color' ? '--SmartThemeBodyColor' : '--SmartThemeBorderColor');
        const ch = [r, g, b].map((v, i) => `<div class="gpen-chrow"><b>${'RGB'[i]}</b><input type="range" min="0" max="255" step="1" class="gpen-rng gpen-rng-${'rgb'[i]}" data-drgb="${key}" value="${v}"><input type="number" inputmode="numeric" min="0" max="255" class="text_pole gpen-rgb" data-drgb="${key}" value="${v}"></div>`).join('');
        return `<details class="gpen-colorfold" data-k="${key}" ${decoColorOpen[key] ? 'open' : ''}><summary><span class="gpen-swatch" style="background:${rgb2hex(r, g, b)}"></span><span>${label}</span><span class="gpen-fold-state">${set ? `RGB ${r}, ${g}, ${b}` : '기본색'}</span></summary><div class="gpen-colorrow">${ch}<div class="gpen-colortop"><button type="button" class="gpen-btn" data-dcolor-reset="${key}"><span>${set ? '기본색으로' : '기본색 사용 중'}</span></button></div></div></details>`;
    };
    let kindBody = '';
    if (c.kind === 'emoji') {
        kindBody = `<div class="gpen-field"><input type="text" class="text_pole" data-dtext maxlength="8" placeholder="이모지 입력 (예: 💀)" value="${esc(c.emoji)}"></div>`;
    } else if (c.kind === 'image') {
        const isData = String(c.img).startsWith('data:');
        kindBody = `<div class="gpen-field"><input type="text" class="text_pole" data-dimg placeholder="${isData ? '올린 이미지를 쓰는 중이에요' : '이미지 주소 (https://...)'}" value="${isData ? '' : esc(c.img)}">
            <div class="gpen-row"><button type="button" class="gpen-btn" data-dupload><i class="fa-solid fa-upload"></i><span>기기에서 올리기</span></button></div>
            <input type="file" accept="image/*" data-dfile style="display:none"></div>`;
    }
    return `
      <div class="gpen-row gpen-dselgrid">${sels}</div>
      <div class="gpen-deco-preview"><div class="gpen-icon" style="${iconStyle(decoSel)}cursor:default">${iconInner(decoSel)}</div></div>
      <div class="gpen-field"><label>모양</label><div class="gpen-row">${seg('dkind', 'default', '기본', c.kind)}${seg('dkind', 'emoji', '이모지', c.kind)}${seg('dkind', 'image', '이미지', c.kind)}</div>${kindBody}</div>
      <div class="gpen-field"><label>크기 (px)</label><div class="gpen-dstep"><button type="button" class="gpen-btn gpen-dstep-btn" data-dd="-1"><i class="fa-solid fa-minus"></i></button><span class="gpen-step-val">${Math.min(64, Math.max(20, Number(c.size) || 32))}</span><button type="button" class="gpen-btn gpen-dstep-btn" data-dd="1"><i class="fa-solid fa-plus"></i></button></div></div>
      ${c.kind === 'default' ? colorRow('color', '아이콘 색', c.color) : ''}
      <div class="gpen-field"><label>테두리 모양</label><div class="gpen-row">${Object.entries(SHAPES).map(([v, l]) => seg('dshape', v, l, c.shape)).join('')}</div></div>
      ${c.shape !== 'none' ? colorRow('bcolor', '테두리 색', c.bcolor) : ''}
      <div class="gpen-row"><button type="button" class="gpen-btn gpen-wide" data-dreset><i class="fa-solid fa-rotate-left"></i><span>이 아이콘 기본값</span></button><button type="button" class="gpen-btn gpen-wide" data-dresetall><i class="fa-solid fa-trash-arrow-up"></i><span>전부 기본값 복원</span></button></div>`;
}

/* 올인원 아이콘: 짧게 누르면 대필, 0.5초 이상 꾹 누르면 시점 선택 메뉴 */
const LONG_PRESS_MS = 500;
function closePickMenu() { $('#gpen_pickmenu').remove(); $(document).off('.gpenpick'); }
function openPickMenu(anchor) {
    if (!anchor?.[0]?.isConnected) return;
    closePickMenu();
    const cur = unifiedKey(S());
    const menu = $(`<div id="gpen_pickmenu" role="menu">${UNIFIED_KEYS.map(k =>
        `<div class="gpen-pickitem ${k === cur ? 'gpen-on' : ''}" data-pick="${k}"><i class="fa-solid ${iconMeta(k).icon}"></i><span>${pickLabel(k)}</span></div>`).join('')}</div>`);
    $('body').append(menu);
    const r = anchor[0].getBoundingClientRect(); // 아이콘 위쪽에 띄우고, 공간이 없으면 아래쪽, 화면 밖으로는 안 나가게
    const w = menu.outerWidth(), h = menu.outerHeight();
    const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8;
    menu.css({ left, top });
    menu.on('click', '.gpen-pickitem', function () {
        S().unifiedPick = $(this).data('pick'); save();
        closePickMenu(); buildBar();
    });
    setTimeout(() => { // 메뉴 바깥을 누르거나 Esc를 누르면 닫기 (꾹 누른 손을 뗄 때는 닫히지 않게 한 박자 늦게 등록)
        $(document).on('pointerdown.gpenpick', e => { if (!$(e.target).closest('#gpen_pickmenu').length) closePickMenu(); });
        $(document).on('keydown.gpenpick', e => { if (e.key === 'Escape') closePickMenu(); });
    }, 0);
}
function bindUnifiedPress(el) {
    let timer = null, fired = false;
    const stop = () => { clearTimeout(timer); timer = null; };
    el.on('pointerdown', () => {
        fired = false; stop();
        if (run) return; // 대필 중에는 꾹 누르기 없음 (다시 누르면 취소)
        timer = setTimeout(() => { timer = null; fired = true; openPickMenu(el); }, LONG_PRESS_MS);
    });
    el.on('pointerup pointerleave pointercancel', stop);
    el.on('contextmenu', e => e.preventDefault()); // 폰에서 꾹 누를 때 뜨는 기본 메뉴 막기
    el.on('click', () => { if (fired) { fired = false; return; } onIconClick('unified'); }); // 꾹 누른 뒤 손을 뗄 때 생기는 클릭은 무시
}

/* UI */
function buildBar() {
    const st = S();
    let bar = $('#ghostpen_bar');
    bar.children('.gpen-icon').remove(); // 우리 아이콘만 교체 (다른 확장이 줄 안에 붙인 것은 지우지 않음)
    const active = Object.entries(MODE).filter(([, v]) => st[v.flag]);
    if (!active.length && !st.reviseBar) { // 시점이 다 꺼져도 응답 수정(입력창)이 켜져 있으면 바를 둔다
        $('#send_form').removeClass('gpen-custom gpen-ded1 gpen-ded2');
        if (bar.length && !bar.children().length) bar.remove();
        updateRestoreUI(); return;
    }
    if (!bar.length) bar = $('<div id="ghostpen_bar"></div>');
    const icons = $('<div></div>');
    $(`<div class="gpen-icon gpen-restore" title="원문 복원" style="${iconStyle('restore')}">${iconInner('restore')}</div>`).on('click', restoreOriginal).appendTo(icons);
    const addMode = ([k, v]) => { // 시점 아이콘 (올인원은 항상 맨 마지막이라 따로 붙임)
        const title = k === 'unified' ? `${v.label} (${pickLabel(unifiedKey(st))}) - 꾹 누르면 시점 선택` : v.label;
        const el = $(`<div class="gpen-icon" data-mode="${k}" title="${title}" style="${iconStyle(k)}">${iconInner(k)}</div>`);
        if (k === 'unified') bindUnifiedPress(el); else el.on('click', () => onIconClick(k));
        el.appendTo(icons);
    };
    active.filter(([k]) => k !== 'unified').forEach(addMode); // 1인칭·3인칭·고정X·캐릭터
    if (st.reviseBar) { // 응답 수정: 누르면 수정 팝업, 수정 중에 누르면 취소
        const rev = $(`<div class="gpen-icon" data-mode="revise" title="메시지 수정" style="${iconStyle('revise')}">${iconInner('revise')}</div>`);
        rev.on('click', () => { if (run?.revise) cancelRun('아이콘을 다시 눌러 취소'); else if (!run) openReviseModal(); });
        rev.appendTo(icons);
    }
    active.filter(([k]) => k === 'unified').forEach(addMode); // 올인원은 언제나 맨 마지막
    bar.prepend(icons.children());
    bar.removeClass('gpen-al-left gpen-al-center gpen-al-right').addClass(`gpen-al-${alignOf(st)}`);
    $('#send_form').removeClass('gpen-custom gpen-ded1 gpen-ded2'); // 레이아웃을 늘릴 때 새 클래스도 여기서 먼저 지울 것
    const rightForm = $('#rightSendForm');
    const nonQR = $('#nonQRFormItems');
    if (st.place === 'custom' && rightForm.length) { // 커스텀: 오른쪽 버튼 영역 안, 전송 버튼 바로 앞 (입력창 구조는 건드리지 않음)
        const sendBut = $('#send_but');
        if (sendBut.length && sendBut.parent().is(rightForm)) sendBut.before(bar); else rightForm.prepend(bar);
        $('#send_form').addClass('gpen-custom');
    } else if ((st.place === 'ded1' || st.place === 'ded2') && rightForm.length) { // 전용1·2: 입력창 묶음 안, 오른쪽 묶음 바로 앞 (배치는 CSS가 담당)
        rightForm.before(bar);
        $('#send_form').addClass(`gpen-${st.place}`);
    } else if (nonQR.length) nonQR.before(bar); else $('#send_form').prepend(bar);
    if (run) setBusy(run.mode, true); // 대필 중에 아이콘이 다시 그려져도 취소할 수 있게 상태 복원
    updateRestoreUI();
}

function syncLengthUI(root) {
    const s = S();
    root.find('.gpen-step').each(function () { $(this).find('.gpen-step-val').text(s[$(this).data('step-k')]); });
    const m = matchPreset(s);
    root.find('[data-lenp]').each(function () { $(this).toggleClass('gpen-on', $(this).data('lenp') === m); });
}

/* 대필 설정: 금지어·상시 요청 목록 (항목 = { id, text, on }) */
const RULE_LISTS = {
    banned: { placeholder: '·˚ ༘ ✧ ─── ✎ ─── ✧ ༘ ˚·' }, // 입력칸 예시 문구 (금지어는 쉼표로 여러 개를 한 번에 넣을 수 있음)
    standing: { placeholder: '고스트를 사랑한다고 말해' },
    revStanding: { placeholder: '고스트가 사랑한다고 말했다.' },
};
let ruleDragging = false; // 항목을 끄는 중이면 true (끄는 동안 다른 끌기·다시 그리기를 막음)
const newItemId = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function ruleItemsHtml(key) {
    const arr = S()[key];
    const clip = key === 'banned' ? '' : ' gpen-clip'; // 상시 요청·상시 수정은 기본 1줄 말줄임, 글자를 탭하면 펼침
    return arr.map(it => `<div class="gpen-item ${it.on ? '' : 'gpen-item-off'}" data-id="${esc(it.id)}"><span class="gpen-handle" title="끌어서 순서 바꾸기"><i class="fa-solid fa-grip-vertical"></i></span><span class="gpen-item-text${clip}">${esc(it.text)}</span><button type="button" class="gpen-switch ${it.on ? 'gpen-on' : ''}" data-itog role="switch" aria-checked="${it.on ? 'true' : 'false'}" title="켜기/끄기"></button><button type="button" class="gpen-iconbtn gpen-item-del" data-idel title="삭제"><i class="fa-solid fa-trash"></i></button></div>`).join(''); // 비어 있으면 아무것도 안 보임
}
function ruleListHtml(key) {
    const input = key === 'banned'
        ? `<input type="text" class="text_pole gpen-add-input" data-add-in="${key}" placeholder="${RULE_LISTS[key].placeholder}" autocomplete="off">`
        : `<textarea class="text_pole gpen-add-input" rows="2" data-add-in="${key}" placeholder="${RULE_LISTS[key].placeholder}"></textarea>`;
    return `<div class="gpen-addrow">${input}<button type="button" class="gpen-btn gpen-add-btn" data-add-btn="${key}"><i class="fa-solid fa-plus"></i><span>추가</span></button></div><div class="gpen-list" data-list="${key}">${ruleItemsHtml(key)}</div>`;
}

function renderPanel(root) {
    const st = S();
    const cm = ctx().extensionSettings.connectionManager;
    const profiles = cm?.profiles || [];
    if (st.profileId && cm && !profiles.some(p => p.id === st.profileId)) { st.profileId = ''; save(); }
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
    const chip = m => `<button type="button" class="gpen-btn gpen-chip ${st[MODE[m].flag] ? 'gpen-on' : ''}" data-flag="${MODE[m].flag}"><i class="fa-solid ${MODE[m].icon}"></i><span>${MODE[m].label}</span></button>`;
    const rchip = (k, icon, label, on) => `<button type="button" class="gpen-btn gpen-chip ${on ? 'gpen-on' : ''}" data-rflag="${k}"><i class="fa-solid ${icon}"></i><span>${label}</span></button>`; // 응답 수정 활성화 칩 (시점 칩과 같은 모양, 누를 때마다 켜고 끔)
    const segBtn = (k, v, label) => `<button type="button" class="gpen-btn gpen-seg ${st[k] === v ? 'gpen-on' : ''}" data-seg="${k}" data-v="${v}"><span>${label}</span></button>`;
    const preset = matchPreset(st);
    const lenBtn = (v, label) => `<button type="button" class="gpen-btn gpen-seg ${preset === v ? 'gpen-on' : ''}" data-lenp="${v}"><span>${label}</span></button>`;
    const step = (k, min, max, inc, val) => `<div class="gpen-step" data-step-k="${k}" data-min="${min}" data-max="${max}" data-inc="${inc}"><button type="button" class="gpen-btn gpen-step-btn" data-d="-1"><i class="fa-solid fa-minus"></i></button><span class="gpen-step-val">${val}</span><button type="button" class="gpen-btn gpen-step-btn" data-d="1"><i class="fa-solid fa-plus"></i></button></div>`;

    root.html(`
      <div class="gpen-pop gpen-settings">
        <div class="gpen-tabs">
          <button type="button" class="gpen-tab ${curTab === 'set' ? 'on' : ''}" data-tab="set">설정</button>
          <button type="button" class="gpen-tab ${curTab === 'log' ? 'on' : ''}" data-tab="log">기록</button>
        </div>

        <div class="gpen-pane ${curTab === 'set' ? 'on' : ''}" data-pane="set">
          <div class="gpen-row"><button type="button" class="gpen-btn gpen-restore-btn ${lastOriginal === null ? 'gpen-dim' : ''}"><i class="fa-solid fa-rotate-left"></i><span>원문 복원</span></button></div>

          <div class="gpen-section-title">시점</div>
          <div class="gpen-row gpen-chipgrid">${chip('first')}${chip('third')}${chip('keep')}${chip('character')}${chip('unified')}</div>
          <div class="gpen-section-title">강도</div>
          <div class="gpen-row">${segBtn('intensity', 'weak', '약')}${segBtn('intensity', 'mid', '중')}${segBtn('intensity', 'strong', '강')}</div>

          <div class="gpen-section-title">분량</div>
          <div class="gpen-row">${lenBtn('short', '짧게')}${lenBtn('normal', '보통')}${lenBtn('long', '길게')}</div>
          <details class="gpen-fold" data-fold="len" ${lenOpen ? 'open' : ''}>
            <summary>글자 수</summary>
            <div class="gpen-field gpen-inline"><label>최소</label>${step('minChars', 50, 6000, 50, st.minChars)}</div>
            <div class="gpen-field gpen-inline"><label>최대</label>${step('maxChars', 50, 6000, 50, st.maxChars)}</div>
          </details>

          <div class="gpen-section-title">화면 설정</div>
          <div class="gpen-row">${[['place', '레이아웃'], ['deco', '아이콘 꾸미기']].map(([k, l]) => `<button type="button" class="gpen-btn gpen-seg gpen-opener ${iconPane === k ? 'gpen-on' : ''}" data-ipane="${k}"><span>${l}</span></button>`).join('')}</div>
          <div class="gpen-ipane" data-ipane-body="place" ${iconPane === 'place' ? '' : 'hidden'}><div class="gpen-row gpen-chipgrid">${[['row', '기본'], ['custom', '커스텀'], ['ded1', '전용1'], ['ded2', '전용2']].map(([v, l]) => `<button type="button" class="gpen-btn gpen-seg ${st.place === v ? 'gpen-on' : ''}" data-dplace="${v}"><span>${l}</span></button>`).join('')}</div><div class="gpen-row">${[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([v, l]) => `<button type="button" class="gpen-btn gpen-seg ${alignOf(st) === v ? 'gpen-on' : ''}" data-dalign="${v}"><span>${l}</span></button>`).join('')}</div></div>
          <div class="gpen-ipane" data-ipane-body="deco" ${iconPane === 'deco' ? '' : 'hidden'}><div class="gpen-deco-body">${decoHtml()}</div></div>

          <div class="gpen-section-title">${RULES_TITLE}</div>
          <details class="gpen-fold" data-fold="ban" ${banOpen ? 'open' : ''}>
            <summary>금지어</summary>
            ${ruleListHtml('banned')}
          </details>

          <details class="gpen-fold" data-fold="std" ${stdOpen ? 'open' : ''}>
            <summary>상시 요청</summary>
            ${ruleListHtml('standing')}
          </details>

          <details class="gpen-fold" data-fold="punct" ${punctOpen ? 'open' : ''}>
            <summary>문장 부호 보정</summary>
            <div class="gpen-row">${segBtn('punct', 'on', '켜기')}${segBtn('punct', 'off', '끄기')}</div>
          </details>

          <div class="gpen-section-title">응답 설정</div>
          <details class="gpen-fold" data-fold="rev" ${revFoldOpen ? 'open' : ''}>
            <summary>메시지 수정</summary>
            <div class="gpen-row">${rchip('reviseBar', 'fa-pen-to-square', '입력창', !!st.reviseBar)}${rchip('reviseMsg', 'fa-pen-to-square', '메시지창', isRevMsgOn(st))}</div>
          </details>

          <details class="gpen-fold" data-fold="revstand" ${revStandOpen ? 'open' : ''}>
            <summary>상시 수정</summary>
            ${ruleListHtml('revStanding')}
          </details>

          <details class="gpen-fold" data-fold="dir" ${dirOpen ? 'open' : ''}>
            <summary>방향 지시</summary>
            <div class="gpen-row">${segBtn('sendDir', 'on', '켜기')}${segBtn('sendDir', 'off', '끄기')}</div>
          </details>

          <div class="gpen-section-title">추가 설정</div>
          <details class="gpen-fold" data-fold="gen" ${genOpen ? 'open' : ''}>
            <summary>생성 옵션</summary>
            <div class="gpen-field"><label>연결 프로필</label>
              <select class="text_pole" data-k="profileId">${opt('', '선택 안 함', st.profileId)}${profiles.map(p => opt(p.id, p.name, st.profileId)).join('')}</select></div>
            <div class="gpen-toggle-row"><span>캐릭터·페르소나 시트 참고</span><label class="gpen-switch"><input type="checkbox" data-toggle="sheetRef" ${st.sheetRef !== 'off' ? 'checked' : ''} aria-label="캐릭터·페르소나 시트 참고"><span class="gpen-slider"></span></label></div>
            <div class="gpen-toggle-row"><span>로어북 참고</span><label class="gpen-switch"><input type="checkbox" data-toggle="loreRef" ${st.loreRef !== 'off' ? 'checked' : ''} aria-label="로어북 참고"><span class="gpen-slider"></span></label></div>
            <div class="gpen-field"><label>참고 채팅 수</label>${step('recent', 0, 20, 1, st.recent)}</div>
            <div class="gpen-field"><label>시간 제한 (초)</label>${step('timeoutSec', 10, 600, 10, st.timeoutSec)}</div>
            <div class="gpen-field"><label>최대 출력 토큰</label>${step('maxTokens', 1000, 32000, 500, st.maxTokens)}</div>
          </details>
        </div>

        <div class="gpen-pane ${curTab === 'log' ? 'on' : ''}" data-pane="log">
          <div class="gpen-logbar">
            <span style="display:flex;gap:6px"><button type="button" class="gpen-btn gpen-copy-all"><i class="fa-solid fa-copy"></i><span>전체 복사</span></button>
            <button type="button" class="gpen-btn gpen-clear"><i class="fa-solid fa-trash"></i><span>지우기</span></button></span>
          </div>
          <div class="gpen-loglist">${renderLogItems()}</div>
        </div>
      </div>`);

    root.off('.gpen');
    root.on('click.gpen', '[data-tab]', function () {
        curTab = $(this).data('tab');
        root.find('.gpen-tab').removeClass('on'); $(this).addClass('on');
        root.find('.gpen-pane').removeClass('on'); root.find(`[data-pane="${curTab}"]`).addClass('on');
    });
    root.on('click.gpen', '[data-flag]', function () {
        const s = S(); const k = $(this).data('flag');
        s[k] = !s[k]; save();
        $(this).toggleClass('gpen-on', s[k]);
        buildBar();
    });
    root.on('click.gpen', '[data-seg]', function () {
        S()[$(this).data('seg')] = $(this).data('v'); save();
        $(this).closest('.gpen-row').find('.gpen-seg').removeClass('gpen-on');
        $(this).addClass('gpen-on');
    });
    root.on('click.gpen', '[data-rflag]', function () { // 응답 수정 활성화 칩: 입력창(아이콘 줄) / 메시지(마지막 AI 메시지 버튼 줄)
        const k = $(this).attr('data-rflag');
        if (k === 'reviseBar') { S().reviseBar = !S().reviseBar; save(); buildBar(); }
        else { S().reviseMsg = isRevMsgOn(S()) ? 'off' : 'on'; save(); syncReviseButton(); }
        $(this).toggleClass('gpen-on', k === 'reviseBar' ? !!S().reviseBar : isRevMsgOn(S()));
    });
    root.on('click.gpen', '[data-lenp]', function () {
        const [a, b] = LENGTH_PRESETS[$(this).data('lenp')];
        const s = S(); s.minChars = a; s.maxChars = b; save();
        syncLengthUI(root);
    });
    root.on('click.gpen', '.gpen-step-btn', function () {
        const box = $(this).closest('.gpen-step');
        const k = box.data('step-k');
        const min = Number(box.data('min')), max = Number(box.data('max')), inc = Number(box.data('inc'));
        const s = S();
        s[k] = Math.min(max, Math.max(min, (Number(s[k]) || 0) + inc * Number($(this).data('d'))));
        if (k === 'minChars' && s.minChars > s.maxChars) s.maxChars = s.minChars;
        if (k === 'maxChars' && s.maxChars < s.minChars) s.minChars = s.maxChars;
        save();
        syncLengthUI(root);
    });
    root.on('click.gpen', '.gpen-fold > summary', function () { // 접이식 칸마다 펼침 상태를 따로 기억 (화면을 다시 그려도 유지)
        const open = !$(this).parent().prop('open'), f = $(this).parent().attr('data-fold');
        if (f === 'dir') dirOpen = open; else if (f === 'gen') genOpen = open; else if (f === 'punct') punctOpen = open; else if (f === 'ban') banOpen = open; else if (f === 'std') stdOpen = open; else if (f === 'rev') revFoldOpen = open; else if (f === 'revstand') revStandOpen = open; else lenOpen = open;
    });
    root.on('change.gpen', 'select[data-k]', function () { S()[$(this).data('k')] = this.value; save(); });
    root.on('change.gpen', '[data-toggle="sheetRef"]', function () { S().sheetRef = this.checked ? 'on' : 'off'; save(); });
    root.on('change.gpen', '[data-toggle="loreRef"]', function () { S().loreRef = this.checked ? 'on' : 'off'; save(); });

    const refreshRuleList = key => { if (!ruleDragging) { root.find(`[data-list="${key}"]`).html(ruleItemsHtml(key)); if (key === 'revStanding') paintRevStand(); } }; // 상시 수정은 수정 팝업에 열려 있는 스위치 줄도 같이 다시 그림
    const addRuleItems = key => {
        const inp = root.find(`[data-add-in="${key}"]`);
        const parts = key === 'banned' ? String(inp.val() ?? '').split(/[,，、\n]+/) : [String(inp.val() ?? '')]; // 금지어는 쉼표로 여러 개를 한 번에 추가
        const arr = S()[key];
        let added = 0;
        for (let t of parts) {
            t = t.replace(/\s+/g, ' ').trim(); // 줄바꿈은 공백 한 칸으로
            if (!t) continue;
            if (arr.some(i => i.text === t)) continue;
            arr.push({ id: newItemId(), text: t, on: true }); added++;
        }
        if (!added) return;
        save(); inp.val(''); refreshRuleList(key);
    };
    root.on('click.gpen', '[data-add-btn]', function () { addRuleItems($(this).attr('data-add-btn')); });
    root.on('keydown.gpen', 'input[data-add-in]', function (e) { // 한글 입력 중 엔터(글자 확정)는 추가로 보지 않음
        if (e.key === 'Enter' && !e.originalEvent?.isComposing && e.keyCode !== 229) { e.preventDefault(); addRuleItems($(this).attr('data-add-in')); }
    });
    const ruleOf = el => { const row = $(el).closest('.gpen-item'); const key = row.closest('[data-list]').attr('data-list'); return { row, key, item: S()[key]?.find(i => i.id === row.attr('data-id')) }; };
    root.on('click.gpen', '[data-itog]', function () {
        const { row, key, item } = ruleOf(this); if (!item) return;
        item.on = !item.on; save();
        row.toggleClass('gpen-item-off', !item.on);
        $(this).toggleClass('gpen-on', item.on).attr('aria-checked', item.on ? 'true' : 'false');
        if (key === 'revStanding') paintRevStand(); // 수정 팝업의 같은 스위치도 바로 맞춤
    });
    root.on('click.gpen', '[data-idel]', function () {
        const { key, item } = ruleOf(this); if (!item) return;
        S()[key] = S()[key].filter(i => i !== item); save(); refreshRuleList(key);
    });
    root.on('click.gpen', '.gpen-item-text.gpen-clip', function () { // 상시 요청·상시 수정 글자를 탭하면 1줄 말줄임 ↔ 전체 펼침 (손잡이·스위치·휴지통은 제외)
        $(this).closest('.gpen-item').toggleClass('is-open');
    });
    root.on('pointerdown.gpen', '.gpen-handle', function (e) { // 손잡이를 잡았을 때만 끌림. 끄는 항목은 손가락을 따라 움직이고, 나머지는 부드럽게 비켜섬. 놓으면 제자리로 안착한 뒤 순서를 저장
        if (ruleDragging || e.button > 0) return;
        const el = $(this).closest('.gpen-item')[0], listEl = $(el).closest('[data-list]')[0];
        if (!el || !listEl) return;
        const key = listEl.getAttribute('data-list'), id = el.getAttribute('data-id');
        const items = $(listEl).children('.gpen-item').get(), d = items.indexOf(el);
        if (d < 0 || items.length < 2) return;
        e.preventDefault();
        ruleDragging = true;
        const gap = parseFloat(getComputedStyle(listEl).rowGap) || 8;
        const rects = items.map(n => n.getBoundingClientRect());
        const hs = rects.map(r => r.height), mids = rects.map(r => r.top + r.height / 2); // 끌기 시작 때의 위치만 기준으로 삼음 (끄는 동안 DOM 순서는 안 바꿈)
        const y0 = (e.originalEvent || e).clientY, dh = hs[d] + gap;
        let target = d;
        $(el).addClass('gpen-dragging'); $(listEl).addClass('gpen-list-drag');
        const place = () => items.forEach((n, j) => { // 끄는 항목이 지나간 자리만큼 나머지를 위·아래로 밀어 자리를 만듦
            if (j === d) return;
            const sh = target > d && j > d && j <= target ? -dh : target < d && j >= target && j < d ? dh : 0;
            n.style.transform = sh ? `translateY(${sh}px)` : '';
        });
        const move = ev => {
            const dy = (ev.originalEvent || ev).clientY - y0;
            el.style.transform = `translateY(${dy}px)`;
            const c = mids[d] + dy;
            let t = d;
            for (let j = d + 1; j < items.length; j++) if (c > mids[j]) t = j;
            for (let j = d - 1; j >= 0; j--) if (c < mids[j]) t = j;
            if (t !== target) { target = t; place(); }
        };
        const end = () => {
            $(document).off('.gpendrag');
            let off = 0;
            if (target > d) for (let j = d + 1; j <= target; j++) off += hs[j] + gap;
            else if (target < d) for (let j = target; j < d; j++) off -= hs[j] + gap;
            $(el).removeClass('gpen-dragging').addClass('gpen-settling');
            el.style.transform = off ? `translateY(${off}px)` : '';
            setTimeout(() => { // 안착 모션이 끝난 뒤 순서를 저장하고 목록을 다시 그림
                const arr = S()[key], from = arr.findIndex(i => i.id === id);
                if (target !== d && from >= 0) { const [mv] = arr.splice(from, 1); arr.splice(target, 0, mv); save(); }
                ruleDragging = false;
                if (listEl.isConnected) $(listEl).removeClass('gpen-list-drag').html(ruleItemsHtml(key));
                if (key === 'revStanding') paintRevStand(); // 순서를 바꿔도 수정 팝업의 스위치 줄 순서가 같이 바뀜
            }, 170);
        };
        $(document).on('pointermove.gpendrag', move).on('pointerup.gpendrag pointercancel.gpendrag', end);
    });
    const refreshDeco = () => root.find('.gpen-deco-body').html(decoHtml());
    const refreshIcons = () => { buildBar(); syncReviseButton(); }; // 꾸미기를 바꾸면 입력창·메시지창 아이콘을 바로 같이 바꿈
    const refreshPreview = () => root.find('.gpen-deco-preview .gpen-icon').attr('style', iconStyle(decoSel) + 'cursor:default').html(iconInner(decoSel));
    const warn = msg => { try { window.toastr?.warning(msg); } catch { /* 무시 */ } };
    root.on('click.gpen', '[data-ipane]', function () {
        const k = $(this).attr('data-ipane');
        iconPane = iconPane === k ? '' : k;
        root.find('[data-ipane]').each(function () { $(this).toggleClass('gpen-on', $(this).attr('data-ipane') === iconPane); });
        root.find('[data-ipane-body]').each(function () { $(this).prop('hidden', $(this).attr('data-ipane-body') !== iconPane); });
    });
    root.on('click.gpen', '.gpen-colorfold > summary', function () { const d = $(this).parent(); decoColorOpen[d.data('k')] = !d.prop('open'); });
    root.on('click.gpen', '[data-dplace]', function () {
        S().place = $(this).data('dplace'); save(); buildBar();
        root.find('[data-dplace]').each(function () { $(this).toggleClass('gpen-on', $(this).data('dplace') === S().place); });
    });
    root.on('click.gpen', '[data-dalign]', function () {
        S().align = $(this).data('dalign'); save(); buildBar();
        root.find('[data-dalign]').each(function () { $(this).toggleClass('gpen-on', $(this).data('dalign') === alignOf(S())); });
    });
    root.on('click.gpen', '[data-dsel]', function () { decoSel = $(this).data('dsel'); refreshDeco(); });
    root.on('click.gpen', '[data-dkind]', function () { setIc(decoSel, { kind: $(this).data('dkind') }); refreshIcons(); refreshDeco(); });
    root.on('click.gpen', '[data-dshape]', function () { setIc(decoSel, { shape: $(this).data('dshape') }); refreshIcons(); refreshDeco(); });
    root.on('click.gpen', '.gpen-dstep-btn', function () {
        const c = ic(decoSel);
        const size = Math.min(64, Math.max(20, (Number(c.size) || 32) + 2 * Number($(this).data('dd'))));
        setIc(decoSel, { size });
        $(this).closest('.gpen-dstep').find('.gpen-step-val').text(size);
        refreshIcons(); refreshPreview();
    });
    root.on('input.gpen', '[data-dtext]', function () { setIc(decoSel, { emoji: this.value.trim() }); refreshIcons(); refreshPreview(); });
    root.on('change.gpen', '[data-dimg]', function () {
        const u = this.value.trim();
        if (u && !safeSrc(u)) { warn('이미지 주소는 http(s)://로 시작해야 해요.'); return; }
        if (!u && String(ic(decoSel).img).startsWith('data:')) return; // 올린 이미지는 빈칸으로 지워지지 않게
        setIc(decoSel, { img: u }); refreshIcons(); refreshPreview();
    });
    root.on('click.gpen', '[data-dupload]', function () { root.find('[data-dfile]').trigger('click'); });
    root.on('change.gpen', '[data-dfile]', async function () {
        const f = this.files?.[0]; this.value = '';
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) { warn('5MB 이하 이미지만 쓸 수 있어요.'); return; }
        try { setIc(decoSel, { img: await fileToIcon(f) }); refreshIcons(); refreshDeco(); }
        catch { warn('이미지를 불러오지 못했어요.'); }
    });
    root.on('input.gpen', '.gpen-rgb, .gpen-rng', function () {
        const row = $(this).closest('.gpen-colorrow');
        const line = $(this).closest('.gpen-chrow');
        if (this.type === 'range') line.find('.gpen-rgb').val(this.value);
        else if (this.value !== '') line.find('.gpen-rng').val(Math.min(255, Math.max(0, Number(this.value) || 0)));
        const vals = row.find('.gpen-rgb').map((i, e) => e.value).get();
        if (vals.some(v => v === '')) return;
        const hex = rgb2hex(...vals);
        setIc(decoSel, { [$(this).data('drgb')]: hex });
        const fold = $(this).closest('.gpen-colorfold');
        fold.find('.gpen-swatch').css('background', hex);
        fold.find('.gpen-fold-state').text(`RGB ${vals.map(v => Math.min(255, Math.max(0, Math.round(Number(v) || 0)))).join(', ')}`);
        row.find('[data-dcolor-reset] span').text('기본색으로');
        refreshIcons(); refreshPreview();
    });
    root.on('change.gpen', '.gpen-rgb', function () {
        this.value = Math.min(255, Math.max(0, Math.round(Number(this.value) || 0)));
        $(this).trigger('input');
    });
    root.on('click.gpen', '[data-dcolor-reset]', function () { setIc(decoSel, { [$(this).data('dcolor-reset')]: '' }); refreshIcons(); refreshDeco(); });
    root.on('click.gpen', '[data-dreset]', function () { const s = S(); if (s.icons) delete s.icons[decoSel]; save(); refreshIcons(); refreshDeco(); });
    root.on('click.gpen', '[data-dresetall]', function () {
        if (!window.confirm('모든 아이콘을 기본값으로 되돌릴까요?')) return;
        S().icons = {}; save(); refreshIcons(); refreshDeco();
    });
    root.on('click.gpen', '.gpen-restore-btn', restoreOriginal);
    const copyText = async (t, btn, label) => {
        let ok = false;
        try { await navigator.clipboard.writeText(t); ok = true; }
        catch {
            const ta = document.createElement('textarea');
            ta.value = t;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
            (btn[0]?.parentElement || document.body).appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, t.length);
            try { ok = document.execCommand('copy'); } catch { ok = false; }
            ta.remove();
        }
        btn.find('i').attr('class', ok ? 'fa-solid fa-check' : 'fa-solid fa-xmark');
        btn.find('span').text(ok ? '복사됨' : '복사 실패');
        setTimeout(() => { btn.find('i').attr('class', 'fa-solid fa-copy'); btn.find('span').text(label); }, 1500);
    };
    root.on('click.gpen', '.gpen-copy-one', function () {
        const l = S().logs[Number($(this).data('i'))];
        if (l) copyText(formatLog(l), $(this), '복사');
    });
    root.on('click.gpen', '.gpen-copy-instr', function () { // 응답 수정 기록의 수정 지시 원문만 복사
        const l = S().logs[Number($(this).data('i'))];
        if (l?.instruction) copyText(l.instruction, $(this), '지시 복사');
    });
    root.on('click.gpen', '.gpen-copy-all', function () {
        const logs = S().logs;
        if (logs.length) copyText(`Ghostpen v${VERSION} 기록 ${logs.length}건\n\n${logs.map(formatLog).join('\n\n')}`, $(this), '전체 복사');
    });
    root.on('click.gpen', '.gpen-clear', () => { S().logs = []; save(); refreshLogViews(); });
}

async function openPopup() {
    const c = ctx();
    const wrap = $('<div class="gpen-popwrap"></div>');
    renderPanel(wrap);
    await c.callGenericPopup(wrap[0], c.POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: '닫기' });
}

function addWandItem() {
    if ($('#ghostpen_wand').length) return;
    const item = $('<div id="ghostpen_wand" class="list-group-item flex-container flexGap5"><div class="extensionsMenuExtensionButton fa-solid fa-pen-nib"></div><span>고스트펜</span></div>');
    item.on('click', () => { $('#extensionsMenu').hide(); openPopup(); });
    $('#extensionsMenu').append(item);
}

function addDrawer() {
    if ($('#ghostpen_drawer').length) return;
    const html = $(`<div id="ghostpen_drawer" class="extension_container"><div class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header"><b><i class="fa-solid fa-pen-nib"></i> 고스트펜</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
      <div class="inline-drawer-content"><div class="gpen-drawer-body"></div></div></div></div>`);
    $('#extensions_settings2').append(html);
    const body = html.find('.gpen-drawer-body');
    renderPanel(body);
    html.find('.inline-drawer-toggle').on('click', () => renderPanel(body)); // 열 때 프로필 목록 갱신
}

jQuery(() => {
    buildBar();
    addWandItem();
    addDrawer();
    reviseUiInit();
    try { // ST 이벤트 연결: 전송·채팅 변경·생성 시작/끝/중지에 맞춰 원문 보관과 방향 지시 주입을 정리
        const { eventSource, event_types } = ctx();
        const missing = [];
        const on = (name, fn, core = true) => { const e = event_types?.[name]; if (e) eventSource.on(e, fn); else if (core) missing.push(name); };
        on('MESSAGE_SENT', async id => { cancelGhost('메시지 전송'); if (origKind === 'ghost') clearOriginal(); if (!(await applySendDirection(id))) { clearDirection(); keptReq = null; } }); // 대필 원문만 비움 (캐릭터·방향 지시 원문은 응답이 와야 지움). 방향 지시가 있으면 원문 보관 + 주입
        on('CHAT_CHANGED', () => { cancelGhost('채팅 변경'); endCharacter('채팅 변경'); clearOriginal(); keptReq = null; });
        on('GENERATION_ENDED', () => { endCharacter('정상'); reviseIconSync(); });
        on('GENERATION_STOPPED', () => { endCharacter('중지'); reviseIconSync(); });
        on('GENERATION_STARTED', () => { reviseIconSync(); reviseWaveSync(); }, false); // 아이콘 스피너·통통 문구를 즉시 반영
        // 대필 원문: 새 응답 생성이 시작되면 복원 아이콘 삭제 (스와이프·재생성·이어쓰기·백그라운드 생성은 제외). 캐릭터·방향 지시 원문은 아래 MESSAGE_RECEIVED에서 지움
        on('GENERATION_STARTED', (type, params, dryRun) => { if (!dryRun && origKind === 'ghost' && !run?.char && !diag && !['swipe', 'regenerate', 'continue', 'quiet', 'impersonate'].includes(type)) clearOriginal(); }, false);
        // 방향 지시 유지: 생성이 시작될 때 기억해 둔 // 줄을 다시 붙임 (오류 뒤 재시도·재생성·스와이프·빈 입력 전송)
        on('GENERATION_STARTED', (type, params, dryRun) => reapplyDirection(type, dryRun), false);
        // 캐릭터·방향 지시 원문: 원문에 대한 첫 응답은 남겨 두고, 그다음 새 응답(두 번째)이 오면 지움. 오류·취소로 응답이 안 오면 몇 번을 재시도해도 남음
        on('MESSAGE_RECEIVED', (mid, type) => { // 응답 위치로 판단: 첫 응답 위치(스와이프·재생성·같은 응답의 중복 신호 포함)는 남기고, 그보다 뒤 위치에 AI 응답이 새로 생기면 지움
            if (lastOriginal === null || origKind === 'ghost' || ['quiet', 'impersonate'].includes(type)) return;
            const idx = Number(mid), m = ctx().chat?.[idx];
            if (m?.is_user || m?.is_system) return; // 유저·시스템 메시지는 응답이 아님
            if (Number.isNaN(idx) || firstRespIdx < 0) { if (++respSeen >= 2) clearOriginal(); return; } // 위치를 모르면 예전 방식(응답 수)
            if (idx > firstRespIdx) clearOriginal();
        });
        on('MESSAGE_DELETED', () => {
            if (lastOriginal !== null && origKind !== 'ghost' && firstRespIdx >= 0) firstRespIdx = Math.min(firstRespIdx, (ctx().chat || []).length);
        }, false);
        for (const n of ['CHAT_CHANGED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_UPDATED']) on(n, revSchedule, false); // 응답 수정 아이콘이 항상 마지막 AI 메시지에만 붙게
        if (missing.length) { // 핵심 이벤트가 없으면 기능이 조용히 안 되므로 기록 (같은 내용은 한 건만 유지)
            S().logs = S().logs.filter(l => l.reason !== '이벤트 등록 실패' && l.title !== '이벤트 등록 실패');
            putSys('warn', '이벤트 등록 실패', { note: '오류 아님. 확장은 계속 실행되지만 원문 복원 정리·방향 지시 같은 일부 기능이 안 될 수 있어요. SillyTavern 버전을 확인해 보세요.', fact: `SillyTavern에서 찾지 못한 이벤트: ${missing.join(', ')}` });
        }
    } catch { /* 무시 */ }
    document.getElementById('send_but')?.addEventListener('click', () => cancelGhost('전송 버튼'), true); // 전송 버튼 (대필 중이 아니면 아무 일도 안 함)
    let tries = 0;
    const iv = setInterval(() => { addWandItem(); if ($('#ghostpen_wand').length || ++tries > 20) clearInterval(iv); }, 1000);
});
