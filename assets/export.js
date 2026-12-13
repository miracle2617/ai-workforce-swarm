/* ==========================================================================
   export.js — Markdown / HTML 내보내기 (문서 모델 → 텍스트)
   ========================================================================== */

import { esc } from './render.js';

const won = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');

export function buildMarkdown(doc, wb, deck, gates) {
  const L = [];
  L.push(`# ${doc.title}`);
  if (doc.subtitle) L.push(`\n> ${doc.subtitle}`);
  L.push('');
  L.push((doc.meta || []).map(m => `**${m[0]}** ${m[1]}`).join(' · '));
  L.push('');
  let h1 = 0;
  (doc.blocks || []).forEach(b => {
    switch (b.type) {
      case 'h1': h1++; L.push(`\n## ${String(h1).padStart(2, '0')}. ${b.text}\n`); break;
      case 'h2': L.push(`\n### ${b.text}\n`); break;
      case 'p': L.push(`${b.text}\n`); break;
      case 'bullets': (b.items || []).forEach(i => L.push(`- ${i}`)); L.push(''); break;
      case 'numbers': (b.items || []).forEach((i, k) => L.push(`${k + 1}. ${i}`)); L.push(''); break;
      case 'note': L.push(`> ${b.text}\n`); break;
      case 'table': {
        if (b.caption) L.push(`\n*${b.caption}*\n`);
        L.push(`| ${(b.head || []).join(' | ')} |`);
        L.push(`| ${(b.head || []).map((_, i) => (b.num || []).includes(i) ? '---:' : '---').join(' | ')} |`);
        (b.rows || []).forEach(r => {
          const cells = Array.isArray(r) ? r : r.cells;
          L.push(`| ${cells.map(c => String(c === '' || c === undefined ? '—' : c)).join(' | ')} |`);
        });
        L.push('');
        break;
      }
      case 'kpi':
        L.push('');
        (b.items || []).forEach(i => L.push(`- **${i.label}**: ${i.value}${i.hint ? ` (${i.hint})` : ''}`));
        L.push('');
        break;
      case 'chart': {
        L.push(`\n*${b.caption || '차트'}*`);
        L.push(`| 구분 | ${(b.spec.series || []).map(s => s.name).join(' | ')} |`);
        L.push(`| --- | ${(b.spec.series || []).map(() => '---:').join(' | ')} |`);
        (b.spec.categories || []).forEach((c, i) => L.push(`| ${c} | ${(b.spec.series || []).map(s => won(s.values[i])).join(' | ')} |`));
        L.push('');
        break;
      }
      case 'code': L.push('```' + (b.lang || '') + '\n' + b.text + '\n```\n'); break;
      case 'checklist':
        L.push('');
        (b.rows || []).forEach(r => L.push(`- [ ] ${r.task} — ${r.owner} (${r.due})`));
        L.push('');
        break;
      case 'letter': L.push(`\n**${b.subject}**\n\n\`\`\`\n${b.text}\n\`\`\`\n`); break;
      case 'gatesummary':
        if (gates && gates.gates) {
          L.push('\n| 게이트 | 점수 | 판정 |');
          L.push('| --- | ---: | --- |');
          gates.gates.forEach(g => L.push(`| ${g.name} | ${g.score} | ${g.score >= 90 ? '통과' : g.score >= 80 ? '조건부' : '보류'} |`));
          L.push(`\n**총점 ${gates.total}/100**\n`);
        }
        break;
      case 'memoryApplied':
        L.push('\n---\n**공유 메모리 반영**\n');
        (b.items || []).forEach(t => L.push(`- ${t}`));
        L.push('');
        break;
      default: break;
    }
  });
  L.push('\n---\n');
  L.push(`**출처**: ${(doc.sources || []).map(s => `${s.label} (${s.note})`).join(' · ')}`);
  L.push(`\n**가정**: ${(doc.assumptions || []).map(a => `${a.item} ${a.value} — ${a.basis}`).join(' · ')}`);
  if (wb) {
    L.push('\n---\n');
    L.push(`## 첨부 — ${wb.title} (Excel)`);
    wb.sheets.forEach(s => {
      L.push(`\n### ${s.name}`);
      L.push(`| ${s.columns.map(c => c.label).join(' | ')} |`);
      L.push(`| ${s.columns.map(() => '---').join(' | ')} |`);
      s.rows.forEach(r => L.push(`| ${r.map(c => (c && typeof c === 'object' ? (c.v !== undefined ? c.v : '수식') : c)).join(' | ')} |`));
    });
  }
  if (deck) {
    L.push('\n---\n');
    L.push(`## 발표자료 (${deck.slides.length}장)`);
    deck.slides.forEach((s, i) => {
      L.push(`\n### ${i + 1}. ${s.title}`);
      if (s.subtitle) L.push(s.subtitle);
      if (s.caption) L.push(`*${s.caption}*`);
      (s.bullets || []).forEach(b => L.push(`- ${b}`));
    });
  }
  L.push(`\n\n<sub>AI Workforce Swarm · 64인 직원 군단 · ${new Date().toLocaleString('ko-KR')}</sub>`);
  return L.join('\n');
}

