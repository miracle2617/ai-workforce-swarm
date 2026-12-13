/* ==========================================================================
   docx.js — 산출물 문서 모델 → 편집 가능한 Word(.docx)
   표는 w:tbl, 차트는 c:chart(네이티브), 글자는 전부 문단/런. 이미지로 굽지 않는다.
   외부 라이브러리 없음 (ooxml.js ZIP + charts.js).
   ========================================================================== */

const O = () => window.OOXML;
const CH = () => window.OOXMLCharts;

const A4W = 11906, A4H = 16838;
const MARGIN_V = 1417, MARGIN_H = 1247;
const CW = A4W - MARGIN_H * 2;

const C = {
  ink: '14181F', body: '2B333C', muted: '6A7480', faint: '8B95A1',
  line: 'E2E0DA', accent: '1B46E1', accentSoft: 'EEF1FB', soft: 'F6F7F9',
  zebra: 'FAFAF8', mint: '00926B', mintSoft: 'E6F5EF', amber: 'B45309', amberSoft: 'FDF3E6'
};
const FONT = '맑은 고딕';
const MONO = 'Consolas';

function esc(s) { return O().esc(s); }

function rPr(o = {}) {
  const sz = Math.round((o.size || 9.8) * 2);
  const font = o.mono ? MONO : FONT;
  let s = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`;
  if (o.b) s += '<w:b/><w:bCs/>';
  if (o.i) s += '<w:i/><w:iCs/>';
  if (o.u) s += '<w:u w:val="single"/>';
  if (o.color) s += `<w:color w:val="${o.color}"/>`;
  if (o.spacing) s += `<w:spacing w:val="${o.spacing}"/>`;
  if (o.shd) s += `<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>`;
  s += `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  if (o.mono) s += '<w:noProof/>';
  s += '<w:lang w:val="ko-KR" w:eastAsia="ko-KR"/>';
  return s;
}

