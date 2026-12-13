/* ==========================================================================
   app.js — AI Workforce Swarm 컨트롤러
   지휘실 → 군단 실행 → 산출물/게이트/메모리/기록
   ========================================================================== */

import { store, keyVault } from './store.js';
import { parseFile } from './attachments.js';
import {
  analyze, selectTeam, chooseTopology, buildRunPlan, executeRun,
  retrieve, applyMemories, distill, updateRoute, DOMAINS
} from './engine.js';
import { buildDocument, buildWorkbook, buildDeck, judge } from './assemble.js';
import { renderDoc, renderWorkbook, renderDeck, setByPath, esc } from './render.js';
import { buildDocx, DOCX_MIME } from './docx.js';
import { buildPptx, PPTX_MIME } from './pptx.js';
import { buildXlsx, XLSX_MIME } from './xlsx.js';
import { buildMarkdown, buildHtmlDoc } from './export.js';
import { createSwarm } from './swarm.js';
import { AGENTS, AGENT_MAP, DIVISIONS, DIV_MAP, STAGES } from './org.js';
import { callDivision, mapArtifacts } from './live.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const state = {
  view: 'command',
  engine: 'builtin',
  cfg: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', key: '' },
  rememberKey: false,
  org: '미래전략실',
  author: '담당자',
  attachments: [],
  running: false,
  stopped: false,
  run: null,
  outTab: 'doc',
  sheetIndex: 0,
  memories: [],
  runs: [],
  weights: {},
  activeGate: 0,
  memQuery: ''
};

let viz = null;
let t0 = 0;

/* ══════════════════════════════ 초기화 ══════════════════════════════ */
async function init() {
  const mode = await store.init();

  /* 설정 복원 */
  const theme = await store.getPref('theme', 'light');
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  state.engine = await store.getPref('engine', 'builtin');
  state.org = await store.getPref('org', '미래전략실');
  state.author = await store.getPref('author', '담당자');
  state.weights = await store.getPref('weights', {});
  state.cfg.base = await store.getPref('apiBase', 'https://api.openai.com/v1');
  state.cfg.model = await store.getPref('apiModel', 'gpt-4o-mini');
  const savedKey = keyVault.get();
  state.cfg.key = savedKey;
  state.rememberKey = keyVault.isPersisted();

  $('apiBase').value = state.cfg.base;
  $('apiModel').value = state.cfg.model;
  $('apiKey').value = state.cfg.key ? '•'.repeat(12) : '';
  $('apiKey').dataset.masked = state.cfg.key ? '1' : '';
  $('rememberKey').checked = state.rememberKey;
  $('orgName').value = state.org;
  $('authorName').value = state.author;

  state.memories = await store.allMemories();
  state.runs = await store.allRuns();

  initViz();
  bind();
  updateEngineChip();
  renderMemory();
  renderRuns();
  renderGates();
  initRail(STAGES);
  setTeamLabel();

  if (state.memories.length) {
    $('memCount').textContent = String(state.memories.length);
  }
  /* 초기 인출 미리보기 */
  refreshRetrievePreview();
}

function initViz() {
  viz = createSwarm($('swarm'), {
    tip: $('canvasTip'),
    onSelect: (node) => showInspector(node)
  });
}

/* ══════════════════════════════ 이벤트 ══════════════════════════════ */
function bind() {
  document.querySelectorAll('.navbtn').forEach(b => {
    b.addEventListener('click', () => switchView(b.dataset.view));
  });
  $('btnTheme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    store.setPref('theme', next);
    if (viz) viz.relayout();
  });
  $('btnGoCommand').addEventListener('click', () => switchView('command'));

  /* 팀 규모 */
  $('teamSize').addEventListener('input', (e) => {
    setTeamLabel();
    if (state.run) refreshRetrievePreview();
  });

  /* 첨부 */
  $('fileInput').addEventListener('change', async (e) => {
    await addFiles(Array.from(e.target.files || []));
    e.target.value = '';
  });
  const drop = $('attachDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
  drop.addEventListener('drop', async (e) => {
    await addFiles(Array.from(e.dataTransfer.files || []));
  });

  /* 프리셋 */
  $('presets').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    $('prompt').value = b.dataset.p;
    $('prompt').focus();
  });

  /* 실행 */
  $('btnRun').addEventListener('click', startRun);
  $('btnStop').addEventListener('click', () => { state.stopped = true; toast('중단 요청 — 현재 단계까지만 마칩니다'); });
  $('btnClearLog').addEventListener('click', () => { $('runlog').innerHTML = ''; });
  $('inspClose').addEventListener('click', () => { $('inspector').hidden = true; if (viz) viz.select(null); });

  /* 산출물 탭 */
  $('outTabs').addEventListener('click', (e) => {
    const b = e.target.closest('.out-tab');
    if (!b) return;
    state.outTab = b.dataset.tab;
    renderOutput();
  });
  $('docPaper').addEventListener('click', (e) => {
    const tag = e.target.closest('.wbtag');
    if (tag) { state.sheetIndex = parseInt(tag.dataset.sheet, 10); renderOutput(); }
  });
  $('docPaper').addEventListener('input', onEdit);

  /* 내보내기 */
  $('btnDocx').addEventListener('click', exportDocx);
  $('btnPptx').addEventListener('click', exportPptx);
  $('btnXlsx').addEventListener('click', exportXlsx);
  $('btnMd').addEventListener('click', exportMd);
  $('btnHtml').addEventListener('click', exportHtml);

  /* 메모리 */
  $('memSearch').addEventListener('input', (e) => { state.memQuery = e.target.value; renderMemoryList(); });
  $('btnMemExport').addEventListener('click', exportMemory);
  $('btnMemImport').addEventListener('click', () => $('memImportFile').click());
  $('memImportFile').addEventListener('change', importMemory);
  $('btnMemReset').addEventListener('click', resetMemory);

  /* 게이트 */
  $('gateGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.gate-card');
    if (!card) return;
    state.activeGate = parseInt(card.dataset.i, 10);
    renderGates();
  });

  /* 설정 */
  $('btnSettings').addEventListener('click', () => { $('settingsModal').hidden = false; });
  $('btnCloseSettings').addEventListener('click', () => { $('settingsModal').hidden = true; });
  $('settingsModal').addEventListener('click', (e) => { if (e.target === $('settingsModal')) $('settingsModal').hidden = true; });
  $('engineSeg').addEventListener('click', (e) => {
    const b = e.target.closest('.seg-item');
    if (!b) return;
    state.engine = b.dataset.engine;
    document.querySelectorAll('.seg-item').forEach(x => x.classList.toggle('is-active', x === b));
    $('liveFields').hidden = state.engine !== 'live';
  });
  $('btnSaveSettings').addEventListener('click', saveSettings);
  $('btnResetMemory2').addEventListener('click', resetMemory);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('settingsModal').hidden = true; $('inspector').hidden = true; }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') startRun();
  });
}

