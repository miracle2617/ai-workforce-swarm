/* ==========================================================================
   pptx.js — 발표자료 모델 → 편집 가능한 PowerPoint(.pptx)
   빈 레이아웃 + 명시적 도형. 표는 a:tbl, 차트는 네이티브 c:chart.
   ========================================================================== */

const O = () => window.OOXML;
const CH = () => window.OOXMLCharts;
const esc = s => O().esc(s);

const EMU = 914400;
const W = 12192000, H = 6858000;
const IN = n => Math.round(n * EMU);

const INK = '14181F', BODY = '2B333C', MUTED = '6A7480', LINE = 'E2E0DA', ACCENT = '1B46E1', SOFT = 'F2F5FD', PAPER = 'FFFFFF', DARK = '0B1016';
const FONT = '맑은 고딕';

const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;

function rPr(size, color, bold, opts = {}) {
  return `<a:rPr lang="ko-KR" sz="${Math.round(size * 100)}"${bold ? ' b="1"' : ''} dirty="0"${opts.spc ? ` spc="${opts.spc}"` : ''}>
    <a:solidFill><a:srgbClr val="${color}"/></a:solidFill>
    <a:latin typeface="${opts.mono ? 'Consolas' : FONT}"/><a:ea typeface="${FONT}"/><a:cs typeface="${FONT}"/>
  </a:rPr>`;
}

function paragraph(text, o = {}) {
  /* pPr 자식 순서: spcBef → spcAft → buFont/buChar → defRPr (스키마 순서 준수) */
  const bullet = o.bullet ? `<a:buFont typeface="Arial"/><a:buChar char="•"/>` : '<a:buNone/>';
  return `<a:p><a:pPr algn="${o.align || 'l'}"${o.indent ? ` marL="${IN(0.3)}" indent="${-IN(0.22)}"` : ''}>
    <a:spcBef><a:spcPts val="${o.before || 0}"/></a:spcBef><a:spcAft><a:spcPts val="${o.after ?? 600}"/></a:spcAft>${bullet}
    <a:defRPr sz="${Math.round((o.size || 14) * 100)}"${o.bold ? ' b="1"' : ''}><a:solidFill><a:srgbClr val="${o.color || BODY}"/></a:solidFill></a:defRPr>
    </a:pPr>
    <a:r>${rPr(o.size || 14, o.color || BODY, o.bold, o)}<a:t>${esc(text)}</a:t></a:r></a:p>`;
}
const INEX = n => Math.round(n * EMU);

function textBody(paras, o = {}) {
  return `<p:txBody><a:bodyPr wrap="square" lIns="${o.lIns ?? 0}" tIns="${o.tIns ?? 0}" rIns="${o.rIns ?? 0}" bIns="${o.bIns ?? 0}" anchor="${o.anchor || 't'}"><a:normAutofit/></a:bodyPr>
    <a:lstStyle/>${paras}</p:txBody>`;
}

let shapeSeq = 2;
function shape(id, x, y, w, h, paras, o = {}) {
  const fill = o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}"/></a:solidFill>` : '<a:noFill/>';
  const line = o.line ? `<a:ln w="${o.lineW || 12700}"><a:solidFill><a:srgbClr val="${o.line}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="shape${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}${line}</p:spPr>
    ${textBody(paras, o)}</p:sp>`;
}

function rule(id, x, y, w, h, color) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="rule${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    <a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

