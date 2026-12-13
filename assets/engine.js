/* ==========================================================================
   engine.js — 브리프 해석, Queen 계획, 병렬 스웜 실행, 공유 메모리 루프
   Retrieve(인출) → 실행 → Judge/Distill/Route(assemble.js) 로 이어진다.
   ========================================================================== */

import { AGENTS, DIVISIONS, DIV_MAP, STAGES, AGENT_MAP } from './org.js';
import { produce } from './producers.js';
import { briefText } from './attachments.js';
import { krw, josa } from './util.js';

export { krw, josa };

/* ------------------------------------------------------------ 도메인 */
export const DOMAINS = {
  plan: {
    label: '신사업 기획', noun: '기획안',
    keys: ['신사업', '사업계획', '기획', '진출', '출시', '런칭', '파일럿', '시범', '로드맵', '신규 사업', '사업화'],
    kpis: [
      { name: '파일럿 전환율', def: '파일럿 참여 → 계약 전환 비율', target: '가정 15%', cycle: '월간' },
      { name: '고객획득비용(CAC)', def: '획득 비용 ÷ 신규 고객 수', target: '예산 범위 내', cycle: '월간' },
      { name: '월 반복매출', def: '구독·반복 계약 월 매출', target: '가정 1,000만원', cycle: '월간' },
      { name: '파일럿 완료율', def: '완료 파일럿 ÷ 시작 파일럿', target: '가정 80%', cycle: '월간' }
    ],
    riskTop: '시장 수요 검증 지연',
    caps: ['decompose', 'roadmap', 'market', 'budget', 'exec-report', 'kpi', 'risk-strategy', 'source', 'pii', 'checklist', 'chart', 'proposal']
  },
  report: {
    label: '실적·성과 보고', noun: '보고서',
    keys: ['보고', '실적', '성과', '분기', '월간', '주간', '임원', '이사회', '결산', '보고서'],
    kpis: [
      { name: '목표 달성률', def: '실적 ÷ 목표', target: '100%', cycle: '월간' },
      { name: '매출 성장률', def: '(당기 − 전기) ÷ 전기', target: '가정 +10%', cycle: '분기' },
      { name: '비용 집행률', def: '집행 ÷ 예산', target: '95~100%', cycle: '월간' },
      { name: '리드타임', def: '요청 → 납품 소요일', target: '가정 5일', cycle: '월간' }
    ],
    riskTop: '데이터 확정 지연',
    caps: ['decompose', 'summarize', 'kpi', 'stats', 'exec-report', 'structure', 'cross-check', 'arithmetic', 'pii', 'checklist']
  },
  finance: {
    label: '재무·예산', noun: '예산 계획서',
    keys: ['예산', '손익', '원가', '정산', '재무', '매출', '비용', '단가', '투자', '집행', '자금'],
    kpis: [
      { name: '영업이익률', def: '영업이익 ÷ 매출', target: '가정 12%', cycle: '월간' },
      { name: '예산 집행률', def: '집행 ÷ 편성', target: '95~100%', cycle: '월간' },
      { name: '원가율', def: '원가 ÷ 매출', target: '가정 65% 이하', cycle: '월간' },
      { name: '현금 잔액', def: '월말 가용 현금', target: '3개월 운영비 이상', cycle: '월간' }
    ],
    riskTop: '단가 가정 오차',
    caps: ['budget', 'pl', 'formula', 'sensitivity', 'unit-cost', 'kpi', 'arithmetic', 'exec-report', 'pii', 'checklist']
  },
  automation: {
    label: '업무 자동화', noun: '자동화 설계서',
    keys: ['자동화', '스크립트', '매크로', 'api', '연동', '워크플로우', '반복', '취합', '봇', '파이프라인'],
    kpis: [
      { name: '자동화 처리율', def: '자동 처리 건 ÷ 전체 건', target: '가정 90%', cycle: '월간' },
      { name: '오류율', def: '실패 건 ÷ 전체 건', target: '1% 이하', cycle: '주간' },
      { name: '절감 시간', def: '수동 소요 − 자동 소요', target: '가정 40시간/월', cycle: '월간' },
      { name: '재작업률', def: '수정 요청 건 ÷ 산출 건', target: '5% 이하', cycle: '월간' }
    ],
    riskTop: '입력 데이터 형식 불일치',
    caps: ['decompose', 'script', 'workflow', 'api', 'test', 'docs', 'pipeline', 'review', 'xss', 'keys', 'checklist', 'exec-report']
  },
  proposal: {
    label: '제안·영업', noun: '제안서',
    keys: ['제안서', '견적', '수주', '입찰', '영업', '거래처', '고객사', '미팅', '제안'],
    kpis: [
      { name: '수주 전환율', def: '수주 ÷ 제안', target: '가정 30%', cycle: '월간' },
      { name: '견적 정확도', def: '1 − |견적−실적| ÷ 견적', target: '95% 이상', cycle: '건별' },
      { name: '응답 소요일', def: '요청 → 제안 발송', target: '3일 이내', cycle: '건별' },
      { name: '재계약률', def: '재계약 ÷ 계약 만료', target: '가정 80%', cycle: '분기' }
    ],
    riskTop: '가격 경쟁력 확보',
    caps: ['proposal', 'copy', 'market', 'competitor', 'budget', 'tone', 'terms', 'email', 'comms', 'checklist', 'chart']
  },
  research: {
    label: '시장 조사', noun: '조사 보고서',
    keys: ['조사', '리서치', '시장', '경쟁사', '트렌드', '벤치마크', '분석', '동향', '공시'],
    kpis: [
      { name: '출처 확보율', def: '출처 있는 주장 ÷ 전체 주장', target: '90% 이상', cycle: '건별' },
      { name: '가설 검증 건수', def: '검증 완료 가설 수', target: '가정 5건', cycle: '월간' },
      { name: '표본 신뢰도', def: '표본 수·구성 적합성', target: '30건 이상', cycle: '건별' },
      { name: '리포트 재사용률', def: '재사용 요청 ÷ 발행', target: '가정 40%', cycle: '분기' }
    ],
    riskTop: '1차 데이터 접근 제한',
    caps: ['market', 'competitor', 'filing', 'trend', 'benchmark', 'source', 'summarize', 'chart', 'pii', 'structure']
  },
  operations: {
    label: '운영 개선', noun: '운영 개선안',
    keys: ['운영', '프로세스', '개선', '매뉴얼', 'sla', '응대', '물류', '재고', '품질', '교육'],
    kpis: [
      { name: '처리 시간', def: '요청 → 완료 소요', target: '20% 단축', cycle: '주간' },
      { name: '재작업률', def: '수정 건 ÷ 처리 건', target: '5% 이하', cycle: '주간' },
      { name: 'SLA 준수율', def: '기한 내 처리 ÷ 전체', target: '95%', cycle: '주간' },
      { name: '비용 절감액', def: '개선 전 − 개선 후', target: '가정 월 200만원', cycle: '월간' }
    ],
    riskTop: '현업 프로세스 변경 저항',
    caps: ['decompose', 'roadmap', 'checklist', 'schedule', 'workflow', 'exec-report', 'kpi', 'logic', 'pii', 'followup']
  },
  general: {
    label: '업무 실행', noun: '실행 계획서',
    keys: [],
    kpis: [
      { name: '과제 완수율', def: '완료 과제 ÷ 계획 과제', target: '100%', cycle: '주간' },
      { name: '일정 준수율', def: '기한 내 완료 ÷ 전체', target: '90%', cycle: '주간' },
      { name: '재작업률', def: '수정 건 ÷ 산출 건', target: '5% 이하', cycle: '월간' },
      { name: '검토 통과율', def: '1회 통과 ÷ 전체', target: '가정 80%', cycle: '월간' }
    ],
    riskTop: '요구사항 불명확',
    caps: ['decompose', 'roadmap', 'exec-report', 'budget', 'kpi', 'source', 'logic', 'pii', 'checklist']
  }
};