function setTeamLabel() {
  const v = parseInt($('teamSize').value, 10);
  $('teamOut').textContent = String(v);
  const pct = ((v - 8) / (64 - 8)) * 100;
  $('teamSize').style.setProperty('--pct', pct + '%');
}

async function addFiles(files) {
  for (const f of files.slice(0, 6)) {
    try {
      const parsed = await parseFile(f);
      state.attachments.push(parsed);
      if (parsed.warning) toast(parsed.warning);
    } catch (e) {
      toast(`${f.name} 읽기 실패: ${e.message}`);
    }
  }
  renderAttachments();
}

function renderAttachments() {
  const box = $('attachList');
  box.innerHTML = state.attachments.map((a, i) =>
    `<span class="attach-item"><span>${esc(a.name)}</span><button data-i="${i}" aria-label="제거">✕</button></span>`).join('');
  box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    state.attachments.splice(parseInt(b.dataset.i, 10), 1);
    renderAttachments();
  }));
}

/* ══════════════════════════════ 화면 전환 ══════════════════════════════ */
function switchView(v) {
  state.view = v;
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('is-active', x.id === 'view-' + v));
  document.querySelectorAll('.navbtn').forEach(b => {
    const on = b.dataset.view === v;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (v === 'output') renderOutput();
  if (v === 'memory') { renderMemory(); }
  if (v === 'gates') renderGates();
  if (v === 'runs') renderRuns();
  if (v === 'command' && viz) viz.relayout();
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, 3200);
}

/* ══════════════════════════════ 로그 ══════════════════════════════ */
function addLog(type, text, agentName) {
  const ol = $('runlog');
  if (!ol.children.length) t0 = performance.now();
  const sec = ((performance.now() - t0) / 1000).toFixed(1);
  const li = document.createElement('li');
  if (type === 'warn' || type === 'err' || type === 'ok') li.className = type === 'ok' ? 'ok' : type === 'err' ? 'err' : 'warn';
  const kind = { stage: 'STAGE', agent: agentName || 'SWARM', memory: 'MEMORY', plan: 'QUEEN', done: 'DONE', warn: 'WARN', err: 'ERR ' }[type] || 'LOG';
  li.innerHTML = `<span class="lg-t">${sec}s</span><span class="lg-a">${esc(kind)}</span><span class="lg-m">${esc(text)}</span>`;
  ol.appendChild(li);
  while (ol.children.length > 240) ol.removeChild(ol.firstChild);
  ol.scrollTop = ol.scrollHeight;
  $('runlogStat').textContent = state.running ? '실행 중' : '대기';
}

function initRail(stages) {
  const items = stages && stages.length ? stages : STAGES;
  $('stageRail').innerHTML = items.map((st, i) =>
    `<li class="rail-item" data-i="${i}"><i></i>${esc(st.name)}</li>`).join('');
}

function railTo(index, total) {
  const items = $('stageRail').children;
  for (let i = 0; i < items.length; i++) {
    items[i].classList.toggle('done', i < index);
    items[i].classList.toggle('active', i === index && index < (total ?? items.length));
  }
}

function setProgress(label, pct, count) {
  $('stageProgress').hidden = false;
  $('spLabel').textContent = label;
  $('spFill').style.width = Math.max(2, Math.min(100, pct)) + '%';
  $('spCount').textContent = count || '';
}

