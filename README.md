# AI WORKFORCE SWARM — 64인 직원 군단 업무 자동화

Ruflo / claude-flow 아키텍처를 웹에서 그대로 구현한 **실무용 AI 직원 군단 업무 자동화 에이전트**입니다.
업무 지시 한 줄을 넣으면 8개 본부 64명의 AI 직원이 병렬로 일해 **편집 가능한 보고서(DOCX)·예산표(XLSX)·발표자료(PPTX)** 와 공유 메모리 학습 결과를 만듭니다.

- 앱: `index.html` (빌드 없음 · 외부 CDN 0건 · 정적 파일만)
- 배포: GitHub Pages (`https://miracle2617.github.io/ai-workforce-swarm/`)

## 핵심 구조

| 구성 | 구현 |
|---|---|
| 64인 직원 (8본부 × 8명) | `assets/org.js` — 각 직원이 `cap`(능력)을 가지고 실제로 산출물 조각을 만든다 |
| Queen 지휘·목표 분해 | `assets/engine.js` — 지시 분석 → 팀 선발 → 토폴로지 결정 → 8단계 DAG |
| 토폴로지 | Hierarchical / Hierarchical-Mesh / Mesh (자동 선택 + 수동 선택) |
| 병렬 실행 | `executeRun()` — 단계별 `Promise.all` 병렬 스폰, 진행 이벤트 스트리밍 |
| 공유 메모리 (ReasoningBank) | `assets/store.js` (IndexedDB) + `retrieve/judge/distill/route` |
| 품질 게이트 | `assets/assemble.js` `judge()` — 8개 게이트를 실제 텍스트·수식 재계산으로 채점 |
| 산출물 | `assets/assemble.js` (문서·워크북·덱 모델) + `render.js` (인라인 편집) |
| 오피스 파일 | `docx.js` / `pptx.js` / `xlsx.js` + `ooxml.js`(ZIP) + `charts.js`(네이티브 차트) |
| 지휘실 시각화 | `assets/swarm.js` — Canvas 2D, Queen→본부→직원 신호, 직원→메모리 입자 흐름 |

## 실행 흐름 (Retrieve → Judge → Distill → Route)

1. **Retrieve** — 지시문과 유사한 과거 기억(패턴·교훈·선호)을 인출해 이번 산출물에 실제 반영
   (예: "예산 표에 근거 열", "체크리스트에 완료 기준 열" → 다음 회차 문서 구조가 바뀜)
2. 스웜 실행 — 선발된 직원이 단계별로 병렬 작업, 각자 구조화 조각 생성
3. 조립 — 문서/예산표/발표자료를 한 번에 생성
4. **Judge** — 8대 게이트(사실·출처, 산술, 구조, 용어, 표, 보안, 가독성, 실행 가능성) 실제 채점
5. **Distill** — 게이트에서 약했던 지점을 교훈·패턴·선호 기억으로 추출 (중복은 가중치 상승)
6. **Route** — 본부별 가중치를 갱신해 다음 회차 팀 구성에 반영

1회차 → 2회차에서 게이트 점수와 문서 구조가 실제로 달라집니다(테스트로 확인: 97 → 100).

## 실행 엔진 2종

1. **스마트 내장 스웜 (기본, API 키 불필요)**
   - 지시문·첨부를 분석해 문서·표·체크리스트·코드 템플릿을 즉시 생성
   - 확인되지 않은 외부 수치는 만들지 않고 `미확인`으로 표기, 계산값은 `산출`, 입력은 `입력`, 나머지는 `가정`
   - CSV/XLSX/JSON 첨부는 **실제로 계산**해 합계·평균·최소·최대·증감률을 문서 표와 Excel에 반영
2. **Live AI 스웜 (OpenAI 호환)**
   - 설정에서 Base URL·모델·API 키 입력 → 본부 대표 8명을 병렬 호출 후 같은 조립·채점 파이프라인 통과
   - 키는 기본 `sessionStorage`, "이 기기에 키 저장"을 켰을 때만 `localStorage`
   - 호출 실패한 본부는 내장 엔진 산출로 자동 대체되고 로그에 남는다

## 산출물 & 편집

- 화면에서 제목·문단·표 셀을 **직접 수정** → 내보내기에 반영
- **Word(.docx)**: 표지, 목차형 섹션, 네이티브 표, 네이티브 차트(`c:chart` + 임베디드 워크북), 머리글/바닥글 페이지 번호
- **PowerPoint(.pptx)**: 표지·요약·표·차트·마무리 슬라이드, 모든 도형/표 편집 가능
- **Excel(.xlsx)**: `금액 = 수량 × 단가`, `비중 = 금액 ÷ 합계`, `합계 = SUM()` 수식과 네이티브 차트, 첨부 원본 시트
- **Markdown / HTML**: 인쇄용 CSS 포함, 스크립트 없는 단일 파일

## 보안

- 외부 스크립트·폰트·CDN **0건** (시스템 폰트 스택 사용)
- CSP 메타 태그 (`default-src 'self'`, `object-src 'none'` …)
- 모든 동적 텍스트는 `esc()` 이스케이프 후 삽입 — `<script>`/`onerror` 주입 테스트 통과
- 보안 게이트가 전화·이메일·주민번호·카드·API 키 패턴을 실제로 스캔
- API 키는 메모리 내보내기(JSON)에 포함되지 않음

## 로컬 실행

```bash
cd ai-workforce-swarm
python3 -m http.server 8811
# http://localhost:8811
```

`file://`로 열면 ES 모듈 CSP 때문에 동작하지 않습니다. 반드시 HTTP로 열어 주세요.

## 테스트

```bash
python3 tests/smoke.py     # 실행·다운로드·2회차 학습·스크린샷 (Playwright)
python3 tests/features.py  # 첨부 파싱·XSS·메모리 IO·Live 폴백
python3 tests/verify.py    # 내보낸 DOCX/PPTX/XLSX를 python-docx/pptx/openpyxl로 실제 검증
```

`tests/out/` 에 스크린샷과 내보낸 파일이 생성됩니다.

## 한계 (사실대로)

- 내장 엔진은 **외부 데이터를 조회하지 않습니다.** 시장 규모·경쟁사 가격 같은 값은 `미확인`으로 남고 출처 후보만 제시합니다. 실제 값은 Live 모드 또는 첨부 데이터로 채워야 합니다.
- 단가는 가정값입니다. 실제 견적 2곳으로 대체하는 것을 전제로 설계했습니다.
- Live 모드는 브라우저에서 API로 직접 호출하므로 해당 API의 CORS 허용이 필요합니다.
- 공유 메모리는 브라우저(IndexedDB)에 저장됩니다. 기기를 바꾸면 JSON 내보내기/가져오기로 옮겨야 합니다.
