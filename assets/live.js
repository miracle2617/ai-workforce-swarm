/* ==========================================================================
   live.js — Live AI 스웜 모드 (OpenAI 호환 Chat Completions)
   본부별 대표 에이전트 8명을 병렬 호출하고, 결과를 문서 모델 조각으로 매핑한다.
   키는 sessionStorage(기본) 또는 사용자가 허용한 경우에만 localStorage.
   ========================================================================== */

const SCHEMAS = {
  STR: `{"summary":["3문장 이내 요약"],"goals":[{"goal":"","metric":"","due":""}],"wbs":[{"phase":"","span":"","owner":"","output":"","done":""}],"priorities":[{"item":"","effect":"상|중|하","effort":"상|중|하","rank":1}],"scenarios":[{"name":"","budget":0,"scope":"","note":""}],"risks":[{"risk":"","impact":"상|중|하","prob":"상|중|하","action":"","trigger":""}]}`,
  RSH: `{"findings":[{"item":"","status":"확인|미확인|가정","source":"출처 후보(기관·문서명)","note":""}],"notes":["주의사항"]}`,
  DOC: `{"summary":["요약 문장"],"titles":["문서 제목 후보"],"toneNote":"수신자에 맞춘 어휘 지침"}`,
  DAT: `{"kpis":[{"name":"","def":"","baseline":"미확인|첨부값","target":"","cycle":""}],"sensitivity":[{"factor":1.0,"totel":0,"note":""}]}`,
  DEV: `{"code":{"lang":"python","text":"주석 포함 실행 가능한 템플릿"},"workflow":[{"step":1,"trigger":"","action":""}],"tests":["테스트 시나리오"]}`,
  QA: `{"qaChecks":["검증 항목"],"findings":[{"item":"","status":"확인|미확인","source":"","note":""}]}`,
  SEC: `{"secRows":[{"item":"","action":"","status":"적용|확인 필요"}]}`,
  OPS: `{"checklist":[{"task":"","owner":"","due":"D+3","phase":"P1"}],"email":{"subject":"","to":"","body":"본문"},"followups":[{"when":"D+1","what":""}]}`
};

const ROLE = {
  STR: '전략·기획본부: 목표 분해, 로드맵(WBS), 우선순위, 시나리오, 리스크 등록',
  RSH: '리서치·정보본부: 확인 항목과 출처 후보 정리. 확인되지 않은 수치는 반드시 status="미확인"으로 두고 추정 금지',
  DOC: '문서·보고서본부: 임원/수신자 관점 요약과 제목, 어휘 지침',
  DAT: '데이터·재무본부: KPI 정의(지표·정의·기준선·목표·주기)와 민감도. 근거 없는 수치 창작 금지',
  DEV: '개발·자동화본부: 표준 라이브러리만 쓰는 실행 가능한 스크립트, 워크플로우, 테스트',
  QA: 'QA·팩트체크본부: 수치·논리·출처 검증 항목과 발견 사항',
  SEC: '보안·컴플라이언스본부: 개인정보·키·약관·법적 점검 항목',
  OPS: '운영·전달본부: 담당·기한이 있는 체크리스트, 메일 초안, 팔로우업'
};

function buildMessages(div, ctx, memoryText) {
  const sys = `당신은 한국어로 일하는 "${ROLE[div]}" 담당 AI 직원입니다.
규칙:
1) 확인되지 않은 외부 통계·시장 수치는 절대 만들지 마세요. 모르면 "미확인"으로 표기합니다.
2) 계산으로 도출한 값은 근거 산식을 함께 적습니다.
3) 출력은 설명 없이 JSON 하나만. 스키마: ${SCHEMAS[div]}
4) 모든 문자열은 한국어. 표에 들어갈 값은 짧게.
5) 공유 메모리의 학습 규칙이 있으면 반영하세요.`;
  const user = `[업무 지시]
${ctx.brief.slice(0, 5000)}

[조건]
- 주제: ${ctx.topic}
- 기간: ${ctx.months}개월 / 예산: ${ctx.budgetTotal.toLocaleString('ko-KR')}원(${ctx.budgetGiven ? '사용자 입력' : '가정'})
- 수신자: ${ctx.audience}
- 요청 산출물: 본문 문서${ctx.wants.pptx ? ', 발표자료' : ''}${ctx.wants.code ? ', 자동화 코드' : ''}${ctx.wants.email ? ', 메일 초안' : ''}
${ctx.facts.tables.length ? `- 첨부 데이터: ${ctx.facts.tables.map(t => `${t.name}(${t.stats ? t.stats.rowCount + '행' : ''})`).join(', ')}` : ''}

[공유 메모리 — 과거 학습]
${memoryText || '(없음)'}

위 조건으로 ${ROLE[div]} 산출물을 JSON으로만 출력하세요.`;
  return [{ role: 'system', content: sys }, { role: 'user', content: user }];
}