/* ══════════════════════════════ 실행 ══════════════════════════════ */
async function startRun() {
  if (state.running) { toast('이미 군단이 움직이고 있습니다'); return; }
  const prompt = $('prompt').value.trim();
  if (!prompt) { toast('업무 프롬프트를 입력하세요'); $('prompt').focus(); return; }
  if (state.engine === 'live' && !state.cfg.key) {
    toast('Live 모드 API 키가 없습니다 — 설정에서 입력하거나 내장 엔진을 쓰세요');
    return;
  }

  state.running = true;
  state.stopped = false;
  $('btnRun').disabled = true;
  $('btnRun').classList.add('is-running');
  $('btnStop').hidden = false;
  $('runlog').innerHTML = '';
  $('runlogStat').textContent = '실행 중';
  $('dotOutput').hidden = true;
  t0 = performance.now();

  const teamSize = parseInt($('teamSize').value, 10);
  const ctx = analyze(prompt, state.attachments, { teamSize, org: state.org, author: state.author });
  const selected = selectTeam(ctx, state.weights);
  const topology = chooseTopology(ctx, { topology: $('topology').value });
  ctx.topologyLabel = topology.label;
  const plan = buildRunPlan(ctx, selected, topology);
  ctx.plan = plan;

  const useMem = $('useMemory').checked;
  const hits = useMem ? retrieve(state.memories, ctx) : [];
  applyMemories(ctx, hits);
  renderRetrieved(hits);

  $('topoLabel').textContent = `${topology.label}`;
  initRail(plan.stages);
  railTo(0);
  if (viz) { viz.setTopology(topology.id); viz.setRun(true); }
  setProgress('접수', 2, `0 / ${plan.totalAgents}`);
  addLog('plan', `${topology.label} · ${plan.totalAgents}명 · ${plan.stages.length}단계`);
  if (hits.length) addLog('memory', `기억 ${hits.length}건 인출 — 다음 산출물에 반영`);

  let artifacts = [];
  let liveFailures = null;

  try {
    if (state.engine === 'live') {
      const res = await runLive(ctx, plan, hits);
      artifacts = res.artifacts;
      liveFailures = res.failed;
      if (liveFailures >= res.total) throw new Error('모든 본부 호출 실패');
      /* 나머지 직원은 내장 산출로 보완 */
      const covered = new Set(artifacts.map(a => a.cap));
      const { produce } = await import('./producers.js');
      for (const agent of plan.agents) {
        if (covered.has(agent.cap)) continue;
        if (state.stopped) break;
        const r = produce(agent, ctx);
        artifacts.push({ stage: 'support', ...r });
        addLog('agent', `보조 기여: ${r.log || '완료'}`, agent.id);
      }
    } else {
      const res = await executeRun(ctx, plan, hits, {
        emit: (ev) => {
          if (ev.type === 'agent') addLog('agent', `${ev.agent.name} — ${ev.text}`, ev.agent.id);
          else if (ev.type === 'warn') addLog('warn', ev.text);
          else if (ev.type === 'memory') addLog('memory', ev.text);
          else if (ev.type === 'plan') addLog('plan', ev.text);
          else if (ev.type === 'done') addLog('ok', ev.text);
          else addLog('stage', ev.text);
        },
        onAgent: (agent, st) => {
          if (!viz) return;
          if (st === 'running') viz.agentRunning(agent.id);
          else viz.agentDone(agent.id);
          if (state.inspectId === agent.id) showInspector(AGENT_MAP[agent.id]);
        },
        onStage: ({ stage, index, total, phase }) => {
          if (phase === 'start') {
            if (viz) viz.stage(stage);
            railTo(index, total);
            setProgress(stage.name, (index / total) * 100, `${index} / ${total} 단계`);
          }
        },
        isStopped: () => state.stopped,
        progress: (done, total) => setProgress('실행', (done / total) * 100, `${done} / ${total}`)
      });
      artifacts = res.artifacts;
    }
  } catch (e) {
    addLog('warn', `Live 실행 실패: ${e.message} — 내장 엔진으로 재실행`);
    state.engine = 'builtin';
    updateEngineChip();
    const res = await executeRun(ctx, plan, hits, {
      emit: (ev) => {
        if (ev.type === 'agent') addLog('agent', `${ev.agent.name} — ${ev.text}`, ev.agent.id);
        else if (ev.type === 'stage') addLog('stage', ev.text);
        else if (ev.type === 'done') addLog('ok', ev.text);
      },
      onAgent: (a, st) => { if (!viz) return; st === 'running' ? viz.agentRunning(a.id) : viz.agentDone(a.id); },
      onStage: ({ stage, index, total, phase }) => { if (phase === 'start') { if (viz) viz.stage(stage); railTo(index, total); setProgress(stage.name, (index / total) * 100, `${index} / ${total} 단계`); } },
      isStopped: () => state.stopped
    });
    artifacts = res.artifacts;
  }

  /* 조립·채점 */
  addLog('stage', '▸ 산출물 조립 — 문서·예산표·발표자료');
  setProgress('조립', 88, `${plan.totalAgents} / ${plan.totalAgents}`);
  const doc = buildDocument(ctx, artifacts, plan);
  const workbook = buildWorkbook(ctx, doc, artifacts);
  const deck = buildDeck(ctx, doc, artifacts);
  await sleep(220);

  addLog('stage', '▸ Judge — 8대 게이트 채점');
  const gates = judge(ctx, doc, workbook, deck);
  setProgress('채점', 94, `${gates.total} / 100`);

  addLog('stage', '▸ Distill → Route — 공유 메모리 갱신');
  const learned = distill(ctx, gates.gates, artifacts, 'run-' + Date.now(), state.memories);
  const byId = new Map(state.memories.map(m => [m.id, m]));
  learned.forEach(m => byId.set(m.id, m));
  state.memories = [...byId.values()];
  await store.putMemories(learned);

  state.weights = updateRoute(state.weights, gates.gates, plan, ctx);
  await store.setPref('weights', state.weights);

  const run = {
    id: 'run-' + Date.now(),
    createdAt: Date.now(),
    prompt,
    title: doc.title,
    domain: ctx.domain,
    domainLabel: DOMAINS[ctx.domain].label,
    topic: ctx.topic,
    topology: topology.label,
    topologyId: topology.id,
    agents: plan.totalAgents,
    stages: plan.stages.length,
    gates: { total: gates.total, items: gates.gates.map(g => ({ key: g.key, name: g.name, score: g.score })) },
    learned: learned.map(m => ({ kind: m.kind, text: m.text })),
    memoryUsed: hits.map(h => h.memory.text),
    engine: state.engine,
    artifacts: artifacts.length
  };
  state.runs.unshift(run);
  state.runs = state.runs.slice(0, 60);
  await store.putRun(run);

  state.run = { ctx, plan, artifacts, doc, workbook, deck, gates, hits, learned, runId: run.id, edited: false };
  state.outTab = 'doc';
  state.sheetIndex = 0;
  $('memCount').textContent = String(state.memories.length);

  railTo(plan.stages.length, plan.stages.length);
  setProgress('완료', 100, `${gates.total} / 100`);
  addLog('ok', `완료 — 총점 ${gates.total}/100 · 기억 ${learned.length}건 학습`);
  if (viz) { viz.stop(); }

  state.running = false;
  $('btnRun').disabled = false;
  $('btnRun').classList.remove('is-running');
  $('btnStop').hidden = true;
  $('runlogStat').textContent = `${gates.total}점 · ${((performance.now() - t0) / 1000).toFixed(1)}초`;
  $('dotOutput').hidden = false;

  renderOutput();
  renderGates();
  renderMemory();
  renderRuns();
  toast(`산출물 준비 완료 · 게이트 ${gates.total}/100`);
  setTimeout(() => switchView('output'), 700);
}