const GENERIC = new Set([
  '기획안', '보고서', '제안서', '자료', '문서', '발표자료', '체크리스트', '초안', '작성', '정리', '분석',
  '포함', '필요', '예산', '일정', '계획', '계획서', '실행', '업무', '회사', '우리', '이번', '신규', '관련',
  '전체', '내용', '기준', '결과', '만들어', '해줘', '해주세요', '줄', '것', '수', '등', '및', '더', '좀',
  '대한', '위한', '통해', '에서', '으로', '에게', '까지', '부터', '보다', '처럼', '같이', '경우', '때문',
  '합니다', '입니다', '해도', '하고', '하는', '한다', '주세요', '그리고', '또한', '그러나', '있는', '있게',
  '분기', '월간', '주간', '임원', '용으로', '정도', '내로', '안에', '동시에', '반드시', '꼭', '모두', '각각'
]);

function tokens(text) {
  return String(text || '')
    .replace(/[^가-힣A-Za-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2 && !GENERIC.has(w) && !/^\d/.test(w) && !/(년|월|일|분기|개월|만원|억원|원)$/.test(w));
}

/* ---------------------------------------------------- 숫자·기간 해석 */
function parseNumbers(text) {
  const out = { amount: null, months: null, people: null, percent: null };
  const amt = text.match(/([\d,]+(?:\.\d+)?)\s*(억|천만|백만|만)?\s*원/);
  if (amt) {
    const base = parseFloat(amt[1].replace(/,/g, ''));
    const mul = amt[2] === '억' ? 1e8 : amt[2] === '천만' ? 1e7 : amt[2] === '백만' ? 1e6 : amt[2] === '만' ? 1e4 : 1;
    if (isFinite(base)) out.amount = base * mul;
  }
  const mon = text.match(/(\d+)\s*(?:개월|달|month)/i);
  if (mon) out.months = Math.max(1, Math.min(36, parseInt(mon[1], 10)));
  const wk = text.match(/(\d+)\s*주/);
  if (!out.months && wk) out.months = Math.max(1, Math.round(parseInt(wk[1], 10) / 4));
  const ppl = text.match(/(\d+)\s*명/);
  if (ppl) out.people = parseInt(ppl[1], 10);
  const pc = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pc) out.percent = parseFloat(pc[1]);
  return out;
}

