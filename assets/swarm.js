/* ==========================================================================
   swarm.js — 실시간 군단 지휘실 시각화 (Canvas 2D)
   Queen → 본부 → 직원으로 신호가 퍼지고, 직원 → 공유 메모리 허브로 데이터 입자가 흐른다.
   ========================================================================== */

import { AGENTS, DIVISIONS, DIV_MAP, AGENT_MAP } from './org.js';

const TAU = Math.PI * 2;

export function createSwarm(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  let nodes = new Map();
  let particles = [];
  let ripples = [];
  let selected = null;
  let hovered = null;
  let topology = 'hierarchical-mesh';
  let activeStage = null;
  let stageAgents = new Set();
  let raf = null;
  let t0 = performance.now();
  let running = false;
  let memoryPulse = 0;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function colors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      ink: cs.getPropertyValue('--ink').trim() || '#111',
      muted: cs.getPropertyValue('--muted').trim() || '#888',
      line: cs.getPropertyValue('--line').trim() || '#ddd',
      accent: cs.getPropertyValue('--accent').trim() || '#1b46e1',
      mint: cs.getPropertyValue('--mint').trim() || '#00926b',
      elev: cs.getPropertyValue('--elev').trim() || '#fff',
      bg: cs.getPropertyValue('--bg').trim() || '#f5f5f5',
      faint: cs.getPropertyValue('--faint').trim() || '#aaa',
      dark: document.documentElement.getAttribute('data-theme') === 'dark'
    };
  }

  function layout() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(320, rect.width);
    H = Math.max(200, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W * 0.45, H * 0.47);
    nodes.clear();

    nodes.set('QUEEN', { id: 'QUEEN', kind: 'queen', x: cx, y: cy, r: Math.max(15, R * 0.085), label: 'QUEEN', sub: '총괄 지휘관' });
    nodes.set('MEM', { id: 'MEM', kind: 'mem', x: cx, y: cy + R * 0.42, r: Math.max(9, R * 0.05), label: 'SHARED MEMORY', sub: 'ReasoningBank' });

    DIVISIONS.forEach((d, i) => {
      const ang = -Math.PI / 2 + (i * TAU) / 8;
      const Rd = R * 0.6;
      const dx = cx + Math.cos(ang) * Rd;
      const dy = cy + Math.sin(ang) * Rd;
      nodes.set(d.id, { id: d.id, kind: 'div', x: dx, y: dy, r: Math.max(7, R * 0.042), label: d.short, sub: d.name, div: d, ang, color: d.color });

      const members = AGENTS.filter(a => a.div === d.id);
      const Ra = R * 0.95;
      const spread = W < 520 ? 3.1 : 3.4;   /* 도 단위 간격 */
      members.forEach((a, k) => {
        const off = (k - (members.length - 1) / 2) * (spread * Math.PI / 180);
        const ai = ang + off;
        const rr = Ra * (W < 520 ? 0.98 : 1);
        nodes.set(a.id, {
          id: a.id, kind: 'agent', x: cx + Math.cos(ai) * rr, y: cy + Math.sin(ai) * rr,
          r: Math.max(3.2, R * 0.021), agent: a, color: d.color, state: 'idle'
        });
      });
    });
    if (selected && nodes.has(selected)) selectedNode = nodes.get(selected);
  }

  let selectedNode = null;

  function edges() {
    const list = [];
    DIVISIONS.forEach(d => {
      list.push(['QUEEN', d.id, 1]);
      AGENTS.filter(a => a.div === d.id).forEach(a => list.push([d.id, a.id, 2]));
    });
    list.push(['QUEEN', 'MEM', 1]);
    if (topology === 'hierarchical-mesh') {
      DIVISIONS.forEach((d, i) => {
        const n = DIVISIONS[(i + 1) % 8];
        if (i % 2 === 0) list.push([d.id, n.id, 3]);
      });
    } else if (topology === 'mesh') {
      DIVISIONS.forEach((d, i) => {
        for (let k = 1; k <= 2; k++) list.push([d.id, DIVISIONS[(i + k) % 8].id, 3]);
      });
    }
    return list;
  }

  const edgeList = () => edges();

  /* ------------------------------------------------------------ 입자 */
  function spawn(fromId, toId, color, size) {
    if (reduce) return;
    const a = nodes.get(fromId), b = nodes.get(toId);
    if (!a || !b) return;
    particles.push({ a, b, t: 0, speed: 0.012 + Math.random() * 0.012, color: color || null, size: size || 1.6, born: performance.now() });
    if (particles.length > 260) particles.splice(0, particles.length - 260);
  }

  function wave(stage) {
    activeStage = stage;
    stageAgents = new Set((stage && stage.agents ? stage.agents : []).map(a => a.id));
    stageAgents.forEach(id => {
      const n = nodes.get(id);
      if (n) n.state = 'running';
    });
    const stageDivs = new Set((stage && stage.agents || []).map(a => a.div));
    DIVISIONS.forEach((d, i) => {
      if (!stageDivs.has(d.id)) return;
      setTimeout(() => spawn('QUEEN', d.id, null, 2.2), i * 34);
      setTimeout(() => {
        AGENTS.filter(a => a.div === d.id && stageAgents.has(a.id)).forEach((a, k) => spawn(d.id, a.id, null, 1.4));
      }, 180 + i * 20);
    });
    if (stage && stage.id === 'retrieve') memoryPulse = 1;
  }

  function done(agentId) {
    const n = nodes.get(agentId);
    if (n) n.state = 'done';
    spawn(agentId, 'MEM', null, 1.5);
    memoryPulse = Math.min(1, memoryPulse + 0.25);
  }

  function reset() {
    nodes.forEach(n => { if (n.kind === 'agent') n.state = 'idle'; });
    particles = [];
    stageAgents = new Set();
    activeStage = null;
    memoryPulse = 0;
  }

  /* ------------------------------------------------------------ 그리기 */
  function draw(now) {
    const C = colors();
    const time = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);

    /* 배경 그리드 (아주 옅게) */
    ctx.save();
    ctx.strokeStyle = C.dark ? 'rgba(255,255,255,.028)' : 'rgba(12,17,22,.032)';
    ctx.lineWidth = 0.6;
    const step = 34;
    for (let x = (W / 2) % step; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = (H / 2) % step; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.restore();

    /* 엣지 */
    const list = edgeList();
    ctx.lineWidth = 0.7;
    list.forEach(([from, to, w]) => {
      const a = nodes.get(from), b = nodes.get(to);
      if (!a || !b) return;
      const active = stageAgents.has(from) || stageAgents.has(to);
      ctx.strokeStyle = w === 3
        ? (C.dark ? 'rgba(118,144,255,.10)' : 'rgba(27,70,225,.09)')
        : active
          ? (C.dark ? 'rgba(118,144,255,.42)' : 'rgba(27,70,225,.3)')
          : (C.dark ? 'rgba(255,255,255,.07)' : 'rgba(12,17,22,.085)');
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const qx = mx + (a.y - b.y) * 0.045, qy = my + (b.x - a.x) * 0.045;
      ctx.quadraticCurveTo(qx, qy, b.x, b.y);
      ctx.stroke();
    });

    /* 기억 허브 글로우 */
    const mem = nodes.get('MEM');
    if (mem) {
      const p = 0.45 + Math.sin(time * 1.7) * 0.12 + memoryPulse * 0.4;
      const g = ctx.createRadialGradient(mem.x, mem.y, 0, mem.x, mem.y, mem.r * 5.2);
      g.addColorStop(0, C.dark ? `rgba(53,211,163,${0.30 * p})` : `rgba(0,146,107,${0.22 * p})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(mem.x, mem.y, mem.r * 5.2, 0, TAU); ctx.fill();
    }

    /* 노드 */
    nodes.forEach(n => {
      if (n.kind === 'queen') {
        const pulse = 1 + Math.sin(time * 2) * 0.04 + (running ? 0.05 : 0);
        ctx.save();
        const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 3.4);
        g.addColorStop(0, C.dark ? 'rgba(118,144,255,.36)' : 'rgba(27,70,225,.22)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 3.4 * pulse, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.fillStyle = C.dark ? '#eef1f5' : '#0c1116';
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, TAU); ctx.fill();
        ctx.fillStyle = C.dark ? '#0c1116' : '#ffffff';
        ctx.font = `600 ${Math.max(7, n.r * 0.72)}px ui-monospace, monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('Q', n.x, n.y + 0.5);
        ctx.fillStyle = C.muted;
        ctx.font = `600 ${Math.max(8, n.r * 0.44)}px ui-monospace, monospace`;
        ctx.fillText('QUEEN', n.x, n.y + n.r + 12);
        return;
      }

      if (n.kind === 'mem') {
        const s = n.r * 1.15;
        ctx.save();
        ctx.translate(n.x, n.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = C.mint;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
        ctx.restore();
        return;
      }

      if (n.kind === 'div') {
        const isActive = stageAgents.size > 0 && AGENTS.some(a => a.div === n.id && stageAgents.has(a.id));
        ctx.fillStyle = n.color;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, TAU); ctx.fill();
        if (isActive) {
          ctx.strokeStyle = n.color;
          ctx.globalAlpha = 0.35 + Math.sin(time * 3) * 0.2;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 5 + Math.sin(time * 3) * 2, 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = C.dark ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.95)';
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.42, 0, TAU); ctx.fill();
        if (W >= 520) {
          ctx.fillStyle = hovered === n.id ? C.ink : C.muted;
          ctx.font = `600 9.5px ${'-apple-system, "Malgun Gothic", system-ui, sans-serif'}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const lx = n.x + Math.cos(n.ang) * (n.r + 15);
          const ly = n.y + Math.sin(n.ang) * (n.r + 15);
          ctx.fillText(n.label, lx, ly);
        }
        return;
      }

      /* agent */
      const isStage = stageAgents.has(n.id);
      const done = n.state === 'done';
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r * (hoveredOnly(n) ? 1.7 : 1), 0, TAU);
      if (done) { ctx.fillStyle = n.color; ctx.globalAlpha = 0.95; }
      else if (n.state === 'running') { ctx.fillStyle = n.color; ctx.globalAlpha = 0.55 + Math.sin(time * 6 + n.x) * 0.35; }
      else { ctx.fillStyle = C.dark ? 'rgba(255,255,255,.22)' : 'rgba(12,17,22,.2)'; ctx.globalAlpha = 1; }
      ctx.fill();
      ctx.globalAlpha = 1;
      if (isStage && n.state === 'running') {
        ctx.strokeStyle = n.color; ctx.globalAlpha = 0.4; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 3.5, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
      }
      if (selected === n.id) {
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.8;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
      }
    });

    /* 입자 */
    particles = particles.filter(p => p.t < 1);
    particles.forEach(p => {
      p.t += p.speed;
      const e = 1 - Math.pow(1 - p.t, 2);
      const mx = (p.a.x + p.b.x) / 2 + (p.a.y - p.b.y) * 0.045;
      const my = (p.a.y + p.b.y) / 2 + (p.b.x - p.a.x) * 0.045;
      const x = (1 - e) * (1 - e) * p.a.x + 2 * (1 - e) * e * mx + e * e * p.b.x;
      const y = (1 - e) * (1 - e) * p.a.y + 2 * (1 - e) * e * my + e * e * p.b.y;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, TAU);
      ctx.fillStyle = p.color || (p.b.id === 'MEM' ? C.mint : C.accent);
      ctx.globalAlpha = 0.85 * Math.sin(Math.PI * Math.min(1, p.t));
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    memoryPulse *= 0.985;

    raf = requestAnimationFrame(draw);
  }

  function hoveredOnly(n) { return hovered === n.id; }

  /* ------------------------------------------------------------ 입력 */
  function hit(x, y) {
    let best = null, bd = 18 * 18;
    nodes.forEach(n => {
      const d = (n.x - x) ** 2 + (n.y - y) ** 2;
      const rr = Math.max(12, n.r + 8);
      if (d < Math.min(bd, rr * rr)) { bd = d; best = n; }
    });
    return best;
  }

  function pos(ev) {
    const rect = canvas.getBoundingClientRect();
    const p = ev.touches ? ev.touches[0] : ev;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  }

  function onMove(ev) {
    const { x, y } = pos(ev);
    const n = hit(x, y);
    hovered = n ? n.id : null;
    canvas.style.cursor = n && (n.kind !== 'mem') ? 'pointer' : 'default';
    const tip = opts.tip;
    if (tip) {
      if (n) {
        const label = n.kind === 'agent' ? `${n.agent.name}` : n.kind === 'div' ? n.div.name : n.kind === 'queen' ? 'QUEEN · 총괄 지휘관' : 'SHARED MEMORY';
        const sub = n.kind === 'agent' ? `${n.agent.id} · ${n.agent.role}` : n.kind === 'div' ? n.div.mission : n.kind === 'mem' ? 'Retrieve · Judge · Distill' : '토폴로지 선택';
        tip.innerHTML = `<b>${label.replace(/[<>&]/g, '')}</b><small>${sub.replace(/[<>&]/g, '')}</small>`;
        const rect = canvas.getBoundingClientRect();
        tip.style.left = `${x}px`;
        tip.style.top = `${y}px`;
        tip.hidden = false;
      } else tip.hidden = true;
    }
  }

  function onClick(ev) {
    const { x, y } = pos(ev);
    const n = hit(x, y);
    if (!n) { selected = null; selectedNode = null; opts.onSelect && opts.onSelect(null); return; }
    selected = n.id;
    if (opts.onSelect) opts.onSelect(n.kind === 'agent' ? n.agent : (n.kind === 'div' ? { division: n.div } : { kind: n.kind }));
  }

  function onLeave() { hovered = null; if (opts.tip) opts.tip.hidden = true; }

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('touchstart', (e) => { onMove(e); onClick(e); }, { passive: true });

  const ro = new ResizeObserver(() => layout());
  ro.observe(canvas.parentElement || canvas);

  layout();
  raf = requestAnimationFrame(draw);

  return {
    setTopology(t) { topology = t; },
    setRun(plan) { running = !!plan; reset(); },
    stage(stage) { wave(stage); },
    agentDone(id) { done(id); },
    agentRunning(id) { const n = nodes.get(id); if (n) { n.state = 'running'; stageAgents.add(id); } },
    stop() { running = false; },
    select(id) {
      selected = id;
      if (opts.onSelect && AGENT_MAP[id]) opts.onSelect(AGENT_MAP[id]);
    },
    reset,
    relayout: layout,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('mouseleave', onLeave);
    }
  };
}