function runs(text, o = {}) {
  return String(text === null || text === undefined ? '' : text)
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(x => x !== '')
    .map(part => {
      const bold = /^\*\*[^*]+\*\*$/.test(part);
      const t = bold ? part.slice(2, -2) : part;
      if (!t) return '';
      return `<w:r><w:rPr>${rPr(Object.assign({}, o, { b: o.b || bold }))}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
    }).join('');
}

function para(text, o = {}) {
  let pPr = '<w:pPr>';
  if (o.pb) pPr += '<w:pageBreakBefore/>';
  if (o.keepNext) pPr += '<w:keepNext/><w:keepLines/>';
  if (o.numId) pPr += `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${o.numId}"/></w:numPr>`;
  pPr += `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 120}" w:line="${o.line ?? 300}" w:lineRule="auto"/>`;
  if (o.ind !== undefined) pPr += `<w:ind w:left="${o.ind}" w:hanging="${o.hanging || 0}"/>`;
  if (o.align) pPr += `<w:jc w:val="${o.align}"/>`;
  if (o.bdr) pPr += `<w:pBdr><w:top w:val="single" w:sz="6" w:space="6" w:color="${o.bdr}"/></w:pBdr>`;
  if (o.keepNext) pPr += '<w:keepNext/>';
  pPr += '</w:pPr>';
  return `<w:p>${pPr}${runs(text, o)}</w:p>`;
}

function spacer(h) {
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${h}" w:lineRule="exact"/></w:pPr></w:p>`;
}

function pageBreak() {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function cell(text, o = {}) {
  const w = o.w || 1000;
  const hasBorder = o.border !== false;
  let tcPr = `<w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>`;
  tcPr += `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(side => {
    if (!hasBorder) return `<w:${side} w:val="none" w:sz="0" w:color="auto"/>`;
    if (side === 'bottom') return `<w:bottom w:val="single" w:sz="${o.total ? 12 : 4}" w:color="${o.total ? C.ink : C.line}"/>`;
    return `<w:${side} w:val="none" w:sz="0" w:color="auto"/>`;
  }).join('')}</w:tcBorders>`;
  if (o.fill) tcPr += `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`;
  tcPr += `<w:vAlign w:val="${o.valign || 'center'}"/></w:tcPr>`;
  const p = `<w:p><w:pPr><w:spacing w:before="${o.before ?? 40}" w:after="${o.after ?? 40}" w:line="264" w:lineRule="auto"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${runs(text, {
    size: o.size || 8.6, color: o.color || C.body, b: o.b, mono: o.mono
  })}</w:p>`;
  return `<w:tc>${tcPr}${p}</w:tc>`;
}

function tableBlock(b, extra = {}) {
  const head = b.head || [];
  const n = head.length || 1;
  const numCols = b.num || [];
  const firstW = n >= 5 ? Math.round(CW * 0.2) : Math.round(CW * 0.26);
  const restW = Math.floor((CW - firstW) / Math.max(1, n - 1));
  const widths = head.map((_, i) => (i === 0 ? firstW : restW));
  const rows = b.rows || [];

  const headXml = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${head.map((h, i) =>
    cell(h, { w: widths[i], fill: C.accentSoft, b: true, color: C.accent, size: 8, align: numCols.includes(i) ? 'right' : 'left' })).join('')}</w:tr>`;

  const bodyXml = rows.map((r, ri) => {
    const cells = Array.isArray(r) ? r : r.cells;
    const isTotal = !Array.isArray(r) && r.cls === 'total';
    const fill = isTotal ? C.accentSoft : ri % 2 === 1 ? C.zebra : null;
    return `<w:tr>${cells.map((c, i) =>
      cell(c === '' || c === null || c === undefined ? '—' : c, {
        w: widths[i] || restW, fill, b: isTotal, total: isTotal,
        align: numCols.includes(i) ? 'right' : 'left',
        size: 8.4, color: isTotal ? C.ink : C.body, mono: numCols.includes(i)
      })).join('')}</w:tr>`;
  }).join('');

  const caption = b.caption
    ? para(b.caption, { size: 8, color: C.muted, b: true, after: 60, keepNext: true })
    : '';

  return caption + `<w:tbl><w:tblPr><w:tblW w:w="${CW}" w:type="dxa"/>
    <w:tblBorders><w:top w:val="none" w:sz="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:color="auto"/>
    <w:bottom w:val="none" w:sz="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:color="auto"/>
    <w:insideH w:val="none" w:sz="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:color="auto"/></w:tblBorders>
    <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/>
    <w:bottom w:w="80" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${headXml}${bodyXml}</w:tbl>` + spacer(160);
}

function shadedBox(innerXml, o = {}) {
  const fill = o.fill || C.soft;
  return `<w:tbl><w:tblPr><w:tblW w:w="${CW}" w:type="dxa"/>
    <w:tblBorders><w:top w:val="none"/><w:left w:val="${o.leftBar ? 'single' : 'none'}" w:sz="${o.leftBar ? 24 : 0}" w:color="${o.barColor || C.accent}"/>
    <w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>
    <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="200" w:type="dxa"/>
    <w:bottom w:w="140" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid><w:gridCol w:w="${CW}"/></w:tblGrid>
    <w:tr><w:tc><w:tcPr><w:tcW w:w="${CW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>
    <w:tcBorders><w:top w:val="none"/><w:left w:val="${o.leftBar ? 'single' : 'none'}" w:sz="${o.leftBar ? 24 : 0}" w:color="${o.barColor || C.accent}"/>
    <w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders></w:tcPr>${innerXml}</w:tc></w:tr></w:tbl>` + spacer(140);
}

function kpiBlock(b) {
  const items = b.items || [];
  const w = Math.floor(CW / Math.max(1, items.length));
  const cells = items.map(it => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>
    <w:tcBorders><w:top w:val="single" w:sz="4" w:color="${C.line}"/><w:bottom w:val="single" w:sz="4" w:color="${C.line}"/>
    <w:left w:val="none"/><w:right w:val="single" w:sz="4" w:color="${C.line}"/></w:tcBorders>
    <w:shd w:val="clear" w:color="auto" w:fill="${C.soft}"/><w:vAlign w:val="center"/></w:tcPr>
    ${para(it.label, { size: 7.6, color: C.muted, b: true, after: 30, before: 60 })}
    ${para(it.value, { size: 15, color: C.ink, b: true, after: 20, line: 280 })}
    ${para(it.hint || '', { size: 7, color: C.faint, after: 60 })}
    </w:tc>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${CW}" w:type="dxa"/><w:tblLayout w:type="fixed"/>
    <w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>
    <w:tblGrid>${items.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>` + spacer(140);
}

function codeBlock(text) {
  const lines = String(text || '').split('\n');
  return `<w:tbl><w:tblPr><w:tblW w:w="${CW}" w:type="dxa"/><w:tblLayout w:type="fixed"/>
    <w:tblBorders><w:top w:val="single" w:sz="4" w:color="1F2734"/><w:left w:val="single" w:sz="4" w:color="1F2734"/>
    <w:bottom w:val="single" w:sz="4" w:color="1F2734"/><w:right w:val="single" w:sz="4" w:color="1F2734"/>
    <w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>
    <w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="180" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid><w:gridCol w:w="${CW}"/></w:tblGrid>
    <w:tr><w:tc><w:tcPr><w:tcW w:w="${CW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="0F141B"/></w:tcPr>
    ${lines.map(ln => {
      const isComment = /^\s*#|^\s*"""/.test(ln);
      return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>
        <w:r><w:rPr>${rPr({ size: 7.6, mono: true, color: isComment ? '6B7D93' : 'DBE4F0' })}</w:rPr><w:t xml:space="preserve">${esc(ln) || ' '}</w:t></w:r></w:p>`;
    }).join('')}
    </w:tc></w:tr></w:tbl>` + spacer(160);
}

function checklistBlock(b) {
  const showDone = !!b.showDone;
  const head = ['', '과제', '담당', ...(showDone ? ['완료 기준'] : []), '기한'];
  const widths = showDone
    ? [Math.round(CW * 0.045), Math.round(CW * 0.44), Math.round(CW * 0.18), Math.round(CW * 0.19), Math.round(CW * 0.145)]
    : [Math.round(CW * 0.05), Math.round(CW * 0.55), Math.round(CW * 0.22), Math.round(CW * 0.18)];
  const headXml = `<w:tr>${head.map((h, i) => cell(h, { w: widths[i], fill: C.accentSoft, b: true, color: C.accent, size: 7.6 })).join('')}</w:tr>`;
  const rows = (b.rows || []).map((r, ri) => `<w:tr>${[
    cell('☐', { w: widths[0], size: 10, color: C.muted, align: 'center', fill: ri % 2 ? C.zebra : null }),
    cell(r.task, { w: widths[1], size: 8.2, fill: ri % 2 ? C.zebra : null }),
    cell(r.owner, { w: widths[2], size: 8, color: C.muted, fill: ri % 2 ? C.zebra : null }),
    ...(showDone ? [cell('완료 시 체크', { w: widths[3], size: 7.6, color: C.faint, fill: ri % 2 ? C.zebra : null })] : []),
    cell(r.due, { w: widths[widths.length - 1], size: 8, color: C.accent, mono: true, fill: ri % 2 ? C.zebra : null })
  ].join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${CW}" w:type="dxa"/><w:tblLayout w:type="fixed"/>
    <w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
    <w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>
    <w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${headXml}${rows}</w:tbl>` + spacer(140);
}

function chartDrawing(rid, id, title) {
  const cx = CW * 635, cy = 3000000;
  return `<w:p><w:pPr><w:spacing w:before="60" w:after="60"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
      <wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>
      <wp:docPr id="${id}" name="${esc(title || '차트')}" descr="${esc(title || '')}"/>
      <wp:cNvGraphicFramePr/>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rid}"/>
        </a:graphicData>
      </a:graphic>
    </wp:inline></w:drawing></w:r></w:p>`;
}

/* ---------------------------------------------------------------- 조립 */
export function buildDocx(doc, opts = {}) {
  const OO = O();
  if (!OO) throw new Error('ooxml writer not loaded');
  const chartReqs = [];
  let body = '';

  /* 표지 */
  body += spacer(240);
  body += `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="24" w:space="4" w:color="${C.accent}"/></w:pBdr><w:spacing w:after="0"/></w:pPr></w:p>`;
  body += spacer(200);
  body += para((doc.meta || []).find(m => m[0] === '조직') ? (doc.meta.find(m => m[0] === '조직')[1] || '') : '', { size: 9, color: C.muted, b: true, after: 40, spacing: 30 });
  body += para(doc.kicker || 'REPORT', { size: 8, color: C.accent, b: true, spacing: 60, after: 180 });
  body += para(doc.title || '', { size: 30, b: true, color: C.ink, after: 140, line: 560 });
  body += para(doc.subtitle || '', { size: 11.5, color: C.muted, after: 360, line: 340 });
  body += shadedBox((doc.meta || []).map(m =>
    para(`${m[0]}   ${m[1]}`, { size: 8.4, color: C.body, after: 40, before: 0 })
  ).join(''), { fill: 'FFFFFF' });
  body += spacer(120);
  body += para('본 문서는 내부 검토·업무용으로 작성되었습니다. 확인되지 않은 외부 수치는 결론에 사용하지 않았으며, 단가는 가정값입니다.', { size: 7.4, color: C.faint });
  body += pageBreak();

  /* 본문 */
  let h1n = 0;
  let gateDone = false;
  let chartNo = 0;
  const blocks = doc.blocks || [];
  blocks.forEach((b, i) => {
    switch (b.type) {
      case 'h1':
        h1n++;
        body += para(`${String(h1n).padStart(2, '0')}   ${b.text}`, {
          size: 15, b: true, color: C.ink, before: 320, after: 100, line: 300, bdr: C.line, keepNext: true, pb: h1n > 1 && false
        });
        break;
      case 'h2':
        body += para(b.text, { size: 10.5, b: true, color: C.ink, before: 180, after: 60, keepNext: true });
        break;
      case 'p':
        body += para(b.text, { size: 9.6, color: C.body, after: 100, line: 320 });
        break;
      case 'bullets':
        (b.items || []).forEach(it => { body += para(it, { size: 9.4, color: C.body, after: 40, ind: 240, hanging: 200, numId: 1 }); });
        body += spacer(60);
        break;
      case 'numbers':
        (b.items || []).forEach(it => { body += para(it, { size: 9.4, color: C.body, after: 40, ind: 260, hanging: 220, numId: 2 }); });
        body += spacer(60);
        break;
      case 'note':
        body += shadedBox(para(b.text, { size: 8.8, color: C.body, after: 0, line: 300 }), {
          fill: b.tone === 'warn' ? C.amberSoft : b.tone === 'mint' ? C.mintSoft : C.accentSoft,
          leftBar: true, barColor: b.tone === 'warn' ? C.amber : b.tone === 'mint' ? C.mint : C.accent
        });
        break;
      case 'table':
        body += tableBlock(b);
        break;
      case 'kpi':
        body += kpiBlock(b);
        break;
      case 'chart': {
        const spec = b.spec || {};
        const parts = CH().chartParts(spec, 'word', chartReqs.length + 1);
        if (parts) {
          chartReqs.push(parts);
          chartNo++;
          body += chartDrawing(`rIdChart${chartNo}`, chartNo, spec.title || b.caption || '차트');
          body += para(b.caption || '', { size: 7.8, color: C.muted, align: 'center', after: 160 });
        }
        break;
      }
      case 'code':
        body += codeBlock(b.text);
        break;
      case 'checklist':
        body += checklistBlock(b);
        break;
      case 'letter':
        body += para(`받는 사람 · ${b.to || '수신자'}`, { size: 7.8, color: C.muted, b: true, after: 30 });
        body += para(b.subject || '', { size: 10, b: true, color: C.ink, after: 80 });
        body += shadedBox(String(b.text || '').split('\n').map(ln =>
          para(ln || ' ', { size: 9.2, color: C.body, after: 20, line: 300 })).join(''), { fill: C.soft });
        break;
      case 'gatesummary': {
        if (gateDone) break;
        gateDone = true;
        const g = opts.gates;
        if (g && g.gates) {
          body += tableBlock({
            caption: `표. 게이트 요약 (총점 ${g.total}/100)`,
            head: ['게이트', '점수', '판정', '주요 소견'],
            num: [1],
            rows: g.gates.map(x => [x.name, String(x.score), x.score >= 90 ? '통과' : x.score >= 80 ? '조건부' : '보류',
              (x.findings.find(f => f.level !== 'pass') || x.findings[0] || {}).text || '—'])
          });
        }
        break;
      }
      case 'memoryApplied':
        body += shadedBox(
          para('SHARED MEMORY — 이번 작업에 반영된 학습', { size: 7.6, color: C.mint, b: true, after: 60 }) +
          (b.items || []).map(t => para(t, { size: 8.2, color: C.body, after: 30, ind: 160, hanging: 140, numId: 1 })).join(''),
          { fill: C.mintSoft, leftBar: true, barColor: C.mint });
        break;
      default: break;
    }
  });

  /* 출처·가정 */
  body += para('출처 및 가정', { size: 9, b: true, color: C.ink, before: 260, after: 60 });
  body += para((doc.sources || []).map(s => `${s.label}: ${s.note}`).join('  ·  '), { size: 7.8, color: C.muted, after: 60 });
  body += para((doc.assumptions || []).map(a => `${a.item} ${a.value} (${a.basis})`).join('  ·  '), { size: 7.8, color: C.muted, after: 120 });
  body += para(`AI Workforce Swarm · 64인 직원 군단 · ${new Date().toLocaleString('ko-KR')}`, { size: 7, color: C.faint });

  /* 문서 XML */
  const sectPr = `<w:sectPr>
    <w:footerReference w:type="default" r:id="rIdFooter"/>
    <w:pgSz w:w="${A4W}" w:h="${A4H}"/>
    <w:pgMar w:top="${MARGIN_V}" w:right="${MARGIN_H}" w:bottom="${MARGIN_V}" w:left="${MARGIN_H}" w:header="720" w:footer="720" w:gutter="0"/>
    <w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>`;

  const documentXml = OO.xmlHeader() +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<w:body>${body}${sectPr}</w:body></w:document>`;

  const styles = OO.xmlHeader() + `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/>
      <w:sz w:val="19"/><w:szCs w:val="19"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault>
      <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
    <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/>
      <w:pPr><w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr>
      <w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/>
      <w:pPr><w:keepNext/><w:spacing w:before="180" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr>
      <w:rPr><w:b/><w:sz w:val="21"/></w:rPr></w:style>
    <w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>
      <w:top w:val="single" w:sz="4" w:color="${C.line}"/><w:left w:val="single" w:sz="4" w:color="${C.line}"/>
      <w:bottom w:val="single" w:sz="4" w:color="${C.line}"/><w:right w:val="single" w:sz="4" w:color="${C.line}"/>
      <w:insideH w:val="single" w:sz="4" w:color="${C.line}"/><w:insideV w:val="single" w:sz="4" w:color="${C.line}"/>
    </w:tblBorders></w:tblPr></w:style>
  </w:styles>`;

  const numbering = OO.xmlHeader() + `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>
      <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>
        <w:pPr><w:ind w:left="240" w:hanging="200"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:lvl>
    </w:abstractNum>
    <w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>
      <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/>
        <w:pPr><w:ind w:left="280" w:hanging="220"/></w:pPr></w:lvl>
    </w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
  </w:numbering>`;

  const footer = OO.xmlHeader() + `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="${C.line}"/></w:pBdr>
      <w:tabs><w:tab w:val="right" w:pos="${CW}"/></w:tabs><w:spacing w:before="60"/></w:pPr>
      <w:r><w:rPr>${rPr({ size: 7, color: C.faint })}</w:rPr><w:t xml:space="preserve">AI Workforce Swarm  ·  ${esc(String(doc.title || '').slice(0, 60))}</w:t></w:r>
      <w:r><w:rPr>${rPr({ size: 7, color: C.faint })}</w:rPr><w:tab/><w:fldChar w:fldCharType="begin"/></w:r>
      <w:r><w:rPr>${rPr({ size: 7, color: C.faint })}</w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
      <w:r><w:rPr>${rPr({ size: 7, color: C.faint })}</w:rPr><w:fldChar w:fldCharType="end"/></w:r>
    </w:p></w:ftr>`;

  const settings = OO.xmlHeader() + `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="compressPunctuation"/>
    <w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
  </w:settings>`;

  const core = OO.xmlHeader() + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
    xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <dc:title>${esc(doc.title || '')}</dc:title><dc:creator>AI Workforce Swarm</dc:creator><cp:lastModifiedBy>AI Workforce Swarm</cp:lastModifiedBy>
    <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
    <dcterms:modified xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:modified></cp:coreProperties>`;

  const app = OO.xmlHeader() + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
    <Application>AI Workforce Swarm</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop>
    <Company>${esc((doc.meta || []).find(m => m[0] === '조직')?.[1] || '')}</Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged></Properties>`;

  /* 관계 */
  let docRels = `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
    <Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
    <Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
    <Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`;

  const files = [
    { name: '[Content_Types].xml', data: '' },
    { name: '_rels/.rels', data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
      <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
    </Relationships>` },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: styles },
    { name: 'word/numbering.xml', data: numbering },
    { name: 'word/settings.xml', data: settings },
    { name: 'word/footer1.xml', data: footer },
    { name: 'docProps/core.xml', data: core },
    { name: 'docProps/app.xml', data: app }
  ];

  const ct = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>',
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>',
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
  ];

  chartReqs.forEach((c, i) => {
    ct.push(`<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
    files.push({ name: `word/charts/chart${i + 1}.xml`, data: c.xml });
    files.push({
      name: `word/charts/_rels/chart${i + 1}.xml.rels`,
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/chartData${i + 1}.xlsx"/>
      </Relationships>`
    });
    if (c.workbook) files.push({ name: `word/embeddings/chartData${i + 1}.xlsx`, data: c.workbook });
    docRels += `<Relationship Id="rIdChart${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart${i + 1}.xml"/>`;
  });

  files.push({
    name: 'word/_rels/document.xml.rels',
    data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${docRels}</Relationships>`
  });
  files[0] = {
    name: '[Content_Types].xml',
    data: OO.xmlHeader() + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ct.join('')}</Types>`
  };

  return OO.zip(files);
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
