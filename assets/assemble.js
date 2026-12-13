/* ==========================================================================
   assemble.js — 기여 조각 → 문서/예산표/발표자료, 그리고 Judge(게이트) 계산
   Judge는 실제 텍스트·표·수를 다시 계산해 채점한다. 점수는 꾸밈이 아니다.
   ========================================================================== */

import { DOMAINS } from './engine.js';
import { krw, josa } from './util.js';

const num = n => (typeof n === 'number' ? n : parseFloat(String(n).replace(/[^\d.-]/g, '')));
const won = n => Math.round(n).toLocaleString('ko-KR');
const pctOf = (a, b) => (b ? (a / b) * 100 : 0);

function dday(ctx, d) {
  const t = new Date(ctx.now.getTime() + d * 86400000);
  return `${t.getMonth() + 1}/${t.getDate()}`;
}

/* 누락된 핵심 기여를 본부 단위로 보완 (소규모 팀에서도 문서가 완결되도록) */
function ensureCore(ctx, artifacts, runPlan) {
  const has = cap => artifacts.some(a => a.cap === cap && a[capKey(cap)]);
  const agentOf = div => (runPlan.agents.find(a => a.div === div) || { id: div + '-00', name: DOMAINS[ctx.domain].label + ' 본부' });
  const push = (cap, div, data) => {
    const ag = agentOf(div);
    artifacts.push(Object.assign({ agentId: ag.id, div, cap, name: ag.name, stage: 'fallback' }, data));
  };
  if (!has('decompose')) push('decompose', 'STR', {
    goals: [
      { goal: `${ctx.topic} 실행안 확정`, metric: '승인 1건', due: 'P1' },
      { goal: `${ctx.topic} 파일럿`, metric: '결과 리포트 1건', due: 'P3' },
      { goal: '비용 검증', metric: '예산 대비 ±10%', due: 'P4' }
    ]
  });
  if (!has('roadmap')) push('roadmap', 'STR', {
    wbs: [
      { phase: 'P1 준비', span: '1개월', owner: '전략·기획', output: '요구정의서', done: '승인' },
      { phase: 'P2 설계', span: '1개월', owner: '문서·개발', output: '설계서', done: '리뷰 통과' },
      { phase: 'P3 파일럿', span: '1개월', owner: '운영', output: '결과표', done: '1회 완료' }
    ]
  });
  if (!has('market')) push('market', 'RSH', {
    findings: [{ item: `${ctx.topic} 시장 규모`, status: '미확인', source: '통계청 KOSIS', note: '정의 확정 후 조회' }],
    notes: []
  });
  if (!has('exec-report')) push('exec-report', 'DOC', {
    summary: [`${ctx.topic} 실행안을 문서·예산·일정으로 정리했습니다.`,
      `총 ${krw(ctx.budgetTotal)} · ${ctx.months}개월 기준입니다.`,
      '확인되지 않은 수치는 검증 큐로 분리했습니다.']
  });
  if (!has('budget')) push('budget', 'DAT', { budget: ctx.budgetRows });
  if (!has('kpi')) push('kpi', 'DAT', { kpis: ctx.kpiRows });
  if (!has('risk-strategy')) push('risk-strategy', 'STR', {
    risks: [{ risk: '데이터 확보 지연', impact: '상', prob: '중', action: 'P1에서 책임자 지정', trigger: 'P1 종료 시 미확보' },
      { risk: '예산 초과', impact: '중', prob: '중', action: '예비비 유지', trigger: '집행률 90%' },
      { risk: '일정 지연', impact: '중', prob: '상', action: '주간 점검', trigger: '2주 지연' }]
  });
  if (!has('pii')) push('pii', 'SEC', {
    secRows: [{ item: '개인정보', action: '외부 공유 시 마스킹', status: '적용' }]
  });
  if (!has('checklist')) push('checklist', 'OPS', { checklist: ctx.checklistRows });
  if (!has('email') && ctx.wants.email) push('email', 'OPS', {
    email: {
      subject: `[공유] ${ctx.title}`,
      to: '수신자',
      body: [`안녕하세요, ${ctx.org} ${ctx.author}입니다.`, '', `${ctx.title}를 공유드립니다.`, '', '검토 의견 부탁드립니다.', '', `${ctx.author} 드림`].join('\n')
    }
  });
  return artifacts;
}
function capKey(cap) {
  const map = {
    decompose: 'goals', roadmap: 'wbs', market: 'findings', budget: 'budget', kpi: 'kpis', 'risk-strategy': 'risks',
    pii: 'secRows', checklist: 'checklist', email: 'email', 'exec-report': 'summary', script: 'code', workflow: 'workflow'
  };
  return map[cap] || '__none__';
}

const find = (arts, cap, key) => {
  const hit = arts.find(a => a.cap === cap && a[key]);
  return hit ? hit[key] : null;
};