const CSS = `
:root{--ink:#14181f;--body:#2b333c;--muted:#6a7480;--line:#e2e0da;--accent:#1b46e1;--soft:#f2f5fd}
*{box-sizing:border-box}
body{margin:0;background:#f0efec;color:var(--body);font-family:-apple-system,"Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;line-height:1.75;font-size:15px}
.page{max-width:900px;margin:0 auto;background:#fff;padding:64px 68px 80px;box-shadow:0 20px 50px -30px rgba(0,0,0,.3)}
.kicker{font-family:ui-monospace,monospace;font-size:11px;letter-spacing:.18em;color:var(--accent);font-weight:700;text-transform:uppercase}
h1.title{font-size:36px;line-height:1.22;letter-spacing:-.035em;margin:12px 0 10px;color:var(--ink)}
.sub{font-size:16px;color:var(--muted);margin:0 0 22px}
.meta{display:flex;flex-wrap:wrap;gap:6px 22px;border-top:1px solid var(--line);padding-top:14px;font-size:11.5px;color:var(--muted)}
.meta b{color:var(--ink);font-weight:600}
h2{font-size:20px;letter-spacing:-.02em;margin:40px 0 12px;padding-top:14px;border-top:1px solid var(--line);color:var(--ink);display:flex;gap:10px;align-items:baseline}
h2 .num{font-family:ui-monospace,monospace;font-size:11px;color:var(--accent)}
h3{font-size:15px;margin:22px 0 8px;color:var(--ink)}
p{margin:9px 0}
ul{margin:8px 0;padding-left:18px}
li{margin:4px 0}
.note{background:var(--soft);border-left:3px solid var(--accent);padding:11px 14px;border-radius:8px;margin:14px 0;font-size:13.5px}
.note.warn{background:#fdf3e6;border-color:#b45309}
.note.mint{background:#e6f5ef;border-color:#00926b}
table{width:100%;border-collapse:collapse;font-size:12.5px;margin:12px 0 18px}
caption{caption-side:top;text-align:left;font-size:11px;color:var(--muted);padding-bottom:6px;font-weight:600}
th{text-align:left;font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);padding:8px 10px;border-bottom:1.5px solid var(--ink);background:#f7f8fa}
td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
tr:nth-child(even) td{background:#fcfcfb}
td.num,th.num{text-align:right;font-family:ui-monospace,monospace}
tr.total td{font-weight:700;background:var(--soft);border-top:1px solid var(--ink)}
.kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0}
.kpi div{border:1px solid var(--line);border-radius:10px;padding:12px}
.kpi .k{font-size:10.5px;color:var(--muted);font-weight:600}
.kpi .v{font-size:20px;font-weight:700;font-family:ui-monospace,monospace;margin-top:2px}
.kpi .h{font-size:10px;color:#98a1ac}
pre{background:#0f141b;color:#dbe4f0;padding:14px 16px;border-radius:10px;overflow-x:auto;font-family:ui-monospace,monospace;font-size:12px;line-height:1.7}
pre .cmt{color:#6b7d93}
.check{border:1px solid var(--line);border-radius:10px;overflow:hidden;margin:12px 0}
.check div.row{display:grid;grid-template-columns:22px 1fr 100px 80px;gap:8px;padding:8px 12px;border-bottom:1px solid #efede8;font-size:12.5px;align-items:center}
.check div.row:last-child{border-bottom:0}
.box{width:12px;height:12px;border:1.4px solid var(--muted);border-radius:3px}
.own{font-size:10.5px;color:var(--muted)}
.due{font-family:ui-monospace,monospace;font-size:10.5px;color:var(--accent)}
.wm{font-size:10.5px;color:#98a1ac;border-top:1px solid var(--line);margin-top:36px;padding-top:12px}
.bar{height:4px;background:var(--line);border-radius:3px;overflow:hidden;margin-top:4px}
.bar i{display:block;height:100%;background:var(--accent)}
.chart{margin:16px 0}
@media print{body{background:#fff}.page{box-shadow:none;padding:0;max-width:none}h2{page-break-after:avoid}table{page-break-inside:auto}tr{page-break-inside:avoid}}
@media (max-width:700px){.page{padding:26px 20px 40px}h1.title{font-size:25px}h2{font-size:17px}}
`;