/* ---------------------------------------------------------- 예산 모델 */
const BUDGET_MIX = {
  plan: [['인건비', '내부 인력 × 월 인건비', 4000000, 0.44], ['외주·개발', '기능 단위 견적', 1000000, 0.2],
         ['장비·도구', '구독·장비', 100000, 0.1], ['검증·마케팅', '채널 실험·리서치', 500000, 0.18]],
  report: [['분석 인력', '인력 × 월 인건비', 4000000, 0.55], ['데이터 도구', '구독료', 100000, 0.2],
           ['외부 리서치', '리포트 구매', 500000, 0.17]],
  finance: [['인건비', '인력 × 월 인건비', 4000000, 0.5], ['외주·용역', '용역 단가', 1000000, 0.24],
            ['도구·시스템', '구독·라이선스', 200000, 0.16]],
  automation: [['개발 인력', '인력 × 월 인건비', 4000000, 0.5], ['외주 개발', '기능 견적', 1500000, 0.24],
               ['서버·도구', '클라우드·구독', 100000, 0.14]],
  proposal: [['제안 인력', '인력 × 월 인건비', 4000000, 0.5], ['시장 조사', '리포트·설문', 500000, 0.2],
             ['디자인·자료', '외주 디자인', 300000, 0.16]],
  research: [['조사 인력', '인력 × 월 인건비', 4000000, 0.55], ['데이터 구매', '리포트·DB', 500000, 0.22],
             ['설문·인터뷰', '표본 비용', 100000, 0.13]],
  operations: [['운영 인력', '인력 × 월 인건비', 4000000, 0.5], ['프로세스 도구', '구독', 100000, 0.18],
               ['교육·전파', '교육 비용', 300000, 0.18]],
  general: [['인건비', '인력 × 월 인건비', 4000000, 0.5], ['외주', '용역', 1000000, 0.22],
            ['도구·기타', '구독', 100000, 0.16]]
};

export function buildBudget(total, domain) {
  const mix = BUDGET_MIX[domain] || BUDGET_MIX.general;
  const rows = [];
  let used = 0;
  mix.forEach(([item, formula, unit, ratio], i) => {
    const target = Math.round((total * ratio) / 10000) * 10000;
    let qty = Math.max(1, Math.round(target / unit));
    let amount = qty * unit;
    if (i === mix.length - 1) {
      amount = Math.max(0, total - used);
      qty = 1;
      if (amount > 0 && amount >= unit) { qty = Math.max(1, Math.round(amount / unit)); amount = qty * unit; }
    }
    used += amount;
    rows.push({ item, formula, qty, unit, amount, basis: i === 0 ? '가정 단가' : '가정' });
  });
  const reserve = Math.max(0, total - used);
  if (reserve > 0) rows.push({ item: '예비비', formula: '총액 − 배분 합계', qty: 1, unit: reserve, amount: reserve, basis: '산출' });
  const sum = rows.reduce((a, r) => a + r.amount, 0);
  rows.forEach(r => { r.share = sum ? (r.amount / sum) * 100 : 0; });
  return { rows, sum };
}