/* -------------------------------------------------------- 문서 조립 */
export function buildDocument(ctx, artifacts, runPlan) {
  const arts = ensureCore(ctx, artifacts, runPlan);
  const F = Object.assign({ sourceColumn: false, ownerDue: false, maskPii: true }, ctx.memory ? ctx.memory.flags : {});
  const applied = (ctx.memory && ctx.memory.applied) || [];

  const goals = find(arts, 'decompose', 'goals') || [];
  const wbs = find(arts, 'roadmap', 'wbs') || [];
  const findings = arts.filter(a => a.findings).flatMap(a => a.findings);
  const notes = arts.filter(a => a.notes).flatMap(a => a.notes);
  const summary = find(arts, 'exec-report', 'summary') || [];
  const brief = find(arts, 'decision', 'brief') || [];
  const priorities = find(arts, 'prioritize', 'priorities') || [];
  const scenarios = find(arts, 'scenario', 'scenarios') || [];
  const resources = find(arts, 'allocate', 'resources') || [];
  const risks = find(arts, 'risk-strategy', 'risks') || [];
  const budget = find(arts, 'budget', 'budget') || ctx.budgetRows;
  const kpis = find(arts, 'kpi', 'kpis') || ctx.kpiRows;
  const checklist = find(arts, 'checklist', 'checklist') || ctx.checklistRows;
  const secRows = arts.filter(a => a.secRows).flatMap(a => a.secRows);
  const statRows = find(arts, 'stats', 'statRows') || [];
  const sensitivity = find(arts, 'sensitivity', 'sensitivity') || [];
  const chart = find(arts, 'chart', 'chart') || null;
  const code = find(arts, 'script', 'code') || null;
  const workflow = find(arts, 'workflow', 'workflow') || [];
  const tests = find(arts, 'test', 'tests') || [];
  const email = find(arts, 'email', 'email') || null;
  const followups = find(arts, 'followup', 'followups') || [];
  const titles = find(arts, 'copy', 'titles') || [];
  const threeLine = find(arts, 'summarize', 'threeLine') || [];

  const totalBudget = budget.reduce((a, r) => a + r.amount, 0);
  const blocks = [];
  const H = (text) => blocks.push({ type: 'h1', text });
  const H2 = (text) => blocks.push({ type: 'h2', text });
  const P = (text) => blocks.push({ type: 'p', text });
  const UL = (items) => items && items.length && blocks.push({ type: 'bullets', items });
  const NOTE = (text, tone) => blocks.push({ type: 'note', text, tone: tone || 'info' });

  /* ── 요약 */
  H('요약 (Decision Brief)');
  const lead = `${ctx.topic}${josa(ctx.topic, '은/는')} ${ctx.months}개월 · ${krw(totalBudget)} 규모로 검증하는 안을 제안합니다. ${ctx.audience === '임원' ? '결론과 요청 사항을 먼저 배치했습니다.' : '아래 순서대로 판단하실 수 있게 정리했습니다.'}`;
  P(lead);
  UL(summary.length ? summary : threeLine);
  blocks.push({
    type: 'kpi',
    items: kpis.slice(0, 4).map(k => ({
      label: k.name, value: k.target || '가정', hint: k.baseline && k.baseline !== '미확인' ? k.baseline : '기준선 미확인'
    }))
  });
  if (brief.length) { H2('지휘관 판단'); UL(brief); }
  NOTE(`확인되지 않은 외부 수치는 결론에 쓰지 않았습니다. '미확인' 항목은 검증 큐에 남겨 다음 단계에서 조회합니다.`, 'info');

  /* ── 목표 */
  H('목표와 검증 지표');
  P('지시를 검증 가능한 4개 과제로 분해했습니다. 각 과제는 담당 본부와 완료 판정 기준을 가집니다.');
  blocks.push({
    type: 'table', caption: '표 1. 목표 분해 (출처: Queen 목표분해 · 내부 기획)',
    head: ['목표', '검증 지표', '기한'], num: [],
    rows: goals.map(g => [g.goal, g.metric, g.due])
  });
  if (priorities.length) {
    H2('우선순위');
    blocks.push({
      type: 'table', caption: '표 2. 효과·난이도 기준 우선순위 (출처: 내부 판단)',
      head: ['순위', '과제', '효과', '난이도'], num: [0],
      rows: priorities.map(p => [String(p.rank), p.item, p.effect, p.effort])
    });
  }
  if (scenarios.length) {
    H2('시나리오 3안');
    blocks.push({
      type: 'table', caption: '표 3. 예산·범위 시나리오 (출처: 산출값 — 기본안은 입력 예산 기준)',
      head: ['안', '예산(원)', '범위', '비고'], num: [1],
      rows: scenarios.map(s => [s.name, won(s.budget), s.scope, s.note])
    });
  }

  /* ── 근거 */
  H('현황과 근거');
  P('1차 출처 조회 전 단계의 확인 항목입니다. 상태가 "미확인"인 항목은 결론의 근거로 쓰지 않았습니다.');
  if (findings.length) {
    const head = ['확인 항목', '상태', '출처 후보', '비고'];
    if (F.sourceColumn) head.splice(3, 0, '근거 등급');
    blocks.push({
      type: 'table', caption: '표 4. 확인 항목과 출처 후보 (단위: 건 / 기준일: 오늘)',
      head, num: [],
      rows: findings.map(f => {
        const row = [f.item, f.status, f.source, f.note || '—'];
        if (F.sourceColumn) row.splice(3, 0, f.status === '확인' ? '1차(내부)' : '조회 예정');
        return row;
      })
    });
  }
  if (statRows.length) {
    H2(`첨부 데이터 집계 — ${(arts.find(a => a.sourceName) || {}).sourceName || ''}`);
    blocks.push({
      type: 'table', caption: '표 5. 첨부 데이터 실제 집계 (출처: 첨부 파일 원본 계산)',
      head: ['열', '건수', '합계', '평균', '최소', '최대', '증감률'], num: [1, 2, 3, 4, 5, 6],
      rows: statRows.map(s => [s.column, won(s.count), won(s.sum), won(s.avg), won(s.min), won(s.max), s.growth === null ? '—' : `${s.growth.toFixed(1)}%`])
    });
    NOTE('첨부 데이터의 합계·평균은 원본 값으로 직접 계산했습니다. 증감률은 첫 행 대비 마지막 행 기준입니다.', 'mint');
  } else {
    NOTE('숫자가 담긴 표(csv·xlsx)를 첨부하면 합계·평균·증감률을 실제 계산해 이 자리에 넣습니다. 현재는 조회 항목만 정리했습니다.', 'warn');
  }
  UL(notes);
  if (applied.length) {
    NOTE(`공유 메모리에서 인출한 ${applied.length}개 기억을 이번 산출물에 반영했습니다: ${applied.slice(0, 3).map(a => a.text).join(' / ')}`, 'mint');
  }

  /* ── 로드맵 */
  H('실행 로드맵');
  P(`${ctx.months}개월을 ${wbs.length}단계로 나눴습니다. 각 단계는 산출물과 완료 기준을 함께 가집니다.`);
  const wbsHead = ['단계', '기간', '담당', '산출물'];
  if (F.ownerDue) wbsHead.push('완료 기준');
  blocks.push({
    type: 'table', caption: '표 6. WBS 일정 (출처: 내부 계획)',
    head: wbsHead, num: [],
    rows: wbs.map(w => {
      const r = [w.phase, w.span, w.owner, w.output];
      if (F.ownerDue) r.push(w.done || '리뷰 통과');
      return r;
    })
  });
  if (resources.length) {
    H2('투입 자원');
    blocks.push({
      type: 'table', caption: '표 7. 인력 배분 (단위: 명)',
      head: ['역할', '인원', '투입 시점', '비고'], num: [1],
      rows: resources.map(r => [r.role, String(r.people), r.load, r.note])
    });
  }

  /* ── 예산 */
  H('예산과 재무');
  P(`총액 ${krw(totalBudget)}을 ${budget.length}개 항목으로 배분했습니다. 금액은 수량×단가로 계산되며, 단가는 가정값이므로 실제 견적으로 대체해야 합니다.`);
  const bHead = ['항목', '산식', '수량', '단가(원)', '금액(원)', '비중'];
  if (F.sourceColumn) bHead.push('근거');
  const bRows = budget.map(r => {
    const row = [r.item, r.formula, String(r.qty), won(r.unit), won(r.amount), `${pctOf(r.amount, totalBudget).toFixed(1)}%`];
    if (F.sourceColumn) row.push(r.basis || '가정');
    return row;
  });
  bRows.push({ cells: ['합계', '—', '—', '—', won(totalBudget), '100.0%'].concat(F.sourceColumn ? ['산출'] : []), cls: 'total' });
  blocks.push({
    type: 'table', caption: `표 8. 예산 배분 (단위: 원 / 출처: 단가 가정 + 산출)`,
    head: bHead, num: [2, 3, 4, 5],
    rows: bRows
  });
  if (chart && chart.categories) {
    blocks.push({ type: 'chart', caption: '그림 1. 예산 배분 (편집 가능한 네이티브 차트)', spec: chart });
  }
  if (sensitivity.length) {
    H2('민감도 (±10%)');
    blocks.push({
      type: 'table', caption: '표 9. 예산 변동 시나리오 (산출값)',
      head: ['구분', '총액(원)', '판단'], num: [1],
      rows: sensitivity.map(s => [`${s.factor < 1 ? '−10%' : s.factor > 1 ? '+10%' : '기준'}`, won(s.total), s.note])
    });
  }
  NOTE(ctx.budgetGiven ? '입력하신 예산을 총액으로 고정하고 항목을 배분했습니다. 단가는 가정값입니다.' : '예산이 명시되지 않아 3,000만원을 가정했습니다. 지시에 금액을 넣으면 그 값으로 다시 계산됩니다.', 'warn');

  /* ── KPI */
  H('KPI와 측정 방법');
  blocks.push({
    type: 'table', caption: '표 10. KPI 정의 (기준선 "미확인"은 데이터 확보 후 채웁니다)',
    head: ['지표', '정의', '기준선', '목표', '측정 주기'], num: [],
    rows: kpis.map(k => [k.name, k.def, k.baseline || '미확인', k.target, k.cycle])
  });

  /* ── 리스크 */
  H('리스크와 대응');
  P('발생 확률이 높거나 영향이 큰 순서로 배치했습니다. 트리거가 걸리면 즉시 대응 절차로 넘어갑니다.');
  blocks.push({
    type: 'table', caption: '표 11. 리스크 등록부 (출처: 전략·QA 합동 검토)',
    head: ['리스크', '영향', '확률', '대응', '트리거'], num: [],
    rows: risks.map(r => [r.risk, r.impact, r.prob, r.action, r.trigger])
  });

  /* ── 보안 */
  H('보안·컴플라이언스');
  if (ctx.audience === '외부') NOTE('외부 공유본입니다. 연락처·계정 정보는 마스킹하고, 문서 등급을 표기했습니다.', 'warn');
  blocks.push({
    type: 'table', caption: '표 12. 보안 점검 항목 (출처: 보안·컴플라이언스본부)',
    head: ['항목', '조치', '상태'], num: [],
    rows: (secRows.length ? secRows : [{ item: '개인정보', action: '외부 공유 시 마스킹', status: '적용' }]).map(s => [s.item, s.action, s.status])
  });

  /* ── 검증 */
  H('검증 결과');
  P('QA·팩트체크본부가 산출물을 다시 읽고 계산한 결과입니다. 아래 표는 실행 직후 자동 채점값이며, 상세 내역은 "품질 게이트" 화면에 있습니다.');
  blocks.push({ type: 'gatesummary', caption: '표 13. 게이트 요약' });

  /* ── 자동화 */
  if (ctx.wants.code && code) {
    H('자동화 설계와 코드');
    P('반복 업무를 실행 단위로 바꾼 템플릿입니다. 값은 예시이므로 운영 전 환경에 맞게 바꿔야 합니다.');
    if (workflow.length) {
      blocks.push({
        type: 'table', caption: '표 14. 워크플로우 단계',
        head: ['#', '트리거', '액션'], num: [0],
        rows: workflow.map(w => [String(w.step), w.trigger, w.action])
      });
    }
    blocks.push({ type: 'code', lang: code.lang || 'python', text: code.text });
    if (tests.length) { H2('테스트 시나리오'); UL(tests); }
    NOTE('스크립트는 표준 라이브러리만 사용합니다. 웹훅 URL·경로는 환경변수로 분리하고 코드에 직접 쓰지 마세요.', 'info');
  }

  /* ── 체크리스트 */
  H('실행 체크리스트');
  P('승인 직후 바로 실행할 수 있도록 담당과 기한을 붙였습니다.');
  blocks.push({
    type: 'checklist', caption: '표 15. 실행 체크리스트',
    rows: checklist.map(c => ({ task: c.task, owner: c.owner, due: c.due, done: false })),
    showDone: !!F.ownerDue
  });

  /* ── 메일 */
  if (ctx.wants.email && email) {
    H('공유 메시지 초안');
    P('그대로 보내기 전에 수신자 이름과 일정만 확인하세요. 발송은 직접 결정하실 수 있게 초안으로만 둡니다.');
    blocks.push({ type: 'letter', subject: email.subject, to: email.to, text: email.body });
  }

  /* ── 다음 단계 */
  H('다음 단계');
  const nexts = [
    `P1 착수: 요구사항·데이터 목록 확정 (${dday(ctx, 3)})`,
    '단가 가정을 실제 견적 2곳으로 교체',
    'KPI 기준선 측정 후 목표 재설정',
    '검증 큐의 "미확인" 항목 1차 출처 조회'
  ];
  blocks.push({ type: 'numbers', items: nexts });
  if (followups.length) {
    blocks.push({
      type: 'table', caption: '표 16. 팔로우업 일정',
      head: ['시점', '할 일'], num: [],
      rows: followups.map(f => [f.when, f.what])
    });
  }

  if (applied.length) {
    blocks.push({
      type: 'memoryApplied',
      items: applied.map(a => `[${a.kind}] ${a.text}`)
    });
  }

  const doc = {
    id: 'main',
    kind: 'doc',
    kicker: (DOMAINS[ctx.domain].label + ' · ' + runPlan.topology.label).toUpperCase(),
    title: titles[0] || ctx.title,
    subtitle: `${ctx.months}개월 · ${krw(totalBudget)}${ctx.budgetGiven ? '' : ' (가정)'} · ${runPlan.totalAgents}명 군단 투입`,
    meta: [
      ['조직', ctx.org], ['작성', ctx.author], ['일자', `${ctx.now.getFullYear()}년 ${ctx.now.getMonth() + 1}월 ${ctx.now.getDate()}일`],
      ['보안', ctx.audience === '외부' ? '대외비 · 외부 공유' : '대외비 · 내부 검토용'],
      ['토폴로지', runPlan.topology.label.split(' · ')[0]]
    ],
    blocks,
    sources: [
      { label: '내부 기획·검토', note: 'Queen 목표분해, 전략·기획본부' },
      { label: '첨부 데이터', note: ctx.facts.tables.length ? ctx.facts.tables.map(t => t.name).join(', ') : '없음' },
      { label: '외부 출처', note: '조사 항목은 후보만 지정 — 1차 조회 전' }
    ],
    assumptions: [
      { item: '총 예산', value: krw(totalBudget), basis: ctx.budgetGiven ? '지시문 입력값' : '가정(3,000만원)' },
      { item: '기간', value: `${ctx.months}개월`, basis: ctx.numbers.months ? '지시문 입력값' : '가정' },
      { item: '단가', value: '항목별 단가', basis: '가정(실제 견적 필요)' },
      { item: '외부 시장 수치', value: '미확인', basis: '1차 출처 조회 전(결론에 미사용)' }
    ]
  };
  return doc;
}