function table(id, x, y, w, head, rows, o = {}) {
  const n = Math.max(1, head.length);
  const colW = Math.floor(w / n);
  const total = Math.round((o.rowH || 0.34) * EMU);
  const headH = Math.round(0.38 * EMU);
  const grid = Array.from({ length: n }, () => `<a:gridCol w="${colW}"/>`).join('');
  const cellPara = (text, isHead, align) => {
    const size = isHead ? 10 : (o.size || 10.5);
    return `<a:txBody><a:bodyPr lIns="${IN(0.1)}" rIns="${IN(0.08)}" tIns="${IN(0.04)}" bIns="${IN(0.04)}" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/>
      <a:p><a:pPr algn="${align || 'l'}"><a:buNone/></a:pPr><a:r>${rPr(size, isHead ? ACCENT : BODY, isHead)}<a:t>${esc(text)}</a:t></a:r></a:p></a:txBody>`;
  };
  const trH = `<a:tr h="${headH}">${head.map(h2 => `<a:tc><a:tcPr marL="0" marR="0" marT="0" marB="0" anchor="ctr"><a:solidFill><a:srgbClr val="${SOFT}"/></a:solidFill>
    <a:lnB w="12700"><a:solidFill><a:srgbClr val="${ACCENT}"/></a:solidFill></a:lnB></a:tcPr>${cellPara(h2, true)}</a:tc>`).join('')}</a:tr>`;
  const bodyRows = rows.map((r, ri) => `<a:tr h="${total}">${r.map((c, ci) => `<a:tc><a:tcPr marL="0" marR="0" marT="0" marB="0" anchor="ctr"${ri % 2 === 1 ? '' : ''}>
      <a:solidFill><a:srgbClr val="${ri % 2 === 1 ? 'FAFAF8' : PAPER}"/></a:solidFill>
      <a:lnB w="6350"><a:solidFill><a:srgbClr val="${LINE}"/></a:solidFill></a:lnB></a:tcPr>
      ${cellPara(c, false, o.num && o.num.includes(ci) ? 'r' : 'l')}</a:tc>`).join('')}</a:tr>`).join('');
  const h = headH + total * rows.length;
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="table${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
    <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></p:xfrm>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
      <a:tbl><a:tblPr firstRow="1" bandRow="0"/><a:tblGrid>${grid}</a:tblGrid>${trH}${bodyRows}</a:tbl>
    </a:graphicData></a:graphic></p:graphicFrame>`;
}

function chartFrame(id, x, y, w, h, rid) {
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="chart${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
    <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></p:xfrm>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
      <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/>
    </a:graphicData></a:graphic></p:graphicFrame>`;
}