/* -------------------------------------------------------- 브리프 분석 */
export function analyze(prompt, attachments, opts = {}) {
  const brief = briefText(prompt, attachments);
  const low = brief.toLowerCase();
  const now = new Date();

  /* 도메인 점수 */
  let domain = 'general', best = 0;
  Object.entries(DOMAINS).forEach(([key, d]) => {
    let s = 0;
    d.keys.forEach(k => { if (low.includes(k.toLowerCase())) s += k.length >= 3 ? 3 : 1; });
    if (s > best) { best = s; domain = key; }
  });
  if (best < 2) domain = 'general';
  const D = DOMAINS[domain];

  /* 주제 — 도메인 핵심어 우선, 없으면 빈도·길이 순 */
  const toks = tokens(brief);
  const freq = new Map();
  toks.forEach(t => freq.set(t, (freq.get(t) || 0) + 1));
  const firstIdx = new Map();
  toks.forEach((t, i) => { if (!firstIdx.has(t)) firstIdx.set(t, i); });
  const all = [...freq.keys()];
  const keyed = all.filter(w => D.keys.includes(w));
  const pool = keyed.length ? keyed : all;
  const ranked = pool.slice().sort((a, b) =>
    (freq.get(b) - freq.get(a)) || (firstIdx.get(a) - firstIdx.get(b)));
  const topic = (ranked[0] || D.label).replace(/\s/g, '');
  const titleNoun = D.noun;
  const title = titleNoun.includes(topic) ? titleNoun : `${topic} ${titleNoun}`;

  const nums = parseNumbers(brief);
  const budgetGiven = nums.amount !== null;
  const budgetTotal = budgetGiven ? Math.round(nums.amount) : 30000000;
  const months = nums.months || 3;
  const team = Math.max(8, Math.min(64, opts.teamSize || 24));

  /* 산출물 요구 */
  const wants = {
    pptx: /발표|슬라이드|ppt|피피티|프레젠테이션|deck|제안서/.test(low) || ['plan', 'proposal', 'report'].includes(domain),
    xlsx: true,
    checklist: /체크리스트|실행|액션|할 일|투두|일정|단계/.test(low) || true,
    email: /메일|이메일|발송|공유|전달|보내|메신저|슬랙|보고해/.test(low),
    code: /코드|스크립트|자동화|api|연동|매크로|봇|파이프라인/.test(low) || domain === 'automation',
    md: true
  };

  const audience = /거래처|고객사|외부|파트너|투자자|공유용/.test(low) ? '외부'
    : /임원|이사회|대표|경영진|보고용/.test(low) ? '임원' : '내부';

  /* 첨부 사실 */
  const facts = { tables: [], docs: [] };
  attachments.forEach(a => {
    if (a.table) facts.tables.push({ name: a.name, headers: a.table.headers, rows: a.table.rows, stats: a.stats });
    if (a.text && a.kind === 'doc') facts.docs.push({ name: a.name, text: a.text });
  });

  const budget = buildBudget(budgetTotal, domain);
  const kpiNames = D.kpis.map(k => k.name);

  const ctx = {
    prompt, brief, attachments, now,
    domain, domainLabel: D.label, docNoun: D.noun,
    topic, title: title, titleNoun,
    keywords: ranked.slice(0, 8),
    numbers: nums, budgetGiven, budgetTotal, months, team,
    audience, wants, facts,
    org: opts.org || '미래전략실',
    author: opts.author || '담당자',
    ownerRole: opts.author || '담당자',
    riskTop: D.riskTop,
    kpiNames,
    kpiRows: D.kpis.map(k => ({ ...k, baseline: attachmentBaseline(facts.tables, k.name) })),
    budgetRows: budget.rows,
    budgetSum: budget.sum,
    codeName: `${topic.replace(/\s/g, '_')}_automation`,
    teamLimit: team
  };

  /* 로드맵·체크리스트 기본값 */
  ctx.checklistRows = buildChecklist(ctx);
  ctx.risks = [];
  ctx.topicTokens = tokens(brief).slice(0, 40);

  /* 섹션 계획 */
  const plan = [
    { id: 'summary', title: '요약 (Decision Brief)', owner: '문서·보고서본부' },
    { id: 'objectives', title: '목표와 검증 지표', owner: '전략·기획본부' },
    { id: 'evidence', title: '현황과 근거', owner: '리서치·정보본부' },
    { id: 'roadmap', title: '실행 로드맵', owner: '전략·기획본부' },
    { id: 'budget', title: '예산과 재무', owner: '데이터·재무본부' },
    { id: 'kpi', title: 'KPI와 측정 방법', owner: '데이터·재무본부' },
    { id: 'risks', title: '리스크와 대응', owner: '전략·기획본부' },
    { id: 'security', title: '보안·컴플라이언스', owner: '보안·컴플라이언스본부' },
    { id: 'verification', title: '검증 결과', owner: 'QA·팩트체크본부' }
  ];
  if (wants.code) plan.push({ id: 'automation', title: '자동화 설계와 코드', owner: '개발·자동화본부' });
  plan.push({ id: 'checklist', title: '실행 체크리스트', owner: '운영·전달본부' });
  if (wants.email) plan.push({ id: 'email', title: '공유 메시지 초안', owner: '운영·전달본부' });
  plan.push({ id: 'next', title: '다음 단계', owner: '전략·기획본부' });
  ctx.sectionPlan = plan;

  ctx.topologyNote = '';
  return ctx;
}