async function callOnce(cfg, messages, useJsonMode) {
  const base = (cfg.base || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(Object.assign({
        model: cfg.model || 'gpt-4o-mini',
        messages,
        temperature: 0.35,
        max_tokens: 1600
      }, useJsonMode ? { response_format: { type: 'json_object' } } : {})),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err = new Error(`HTTP ${res.status} ${txt.slice(0, 160)}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '';
    return { content: String(content || ''), usage: data.usage || null };
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const i = s.indexOf('{');
  const j = s.lastIndexOf('}');
  if (i >= 0 && j > i) s = s.slice(i, j + 1);
  try { return JSON.parse(s); } catch { return null; }
}

export async function callDivision(div, ctx, memoryText, cfg) {
  const messages = buildMessages(div, ctx, memoryText);
  let out;
  try {
    out = await callOnce(cfg, messages, true);
  } catch (e) {
    if (e.status === 400 || e.status === 422) out = await callOnce(cfg, messages, false);
    else throw e;
  }
  const json = parseJson(out.content);
  if (!json) throw new Error('JSON 파싱 실패');
  return { json, usage: out.usage };
}

/* 라이브 결과 → 기존 문서 모델 조각 */
export function mapArtifacts(div, json, leadAgentId, leadName) {
  const base = { agentId: leadAgentId, div, name: leadName, stage: 'live', live: true };
  const list = [];
  const arr = v => (Array.isArray(v) ? v : []);
  const str = v => (v === null || v === undefined ? '' : String(v));
  if (div === 'STR') {
    if (arr(json.goals).length) list.push({ ...base, cap: 'decompose', goals: arr(json.goals).map(g => ({ goal: str(g.goal), metric: str(g.metric), due: str(g.due) })) });
    if (arr(json.wbs).length) list.push({ ...base, cap: 'roadmap', wbs: arr(json.wbs).map(w => ({ phase: str(w.phase), span: str(w.span), owner: str(w.owner), output: str(w.output), done: str(w.done) })) });
    if (arr(json.risks).length) list.push({ ...base, cap: 'risk-strategy', risks: arr(json.risks).map(r => ({ risk: str(r.risk), impact: str(r.impact), prob: str(r.prob), action: str(r.action), trigger: str(r.trigger) })) });
    if (arr(json.scenarios).length) list.push({ ...base, cap: 'scenario', scenarios: arr(json.scenarios).map(s => ({ name: str(s.name), budget: Number(s.budget) || 0, scope: str(s.scope), note: str(s.note) })) });
    if (arr(json.priorities).length) list.push({ ...base, cap: 'prioritize', priorities: arr(json.priorities).map((p, i) => ({ item: str(p.item), effect: str(p.effect), effort: str(p.effort), rank: Number(p.rank) || i + 1 })) });
    if (arr(json.summary).length) list.push({ ...base, cap: 'decision', brief: arr(json.summary).map(str) });
  } else if (div === 'RSH') {
    if (arr(json.findings).length) list.push({ ...base, cap: 'market', findings: arr(json.findings).map(f => ({ item: str(f.item), status: str(f.status) || '미확인', source: str(f.source), note: str(f.note) })), notes: arr(json.notes).map(str) });
  } else if (div === 'DOC') {
    if (arr(json.titles).length) list.push({ ...base, cap: 'copy', titles: arr(json.titles).map(str) });
    if (arr(json.summary).length) list.push({ ...base, cap: 'exec-report', summary: arr(json.summary).map(str) });
    if (json.toneNote) list.push({ ...base, cap: 'tone', toneNote: str(json.toneNote) });
  } else if (div === 'DAT') {
    if (arr(json.kpis).length) list.push({ ...base, cap: 'kpi', kpis: arr(json.kpis).map(k => ({ name: str(k.name), def: str(k.def), baseline: str(k.baseline) || '미확인', target: str(k.target), cycle: str(k.cycle) })) });
    if (arr(json.sensitivity).length) list.push({ ...base, cap: 'sensitivity', sensitivity: arr(json.sensitivity).map((s, i) => ({ factor: [0.9, 1, 1.1][i] || 1, total: Number(s.total || s.totel) || 0, note: str(s.note) })) });
  } else if (div === 'DEV') {
    if (json.code && json.code.text) list.push({ ...base, cap: 'script', code: { lang: str(json.code.lang) || 'python', text: str(json.code.text) } });
    if (arr(json.workflow).length) list.push({ ...base, cap: 'workflow', workflow: arr(json.workflow).map((w, i) => ({ step: Number(w.step) || i + 1, trigger: str(w.trigger), action: str(w.action) })) });
    if (arr(json.tests).length) list.push({ ...base, cap: 'test', tests: arr(json.tests).map(str) });
  } else if (div === 'QA') {
    if (arr(json.qaChecks).length) list.push({ ...base, cap: 'cross-check', qaChecks: arr(json.qaChecks).map(str) });
    if (arr(json.findings).length) list.push({ ...base, cap: 'source', findings: arr(json.findings).map(f => ({ item: str(f.item), status: str(f.status), source: str(f.source), note: str(f.note) })) });
  } else if (div === 'SEC') {
    if (arr(json.secRows).length) list.push({ ...base, cap: 'pii', secRows: arr(json.secRows).map(s => ({ item: str(s.item), action: str(s.action), status: str(s.status) || '확인 필요' })) });
  } else if (div === 'OPS') {
    if (arr(json.checklist).length) list.push({ ...base, cap: 'checklist', checklist: arr(json.checklist).map((c, i) => ({ task: str(c.task), owner: str(c.owner), due: str(c.due) || 'D+' + (i + 1) * 3, phase: str(c.phase) || 'P' + (i + 1) })) });
    if (json.email && json.email.body) list.push({ ...base, cap: 'email', email: { subject: str(json.email.subject), to: str(json.email.to), body: Array.isArray(json.email.body) ? json.email.body.join('\n') : str(json.email.body) } });
    if (arr(json.followups).length) list.push({ ...base, cap: 'followup', followups: arr(json.followups).map(f => ({ when: str(f.when), what: str(f.what) })) });
  }
  return list;
}