async function runLive(ctx, plan, hits) {
  const memText = hits.map(h => `- ${h.memory.text}`).join('\n');
  const divisions = DIVISIONS.filter(d => plan.agents.some(a => a.div === d.id));
  const arts = [];
  let failed = 0;

  railTo(2, plan.stages.length);
  setProgress('Live 호출', 8, `0 / ${divisions.length} 본부`);
  addLog('plan', `Live AI 모드 — ${divisions.length}개 본부 병렬 호출 (${state.cfg.model})`);

  await Promise.all(divisions.map(async (d, i) => {
    const lead = plan.agents.find(a => a.div === d.id) || { id: d.id + '-01', name: d.short };
    if (viz) viz.agentRunning(lead.id);
    addLog('stage', `▸ Live ${d.name} — ${lead.name} 호출`);
    try {
      await sleep(120 + i * 60);
      const { json } = await callDivision(d.id, ctx, memText, state.cfg);
      const mapped = mapArtifacts(d.id, json, lead.id, lead.name);
      if (!mapped.length) throw new Error('유효한 필드 없음');
      arts.push(...mapped);
      plan.agents.filter(a => a.div === d.id).forEach(a => { if (viz) viz.agentDone(a.id); });
      addLog('agent', `Live 응답 ${mapped.length}블록`, lead.id);
      if (state.inspectId === lead.id) showInspector(AGENT_MAP[lead.id]);
    } catch (e) {
      failed++;
      addLog('warn', `${d.name} 호출 실패: ${String(e.message).slice(0, 120)}`);
      if (viz) viz.agentDone(lead.id);
    }
    railTo(4, plan.stages.length);
    setProgress('Live 호출', 8 + ((i + 1) / divisions.length) * 72, `${i + 1} / ${divisions.length} 본부`);
  }));

  return { artifacts: arts, failed, total: divisions.length };
}

/* ══════════════════════════════ 기억 인출 미리보기 ══════════════════════════════ */
function refreshRetrievePreview() {
  const prompt = $('prompt').value.trim();
  if (!prompt || !state.memories.length) { $('retrieved').hidden = true; return; }
  const ctx = analyze(prompt, state.attachments, { teamSize: parseInt($('teamSize').value, 10), org: state.org, author: state.author });
  const hits = retrieve(state.memories, ctx);
  renderRetrieved(hits);
}

