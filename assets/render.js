/* ==========================================================================
   render.js — 산출물 HTML 렌더링 (모든 동적 텍스트 이스케이프), 인라인 편집 경로
   모든 사용자/모델 텍스트는 escape()를 거친 뒤 삽입한다. innerHTML 조립 시
   신뢰할 수 없는 문자열은 절대 그대로 넣지 않는다.
   ========================================================================== */

export function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function md(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)(#[^\s<]+)/g, '$1<span class="tag">$2</span>');
}

function pic(spec, w, h) {
  const cats = (spec.categories || []).map(String);
  const series = (spec.series || []).filter(s => s && s.values && s.values.length);
  if (!cats.length || !series.length) return '';
  const padL = 44, padR = 14, padT = 16, padB = 34;
  const W = w || 640, H = h || 260;
  const iw = W - padL - padR, ih = H - padT - padB;
  const maxV = Math.max(...series.flatMap(s => s.values.map(v => Number(v) || 0)), 1);
  const minV = Math.min(0, ...series.flatMap(s => s.values.map(v => Number(v) || 0)));
  const range = maxV - minV || 1;
  const y = v => padT + ih - ((Number(v) - minV) / range) * ih;
  const bandW = iw / cats.length;
  const colors = ['#1b46e1', '#0e7490', '#047857', '#b45309', '#9d174d'];

  let g = '';
  /* 그리드 */
  for (let i = 0; i <= 4; i++) {
    const gv = minV + (range * i) / 4;
    const gy = y(gv);
    g += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="currentColor" stroke-opacity=".1"/>`;
    g += `<text x="${padL - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" font-size="9" fill="currentColor" opacity=".45">${shortNum(gv)}</text>`;
  }
  /* 막대 */
  const bw = Math.min(46, (bandW * 0.62) / series.length);
  cats.forEach((c, i) => {
    const cx = padL + bandW * i + bandW / 2;
    series.forEach((s, si) => {
      const v = Number(s.values[i]) || 0;
      const x = cx - (bw * series.length) / 2 + si * bw + 2;
      const top = y(Math.max(v, 0)), bottom = y(Math.min(v, 0));
      const fill = s.color ? (String(s.color).startsWith('#') ? s.color : '#' + String(s.color)) : colors[si % colors.length];
      g += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${Math.max(1, bottom - top).toFixed(1)}" rx="2.5" fill="${fill}" opacity=".92"/>`;
      if (series.length === 1) {
        g += `<text x="${(x + (bw - 4) / 2).toFixed(1)}" y="${(top - 5).toFixed(1)}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".6">${shortNum(v)}</text>`;
      }
    });
    const label = c.length > 7 ? c.slice(0, 6) + '…' : c;
    g += `<text x="${cx.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity=".55">${esc(label)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title || '차트')}" style="color:inherit;max-width:${W}px">${g}</svg>`;
}

function shortNum(v) {
  const n = Number(v) || 0;
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(a >= 1e9 ? 0 : 1) + '억';
  if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e6 ? 0 : 1) + '만';
  return String(Math.round(n));
}

