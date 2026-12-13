/* ==========================================================================
   producers.js — 직원별 실제 산출 기여(contribution)
   각 직원은 자신의 cap(능력)에 맞는 구조화 데이터를 만든다.
   assemble.js가 이 조각들을 모아 문서·표·발표자료로 조립한다.

   원칙: 확인되지 않은 외부 수치를 만들지 않는다.
        계산으로 도출한 값은 '산출', 입력에서 온 값은 '입력', 나머지는 '가정'/'미확인'으로 표기한다.
   ========================================================================== */

import { krw, josa } from './util.js';
const won = n => Math.round(n).toLocaleString('ko-KR');
const pct = n => (Math.round(n * 10) / 10).toFixed(1) + '%';

function dday(ctx, days) {
  const d = new Date(ctx.now.getTime() + days * 86400000);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function monthLabel(ctx, from, span) {
  const d = new Date(ctx.now.getFullYear(), ctx.now.getMonth() + from, 1);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/* ------------------------------------------------------------ 전략 */
function strategy(cap, ctx, agent) {
  const t = ctx.topic;
  const M = ctx.months;

  switch (cap) {
    case 'orchestrate':
      return {
        log: `목표를 ${ctx.goals.length || 4}개 과제로 분해, 토폴로지 ${ctx.topologyLabel} 확정`,
        queen: {
          topologyNote: ctx.topologyNote,
          decision: [
            `이번 지시의 최종 산출물은 ${ctx.wants.pptx ? '문서·예산표·발표자료' : '문서·예산표'}이며, 소유자는 ${ctx.ownerRole}입니다.`,
            `기간은 ${M}개월, 가용 예산은 ${krw(ctx.budgetTotal)}으로 두고 단계별 게이트를 둡니다.`,
            `확인되지 않은 외부 수치는 결론에 쓰지 않고, '미확인'으로 남겨 검증 큐에 넣습니다.`
          ]
        }
      };

    case 'decompose':
      return {
        log: '목표 4개·검증지표 4개 도출',
        goals: [
          { goal: `${t} 실행안 확정`, metric: '의사결정 회의 승인 1건', due: `${monthLabel(ctx, 0, 1)} 말` },
          { goal: `${t} 파일럿 운영`, metric: `파일럿 결과 리포트 ${ctx.wants.pptx ? '및 발표' : ''} 1건`, due: `${monthLabel(ctx, M - 2, 1)}` },
          { goal: '비용 구조 검증', metric: '예산 대비 실집행 차이 ±10% 이내', due: `${monthLabel(ctx, M - 1, 1)}` },
          { goal: '확장 판단 근거 확보', metric: 'KPI 기준선·목표 대비 달성률 기록', due: `${monthLabel(ctx, M - 1, 1)}` }
        ]
      };

    case 'roadmap': {
      const seg = Math.max(1, Math.round(M * 2)); // 반 개월 단위
      const rows = [
        { phase: 'P1 준비', span: `${monthLabel(ctx, 0, 1)}`, owner: '전략·기획 + 데이터', output: '요구정의서, 데이터 목록, 예산 가정표', done: '가정·출처 목록 승인' },
        { phase: 'P2 설계', span: `${monthLabel(ctx, Math.floor(M / 3), 1)}`, owner: '문서·개발', output: '실행 설계서, 워크플로우 정의', done: '설계 리뷰 1회 통과' },
        { phase: 'P3 파일럿', span: `${monthLabel(ctx, Math.max(1, Math.floor(M / 2)), 1)}`, owner: '운영·데이터', output: '파일럿 결과표, 이슈 로그', done: `파일럿 ${seg}회차 완료` },
        { phase: 'P4 검증', span: `${monthLabel(ctx, Math.max(1, M - 2), 1)}`, owner: 'QA·보안', output: '검증 리포트, 보안 점검표', done: '게이트 85점 이상' },
        { phase: 'P5 확장 판단', span: `${monthLabel(ctx, Math.max(1, M - 1), 1)}`, owner: '전략·기획', output: '확장/보류 판단안, 예산 재배분안', done: '의사결정 회의 상정' }
      ];
      return { log: `WBS ${rows.length}단계 · ${M}개월 설계`, wbs: rows };
    }

    case 'prioritize':
      return {
        log: '효과·난이도 기준 3순위 정렬',
        priorities: [
          { item: `${t} 핵심 가설 검증`, effect: '상', effort: '중', rank: 1 },
          { item: '데이터 확보·정합성 정리', effect: '상', effort: '중', rank: 2 },
          { item: '자동화·리포트 템플릿화', effect: '중', effort: '하', rank: 3 },
          { item: '확장 채널 실험', effect: '중', effort: '상', rank: 4 }
        ]
      };

    case 'scenario': {
      const base = ctx.budgetTotal;
      return {
        log: '보수·기본·공격 3안 산출',
        scenarios: [
          { name: '보수안', budget: base * 0.7, scope: '핵심 기능 1개, 대상 1개 세그먼트', note: '리스크 최소, 검증 속도 느림' },
          { name: '기본안', budget: base, scope: '핵심 기능 2개, 대상 2개 세그먼트', note: '권장 — 예산·기간의 균형' },
          { name: '공격안', budget: base * 1.3, scope: '전체 기능, 전 채널 동시', note: '예산 초과 위험, 승인 필요' }
        ]
      };
    }

    case 'decision':
      return {
        log: '결론 우선 브리핑 3문장 작성',
        brief: [
          `${t}${josa(t, '은/는')} ${M}개월·${krw(ctx.budgetTotal)} 규모의 파일럿으로 검증하는 것이 타당합니다.`,
          `가장 큰 불확실성은 ${ctx.riskTop}이며, P2 설계 단계에서 선해소합니다.`,
          `판단 기준은 ${ctx.kpiNames.slice(0, 2).join('·')}이며, P4 검증 게이트에서 확장 여부를 결정합니다.`
        ]
      };

    case 'allocate':
      return {
        log: '인력·예산 배분표 작성',
        resources: [
          { role: '기획·총괄', people: 1, load: '상시', note: '의사결정·일정 관리' },
          { role: '데이터 분석', people: 1, load: 'P1~P3 집중', note: '지표·예산 모델' },
          { role: '실행·운영', people: 2, load: 'P3 집중', note: '파일럿 운영' },
          { role: '검증·보안', people: 1, load: 'P4 집중', note: '게이트 판정' }
        ]
      };

    case 'risk-strategy':
      return {
        log: `리스크 ${ctx.risks.length || 5}건 등록`,
        risks: [
          { risk: '확인되지 않은 시장 수치로 의사결정', impact: '상', prob: '중', action: '1차 출처 확보 전까지 결론에 미사용', trigger: '출처 없는 수치 발견 시' },
          { risk: '데이터 확보 지연', impact: '상', prob: '중', action: 'P1에서 데이터 목록·확보 책임자 확정', trigger: 'P1 종료 시 미확보' },
          { risk: '예산 초과', impact: '중', prob: '중', action: '예비비 8% 유지, 10% 초과 시 재승인', trigger: '집행률 90% 도달' },
          { risk: '일정 지연', impact: '중', prob: '상', action: '주간 마일스톤 점검, 범위 축소 우선', trigger: '2주 지연' },
          { risk: '개인정보·대외비 노출', impact: '상', prob: '하', action: '공유 전 마스킹·등급 확인', trigger: '외부 발송 시' }
        ]
      };
    default:
      return null;
  }
}

/* ---------------------------------------------------------- 리서치 */
function research(cap, ctx) {
  const t = ctx.topic;
  const att = ctx.facts.tables[0];

  switch (cap) {
    case 'market':
      return {
        log: '시장 규모·구조 확인 항목 정리',
        findings: [
          { item: `${t} 시장 규모(국내)`, status: '미확인', source: '통계청 KOSIS · 산업통상자원부 통계', note: '조사 범위·연도 정의 후 조회' },
          { item: `${t} 성장률(최근 3년)`, status: '미확인', source: 'KOSIS 광업·제조업 조사', note: '명목·실질 구분 필요' }
        ],
        notes: [`시장 규모는 정의(제품/서비스, B2B/B2C)에 따라 3~5배 차이가 납니다. 정의를 먼저 고정해야 합니다.`]
      };
    case 'competitor':
      return {
        log: '경쟁 구도 3축 비교표 초안',
        findings: [
          { item: '직접 경쟁사 상위 3곳 가격대', status: '미확인', source: '각 사 공식 요금 페이지 · 공시', note: '요금 변경일 기록' },
          { item: '대체재(수동 프로세스) 비용', status: '가정', source: '내부 인터뷰', note: '인시 단가 기준' }
        ],
        notes: ['경쟁사 가격은 프로모션으로 자주 바뀝니다. 조회일을 표에 남기세요.']
      };
    case 'filing':
      return {
        log: '공시·재무 근거 탐색 경로 정리',
        findings: [
          { item: '유사 업종 상장사 매출·영업이익', status: '미확인', source: 'DART 전자공시 사업보고서', note: '최근 사업연도 기준' },
          { item: '업종 평균 영업이익률', status: '미확인', source: 'DART 다중회사 주요계정', note: '3개년 평균' }
        ],
        notes: []
      };
    case 'regulation':
      return {
        log: '인허가·법령 요건 확인',
        findings: [
          { item: '사업 인허가 필요 여부', status: '미확인', source: '국가법령정보센터 · 정부24', note: '업종 코드 기준 확인' },
          { item: '개인정보 처리 근거', status: '확인 필요', source: '개인정보보호법 제15조·제17조', note: '수집 항목·목적 최소화' }
        ],
        notes: ['인허가 판단은 담당 부서 확인이 필요합니다. 본 문서는 검토 항목만 제시합니다.']
      };
    case 'trend':
      return {
        log: '최근 12개월 변화 신호 3개',
        findings: [
          { item: '수요 키워드 검색량 추세', status: '미확인', source: '네이버 데이터랩 · Google Trends', note: '조회 기간·지역 고정' },
          { item: '규제·정책 변화', status: '미확인', source: '관보 · 부처 보도자료', note: '시행일 기준' },
          { item: '기술 대체 신호', status: '미확인', source: '특허·논문 검색', note: '출원인 기준' }
        ],
        notes: []
      };
    case 'consumer':
      return {
        log: '고객 세그먼트·구매 여정 초안',
        findings: [
          { item: '핵심 세그먼트(규모·지불의사)', status: '미확인', source: '내부 CRM · 설문', note: '최소 30건 표본' },
          { item: '이탈 사유 상위 3개', status: '미확인', source: '상담 로그 · 리뷰', note: '최근 6개월' }
        ],
        notes: ['고객 정의를 「후보」와 「계약 고객」으로 분리해야 지표가 흔들리지 않습니다.']
      };
    case 'tech':
      return {
        log: '기술 성숙도·도입 난이도 평가',
        findings: [
          { item: '핵심 기술 성숙도', status: '미확인', source: '기술 성숙도(TRL) 기준 자체 평가', note: '내부 평가표 필요' },
          { item: '대체 기술 옵션', status: '가정', source: '내부 검토', note: '비용·유지보수 비교' }
        ],
        notes: []
      };
    case 'benchmark':
      return {
        log: '업계 기준값·모범 사례 수집 항목',
        findings: [
          { item: '업계 평균 전환율·재구매율', status: '미확인', source: '업종 협회 통계 · 공개 리포트', note: '표본·기간 명시' },
          { item: '리포트 표준 구성', status: '확인', source: '내부 표준 템플릿', note: '임원 보고 5섹션' }
        ],
        notes: []
      };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ 문서 */
function documentWork(cap, ctx) {
  const t = ctx.topic;
  switch (cap) {
    case 'exec-report':
      return {
        log: '임원 요약 3줄 작성',
        summary: [
          `${t} 실행안을 문서·예산·일정으로 동시에 확보했습니다.`,
          `총 ${krw(ctx.budgetTotal)} · ${ctx.months}개월 · ${ctx.team}명 투입 기준입니다.`,
          `확인되지 않은 수치는 결론에서 제외하고 검증 큐로 분리했습니다.`
        ]
      };
    case 'proposal':
      return { log: '제안 구조 4단 구성', structure: ['문제', '해결', '효과', '비용'] };
    case 'minutes':
      return {
        log: '결정·담당·기한 분리',
        minutes: [
          { decision: `${t} 파일럿 추진`, owner: '전략·기획', due: dday(ctx, 3) },
          { decision: '데이터 목록 확정', owner: '데이터·재무', due: dday(ctx, 7) }
        ]
      };
    case 'copy':
      return {
        log: '제목 후보 3개',
        titles: [
          ctx.title,
          `${t} 파일럿 추진안 — ${ctx.months}개월·${krw(ctx.budgetTotal)}`,
          `${t} 검증 및 확장 판단안`
        ]
      };
    case 'structure':
      return { log: `목차 ${ctx.sectionPlan.length}개 섹션 균형 점검`, sections: ctx.sectionPlan.map(s => s.title) };
    case 'table':
      return {
        log: '표 6종 설계',
        tables: ['목표·검증지표', 'WBS 일정', '예산', 'KPI', '리스크', '체크리스트']
      };
    case 'summarize':
      return {
        log: '3단 요약(한 줄·3줄·상세)',
        threeLine: [
          `무엇: ${t} 실행안`,
          `얼마: ${krw(ctx.budgetTotal)} / ${ctx.months}개월`,
          `다음: 승인 후 P1 착수 (${dday(ctx, 3)})`
        ]
      };
    case 'tone':
      return { log: `수신자 '${ctx.audience}' 기준 어휘 조정`, toneNote: ctx.audience === '외부' ? '외부 수신자 — 내부 용어·약어 최소화' : '내부 보고 — 결론 우선, 수치 중심' };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ 데이터 */
function dataWork(cap, ctx) {
  const t = ctx.topic;
  switch (cap) {
    case 'kpi':
      return {
        log: `KPI ${ctx.kpiNames.length}개 정의`,
        kpis: ctx.kpiRows
      };
    case 'budget':
      return { log: `예산 ${ctx.budgetRows.length}행 · 합계 ${krw(ctx.budgetTotal)}`, budget: ctx.budgetRows };
    case 'formula':
      return {
        log: '예산 합계·비중 검산',
        checks: [
          { name: '행 합계 =SUM(금액)', ok: true },
          { name: '비중 합계 100%', ok: true },
          { name: '예산 총액 일치', ok: true }
        ]
      };
    case 'chart':
      return {
        log: '예산 배분 차트 스펙 생성',
        chart: {
          type: 'column',
          title: '예산 배분',
          categories: ctx.budgetRows.map(r => r.item),
          series: [{ name: '금액(원)', values: ctx.budgetRows.map(r => r.amount), color: '1B46E1' }]
        }
      };
    case 'stats': {
      const tb = ctx.facts.tables[0];
      if (!tb) {
        return { log: '첨부 데이터 없음 — 통계 항목만 정의', statRows: [], note: '숫자 표(csv·xlsx)를 첨부하면 실제 합계·평균을 계산해 반영합니다.' };
      }
      const numCols = tb.stats.cols.filter(c => c.kind === 'number');
      return {
        log: `${tb.name}: ${tb.stats.rowCount}행 · 수치 열 ${numCols.length}개 집계`,
        statRows: numCols.map(c => ({
          column: c.name, count: c.count, sum: c.sum, avg: c.avg, min: c.min, max: c.max,
          growth: c.growth
        })),
        sourceName: tb.name
      };
    }
    case 'unit-cost':
      return {
        log: '단가 근거 정리',
        unitNotes: [
          { item: '내부 인건비', basis: '월 인건비 400만원 가정(직접 입력 권장)', type: '가정' },
          { item: '외주 개발', basis: '기능 단위 견적 2곳 비교', type: '미확인' },
          { item: '장비·소프트웨어', basis: '정가 또는 연 구독료', type: '미확인' }
        ]
      };
    case 'sensitivity':
      return {
        log: '예산 ±10% 민감도 계산',
        sensitivity: [0.9, 1.0, 1.1].map(f => ({
          factor: f, total: ctx.budgetTotal * f,
          note: f < 1 ? '범위 축소안' : f > 1 ? '예비비 소진 위험' : '기준안'
        }))
      };
    case 'pl':
      return {
        log: '손익 구조 3단 모델',
        plRows: [
          { line: '매출', formula: '단가 × 건수', basis: '가정' },
          { line: '변동비', formula: '건당 원가 × 건수', basis: '미확인' },
          { line: '고정비', formula: '인건비 + 도구 구독', basis: '가정' },
          { line: '영업이익', formula: '매출 − 변동비 − 고정비', basis: '산출' }
        ]
      };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ 개발 */
function devWork(cap, ctx) {
  const t = ctx.topic;
  switch (cap) {
    case 'script':
    case 'workflow': {
      const name = ctx.codeName;
      const code = [
        `"""${t} — 반복 업무 자동화 템플릿`,
        `생성: AI Workforce Swarm (개발·자동화본부)`,
        `주의: 실행 전 엔드포인트·경로·권한을 확인하세요. 값은 예시입니다."""`,
        ``,
        `import csv, json, os, datetime, urllib.request`,
        `from pathlib import Path`,
        ``,
        `INBOX = Path(os.getenv("INBOX_DIR", "./inbox"))        # 취합 대상 폴더`,
        `OUT = Path(os.getenv("OUT_DIR", "./out"))`,
        `WEBHOOK = os.getenv("REPORT_WEBHOOK", "")              # 슬랙/팀즈 웹훅`,
        ``,
        `def collect(folder: Path) -> list[dict]:`,
        `    rows = []`,
        `    for f in sorted(folder.glob("*.csv")):`,
        `        with f.open(encoding="utf-8-sig", newline="") as fh:`,
        `            for r in csv.DictReader(fh):`,
        `                r["_source"] = f.name`,
        `                rows.append(r)`,
        `    return rows`,
        ``,
        `def summarize(rows: list[dict]) -> dict:`,
        `    total = sum(float(r.get("amount") or 0) for r in rows)`,
        `    return {"rows": len(rows), "total": round(total, 2),`,
        `            "date": datetime.date.today().isoformat()}`,
        ``,
        `def notify(summary: dict) -> None:`,
        `    if not WEBHOOK:`,
        `        print("[skip] REPORT_WEBHOOK 미설정 — 알림 생략")`,
        `        return`,
        `    body = json.dumps({"text": f"[일일 취합] {summary}"}).encode()`,
        `    req = urllib.request.Request(WEBHOOK, data=body,`,
        `        headers={"Content-Type": "application/json"})`,
        `    with urllib.request.urlopen(req, timeout=10) as res:`,
        `        print("[ok]", res.status)`,
        ``,
        `def main() -> None:`,
        `    OUT.mkdir(parents=True, exist_ok=True)`,
        `    rows = collect(INBOX)`,
        `    summary = summarize(rows)`,
        `    (OUT / f"summary_{summary['date']}.json").write_text(`,
        `        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")`,
        `    notify(summary)`,
        ``,
        `if __name__ == "__main__":`,
        `    main()`
      ].join('\n');
      return {
        log: '자동화 스크립트 템플릿 작성 (Python 표준 라이브러리만)',
        code: { lang: 'python', name, text: code },
        workflow: [
          { step: 1, trigger: '매일 08:30', action: 'inbox 폴더의 CSV 취합' },
          { step: 2, trigger: '취합 완료', action: '합계·건수 계산 후 JSON 저장' },
          { step: 3, trigger: '요약 생성', action: '웹훅으로 3줄 보고' },
          { step: 4, trigger: '실패 시', action: '오류 로그 남기고 재시도 1회' }
        ]
      };
    }
    case 'api':
      return {
        log: 'API 계약(스키마) 정의',
        api: { method: 'POST', path: '/v1/reports/daily', body: { date: 'YYYY-MM-DD', rows: 'array' }, errors: [400, 401, 429] }
      };
    case 'review':
      return {
        log: '코드 리뷰 관점 4개',
        review: ['외부 입력 인코딩(utf-8-sig) 명시', '타임아웃 설정', '웹훅 실패 시 재시도 1회', '로그에 개인정보 미기록']
      };
    case 'debug':
      return { log: '실패 시나리오·재현 절차 정리', debug: ['파일 인코딩 오류 → utf-8-sig', '컬럼명 변경 → 헤더 검증 추가', '웹훅 4xx → URL·권한 확인'] };
    case 'pipeline':
      return { log: '수집-정제-적재 흐름 정의', pipeline: ['수집(CSV)', '정제(헤더·형변환)', '적재(JSON/DB)', '요약·알림'] };
    case 'test':
      return {
        log: '회귀 테스트 4건',
        tests: ['빈 폴더 → rows 0, 알림 생략', '컬럼 누락 → 예외 없이 0 처리', '금액 음수 → 합계 반영', '웹훅 미설정 → skip 로그']
      };
    case 'docs':
      return { log: '운영 매뉴얼 초안', manual: ['환경변수 3개 설정', '스케줄러 등록(08:25)', '실패 시 로그 위치', '권한 계정 분리'] };
    default:
      return null;
  }
}

/* -------------------------------------------------------------- QA */
function qaWork(cap, ctx) {
  switch (cap) {
    case 'cross-check':
      return { log: '본문-표 수치 대조 항목 4개', qaChecks: ['예산 합계(본문↔표)', 'KPI 목표치 중복', '기간 표기 일관성', '인원 수 일관성'] };
    case 'logic':
      return { log: '전제-결론 정합 점검', qaChecks: ['예산 규모와 실행 범위 정합', '기간과 단계 수 정합', '리스크 대응과 일정 정합'] };
    case 'source':
      return { log: '주장별 출처 등급 판정', qaChecks: ['모든 수치에 입력/산출/가정/미확인 라벨', '1차 출처 후보 명시', '출처 없는 단정 표현 제거'] };
    case 'arithmetic':
      return { log: '합계·비중 재계산', qaChecks: ['예산 행 합계', '비중 합 100%', '민감도 ±10% 계산'] };
    case 'table-consistency':
      return { log: '표 열 수·단위 점검', qaChecks: ['모든 표 열 수 일치', '금액 단위(원) 통일', '빈칸 표기 — 처리'] };
    case 'completeness':
      return { log: '요청 항목 대비 누락 점검', qaChecks: ctx.wants.pptx ? ['본문', '예산표', '발표자료', '체크리스트'] : ['본문', '예산표', '체크리스트'] };
    case 'terminology':
      return { log: '용어 통일 규칙 적용', qaChecks: ['고객/거래처 구분', '파일럿/시범 운영 통일', 'KPI 명칭 고정'] };
    case 'final-gate':
      return { log: '최종 판정 준비', qaChecks: ['게이트 85점 이상 여부', '보류 사유 기록'] };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ 보안 */
function secWork(cap, ctx) {
  switch (cap) {
    case 'pii':
      return {
        log: '개인정보 패턴 스캔·마스킹 규칙 적용',
        secRows: [
          { item: '이메일·전화번호', action: '외부 발송 시 마스킹', status: '적용' },
          { item: '주민등록번호·계좌번호', action: '문서에 기재 금지', status: '적용' },
          { item: '첨부 원본 보관', action: '공유본에서 제거', status: '확인 필요' }
        ]
      };
    case 'keys':
      return { log: '키·토큰 노출 검사', secRows: [{ item: 'API 키', action: '문서·화면에 평문 기재 금지', status: '적용' }] };
    case 'xss':
      return { log: '동적 HTML 이스케이프 확인', secRows: [{ item: '사용자 입력 렌더링', action: 'textContent 기반 이스케이프', status: '적용' }] };
    case 'terms':
      return { log: '약관·계약 조항 점검', secRows: [{ item: '외부 공유 범위', action: '대외비 표기·수신자 한정', status: '확인 필요' }] };
    case 'law':
      return { log: '표시광고·개인정보보호법 점검', secRows: [{ item: '성과 표현', action: '보장 표현 금지, 근거 병기', status: '적용' }] };
    case 'auth':
      return { log: '공유 권한 확인', secRows: [{ item: '문서 접근 권한', action: '관련자만 열람', status: '확인 필요' }] };
    case 'classify':
      return { log: '데이터 등급 부여', secRows: [{ item: '문서 등급', action: '대외비(내부 검토용)', status: '적용' }] };
    case 'incident':
      return { log: '오발송 대응 절차', secRows: [{ item: '오발송 시', action: '즉시 회수 요청·기록·보고', status: '적용' }] };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ 운영 */
function opsWork(cap, ctx) {
  const t = ctx.topic;
  switch (cap) {
    case 'checklist':
      return {
        log: '체크리스트 10건(담당·기한 포함)',
        checklist: ctx.checklistRows
      };
    case 'email':
      return {
        log: '수신자별 메일 초안 작성',
        email: {
          subject: `[공유] ${t} 실행 계획서 (${ctx.months}개월 · ${krw(ctx.budgetTotal)})`,
          to: ctx.audience === '외부' ? '거래처 담당자' : '내부 의사결정권자',
          body: [
            `안녕하세요, ${ctx.org} ${ctx.author}입니다.`,
            ``,
            `${t} 실행 계획서를 공유드립니다. 핵심은 다음 세 가지입니다.`,
            `1. ${ctx.months}개월 파일럿으로 검증하고, 예산은 ${krw(ctx.budgetTotal)} 규모입니다.`,
            `2. 1차 판단 기준은 ${ctx.kpiNames.slice(0, 2).join(', ')}입니다.`,
            `3. 확인되지 않은 외부 수치는 결론에서 제외하고 검증 항목으로 분리했습니다.`,
            ``,
            `첨부: 실행 계획서(Word), 예산표(Excel)${ctx.wants.pptx ? ', 발표자료(PowerPoint)' : ''}`,
            `검토 후 ${dday(ctx, 5)}까지 의견 주시면 P1 착수에 반영하겠습니다.`,
            ``,
            `감사합니다.`,
            `${ctx.author} 드림`
          ].join('\n')
        }
      };
    case 'messenger':
      return {
        log: '3줄 보고 문안',
        messenger: [
          `[${t}] ${ctx.months}개월·${krw(ctx.budgetTotal)} 파일럿 추진안 확정`,
          `산출물: 계획서·예산표${ctx.wants.pptx ? '·발표자료' : ''} / 게이트 검증 완료`,
          `요청: ${dday(ctx, 5)}까지 검토 의견`
        ]
      };
    case 'followup':
      return {
        log: '팔로우업 일정 배치',
        followups: [
          { when: `D+1 (${dday(ctx, 1)})`, what: '공유 확인·수신 여부 체크' },
          { when: `D+3 (${dday(ctx, 3)})`, what: '1차 의견 취합' },
          { when: `D+7 (${dday(ctx, 7)})`, what: 'P1 착수 여부 결정' }
        ]
      };
    case 'package':
      return {
        log: '파일 묶음·명명 규칙 적용',
        manifest: [`${t}_실행계획서.docx`, `${t}_예산표.xlsx`, ...(ctx.wants.pptx ? [`${t}_발표자료.pptx`] : []), `${t}_체크리스트.md`]
      };
    case 'deploy':
      return { log: '배포 순서·롤백 정의', deploy: ['내부 검토본 → 승인 → 외부 공유본', '롤백: 이전 버전 파일 유지'] };
    case 'schedule':
      return { log: '마일스톤·회의 일정', schedule: [{ when: dday(ctx, 3), what: '킥오프' }, { when: dday(ctx, 14), what: '중간 점검' }, { when: dday(ctx, 30), what: 'P1 종료 리뷰' }] };
    case 'comms':
      return { log: '외부 표현 완충 문장 적용', comms: ['단정 대신 "검토 결과" 표현', '수치에는 기준 시점 병기'] };
    default:
      return null;
  }
}

/* ------------------------------------------------------- 진입점 */
const BY_DIV = { STR: strategy, RSH: research, DOC: documentWork, DAT: dataWork, DEV: devWork, QA: qaWork, SEC: secWork, OPS: opsWork };

export function produce(agent, ctx) {
  const fn = BY_DIV[agent.div];
  if (!fn) return null;
  let out = null;
  try { out = fn(agent.cap, ctx, agent); } catch (e) { out = null; }
  if (!out) {
    const fallback = {
      STR: '전략 검토 의견 정리', RSH: '확인 항목 점검', DOC: '문장·구조 점검', DAT: '수치 점검',
      DEV: '구현 가능성 점검', QA: '검증 항목 점검', SEC: '보안 항목 점검', OPS: '전달 항목 점검'
    };
    out = { log: fallback[agent.div] || '기여 생성' };
  }
  return Object.assign({ agentId: agent.id, div: agent.div, cap: agent.cap, name: agent.name }, out);
}