function renderRetrieved(hits) {
  const box = $('retrieved');
  if (!hits.length) { box.hidden = true; return; }
  box.hidden = false;
  $('retrievedN').textContent = `${hits.length}건 · 유사도 ${Math.round(hits[0].score * 100)}%`;
  $('retrievedList').innerHTML = hits.slice(0, 5).map(h =>
    `<li><b>${esc(h.memory.kind)}</b> ${esc(h.memory.text)}</li>`).join('');
}

/* ══════════════════════════════ 에이전틴 상세 ══════════════════════════════ */
function showInspector(node) {
  const box = $('inspector');
  if (!node) { box.hidden = true; state.inspectId = null; return; }
  box.hidden = false;
  if (node.division) {
    const d = node.division;
    $('inspId').textContent = d.id;
    $('inspState').textContent = '본부';
    $('inspName').textContent = d.name;
    $('inspRole').textContent = `${d.en} · ${d.mission} · ${AGENTS.filter(a => a.div === d.id).length}명`;
    $('inspLog').textContent = AGENTS.filter(a => a.div === d.id).map(a => `${a.id} ${a.name} — ${a.skill}`).join('\n');
    state.inspectId = null;
    return;
  }
  if (!node.id) { box.hidden = true; return; }
  state.inspectId = node.id;
  $('inspId').textContent = node.id;
  const per = state.run && state.perAgent ? state.run.perAgent.get(node.id) : null;
  $('inspState').textContent = per ? (per.status === 'done' ? '완료' : '작업 중') : '대기';
  $('inspName').textContent = node.name;
  $('inspRole').textContent = `${node.role} · ${node.skill}`;
  $('inspLog').textContent = per && per.log ? `최근: ${per.log}` : '아직 이번 작업 기록이 없습니다.';
}

/* ══════════════════════════════ 산출물 렌더 ══════════════════════════════ */
function renderOutput() {
  const r = state.run;
  const paper = $('docPaper');
  const tabs = $('outTabs');
  const note = $('outNote');

  if (!r) {
    tabs.innerHTML = '';
    paper.innerHTML = `<div class="empty-state"><div class="empty-mark">◈</div><h2>아직 산출물이 없습니다</h2>
      <p>지휘실에서 업무를 지시하면 64인 군단이 병렬로 작업해<br>편집 가능한 보고서·예산표·발표자료를 만듭니다.</p>
      <button class="btn btn--primary" id="btnGoCommand2">지휘실로</button></div>`;
    paper.querySelector('#btnGoCommand2')?.addEventListener('click', () => switchView('command'));
    note.hidden = true;
    ['btnDocx', 'btnPptx', 'btnXlsx', 'btnMd', 'btnHtml'].forEach(id => { $(id).disabled = true; });
    return;
  }
  ['btnDocx', 'btnPptx', 'btnXlsx', 'btnMd', 'btnHtml'].forEach(id => { $(id).disabled = false; });

  const items = [['doc', '기획서·본문'], ['wb', '예산표'], ['deck', '발표자료']];
  tabs.innerHTML = items.map(([k, label]) => `<button class="out-tab ${state.outTab === k ? 'is-active' : ''}" data-tab="${k}">${label}</button>`).join('');

  if (state.outTab === 'wb') {
    paper.setAttribute('contenteditable', 'false');
    paper.innerHTML = renderWorkbook(r.workbook, state.sheetIndex);
    note.hidden = false;
    note.innerHTML = '<span>수식·차트가 들어 있는 실제 Excel 파일입니다. 금액 = 수량 × 단가, 비중 = 금액 ÷ 합계로 저장되며 Excel에서 값을 바꾸면 자동 재계산됩니다.</span>';
  } else if (state.outTab === 'deck') {
    paper.setAttribute('contenteditable', 'false');
    paper.innerHTML = renderDeck(r.deck);
    note.hidden = false;
    note.innerHTML = `<span>${r.deck.slides.length}장 구성입니다. PowerPoint로 내보내면 각 슬라이드를 직접 편집할 수 있습니다.</span>`;
  } else {
    paper.setAttribute('contenteditable', 'true');
    paper.innerHTML = renderDoc(r.doc, { editable: true, gates: r.gates });
    note.hidden = false;
    const memNote = r.hits.length
      ? `<b>기억 ${r.hits.length}건 반영</b> — ${esc(r.hits.slice(0, 2).map(h => h.memory.text).join(' / '))}`
      : '<b>1회차 실행</b> — 이번 학습이 공유 메모리에 쌓입니다. 다음 실행부터 인출해 반영합니다.';
    note.innerHTML = `<span>문서를 직접 고칠 수 있습니다(제목·문단·표 셀). 수정 내용은 내보내기에 반영됩니다. ${memNote}</span>`;
  }
  addDeckStyles();
}

function onEdit(e) {
  const r = state.run;
  if (!r) return;
  const el = e.target.closest('[data-path]');
  if (!el) return;
  const value = el.textContent.replace(/\u00a0/g, ' ').trim();
  if (setByPath(r.doc, el.dataset.path, value)) r.edited = true;
}