/* KPI 이름과 이름이 겹치는 수치 열만 실제 값으로 연결한다. 겹치지 않으면 '미확인'. */
function attachmentBaseline(tables, kpiName) {
  const name = String(kpiName || '');
  for (const t of (tables || [])) {
    const cols = (t.stats && t.stats.cols || []).filter(c => c.kind === 'number');
    for (const c of cols) {
      const col = String(c.name);
      if (!col || col.length < 2) continue;
      if (!(name.includes(col) || col.includes(name.replace(/[()\s]/g, '')))) continue;
      if (/성장|증감|변화/.test(name) && c.growth !== null && c.growth !== undefined) {
        return `${c.growth.toFixed(1)}% (첨부 ${t.name} 첫 행 대비)`;
      }
      return `${c.name} 합계 ${Math.round(c.sum).toLocaleString('ko-KR')} (첨부 ${t.name})`;
    }
  }
  return '미확인';
}

function buildChecklist(ctx) {
  const t = ctx.topic;
  const ph = ctx.months >= 2 ? Math.round(30 / ctx.months * 1) : 14;
  const rows = [
    { task: `${t} 요구사항·범위 확정 회의`, owner: '전략·기획', due: `D+3`, phase: 'P1' },
    { task: '데이터·자료 목록과 확보 책임자 지정', owner: '리서치·정보', due: `D+5`, phase: 'P1' },
    { task: '예산 가정(단가·수량) 확정 및 승인 요청', owner: '데이터·재무', due: `D+7`, phase: 'P1' },
    { task: '실행 설계서 v1 작성', owner: '문서·보고서', due: `D+${ph}`, phase: 'P2' },
    { task: '워크플로우/도구 세팅', owner: '개발·자동화', due: `D+${ph + 3}`, phase: 'P2' },
    { task: '파일럿 1회차 실행', owner: '운영·전달', due: `D+${ph + 10}`, phase: 'P3' },
    { task: 'KPI 기준선 측정·기록', owner: '데이터·재무', due: `D+${ph + 12}`, phase: 'P3' },
    { task: '수치·출처 교차 검증', owner: 'QA·팩트체크', due: `D+${ph + 16}`, phase: 'P4' },
    { task: '개인정보·공유 범위 점검', owner: '보안·컴플라이언스', due: `D+${ph + 17}`, phase: 'P4' },
    { task: '확장/보류 판단안 상정', owner: '전략·기획', due: `D+${ph + 21}`, phase: 'P5' }
  ];
  return rows;
}

/* ------------------------------------------------------ 에이전트 선발 */
const CORE_CAPS = ['orchestrate', 'decompose', 'roadmap', 'budget', 'formula', 'exec-report', 'table', 'kpi', 'source', 'arithmetic', 'pii', 'checklist', 'email'];