/* ------------------------------------------------------------- 문서 */
export function renderDoc(doc, opts = {}) {
  if (!doc) return '';
  const editable = opts.editable ? ' contenteditable="true" spellcheck="false"' : '';
  const path = (p) => (opts.editable ? ` data-path="${p}"` : '');
  let h1n = 0;

  const head = `
    <header class="doc-head">
      <div class="doc-kicker">${esc(doc.kicker || '')}</div>
      <h1 class="doc-title"${path('title')}${editable}>${esc(doc.title)}</h1>
      <p class="doc-sub"${path('subtitle')}${editable}>${esc(doc.subtitle || '')}</p>
      <div class="doc-meta">${(doc.meta || []).map(m => `<span><b>${esc(m[0])}</b> ${esc(m[1])}</span>`).join('')}</div>
    </header>`;

  let gatesRendered = false;
  const body = (doc.blocks || []).map((b, i) => {
    switch (b.type) {
      case 'h1':
        h1n++;
        return `<h2 class="doc-h1"${path(`blocks.${i}.text`)}${editable}><span class="num">${String(h1n).padStart(2, '0')}</span><span>${esc(b.text)}</span></h2>`;
      case 'h2':
        return `<h3 class="doc-h2"${path(`blocks.${i}.text`)}${editable}>${esc(b.text)}</h3>`;
      case 'p':
        return `<p class="doc-p"${path(`blocks.${i}.text`)}${editable}>${md(b.text)}</p>`;
      case 'bullets':
        return `<ul class="doc-ul">${(b.items || []).map((it, k) =>
          `<li${path(`blocks.${i}.items.${k}`)}${editable}>${md(it)}</li>`).join('')}</ul>`;
      case 'numbers':
        return `<ol class="doc-ol">${(b.items || []).map((it, k) =>
          `<li${path(`blocks.${i}.items.${k}`)}${editable}>${md(it)}</li>`).join('')}</ol>`;
      case 'note':
        return `<div class="doc-note ${esc(b.tone || '')}"${path(`blocks.${i}.text`)}${editable}>${md(b.text)}</div>`;
      case 'table': {
        const numCols = b.num || [];
        const th = (b.head || []).map((h, k) => `<th class="${numCols.includes(k) ? 'num' : ''}">${esc(h)}</th>`).join('');
        const rows = (b.rows || []).map((r, ri) => {
          const cells = Array.isArray(r) ? r : r.cells;
          const cls = (!Array.isArray(r) && r.cls) ? ` class="${r.cls}"` : '';
          return `<tr${cls}>${cells.map((c, ci) =>
            `<td class="${numCols.includes(ci) ? 'num' : ''}"${path(`blocks.${i}.rows.${ri}.${ci}`)}${editable}>${md(c === undefined || c === null || c === '' ? '—' : c)}</td>`).join('')}</tr>`;
        }).join('');
        return `<div class="doc-table-wrap"><table class="doc-table">
          ${b.caption ? `<caption${path(`blocks.${i}.caption`)}${editable}>${esc(b.caption)}</caption>` : ''}
          <thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
      }
      case 'kpi':
        return `<div class="doc-kpi">${(b.items || []).map((it, k) => `
          <div class="doc-kpi-item">
            <div class="k">${esc(it.label)}</div>
            <div class="v"${path(`blocks.${i}.items.${k}.value`)}${editable}>${esc(it.value)}</div>
            <div class="h">${esc(it.hint || '')}</div>
          </div>`).join('')}</div>`;
      case 'chart':
        return `<figure class="doc-chart">${pic(b.spec, 640, 250)}
          <figcaption class="cap"${path(`blocks.${i}.caption`)}${editable}>${esc(b.caption || '')}</figcaption>
        </figure>`;
      case 'code': {
        const lines = String(b.text || '').split('\n').map(ln =>
          `<div class="${/^\s*#|^\s*"""/.test(ln) ? 'cmt' : ''}">${esc(ln) || ' '}</div>`).join('');
        return `<pre class="doc-code"${path(`blocks.${i}.text`)}${editable}>${lines}</pre>`;
      }
      case 'checklist': {
        const showDone = !!b.showDone;
        const head = `<div class="doc-check-row doc-check-head"><span></span><span>과제</span><span>담당</span>${showDone ? '<span>완료 기준</span>' : ''}<span>기한</span></div>`;
        const rows = (b.rows || []).map((r, k) => `
          <div class="doc-check-row">
            <span class="box"></span>
            <span${path(`blocks.${i}.rows.${k}.task`)}${editable}>${esc(r.task)}</span>
            <span class="own"${path(`blocks.${i}.rows.${k}.owner`)}${editable}>${esc(r.owner)}</span>
            ${showDone ? `<span class="own">${esc(r.done ? '완료' : '산출물 확인')}</span>` : ''}
            <span class="due"${path(`blocks.${i}.rows.${k}.due`)}${editable}>${esc(r.due)}</span>
          </div>`).join('');
        return `<div class="doc-check"><div class="doc-check-row doc-check-head" style="grid-template-columns:22px 1fr ${showDone ? '92px 84px 84px' : '92px 84px'}"><span></span><span>과제</span><span>담당</span>${showDone ? '<span>완료 기준</span>' : ''}<span>기한</span></div>${rows}</div>`;
      }
      case 'letter':
        return `<div class="doc-note" style="background:var(--elev-2);border-left-color:var(--muted)">
          <div style="font-size:10.5px;letter-spacing:.06em;color:var(--muted);font-weight:700">받는 사람 · ${esc(b.to || '수신자')}</div>
          <div style="font-weight:700;margin:4px 0 8px"${path(`blocks.${i}.subject`)}${editable}>${esc(b.subject)}</div>
          <div style="white-space:pre-line;font-size:12.5px;line-height:1.75"${path(`blocks.${i}.text`)}${editable}>${esc(b.text)}</div>
        </div>`;
      case 'gatesummary': {
        if (gatesRendered) return '';
        gatesRendered = true;
        const gates = opts.gates;
        if (!gates || !gates.gates) return `<p class="doc-p">게이트 채점 대기 중입니다.</p>`;
        const rows = gates.gates.map(g => `<tr><td>${esc(g.name)}</td><td class="num">${g.score}</td><td>${g.score >= 90 ? '통과' : g.score >= 80 ? '조건부' : '보류'}</td><td>${esc((g.findings.find(f => f.level !== 'pass') || g.findings[0] || {}).text || '—')}</td></tr>`).join('');
        return `<div class="doc-table-wrap"><table class="doc-table"><caption>표 13. 게이트 요약 (총점 ${gates.total}/100)</caption>
          <thead><tr><th>게이트</th><th class="num">점수</th><th>판정</th><th>주요 소견</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      }
      case 'memoryApplied':
        return `<div class="doc-mem"><div class="hd">SHARED MEMORY — 이번 작업에 반영된 학습</div>
          <ul style="margin:0;padding-left:16px">${(b.items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
      default:
        return '';
    }
  }).join('');

  const foot = `
    <footer class="doc-foot">
      <div><b>출처</b> ${(doc.sources || []).map(s => `${esc(s.label)} (${esc(s.note)})`).join(' · ')}</div>
      <div style="margin-top:5px"><b>가정</b> ${(doc.assumptions || []).map(a => `${esc(a.item)} ${esc(a.value)} — ${esc(a.basis)}`).join(' · ')}</div>
      <div style="margin-top:5px">AI Workforce Swarm · 64인 직원 군단 · 생성 ${new Date().toLocaleString('ko-KR')} · 이 문서는 편집 가능하며 수치는 근거 확인 후 확정하세요.</div>
    </footer>`;

  return head + `<div class="doc-body">${body}</div>` + foot;
}

/* ---------------------------------------------------------- 워크북 미리보기 */
export function renderWorkbook(wb, sheetIndex = 0) {
  if (!wb) return '';
  const s = wb.sheets[sheetIndex];
  if (!s) return '';
  const cell = v => {
    if (v && typeof v === 'object') {
      if ('v' in v) return v.v;
      if ('f' in v) return '＝';
      return '';
    }
    return v;
  };
  const head = s.columns.map(c => `<th>${esc(c.label)}</th>`).join('');
  const rows = s.rows.map(r => `<tr>${r.map((v, i) => {
    const val = cell(v);
    const isNum = typeof val === 'number' || (typeof val === 'string' && /^-?[\d,.]+%?$/.test(val));
    return `<td class="${isNum ? 'num' : ''}">${esc(typeof val === 'number' ? val.toLocaleString('ko-KR') : val)}</td>`;
  }).join('')}</tr>`).join('');
  const chart = s.chart && (s.chart.series || []).length ? `<figure class="doc-chart">${pic(s.chart, 620, 220)}<figcaption class="cap">${esc(s.chart.title || '')} — Excel 네이티브 차트로 저장됩니다.</figcaption></figure>` : '';
  return `<div class="wb-preview">
    <h1 class="doc-title" style="font-size:24px">${esc(wb.title)}</h1>
    <div class="doc-meta"><span><b>시트</b> ${wb.sheets.map((x, i) => `<span class="wbtag" data-sheet="${i}" style="cursor:pointer;margin-right:8px;${i === sheetIndex ? 'color:var(--accent);font-weight:700' : ''}">${esc(x.name)}</span>`).join('')}</span></div>
    ${s.note ? `<div class="doc-note">${esc(s.note)}</div>` : ''}
    <div class="doc-table-wrap"><table class="doc-table"><caption>${esc(s.title || s.name)}</caption>
      <thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    ${chart}
    <div class="doc-foot">수식으로 저장됩니다: 금액 = 수량 × 단가, 비중 = 금액 ÷ 합계, 합계 = SUM(). Excel에서 값을 바꾸면 자동 재계산됩니다.</div>
  </div>`;
}

/* -------------------------------------------------------- 발표자료 미리보기 */
export function renderDeck(deck) {
  if (!deck) return '';
  const slides = deck.slides.map((s, i) => {
    const inner = (() => {
      if (s.kind === 'cover') return `<div class="s-cover"><div class="s-kicker">${esc((s.meta || ''))}</div><h3>${esc(s.title)}</h3><p>${esc(s.subtitle || '')}</p></div>`;
      if (s.kind === 'closing') return `<div class="s-cover"><h3>${esc(s.title)}</h3><p>${esc(s.subtitle || '')}</p><div class="s-kicker" style="margin-top:14px">${esc(s.meta || '')}</div></div>`;
      if (s.kind === 'table') {
        const th = (s.head || []).map(h => `<th>${esc(h)}</th>`).join('');
        const rows = (s.rows || []).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
        return `<h3>${esc(s.title)}</h3>${s.caption ? `<p class="s-cap">${esc(s.caption)}</p>` : ''}<table class="s-tbl"><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table>`;
      }
      if (s.kind === 'chart') return `<h3>${esc(s.title)}</h3>${s.caption ? `<p class="s-cap">${esc(s.caption)}</p>` : ''}<div class="s-chart">${pic(s.spec, 460, 190)}</div>${(s.bullets || []).map(b => `<p class="s-b">• ${esc(b)}</p>`).join('')}`;
      return `<h3>${esc(s.title)}</h3>${s.lead ? `<p class="s-cap">${esc(s.lead)}</p>` : ''}${(s.bullets || []).map(b => `<p class="s-b">• ${esc(b)}</p>`).join('')}${(s.kpis || []).length ? `<div class="s-kpis">${s.kpis.map(k => `<div><span>${esc(k.label)}</span><b>${esc(k.value)}</b></div>`).join('')}</div>` : ''}`;
    })();
    return `<div class="slide ${s.kind}"><div class="slide-no">${String(i + 1).padStart(2, '0')}</div>${inner}</div>`;
  }).join('');
  return `<div class="deck-preview"><h1 class="doc-title" style="font-size:24px">${esc(deck.title)}</h1>
    <p class="doc-sub">${deck.slides.length}장 · PowerPoint(.pptx)로 내보내면 슬라이드별로 편집할 수 있습니다.</p>
    <div class="slides">${slides}</div></div>`;
}

/* --------------------------------------------------------- 편집 경로 헬퍼 */
export function setByPath(root, path, value) {
  const parts = String(path).split('.');
  let node = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = /^\d+$/.test(parts[i]) ? parseInt(parts[i], 10) : parts[i];
    node = node[k];
    if (node === undefined || node === null) return false;
  }
  const last = parts[parts.length - 1];
  const key = /^\d+$/.test(last) ? parseInt(last, 10) : last;
  if (Array.isArray(node) && typeof key === 'number') node[key] = value;
  else if (typeof node === 'object') node[key] = value;
  else return false;
  return true;
}

export function getByPath(root, path) {
  const parts = String(path).split('.');
  let node = root;
  for (const p of parts) {
    const k = /^\d+$/.test(p) ? parseInt(p, 10) : p;
    node = node ? node[k] : undefined;
  }
  return node;
}