/* 미리보기 전용 스타일(문서 모델 밖) */
let deckStyleAdded = false;
function addDeckStyles() {
  if (deckStyleAdded) return;
  deckStyleAdded = true;
  const st = document.createElement('style');
  st.textContent = `
  .deck-preview .slides{display:flex;flex-direction:column;gap:18px;margin-top:18px}
  .slide{position:relative;border:1px solid var(--line);border-radius:12px;padding:24px 26px;background:var(--elev);aspect-ratio:16/9;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
  .slide.cover,.slide.closing{background:#0b1016;color:#fff;border-color:#0b1016}
  .slide.cover h3,.slide.closing h3{color:#fff;font-size:24px}
  .slide.cover p,.slide.closing p{color:#c8d1de;font-size:13px;margin-top:6px}
  .slide h3{font-size:19px;letter-spacing:-.02em;margin-bottom:6px}
  .slide .slide-no{position:absolute;right:16px;top:12px;font-family:var(--mono);font-size:10px;color:var(--faint)}
  .s-kicker{font-family:var(--mono);font-size:9.5px;letter-spacing:.16em;color:#7690ff}
  .s-cap{font-size:11.5px;color:var(--muted);margin-bottom:8px}
  .s-b{font-size:12px;line-height:1.6;color:#c8d1de}
  .slide .s-tbl{width:100%;border-collapse:collapse;font-size:10.5px;margin-top:8px}
  .slide .s-tbl th{text-align:left;border-bottom:1px solid #2a3441;padding:5px 6px;color:#8b96a5;font-size:9px;text-transform:uppercase}
  .slide .s-tbl td{padding:5px 6px;border-bottom:1px solid #1a212b;color:#dbe4f0}
  .s-kpis{display:flex;gap:8px;margin-top:10px}
  .s-kpis div{flex:1;background:#f2f5fd;border-radius:8px;padding:8px 10px}
  .s-kpis span{display:block;font-size:9px;color:#6a7480}
  .s-kpis b{font-size:14px;color:#14181f}
  .s-chart{display:flex;justify-content:center;padding:6px 0}
  .wb-preview .wbtag{font-size:11px}
  @media(max-width:640px){.slide{aspect-ratio:auto;padding:18px}.slide h3{font-size:16px}}
  `;
  document.head.appendChild(st);
}

/* ══════════════════════════════ 품질 게이트 ══════════════════════════════ */
function renderGates() {
  const grid = $('gateGrid');
  const detail = $('gateDetail');
  const r = state.run;
  if (!r) {
    $('gateSummary').hidden = true;
    grid.innerHTML = '<div class="mem-empty" style="grid-column:1/-1">아직 채점 기록이 없습니다. 지휘실에서 업무를 실행하면 QA·보안본부가 8개 게이트를 실제로 검사합니다.</div>';
    detail.innerHTML = '';
    $('scoreVal').textContent = '—';
    $('ringFg').style.strokeDashoffset = '314';
    return;
  }
  const g = r.gates;
  const circ = 314;
  const prev = state.runs.find(x => x.id !== r.runId) || null;
  const delta = prev ? g.total - prev.gates.total : null;
  const summary = $('gateSummary');
  summary.hidden = false;
  summary.innerHTML = [
    ['토폴로지', (r.ctx.plan.topology.label || '').split(' · ')[0]],
    ['투입', `${r.plan.totalAgents}명`],
    ['기여', `${r.artifacts.length}건`],
    ['학습', `${r.learned.length}건`],
    ['이전 회차', prev ? `${prev.gates.total}점 → ${g.total}점` : '첫 실행', delta],
  ].map(([k, v, d]) => `<div class="gs-item">${esc(k)} <b class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${esc(String(v))}</b>${d ? `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</span>` : ''}</div>`).join('');
  $('ringFg').style.strokeDashoffset = String(circ * (1 - g.total / 100));
  $('ringFg').style.stroke = g.total >= 90 ? 'var(--mint)' : g.total >= 80 ? 'var(--amber)' : 'var(--rose)';
  $('scoreVal').textContent = String(g.total);

  grid.innerHTML = g.gates.map((x, i) => {
    const cls = x.score >= 90 ? '' : x.score >= 80 ? 'mid' : 'low';
    const main = x.findings.find(f => f.level !== 'pass') || x.findings[0] || { text: '' };
    return `<div class="gate-card ${cls} ${state.activeGate === i ? 'is-active' : ''}" data-i="${i}">
      <div class="gate-top"><span class="gate-name">${esc(x.name)}</span><span class="gate-score">${x.score}</span></div>
      <div class="gate-bar"><i style="width:${x.score}%"></i></div>
      <div class="gate-owner">owner · ${esc(x.owner)}</div>
      <div class="gate-find">${esc(main.text)}</div>
    </div>`;
  }).join('');

  const x = g.gates[state.activeGate] || g.gates[0];
  detail.innerHTML = `<h3>${esc(x.name)} <span class="gate-score" style="font-size:14px">${x.score}/100</span></h3>
    <div class="gd-sub">${esc(x.owner)} · 가중치 ${x.weight} · 검사 항목 ${x.findings.length}건</div>
    <ul class="gd-list">${x.findings.map(f => `<li class="${f.level}"><span class="mk">${f.level === 'pass' ? '✓' : f.level === 'warn' ? '!' : '✕'}</span><span>${esc(f.text)}</span></li>`).join('')}</ul>`;
}