export function selectTeam(ctx, weights) {
  const W = weights || {};
  const domainCaps = DOMAINS[ctx.domain].caps;
  const score = (a) => {
    let s = 0;
    if (CORE_CAPS.includes(a.cap)) s += 22;
    const idx = domainCaps.indexOf(a.cap);
    if (idx >= 0) s += 30 - idx * 1.5;
    s += (W[a.div] ?? 0.5) * 14;
    if (a.id === 'STR-01') s += 100;
    if (a.cap === 'pii' || a.cap === 'source') s += 8;
    return s;
  };

  const target = Math.max(8, Math.min(64, ctx.team));
  const picked = [];
  const seen = new Set();

  /* 1) 본부별 최소 1명 — 각 본부 최고 점수자 */
  DIVISIONS.forEach(d => {
    const best = AGENTS.filter(a => a.div === d.id).sort((x, y) => score(y) - score(x))[0];
    if (best && picked.length < target) { picked.push(best); seen.add(best.id); }
  });

  /* 2) 남은 자리는 전체 점수 순 */
  const rest = AGENTS.filter(a => !seen.has(a.id)).sort((x, y) => score(y) - score(x));
  for (const a of rest) {
    if (picked.length >= target) break;
    picked.push(a);
    seen.add(a.id);
  }

  return picked.sort((a, b) => AGENTS.indexOf(a) - AGENTS.indexOf(b));
}

/* ------------------------------------------------------------ 토폴로지 */
export function chooseTopology(ctx, opts) {
  if (opts.topology && opts.topology !== 'auto') {
    return { id: opts.topology, ...TOPO_LABEL[opts.topology] };
  }
  const broad = /전사|통합|여러 부서|협업|멀티|동시에|전체/.test(ctx.brief);
  let id = 'hierarchical';
  if (ctx.domain === 'research' || ctx.domain === 'operations') id = 'mesh';
  if (['plan', 'proposal', 'automation'].includes(ctx.domain)) id = ctx.team >= 24 ? 'hierarchical-mesh' : 'hierarchical';
  if (ctx.team >= 56 || broad) id = 'hierarchical-mesh';
  if (ctx.team >= 60 && broad) id = 'mesh';
  return { id, ...TOPO_LABEL[id] };
}

const TOPO_LABEL = {
  hierarchical: { label: 'Hierarchical · 계층 지휘', note: 'Queen → 본부장 → 직원 단방향 지휘. 책임선이 명확해 보고·재무 업무에 적합합니다.' },
  'hierarchical-mesh': { label: 'Hierarchical-Mesh · 하이브리드', note: '기본은 계층 지휘, 검증 단계에서 본부 간 횡단 연결을 열어 교차 검토를 수행합니다.' },
  mesh: { label: 'Mesh · 전면 협업', note: '본부 간 직접 연결. 조사·운영처럼 경계가 흐린 과제에서 정보 손실을 줄입니다.' }
};

/* ------------------------------------------------------------ 실행 계획 */
export function buildRunPlan(ctx, selected, topology) {
  const stages = STAGES.map((s, i) => {
    let agents = selected.filter(a => s.divs.includes(a.div));
    if (s.id === 'intake') agents = selected.filter(a => a.id === 'STR-01' || a.cap === 'decompose' || a.cap === 'orchestrate');
    if (s.id === 'retrieve') agents = selected.filter(a => a.cap === 'orchestrate' || a.cap === 'source' || a.cap === 'kpi');
    if (s.id === 'evolve') agents = selected.filter(a => a.cap === 'final-gate' || a.cap === 'orchestrate' || a.cap === 'logic');
    if (!agents.length) agents = selected.slice(0, Math.min(3, selected.length));
    return { ...s, index: i, agents };
  });
  /* 모든 선발 인원이 최소 한 단계에 참여하도록 */
  const used = new Set();
  stages.forEach(s => s.agents.forEach(a => used.add(a.id)));
  selected.filter(a => !used.has(a.id)).forEach(a => {
    const st = stages.find(s => s.divs.includes(a.div)) || stages[4];
    st.agents.push(a);
  });
  return {
    topology,
    stages,
    agents: selected,
    totalAgents: selected.length,
    divisions: DIVISIONS.filter(d => selected.some(a => a.div === d.id)).map(d => d.id)
  };
}