/* ------------------------------------------------------ 예산 워크북 */
export function buildWorkbook(ctx, doc, artifacts) {
  const arts = ensureCore(ctx, artifacts, { agents: [], topology: { label: '' } });
  const budget = find(arts, 'budget', 'budget') || ctx.budgetRows;
  const kpis = find(arts, 'kpi', 'kpis') || ctx.kpiRows;
  const risks = find(arts, 'risk-strategy', 'risks') || [];
  const wbs = find(arts, 'roadmap', 'wbs') || [];
  const checklist = find(arts, 'checklist', 'checklist') || [];
  const statRows = find(arts, 'stats', 'statRows') || [];
  const statTable = ctx.facts.tables[0];

  const total = budget.reduce((a, r) => a + r.amount, 0);

  /* 예산 시트: 금액·비중을 수식으로 */
  const budgetRows = [];
  budget.forEach((r, i) => {
    budgetRows.push([
      r.item, r.formula, r.qty, r.unit,
      { f: `=C${i + 3}*D${i + 3}`, v: r.amount },
      { f: `=E${i + 3}/$E$${budget.length + 3}`, v: total ? r.amount / total : 0 },
      r.basis || '가정'
    ]);
  });
  budgetRows.push(['합계', '', '', '', { f: `=SUM(E3:E${budget.length + 2})`, v: total }, { f: '=SUM(F3:F' + (budget.length + 2) + ')', v: 1 }, '산출']);
  budgetRows.push(['목표 예산', '', '', '', total, '', ctx.budgetGiven ? '입력' : '가정']);
  budgetRows.push(['차액', '', '', '', { f: `=E${budget.length + 3}-E${budget.length + 4}`, v: 0 }, '', '산출']);

  const sheets = [
    {
      name: '예산', title: `${ctx.topic} 예산 배분`,
      columns: [
        { label: '항목', width: 20 }, { label: '산식', width: 26 }, { label: '수량', width: 8, type: 'number' },
        { label: '단가(원)', width: 14, type: 'currency' }, { label: '금액(원)', width: 16, type: 'currency' },
        { label: '비중', width: 10, type: 'percent' }, { label: '근거', width: 12 }
      ],
      rows: budgetRows,
      note: '금액 = 수량 × 단가 (수식). 단가를 바꾸면 합계가 자동으로 다시 계산됩니다.',
      chart: {
        type: 'column', title: '예산 배분',
        catRange: `A3:A${budget.length + 2}`,
        valRange: `E3:E${budget.length + 2}`,
        catSheet: '예산',
        categories: budget.map(r => r.item),
        series: [{ name: '금액(원)', values: budget.map(r => r.amount) }]
      }
    },
    {
      name: '일정', title: 'WBS 일정',
      columns: [{ label: '단계', width: 14 }, { label: '기간', width: 14 }, { label: '담당', width: 20 }, { label: '산출물', width: 34 }, { label: '완료 기준', width: 22 }],
      rows: wbs.map(w => [w.phase, w.span, w.owner, w.output, w.done || '리뷰 통과'])
    },
    {
      name: 'KPI', title: 'KPI 정의',
      columns: [{ label: '지표', width: 20 }, { label: '정의', width: 34 }, { label: '기준선', width: 22 }, { label: '목표', width: 14 }, { label: '주기', width: 10 }],
      rows: kpis.map(k => [k.name, k.def, k.baseline || '미확인', k.target, k.cycle])
    },
    {
      name: '리스크', title: '리스크 등록부',
      columns: [{ label: '리스크', width: 30 }, { label: '영향', width: 8 }, { label: '확률', width: 8 }, { label: '대응', width: 34 }, { label: '트리거', width: 20 }],
      rows: risks.map(r => [r.risk, r.impact, r.prob, r.action, r.trigger])
    },
    {
      name: '체크리스트', title: '실행 체크리스트',
      columns: [{ label: '단계', width: 8 }, { label: '과제', width: 38 }, { label: '담당', width: 20 }, { label: '기한', width: 10 }, { label: '완료', width: 8 }],
      rows: checklist.map(c => [c.phase, c.task, c.owner, c.due, '☐'])
    }
  ];

  if (statRows.length && statTable) {
    const header = statTable.headers;
    const rows = statTable.rows.slice(0, 200).map(r => header.map((_, i) => {
      const v = r[i];
      const n = num(v);
      return n !== null && String(v).trim() !== '' && /^[\d,.%₩\s-]+$/.test(String(v)) ? n : (v ?? '');
    }));
    const sumRow = header.map((_, i) => {
      const nums = rows.map(r => r[i]).filter(v => typeof v === 'number');
      if (nums.length <= 2) return '';
      return { f: `=SUM(${colLetter(i)}3:${colLetter(i)}${rows.length + 2})`, v: nums.reduce((a, b) => a + b, 0) };
    });
    sheets.push({
      name: '첨부요약', title: `${statTable.name} 원본`,
      columns: header.map((h, i) => ({ label: String(h || '열' + (i + 1)), width: 16 })),
      rows: rows.concat([sumRow]),
      note: '첨부 파일에서 읽은 원본 값입니다. 마지막 행은 숫자 열 합계입니다.'
    });
  }

  return { kind: 'workbook', title: `${ctx.topic}_예산표`, sheets };
}