/* ══════════════════════════════ 공유 메모리 ══════════════════════════════ */
function renderMemory() {
  const list = state.memories;
  const avg = list.length ? list.reduce((a, m) => a + (m.weight || 0.5), 0) / list.length : 0;
  const kinds = list.reduce((a, m) => { a[m.kind] = (a[m.kind] || 0) + 1; return a; }, {});
  $('memStats').innerHTML = [
    ['총 기억', list.length, `${state.runs.length}회 실행 누적`],
    ['패턴', kinds.pattern || 0, '성공 구조'],
    ['교훈', kinds.lesson || 0, '실패에서 추출'],
    ['선호', kinds.preference || 0, '수신자·조직 기준'],
    ['평균 가중치', avg.toFixed(2), '재사용될수록 상승']
  ].map(([k, v, d]) => `<div class="stat-card"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`).join('');
  $('memCount').textContent = String(list.length);
  renderMemoryList();
  renderRoute();
  renderEvolution();
}

function renderMemoryList() {
  const q = state.memQuery.trim().toLowerCase();
  const list = state.memories
    .filter(m => !q || (m.text + ' ' + (m.detail || '') + ' ' + m.kind + ' ' + m.scope).toLowerCase().includes(q))
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  $('memShown').textContent = q ? `${list.length}건 검색` : '';
  const box = $('memList');
  if (!list.length) {
    box.innerHTML = `<div class="mem-empty">${q ? '검색 결과가 없습니다.' : '아직 저장된 기억이 없습니다.<br>업무를 한 번 실행하면 Judge → Distill 결과가 여기에 쌓이고,<br>다음 실행에서 Retrieve로 자동 인출됩니다.'}</div>`;
    return;
  }
  box.innerHTML = list.map(m => `<div class="mem-item">
    <div class="mem-item-head">
      <span class="mem-kind ${esc(m.kind)}">${esc(m.kind)}</span>
      <span class="mem-scope">${esc(m.scope === '*' ? '전사' : (DOMAINS[m.scope] ? DOMAINS[m.scope].label : m.scope))}</span>
      <span class="mem-weight">w ${(m.weight || 0.5).toFixed(2)}</span>
    </div>
    <div class="mem-text">${esc(m.text)}</div>
    ${m.detail ? `<div class="mem-detail">${esc(m.detail)}</div>` : ''}
    <div class="mem-meta"><span>사용 ${m.uses || 1}회</span><span>${esc((m.updated || '').slice(0, 16).replace('T', ' '))}</span></div>
  </div>`).join('');
}

function renderRoute() {
  const w = state.weights || {};
  $('routeBars').innerHTML = DIVISIONS.map(d => {
    const v = typeof w[d.id] === 'number' ? w[d.id] : 0.5;
    return `<div class="route-row"><span class="route-name">${esc(d.name)}</span>
      <span class="route-track"><i class="route-fill" style="width:${(v * 100).toFixed(0)}%"></i></span>
      <span class="route-val">${v.toFixed(2)}</span></div>`;
  }).join('');
}

function renderEvolution() {
  const items = state.memories.slice().sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 7);
  $('evolution').innerHTML = items.length
    ? items.map(m => `<div class="evo-item"><div class="t">${esc((m.updated || '').slice(0, 16).replace('T', ' '))} · ${esc(m.kind)}</div><div class="h">${esc(m.text)}</div></div>`).join('')
    : '<div class="evo-item"><div class="h" style="color:var(--muted)">기록 없음</div></div>';
}

async function exportMemory() {
  const data = await store.exportAll();
  download(JSON.stringify(data, null, 2), `swarm-memory-${stamp()}.json`, 'application/json');
  toast('공유 메모리 JSON을 내보냈습니다');
}

async function importMemory(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const obj = JSON.parse(await f.text());
    const n = await store.importAll(obj);
    state.memories = await store.allMemories();
    renderMemory();
    toast(`기억 ${n}건을 가져왔습니다`);
  } catch (err) {
    toast('가져오기 실패: ' + err.message);
  }
}

async function resetMemory() {
  if (!confirm('공유 메모리와 실행 기록을 모두 지웁니다. 되돌릴 수 없습니다. 계속할까요?')) return;
  await store.clearMemories();
  await store.clearRuns();
  state.memories = [];
  state.runs = [];
  state.weights = {};
  await store.setPref('weights', {});
  renderMemory();
  renderRuns();
  renderGates();
  toast('공유 메모리를 초기화했습니다');
}