/* -------------------------------------------------------------- 실행 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function executeRun(ctx, runPlan, memoryHits, hooks = {}) {
  const emit = hooks.emit || (() => {});
  const onAgent = hooks.onAgent || (() => {});
  const onStage = hooks.onStage || (() => {});
  const stopped = () => (hooks.isStopped ? hooks.isStopped() : false);

  const artifacts = [];
  const perAgent = new Map();
  const startedAt = Date.now();

  runPlan.agents.forEach(a => perAgent.set(a.id, { status: 'idle', log: '', count: 0 }));

  emit({ type: 'plan', text: `Queen: 토폴로지 ${runPlan.topology.label} · ${runPlan.totalAgents}명 투입 · ${runPlan.stages.length}단계 DAG` });
  if (memoryHits.length) {
    emit({ type: 'memory', text: `Retrieve: 과거 기억 ${memoryHits.length}건 인출 — ${memoryHits.slice(0, 2).map(h => h.memory.text).join(' / ')}` });
  }

  for (const stage of runPlan.stages) {
    if (stopped()) { emit({ type: 'warn', text: '사용자 요청으로 중단되었습니다' }); break; }
    onStage({ stage, index: stage.index, total: runPlan.stages.length, phase: 'start' });
    emit({ type: 'stage', text: `▸ ${stage.name} — ${stage.desc}` });

    const tasks = stage.agents.map(async (agent, k) => {
      const delay = 110 + Math.round(Math.random() * 190) + k * 7;
      perAgent.set(agent.id, { status: 'running', log: '작업 수신', count: 0 });
      onAgent(agent, 'running', stage);
      await sleep(delay);
      if (stopped()) return null;
      const result = produce(agent, ctx);
      artifacts.push({ stage: stage.id, ...result });
      const rec = perAgent.get(agent.id);
      rec.status = 'done';
      rec.log = result.log || '완료';
      rec.count = (rec.count || 0) + 1;
      rec.stage = stage.name;
      onAgent(agent, 'done', stage);
      emit({ type: 'agent', agent, text: result.log || '완료', stage: stage.id });
      return result;
    });

    await Promise.all(tasks);
    onStage({ stage, index: stage.index, total: runPlan.stages.length, phase: 'done' });
    await sleep(60);
  }

  emit({ type: 'done', text: `스웜 실행 완료 · ${artifacts.length}개 기여 수집 · ${((Date.now() - startedAt) / 1000).toFixed(1)}초` });
  return { artifacts, perAgent, elapsed: Date.now() - startedAt };
}

/* ---------------------------------------------------- 공유 메모리 루프 */
function tokenSet(text) {
  return new Set(tokens(String(text || '')).map(t => t.toLowerCase()));
}

export function retrieve(memories, ctx, limit = 6) {
  const ctxTokens = new Set(ctx.topicTokens);
  const scored = memories.map(m => {
    let s = 0;
    if (m.scope === ctx.domain) s += 0.5;
    else if (m.scope === '*') s += 0.22;
    else s += 0.05;
    const mt = tokenSet(m.text + ' ' + (m.detail || ''));
    let overlap = 0;
    mt.forEach(t => { if (ctxTokens.has(t) || ctx.topic === t) overlap++; });
    s += Math.min(0.32, overlap * 0.08);
    s += Math.min(0.2, (m.weight || 0.5) * 0.2);
    return { memory: m, score: s };
  }).filter(x => x.score >= 0.42)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored;
}

/* 인출된 기억을 실제 실행에 반영한다 — assemble이 이 플래그를 읽는다 */
export function applyMemories(ctx, hits) {
  const flags = { sourceColumn: false, ownerDue: false, sumRow: true, caption: true, conclusionFirst: true, maskPii: true, sections: [] };
  const applied = [];
  hits.forEach(({ memory: m }) => {
    const t = m.text || '';
    if (/출처|라벨|미확인/.test(t)) flags.sourceColumn = true;
    if (/담당|기한|완료기준/.test(t)) flags.ownerDue = true;
    if (/캡션|표 제목|출처 행/.test(t)) flags.caption = true;
    if (/결론|첫 화면|요약 우선/.test(t)) flags.conclusionFirst = true;
    if (/마스킹|개인정보/.test(t)) flags.maskPii = true;
    if (m.kind === 'pattern' && m.scope === ctx.domain) flags.sections.push(m.text);
    applied.push({ id: m.id, kind: m.kind, text: m.text });
  });
  ctx.memory = { hits, flags, applied };
  return ctx.memory;
}