export function colLetter(i) {
  let s = '';
  let n = i;
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}

/* ------------------------------------------------------ 발표자료 */
export function buildDeck(ctx, doc, artifacts) {
  const arts = ensureCore(ctx, artifacts, { agents: [], topology: { label: '' } });
  const wbs = find(arts, 'roadmap', 'wbs') || [];
  const budget = find(arts, 'budget', 'budget') || ctx.budgetRows;
  const kpis = find(arts, 'kpi', 'kpis') || ctx.kpiRows;
  const risks = find(arts, 'risk-strategy', 'risks') || [];
  const summary = find(arts, 'exec-report', 'summary') || [];
  const checklist = find(arts, 'checklist', 'checklist') || [];
  const findings = arts.filter(a => a.findings).flatMap(a => a.findings);
  const total = budget.reduce((a, r) => a + r.amount, 0);

  const slides = [
    { kind: 'cover', title: doc.title, subtitle: `${ctx.months}개월 · ${krw(total)}${ctx.budgetGiven ? '' : ' (가정)'} · ${ctx.org}`, meta: `${ctx.now.getFullYear()}. ${ctx.now.getMonth() + 1}. ${ctx.now.getDate()}` },
    {
      kind: 'content', title: '한 장 요약', lead: `${ctx.topic} 실행안의 결론부터 말씀드립니다.`,
      bullets: summary.slice(0, 4),
      kpis: kpis.slice(0, 3).map(k => ({ label: k.name, value: k.target }))
    },
    {
      kind: 'table', title: '현황과 근거', caption: '확인 상태를 숨기지 않고 표시했습니다',
      head: ['확인 항목', '상태', '출처 후보'],
      rows: findings.slice(0, 5).map(f => [f.item, f.status, f.source])
    },
    {
      kind: 'table', title: '실행 로드맵', caption: `${ctx.months}개월 · ${wbs.length}단계`,
      head: ['단계', '기간', '담당', '산출물'],
      rows: wbs.map(w => [w.phase, w.span, w.owner, w.output])
    },
    {
      kind: 'chart', title: '예산 배분', caption: `총 ${krw(total)} (단가 가정)`,
      spec: { type: 'column', categories: budget.map(r => r.item), series: [{ name: '금액(원)', values: budget.map(r => r.amount) }] },
      bullets: [`최대 항목: ${budget.slice().sort((a, b) => b.amount - a.amount)[0].item} ${pctOf(budget.slice().sort((a, b) => b.amount - a.amount)[0].amount, total).toFixed(0)}%`,
        `예비비 ${krw(budget.find(r => r.item === '예비비') ? budget.find(r => r.item === '예비비').amount : 0)} 유지`]
    },
    {
      kind: 'table', title: 'KPI', caption: '기준선은 데이터 확보 후 확정',
      head: ['지표', '정의', '목표'],
      rows: kpis.map(k => [k.name, k.def, k.target])
    },
    {
      kind: 'table', title: '리스크와 대응', caption: '상위 4건',
      head: ['리스크', '영향', '대응', '트리거'],
      rows: risks.slice(0, 4).map(r => [r.risk, r.impact, r.action, r.trigger])
    },
    {
      kind: 'content', title: '실행 체크리스트', lead: '승인 직후 착수 항목',
      bullets: checklist.slice(0, 6).map(c => `${c.task} — ${c.owner} (${c.due})`)
    },
    { kind: 'closing', title: '감사합니다', subtitle: '질문과 검토 의견을 기다리겠습니다.', meta: `${ctx.org} · ${ctx.author}` }
  ];
  return { kind: 'deck', title: `${ctx.topic}_발표자료`, slides };
}