/* ══════════════════════════════ 기록 ══════════════════════════════ */
function renderRuns() {
  const box = $('runsList');
  if (!state.runs.length) {
    box.innerHTML = '<div class="runs-empty">아직 실행 기록이 없습니다. 첫 업무를 지시해 보세요.</div>';
    return;
  }
  box.innerHTML = state.runs.map((r, i) => {
    const cls = r.gates.total >= 90 ? 'hi' : r.gates.total >= 80 ? 'mid' : 'lo';
    return `<div class="run-item">
      <span class="run-no">#${String(state.runs.length - i).padStart(2, '0')}</span>
      <div><div class="run-prompt">${esc(r.prompt.slice(0, 90))}</div>
        <div class="run-sub">${esc(r.domainLabel || '')} · ${esc(r.topology || '')} · ${r.agents}명 · ${new Date(r.createdAt).toLocaleString('ko-KR')} · 기억 ${(r.learned || []).length}건 학습</div></div>
      <span class="run-score ${cls}">${r.gates.total}</span>
    </div>`;
  }).join('');
}

/* ══════════════════════════════ 내보내기 ══════════════════════════════ */
function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
function baseName(kind) {
  const t = (state.run && state.run.ctx.topic) || 'swarm';
  return `${t}_${kind}_${stamp()}`.replace(/[\\/:*?"<>|]/g, '');
}
function download(data, filename, mime) {
  const blob = data instanceof Uint8Array ? new Blob([data], { type: mime }) : new Blob([data], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function exportDocx() {
  if (!state.run) return;
  try {
    const bytes = buildDocx(state.run.doc, { gates: state.run.gates });
    download(bytes, baseName('보고서') + '.docx', DOCX_MIME);
    toast('Word 파일을 내려받았습니다');
  } catch (e) { toast('Word 생성 실패: ' + e.message); }
}
function exportPptx() {
  if (!state.run) return;
  try {
    const bytes = buildPptx(state.run.deck);
    download(bytes, baseName('발표자료') + '.pptx', PPTX_MIME);
    toast('PowerPoint 파일을 내려받았습니다');
  } catch (e) { toast('PPTX 생성 실패: ' + e.message); }
}
function exportXlsx() {
  if (!state.run) return;
  try {
    const bytes = buildXlsx(state.run.workbook);
    download(bytes, baseName('예산표') + '.xlsx', XLSX_MIME);
    toast('Excel 파일을 내려받았습니다');
  } catch (e) { toast('XLSX 생성 실패: ' + e.message); }
}
function exportMd() {
  if (!state.run) return;
  download(buildMarkdown(state.run.doc, state.run.workbook, state.run.deck, state.run.gates), baseName('문서') + '.md', 'text/markdown');
  toast('Markdown을 내려받았습니다');
}
function exportHtml() {
  if (!state.run) return;
  download(buildHtmlDoc(state.run.doc, state.run.gates), baseName('문서') + '.html', 'text/html');
  toast('HTML을 내려받았습니다');
}

/* ══════════════════════════════ 설정 ══════════════════════════════ */
function updateEngineChip() {
  const chip = $('engineChip');
  chip.classList.toggle('is-live', state.engine === 'live');
  chip.querySelector('span').textContent = state.engine === 'live' ? `Live · ${state.cfg.model}` : '내장 엔진';
}

async function saveSettings() {
  const seg = document.querySelector('.seg-item.is-active');
  state.engine = seg ? seg.dataset.engine : state.engine;
  state.cfg.base = $('apiBase').value.trim() || 'https://api.openai.com/v1';
  state.cfg.model = $('apiModel').value.trim() || 'gpt-4o-mini';
  const keyInput = $('apiKey').value.trim();
  if (keyInput && keyInput !== '•'.repeat(12)) {
    state.cfg.key = keyInput;
    keyVault.set(keyInput, $('rememberKey').checked);
  } else if ($('rememberKey').checked !== keyVault.isPersisted() && state.cfg.key) {
    keyVault.set(state.cfg.key, $('rememberKey').checked);
  }
  if (!$('rememberKey').checked && !keyVault.isPersisted() && state.cfg.key) {
    keyVault.set(state.cfg.key, false);
  }
  state.org = $('orgName').value.trim() || '미래전략실';
  state.author = $('authorName').value.trim() || '담당자';
  await store.setPref('engine', state.engine);
  await store.setPref('apiBase', state.cfg.base);
  await store.setPref('apiModel', state.cfg.model);
  await store.setPref('org', state.org);
  await store.setPref('author', state.author);
  $('apiKey').value = state.cfg.key ? '•'.repeat(12) : '';
  $('liveFields').hidden = state.engine !== 'live';
  updateEngineChip();
  $('settingsModal').hidden = true;
  toast('설정을 저장했습니다');
}

document.querySelector('#engineSeg')?.addEventListener('click', () => {}, { once: true });

/* ══════════════════════════════ 시작 ══════════════════════════════ */
window.__swarm = { state, version: '1.0.0' };
init().then(() => {
  $('prompt').addEventListener('input', debounce(refreshRetrievePreview, 400));
  $('liveFields').hidden = state.engine !== 'live';
  document.querySelectorAll('.seg-item').forEach(b => b.classList.toggle('is-active', b.dataset.engine === state.engine));
}).catch(err => {
  console.error(err);
  toast('초기화 오류: ' + err.message);
});

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