export function buildHtmlDoc(doc, gates) {
  const body = [];
  body.push(`<div class="kicker">${esc(doc.kicker || '')}</div>`);
  body.push(`<h1 class="title">${esc(doc.title)}</h1>`);
  body.push(`<p class="sub">${esc(doc.subtitle || '')}</p>`);
  body.push(`<div class="meta">${(doc.meta || []).map(m => `<span><b>${esc(m[0])}</b> ${esc(m[1])}</span>`).join('')}</div>`);
  let h1 = 0, gateDone = false;
  (doc.blocks || []).forEach(b => {
    switch (b.type) {
      case 'h1': h1++; body.push(`<h2><span class="num">${String(h1).padStart(2, '0')}</span><span>${esc(b.text)}</span></h2>`); break;
      case 'h2': body.push(`<h3>${esc(b.text)}</h3>`); break;
      case 'p': body.push(`<p>${esc(b.text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')}</p>`); break;
      case 'bullets': body.push(`<ul>${(b.items || []).map(i => `<li>${esc(i).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')}</li>`).join('')}</ul>`); break;
      case 'numbers': body.push(`<ol>${(b.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ol>`); break;
      case 'note': body.push(`<div class="note ${esc(b.tone || '')}">${esc(b.text)}</div>`); break;
      case 'table': {
        const cells = (b.head || []).map((h, i) => `<th class="${(b.num || []).includes(i) ? 'num' : ''}">${esc(h)}</th>`).join('');
        const rows = (b.rows || []).map(r => {
          const cs = Array.isArray(r) ? r : r.cells;
          const cls = (!Array.isArray(r) && r.cls) ? ` class="${r.cls}"` : '';
          return `<tr${cls}>${cs.map((c, i) => `<td class="${(b.num || []).includes(i) ? 'num' : ''}">${esc(c === '' || c === undefined ? '—' : c)}</td>`).join('')}</tr>`;
        }).join('');
        body.push(`<table>${b.caption ? `<caption>${esc(b.caption)}</caption>` : ''}<thead><tr>${cells}</tr></thead><tbody>${rows}</tbody></table>`);
        break;
      }
      case 'kpi': body.push(`<div class="kpi">${(b.items || []).map(i => `<div><div class="k">${esc(i.label)}</div><div class="v">${esc(i.value)}</div><div class="h">${esc(i.hint || '')}</div></div>`).join('')}</div>`); break;
      case 'chart': {
        const max = Math.max(...(b.spec.series || []).flatMap(s => s.values.map(Number)), 1);
        body.push(`<div class="chart"><table><caption>${esc(b.caption || '')}</caption><thead><tr><th>구분</th>${(b.spec.series || []).map(s => `<th class="num">${esc(s.name)}</th>`).join('')}<th></th></tr></thead><tbody>
          ${(b.spec.categories || []).map((c, i) => `<tr><td>${esc(c)}</td>${(b.spec.series || []).map(s => `<td class="num">${won(s.values[i])}</td>`).join('')}<td style="width:38%"><div class="bar"><i style="width:${(Number(b.spec.series[0].values[i]) / max * 100).toFixed(1)}%"></i></div></td></tr>`).join('')}
        </tbody></table></div>`);
        break;
      }
      case 'code': body.push(`<pre>${String(b.text).split('\n').map(l => `<span class="${/^\s*#|^\s*"""/.test(l) ? 'cmt' : ''}">${esc(l) || ' '}</span>`).join('\n')}</pre>`); break;
      case 'checklist': body.push(`<div class="check">${(b.rows || []).map(r => `<div class="row"><span class="box"></span><span>${esc(r.task)}</span><span class="own">${esc(r.owner)}</span><span class="due">${esc(r.due)}</span></div>`).join('')}</div>`); break;
      case 'letter': body.push(`<div class="note"><b>${esc(b.subject)}</b><pre style="background:transparent;color:inherit;padding:8px 0">${esc(b.text)}</pre></div>`); break;
      case 'gatesummary':
        if (!gateDone && gates) {
          gateDone = true;
          body.push(`<table><caption>게이트 요약 (총점 ${gates.total}/100)</caption><thead><tr><th>게이트</th><th class="num">점수</th><th>판정</th></tr></thead><tbody>
            ${gates.gates.map(g => `<tr><td>${esc(g.name)}</td><td class="num">${g.score}</td><td>${g.score >= 90 ? '통과' : g.score >= 80 ? '조건부' : '보류'}</td></tr>`).join('')}
          </tbody></table>`);
        }
        break;
      case 'memoryApplied': body.push(`<div class="note mint"><b>SHARED MEMORY</b><ul>${(b.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`); break;
      default: break;
    }
  });
  body.push(`<div class="wm">출처: ${esc((doc.sources || []).map(s => `${s.label} (${s.note})`).join(' · '))}<br>가정: ${esc((doc.assumptions || []).map(a => `${a.item} ${a.value} — ${a.basis}`).join(' · '))}<br>AI Workforce Swarm · 64인 직원 군단 · ${new Date().toLocaleString('ko-KR')}</div>`);

  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)}</title><style>${CSS}</style></head>
<body><div class="page">${body.join('\n')}</div></body></html>`;
}