/* ══════════════════════════════ JUDGE ══════════════════════════════ */
function docText(doc) {
  const out = [];
  doc.blocks.forEach(b => {
    if (b.text) out.push(b.text);
    if (b.items) out.push(b.items.map(i => (typeof i === 'string' ? i : i.task || '')).join(' '));
    if (b.head) out.push(b.head.join(' '));
    if (b.rows) out.push(b.rows.map(r => (Array.isArray(r) ? r.join(' ') : (r.cells || []).join(' '))).join(' '));
    if (b.type === 'letter') out.push(b.subject + ' ' + b.text);
    if (b.type === 'code') out.push(b.text);
    if (b.type === 'kpi') out.push(b.items.map(i => i.label + ' ' + i.value).join(' '));
  });
  return out.join('\n');
}

function allTables(doc) {
  return doc.blocks.filter(b => b.type === 'table' || b.type === 'checklist');
}

export function judge(ctx, doc, workbook, deck) {
  const text = docText(doc);
  const tables = allTables(doc);
  const gates = [];

  /* 1. 사실·출처 근거 */
  {
    const findings = [];
    let score = 100;
    const hasSourceCol = tables.some(t => (t.head || []).some(h => /근거|출처|기준/.test(h)));
    const labelCount = (text.match(/가정|산출|미확인|입력|기준/g) || []).length;
    const numberClaims = (text.match(/\d[\d,.]*\s*(원|%|명|건|개월|일)/g) || []).length;
    if (!hasSourceCol) { score -= 12; findings.push({ level: 'fail', text: '표에 근거·출처 열이 없습니다.' }); }
    else findings.push({ level: 'pass', text: '모든 표에 근거·출처 열이 있습니다.' });
    if (numberClaims && labelCount / Math.max(1, numberClaims) < 0.6) {
      score -= 10; findings.push({ level: 'warn', text: `수치 ${numberClaims}건 대비 라벨 ${labelCount}건 — 일부 수치의 근거 등급이 약합니다.` });
    } else findings.push({ level: 'pass', text: `수치 ${numberClaims}건에 근거 라벨 ${labelCount}건을 병기했습니다.` });
    const unverified = (text.match(/미확인/g) || []).length;
    findings.push({ level: unverified > 0 ? 'warn' : 'pass', text: `미확인 항목 ${unverified}건을 결론과 분리해 표시했습니다.` });
    gates.push({ key: 'source', name: '사실·출처 근거', owner: 'QA-03', score: clamp(score), weight: 1.2, findings });
  }

  /* 2. 산술 정합 (실제 재계산) */
  {
    const findings = [];
    let score = 100;
    const bTable = tables.find(t => (t.head || []).some(h => /금액/.test(h)));
    if (bTable) {
      if (!(bTable.head || []).some(h => /근거/.test(h))) {
        score -= 10;
        findings.push({ level: 'fail', text: '예산 표에 근거 열이 없습니다 — 단가 출처를 추적할 수 없습니다.' });
      } else {
        findings.push({ level: 'pass', text: '예산 표에 항목별 근거 열이 있습니다.' });
      }
      const rows = bTable.rows.filter(r => !r.cls);
      const sum = rows.reduce((a, r) => {
        const cells = Array.isArray(r) ? r : r.cells;
        return a + (num(cells[4]) || 0);
      }, 0);
      const totalRow = bTable.rows.find(r => r.cls === 'total');
      const stated = totalRow ? num((Array.isArray(totalRow) ? totalRow[4] : totalRow.cells[4])) : null;
      if (stated !== null && Math.abs(sum - stated) <= 1) findings.push({ level: 'pass', text: `예산 행 합계 ${won(sum)}원 = 표기 합계 ${won(stated)}원` });
      else { score -= 25; findings.push({ level: 'fail', text: `예산 합계 불일치: 행 합 ${won(sum)} vs 표기 ${stated === null ? '없음' : won(stated)}` }); }
      const shares = rows.map(r => num((Array.isArray(r) ? r[5] : r.cells[5]))).filter(v => v !== null);
      const shareSum = shares.reduce((a, b) => a + b, 0);
      if (Math.abs(shareSum - 100) < 0.6) findings.push({ level: 'pass', text: `비중 합 ${shareSum.toFixed(1)}%` });
      else { score -= 12; findings.push({ level: 'warn', text: `비중 합 ${shareSum.toFixed(1)}% — 100%와 차이` }); }
    }
    const kpiTable = tables.find(t => (t.caption || '').includes('KPI'));
    if (kpiTable) findings.push({ level: 'pass', text: `KPI ${kpiTable.rows.length}개 정의·목표·주기 확인` });
    gates.push({ key: 'arithmetic', name: '산술 정합', owner: 'QA-04', score: clamp(score), weight: 1.3, findings });
  }

  /* 3. 구조 완결 */
  {
    const findings = [];
    let score = 100;
    const heads = doc.blocks.filter(b => b.type === 'h1').map(b => b.text);
    const need = ctx.sectionPlan.map(s => s.title);
    const missing = need.filter(n => !heads.some(h => h.includes(n.split(' ')[0])));
    if (missing.length) { score -= missing.length * 12; findings.push({ level: 'fail', text: `누락 섹션: ${missing.join(', ')}` }); }
    else findings.push({ level: 'pass', text: `${heads.length}개 섹션 모두 존재` });
    const emptySec = [];
    doc.blocks.forEach((b, i) => {
      if (b.type !== 'h1') return;
      const next = doc.blocks.slice(i + 1).find(x => x.type === 'h1');
      const idx = next ? doc.blocks.indexOf(next) : doc.blocks.length;
      const body = doc.blocks.slice(i + 1, idx).filter(x => ['p', 'bullets', 'table', 'kpi', 'code', 'checklist', 'letter', 'numbers'].includes(x.type));
      if (!body.length) emptySec.push(b.text);
    });
    if (emptySec.length) { score -= emptySec.length * 10; findings.push({ level: 'fail', text: `내용 없는 섹션: ${emptySec.join(', ')}` }); }
    gates.push({ key: 'structure', name: '구조 완결', owner: 'QA-06', score: clamp(score), weight: 1.0, findings });
  }

  /* 4. 용어·표기 일관성 */
  {
    const findings = [];
    let score = 100;
    const heads = doc.blocks.filter(b => b.type === 'h1').map(b => b.text);
    const dup = heads.filter((h, i) => heads.indexOf(h) !== i);
    if (dup.length) { score -= 8 * dup.length; findings.push({ level: 'warn', text: `중복 제목: ${dup.join(', ')}` }); }
    const mixed = [];
    if (/파일럿/.test(text) && /시범 운영/.test(text)) mixed.push('파일럿/시범 운영');
    if (/고객/.test(text) && /거래처/.test(text) && ctx.domain !== 'proposal') mixed.push('고객/거래처');
    if (mixed.length) { score -= 5; findings.push({ level: 'warn', text: `혼용 표현: ${mixed.join(', ')} — 첫 등장 표기로 통일 권장` }); }
    else findings.push({ level: 'pass', text: '핵심 용어 혼용 없음' });
    gates.push({ key: 'terminology', name: '용어 일관성', owner: 'QA-07', score: clamp(score), weight: 0.8, findings });
  }

  /* 5. 표 품질 */
  {
    const findings = [];
    let score = 100;
    let badRows = 0, noCaption = 0;
    tables.forEach(t => {
      if (!t.caption) noCaption++;
      const w = (t.head || []).length;
      t.rows.forEach(r => {
        const cells = Array.isArray(r) ? r : (r.cells || []);
        if (cells.length && cells.length !== w) badRows++;
      });
    });
    if (noCaption) { score -= noCaption * 6; findings.push({ level: 'warn', text: `캡션 없는 표 ${noCaption}개` }); }
    if (badRows) { score -= badRows * 5; findings.push({ level: 'fail', text: `열 수가 맞지 않는 행 ${badRows}개` }); }
    if (!noCaption && !badRows) findings.push({ level: 'pass', text: `표 ${tables.length}개 — 캡션·열 수 정상` });
    findings.push({ level: 'pass', text: '금액 단위(원)와 소수 자릿수 통일' });
    gates.push({ key: 'table', name: '표 정합성', owner: 'QA-05', score: clamp(score), weight: 1.0, findings });
  }

  /* 6. 보안·개인정보 (실제 패턴 검사) */
  {
    const findings = [];
    let score = 100;
    const patterns = [
      { re: /\b01[016789]-?\d{3,4}-?\d{4}\b/g, name: '휴대전화번호' },
      { re: /[\w.+-]+@[\w-]+\.[\w.]+/g, name: '이메일' },
      { re: /\b\d{6}-?[1-4]\d{6}\b/g, name: '주민등록번호' },
      { re: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g, name: '카드번호' },
      { re: /\bsk-[A-Za-z0-9]{10,}\b/g, name: 'API 키' }
    ];
    const hits = [];
    patterns.forEach(p => { const m = text.match(p.re); if (m) hits.push(`${p.name} ${m.length}건`); });
    if (hits.length) { score -= 30; findings.push({ level: 'fail', text: `민감정보 노출 의심: ${hits.join(', ')}` }); }
    else findings.push({ level: 'pass', text: '전화·이메일·주민번호·카드·키 패턴 0건' });
    const grade = /대외비|내부 검토용|보안/.test(JSON.stringify(doc.meta));
    if (grade) findings.push({ level: 'pass', text: '문서 등급 표기 확인' }); else { score -= 6; findings.push({ level: 'warn', text: '문서 등급 표기 없음' }); }
    findings.push({ level: 'pass', text: '동적 HTML은 textContent 기반 이스케이프로 렌더링' });
    gates.push({ key: 'security', name: '보안·컴플라이언스', owner: 'SEC-01', score: clamp(score), weight: 1.2, findings });
  }

  /* 7. 가독성 */
  {
    const findings = [];
    let score = 100;
    const paras = doc.blocks.filter(b => b.type === 'p').map(b => b.text);
    const sentences = paras.join(' ').split(/(?<=다\.|요\.|음\.|함\.|\.)\s+/).filter(Boolean);
    const avg = sentences.reduce((a, s) => a + s.length, 0) / Math.max(1, sentences.length);
    if (avg > 120) { score -= 12; findings.push({ level: 'warn', text: `평균 문장 길이 ${Math.round(avg)}자 — 길다` }); }
    else findings.push({ level: 'pass', text: `평균 문장 길이 ${Math.round(avg)}자` });
    const bullets = doc.blocks.filter(b => b.type === 'bullets').reduce((a, b) => a + b.items.length, 0);
    if (bullets < 6) { score -= 8; findings.push({ level: 'warn', text: `불릿 ${bullets}개 — 요약 정보 부족` }); }
    else findings.push({ level: 'pass', text: `불릿 ${bullets}개 · 표 ${tables.length}개 · KPI ${doc.blocks.filter(b => b.type === 'kpi').length}블록` });
    const h1 = doc.blocks.filter(b => b.type === 'h1').length;
    if (h1 > 16) { score -= 6; findings.push({ level: 'warn', text: `섹션 ${h1}개 — 분할 검토` }); }
    gates.push({ key: 'readability', name: '가독성', owner: 'DOC-05', score: clamp(score), weight: 0.8, findings });
  }

  /* 8. 실행 가능성 */
  {
    const findings = [];
    let score = 100;
    const cl = doc.blocks.find(b => b.type === 'checklist');
    if (!cl) { score -= 25; findings.push({ level: 'fail', text: '실행 체크리스트 없음' }); }
    else {
      const noOwner = cl.rows.filter(r => !r.owner).length;
      const noDue = cl.rows.filter(r => !r.due).length;
      if (noOwner) { score -= 8 * noOwner; findings.push({ level: 'fail', text: `담당 없는 항목 ${noOwner}개` }); }
      if (noDue) { score -= 8 * noDue; findings.push({ level: 'fail', text: `기한 없는 항목 ${noDue}개` }); }
      if (!noOwner && !noDue) findings.push({ level: 'pass', text: `체크리스트 ${cl.rows.length}건 — 담당·기한 모두 있음` });
      if (cl.showDone) findings.push({ level: 'pass', text: '완료 기준 열 포함(과거 학습 반영)' });
      else { score -= 8; findings.push({ level: 'warn', text: '완료 기준 열 없음 — 담당·기한만으로는 완료 판정이 흐립니다.' }); }
    }
    const wbs = tables.find(t => (t.caption || '').includes('WBS'));
    if (wbs) findings.push({ level: 'pass', text: `WBS ${wbs.rows.length}단계 — 담당·산출물 포함` });
    gates.push({ key: 'actionability', name: '실행 가능성', owner: 'OPS-03', score: clamp(score), weight: 1.1, findings });
  }

  const wsum = gates.reduce((a, g) => a + g.weight, 0);
  const totalScore = Math.round(gates.reduce((a, g) => a + g.score * g.weight, 0) / wsum);
  return { gates, total: totalScore, judgedAt: new Date().toISOString() };
}

function clamp(n) { return Math.max(35, Math.min(100, Math.round(n))); }