/* ------------------------------------------------------------- 슬라이드 */
function slideBody(slide, index) {
  shapeSeq = 2;
  const isDark = slide.kind === 'cover' || slide.kind === 'closing';
  let shapes = '';
  let bg = '';

  if (isDark) {
    bg = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${DARK}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
  }

  if (slide.kind === 'cover') {
    shapes += rule(2, IN(0.85), IN(1.05), IN(1.35), IN(0.05), ACCENT);
    shapes += shape(3, IN(0.85), IN(1.3), IN(11.6), IN(0.4),
      paragraph('AI WORKFORCE SWARM  ·  ' + (slide.meta || ''), { size: 11, color: '8B96A5', spc: 200 }), {});
    shapes += shape(4, IN(0.85), IN(1.95), IN(11.4), IN(2.0),
      paragraph(slide.title || '', { size: 40, bold: true, color: 'FFFFFF', after: 400 }));
    shapes += shape(5, IN(0.85), IN(4.1), IN(10.5), IN(0.9),
      paragraph(slide.subtitle || '', { size: 16, color: 'C8D1DE' }));
    shapes += rule(6, IN(0.85), H - IN(1.25), IN(3.2), IN(0.03), '2A3441');
    shapes += shape(7, IN(0.85), H - IN(1.05), IN(8.5), IN(0.4),
      paragraph('대외비 · 내부 검토용', { size: 10, color: '6A7480', spc: 160 }));
    return { bg, shapes };
  }

  if (slide.kind === 'closing') {
    shapes += rule(2, IN(0.85), IN(2.5), IN(1.35), IN(0.05), ACCENT);
    shapes += shape(3, IN(0.85), IN(2.85), IN(11), IN(1.2), paragraph(slide.title || '', { size: 38, bold: true, color: 'FFFFFF' }));
    shapes += shape(4, IN(0.85), IN(4.1), IN(10), IN(0.9), paragraph(slide.subtitle || '', { size: 15, color: 'C8D1DE' }));
    shapes += shape(5, IN(0.85), H - IN(1.3), IN(9), IN(0.4), paragraph(slide.meta || '', { size: 11, color: '8B96A5' }));
    return { bg, shapes };
  }

  /* 공통 헤더 */
  shapes += rule(2, 0, 0, W, IN(0.09), ACCENT);
  shapes += shape(3, IN(0.8), IN(0.5), IN(11.2), IN(0.35), paragraph(`0${index}`.slice(-2) + '  ·  ' + (slide.kicker || 'AI WORKFORCE SWARM'), { size: 10, color: MUTED, spc: 160 }));
  shapes += shape(4, IN(0.8), IN(0.85), IN(11.6), IN(0.75), paragraph(slide.title || '', { size: 28, bold: true, color: INK, after: 0 }));
  if (slide.caption || slide.lead) {
    shapes += shape(5, IN(0.8), IN(1.62), IN(11.4), IN(0.5), paragraph(slide.caption || slide.lead, { size: 12.5, color: MUTED, after: 0 }));
  }
  shapes += rule(6, IN(0.8), slide.caption || slide.lead ? IN(2.15) : IN(1.72), IN(0.8), IN(0.03), LINE);

  const top = slide.caption || slide.lead ? IN(2.4) : IN(1.95);

  if (slide.kind === 'table') {
    const rows = (slide.rows || []).slice(0, 6);
    shapes += table(7, IN(0.8), top, IN(11.7), slide.head || [], rows, { rowH: 0.44, size: 10.5 });
  } else if (slide.kind === 'chart') {
    shapes += chartFrame(7, IN(0.75), top - IN(0.05), IN(7.9), IN(3.85), 'rIdChart1');
    let y = top + IN(0.1);
    (slide.bullets || []).forEach(b => {
      shapes += shape(8 + y, IN(8.85), y, IN(3.7), IN(0.8), paragraph(b, { size: 12, color: BODY, after: 200 }));
      y += IN(0.9);
    });
  } else {
    let y = top;
    (slide.bullets || []).forEach((b, i) => {
      const hgt = Math.min(IN(1.1), IN(0.42) + Math.floor(String(b).length / 52) * IN(0.3));
      shapes += shape(7 + i, IN(0.8), y, IN(11.4), hgt, paragraph(b, { size: 14.5, color: BODY, bullet: true, indent: true, after: 300 }));
      y += hgt + IN(0.06);
    });
    if ((slide.kpis || []).length) {
      const n = slide.kpis.length;
      const cw = Math.floor(IN(11.7) / n) - IN(0.12);
      slide.kpis.forEach((k, i) => {
        const x = IN(0.8) + i * (cw + IN(0.16));
        shapes += shape(20 + i, x, H - IN(1.85), cw, IN(1.05),
          paragraph(k.label, { size: 9.5, color: MUTED, after: 100 }) + paragraph(k.value, { size: 19, bold: true, color: INK, after: 0 }),
          { fill: SOFT, line: LINE, lineW: 6350, lIns: IN(0.16), tIns: IN(0.12) });
      });
    }
  }
  return { bg, shapes };
}