export function distill(ctx, gates, artifacts, runId, existing) {
  const know = new Map(existing.map(m => [m.id, m]));
  const out = [];
  const now = new Date().toISOString();
  const scoped = ctx.domain;

  const add = (kind, key, text, detail, scope) => {
    const id = `${kind}:${scope}:${key}`;
    const prev = know.get(id);
    if (prev) {
      prev.uses = (prev.uses || 1) + 1;
      prev.weight = Math.min(0.97, (prev.weight || 0.5) + 0.06);
      prev.updated = now;
      out.push(prev);
      know.set(id, prev);
      return;
    }
    const mem = {
      id, kind, scope, key, text, detail: detail || '', weight: 0.55, uses: 1,
      created: now, updated: now, runId
    };
    know.set(id, mem);
    out.push(mem);
  };

  const gate = k => (gates.find(g => g.key === k) || { score: 100, findings: [] });

  const F = (ctx.memory && ctx.memory.flags) || {};
  if (!F.sourceColumn || gate('source').score < 100) {
    add('lesson', 'source-label', '모든 수치에 입력·산출·가정·미확인 라벨과 출처 후보를 붙인다.',
      '출처 게이트가 낮았던 회차에서 학습. 예산 표에 근거 열을 유지.', scoped);
  }
  if (gate('arithmetic').score < 97) {
    add('lesson', 'sum-row', '예산 표에는 자동 합계 행과 비중 열을 넣고, 총액과 차액을 함께 표기한다.',
      '산술 게이트 재계산에서 합계 불일치가 발견될 때 학습.', scoped);
  }
  if (gate('table').score < 95) {
    add('lesson', 'table-caption', '표마다 캡션과 출처 행을 달아 단위·기준 시점을 남긴다.',
      '표 정합성 게이트 대응.', scoped);
  }
  if (!F.ownerDue || gate('actionability').score < 100) {
    add('lesson', 'owner-due', '체크리스트와 WBS는 담당·기한·완료기준 3열을 필수로 둔다.',
      '실행 가능성 게이트에서 완료 기준 누락이 지적된 회차의 학습.', scoped);
  }
  if (gate('security').score < 96) {
    add('lesson', 'pii-mask', '외부 공유본은 연락처·계정을 마스킹하고 문서 등급을 표기한다.',
      '보안 게이트 대응.', scoped);
  }
  if (gate('readability').score >= 90) {
    add('pattern', 'bullet-structure', '요약 3줄 + 섹션당 불릿 중심 구성이 가독성 점수를 높였다.',
      '요약 → 표 → 불릿 순서 유지.', scoped);
  }
  if (ctx.audience === '임원') {
    add('preference', 'conclusion-first', '임원 보고는 결론·핵심 수치·요청 사항을 첫 화면에 배치한다.',
      '수신자 유형에서 추론.', '*');
  }
  if (ctx.audience === '외부') {
    add('preference', 'external-tone', '외부 공유 문서는 내부 약어를 풀어 쓰고 단정 표현을 완화한다.',
      '수신자 유형에서 추론.', '*');
  }
  add('pattern', `${scoped}-structure`,
    `${DOMAINS[scoped].label} 산출물은 요약→목표→근거→로드맵→예산→KPI→리스크→검증→체크리스트 순서가 안정적이다.`,
    `WBS ${(artifacts.find(a => a.wbs) || {}).wbs ? (artifacts.find(a => a.wbs).wbs.length) : 5}단계, KPI ${ctx.kpiRows.length}개 구성.`, scoped);

  return out;
}

export function updateRoute(prev, gates, runPlan, ctx) {
  const next = Object.assign({}, prev);
  DIVISIONS.forEach(d => { if (next[d.id] === undefined) next[d.id] = 0.5; });
  const gateAvg = gates.reduce((a, g) => a + g.score, 0) / (gates.length || 1);
  const active = new Set(runPlan.agents.map(a => a.div));
  DIVISIONS.forEach(d => {
    const base = next[d.id] ?? 0.5;
    let delta = 0;
    if (active.has(d.id)) delta += (gateAvg >= 88 ? 0.045 : gateAvg >= 78 ? 0.02 : -0.01);
    if (!active.has(d.id)) delta -= 0.01;
    if (['STR', 'DAT'].includes(d.id) && ['finance', 'report'].includes(ctx.domain)) delta += 0.015;
    if (d.id === 'RSH' && ctx.domain === 'research') delta += 0.03;
    if (d.id === 'DEV' && ctx.domain === 'automation') delta += 0.035;
    next[d.id] = Math.max(0.2, Math.min(0.95, +(base + delta).toFixed(3)));
  });
  return next;
}

export function memorySummary(list) {
  const byKind = { pattern: 0, lesson: 0, preference: 0, route: 0 };
  list.forEach(m => { byKind[m.kind] = (byKind[m.kind] || 0) + 1; });
  return byKind;
}