function slideXml(slide, index) {
  const { bg, shapes } = slideBody(slide, index);
  return O().xmlHeader() + `<p:sld ${NS}><p:cSld>${bg}<p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    ${shapes}
  </p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

/* ---------------------------------------------------------------- 테마 */
const THEME = O => O.xmlHeader() + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AWS">
  <a:themeElements>
    <a:clrScheme name="AWS">
      <a:dk1><a:srgbClr val="14181F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="2B333C"/></a:dk2><a:lt2><a:srgbClr val="F3F2EF"/></a:lt2>
      <a:accent1><a:srgbClr val="1B46E1"/></a:accent1><a:accent2><a:srgbClr val="0E7490"/></a:accent2>
      <a:accent3><a:srgbClr val="047857"/></a:accent3><a:accent4><a:srgbClr val="B45309"/></a:accent4>
      <a:accent5><a:srgbClr val="9D174D"/></a:accent5><a:accent6><a:srgbClr val="6A7480"/></a:accent6>
      <a:hlink><a:srgbClr val="1B46E1"/></a:hlink><a:folHlink><a:srgbClr val="12309B"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="AWS">
      <a:majorFont><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="AWS">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:tint val="88000"/></a:schemeClr></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:shade val="88000"/></a:schemeClr></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:shade val="95000"/></a:schemeClr></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const MASTER = O => O.xmlHeader() + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>
  <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
  <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="2800" b="1"/></a:lvl1pPr></p:titleStyle>
<p:bodyStyle><a:lvl1pPr><a:defRPr sz="1400"/></a:lvl1pPr></p:bodyStyle>
<p:otherStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const LAYOUT = O => O.xmlHeader() + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>
  <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
  <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

/* ---------------------------------------------------------------- 조립 */
export function buildPptx(deck) {
  const OO = O(), CHH = CH();
  if (!OO) throw new Error('ooxml writer not loaded');
  const slides = deck.slides || [];
  const chartReqs = [];
  const files = [];
  const ct = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>',
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
    '<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>',
    '<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>',
    '<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
  ];

  slides.forEach((slide, i) => {
    let rels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>';
    if (slide.kind === 'chart' && slide.spec) {
      const parts = CHH.chartParts(slide.spec, 'ppt', chartReqs.length + 1);
      if (parts) {
        const n = chartReqs.length + 1;
        chartReqs.push(parts);
        rels += `<Relationship Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>`;
      }
    }
    files.push({ name: `ppt/slides/slide${i + 1}.xml`, data: slideXml(slide, i + 1) });
    files.push({
      name: `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
    });
    ct.push(`<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
  });

  chartReqs.forEach((c, i) => {
    ct.push(`<Override PartName="/ppt/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
    files.push({ name: `ppt/charts/chart${i + 1}.xml`, data: c.xml });
    files.push({
      name: `ppt/charts/_rels/chart${i + 1}.xml.rels`,
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/chartData${i + 1}.xlsx"/>
      </Relationships>`
    });
    if (c.workbook) files.push({ name: `ppt/embeddings/chartData${i + 1}.xlsx`, data: c.workbook });
  });

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
  const pres = OO.xmlHeader() + `<p:presentation ${NS} saveSubsetFonts="1">
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${sldIds}</p:sldIdLst>
    <p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

  let presRels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>';
  slides.forEach((_, i) => {
    presRels += `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`;
  });
  presRels += `<Relationship Id="rIdPresProps" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>
    <Relationship Id="rIdViewProps" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>
    <Relationship Id="rIdTableStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>`;

  const core = OO.xmlHeader() + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
    xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <dc:title>${esc(deck.title || '')}</dc:title><dc:creator>AI Workforce Swarm</dc:creator><cp:lastModifiedBy>AI Workforce Swarm</cp:lastModifiedBy>
    <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
    <dcterms:modified xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:modified></cp:coreProperties>`;

  const all = [
    {
      name: '[Content_Types].xml',
      data: OO.xmlHeader() + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ct.join('')}</Types>`
    },
    {
      name: '_rels/.rels',
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
        <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
      </Relationships>`
    },
    { name: 'ppt/presentation.xml', data: pres },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels}</Relationships>`
    },
    { name: 'ppt/presProps.xml', data: OO.xmlHeader() + `<p:presentationPr ${NS}/>` },
    { name: 'ppt/viewProps.xml', data: OO.xmlHeader() + `<p:viewPr ${NS}><p:slideViewPr><p:cSldViewPr><p:cViewPr varScale="1"><p:scale><a:sx n="100" d="100"/><a:sy n="100" d="100"/></p:scale><p:origin x="0" y="0"/></p:cViewPr></p:cSldViewPr></p:slideViewPr></p:viewPr>` },
    { name: 'ppt/tableStyles.xml', data: OO.xmlHeader() + `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>` },
    { name: 'ppt/theme/theme1.xml', data: THEME(OO) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: MASTER(OO) },
    {
      name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
      </Relationships>`
    },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: LAYOUT(OO) },
    {
      name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
      </Relationships>`
    },
    { name: 'docProps/core.xml', data: core },
    {
      name: 'docProps/app.xml',
      data: OO.xmlHeader() + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>AI Workforce Swarm</Application><Slides>${slides.length}</Slides><Company>AI Workforce Swarm</Company></Properties>`
    }
  ].concat(files);

  return OO.zip(all);
}

export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
