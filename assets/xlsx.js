/* ==========================================================================
   xlsx.js — 예산/일정 워크북 → 편집 가능한 Excel(.xlsx)
   수식(=C3*D3, SUM)과 네이티브 차트(drawing + c:chart)를 실제 파일로 쓴다.
   ========================================================================== */

const O = () => window.OOXML;
const CH = () => window.OOXMLCharts;
const esc = s => O().esc(s);
const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const colRef = i => {
  let s = '', n = i;
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
};

const STYLE = { text: 3, number: 6, currency: 4, percent: 5 };

function cellXml(ref, v, styleIdx) {
  if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${styleIdx}"/>`;
  if (typeof v === 'object' && 'f' in v) {
    const f = String(v.f).replace(/^=/, '');
    const cached = v.v !== undefined && v.v !== null ? `<v>${typeof v.v === 'number' ? v.v : esc(v.v)}</v>` : '';
    return `<c r="${ref}" s="${styleIdx}"><f>${esc(f)}</f>${cached}</c>`;
  }
  if (v && typeof v === 'object' && 'v' in v) return cellXml(ref, v.v, styleIdx);
  if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${styleIdx}"><v>${v}</v></c>`;
  const str = String(v);
  if (/^-?\d+(\.\d+)?$/.test(str) && str.length < 16) return `<c r="${ref}" s="${styleIdx}"><v>${str}</v></c>`;
  return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t xml:space="preserve">${esc(str)}</t></is></c>`;
}

function sheetXml(sheet, index) {
  const cols = sheet.columns || [];
  const rows = sheet.rows || [];
  const nCols = cols.length;

  const titleRow = sheet.title
    ? `<row r="1" ht="28" customHeight="1">${cellXml('A1', sheet.title, 1)}${Array.from({ length: Math.max(0, nCols - 1) }, (_, i) => `<c r="${colRef(i + 1)}1" s="1"/>`).join('')}</row>`
    : '';
  const headerRow = `<row r="2" ht="22" customHeight="1">${cols.map((c, i) => cellXml(colRef(i) + '2', c.label, 2)).join('')}</row>`;

  const body = rows.map((r, ri) => {
    const rn = ri + 3;
    const cells = cols.map((c, ci) => {
      const style = STYLE[c.type] ?? 3;
      let v = r[ci];
      if (c.type === 'percent' && typeof v === 'string' && /%$/.test(v)) v = parseFloat(v) / 100;
      if (c.type === 'currency' && typeof v === 'string' && /^[\d,.]+$/.test(v)) v = parseFloat(v.replace(/,/g, ''));
      return cellXml(colRef(ci) + rn, v, style);
    }).join('');
    return `<row r="${rn}" ht="19" customHeight="1">${cells}</row>`;
  }).join('');

  const merges = [];
  if (sheet.title && nCols > 1) merges.push(`<mergeCells count="1"><mergeCell ref="A1:${colRef(nCols - 1)}1"/></mergeCells>`);

  const widthXml = `<cols>${cols.map((c, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${c.width || 14}" customWidth="1"/>`).join('')}</cols>`;

  const drawingRef = sheet.chart ? `<drawing r:id="rIdDrawing"/>` : '';

  return O().xmlHeader() + `<worksheet xmlns="${SS}" xmlns:r="${R_NS}">
    <dimension ref="A1:${colRef(Math.max(0, nCols - 1))}${Math.max(2, rows.length + 2)}"/>
    <sheetViews><sheetView workbookViewId="0" tabSelected="${index === 0 ? 1 : 0}">
      <pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/>
    </sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="18"/>
    ${widthXml}
    <sheetData>${titleRow}${headerRow}${body}</sheetData>
    <autoFilter ref="A2:${colRef(Math.max(0, nCols - 1))}2"/>
    ${merges.join('')}
    <pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
    <pageSetup orientation="landscape" fitToWidth="1"/>
    ${drawingRef}
  </worksheet>`;
}

function drawingXml(sheet, chartNo) {
  const rows = (sheet.rows || []).length;
  const anchorRow = Math.max(2, rows + 3);
  return O().xmlHeader() + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
    <xdr:twoCellAnchor>
      <xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
      <xdr:to><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow + 18}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
      <xdr:graphicFrame macro="">
        <xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="차트 ${chartNo}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
        <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
        <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${R_NS}" r:id="rId1"/>
        </a:graphicData></a:graphic>
      </xdr:graphicFrame>
      <xdr:clientData/>
    </xdr:twoCellAnchor>
  </xdr:wsDr>`;
}

function stylesXml() {
  return O().xmlHeader() + `<styleSheet xmlns="${SS}">
    <numFmts count="3">
      <numFmt numFmtId="164" formatCode="#,##0"/>
      <numFmt numFmtId="165" formatCode="#,##0\\ &quot;원&quot;"/>
      <numFmt numFmtId="166" formatCode="0.0%"/>
    </numFmts>
    <fonts count="5">
      <font><sz val="10"/><color rgb="FF2B333C"/><name val="맑은 고딕"/></font>
      <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
      <font><b/><sz val="16"/><color rgb="FF14181F"/><name val="맑은 고딕"/></font>
      <font><b/><sz val="10"/><color rgb="FF14181F"/><name val="맑은 고딕"/></font>
      <font><sz val="9"/><color rgb="FF6A7480"/><name val="맑은 고딕"/></font>
    </fonts>
    <fills count="4">
      <fill><patternFill patternType="none"/></fill>
      <fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF1B46E1"/><bgColor indexed="64"/></patternFill></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FFEEF1FB"/><bgColor indexed="64"/></patternFill></fill>
    </fills>
    <borders count="3">
      <border><left/><right/><top/><bottom/><diagonal/></border>
      <border><left/><right/><top/><bottom style="thin"><color rgb="FFE2E0DA"/></bottom><diagonal/></border>
      <border><left/><right/><top style="thin"><color rgb="FF14181F"/></top><bottom/><diagonal/></border>
    </borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="8">
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
      <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
      <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
      <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
      <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
      <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
      <xf numFmtId="165" fontId="3" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    <dxfs count="0"/>
    <tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
  </styleSheet>`;
}

/* ---------------------------------------------------------------- 조립 */
export function buildXlsx(wb) {
  const OO = O(), CHH = CH();
  if (!OO) throw new Error('ooxml writer not loaded');
  const sheets = (wb.sheets || []).filter(s => s && s.rows);
  if (!sheets.length) throw new Error('시트가 없습니다');

  const files = [];
  const ct = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
  ];

  const sheetRels = [];
  let chartCount = 0;

  sheets.forEach((sheet, i) => {
    ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(sheet, i) });

    if (sheet.chart) {
      chartCount++;
      const n = chartCount;
      const lastRow = (sheet.rows || []).length + 2;
      const toAbs = (r) => String(r).replace(/([A-Z]+)(\d+)/g, (m, c, d) => `$${c}$${d}`);
      const cat = sheet.chart.catRange || `A3:A${lastRow}`;
      const val = sheet.chart.valRange || `E3:E${lastRow}`;
      const nameRef = sheet.chart.nameRange || 'E2';
      const spec = Object.assign({}, sheet.chart, {
        series: (sheet.chart.series || []).map(s => Object.assign({}, s, {
          refs: {
            cat: `'${sheet.name}'!${toAbs(cat)}`,
            val: `'${sheet.name}'!${toAbs(val)}`,
            name: `'${sheet.name}'!${toAbs(nameRef)}`
          }
        }))
      });
      const parts = CHH.chartParts(spec, 'xlsx', n);
      if (parts) {
        files.push({ name: `xl/charts/chart${n}.xml`, data: parts.xml });
        files.push({ name: `xl/drawings/drawing${n}.xml`, data: drawingXml(sheet, n) });
        files.push({
          name: `xl/drawings/_rels/drawing${n}.xml.rels`,
          data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>
          </Relationships>`
        });
        sheetRels.push({
          name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
          data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rIdDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/>
          </Relationships>`
        });
        ct.push(`<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        ct.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      }
    }
  });

  const wbXml = OO.xmlHeader() + `<workbook xmlns="${SS}" xmlns:r="${R_NS}">
    <workbookPr/><bookViews><workbookView activeTab="0"/></bookViews>
    <sheets>${sheets.map((s, i) => `<sheet name="${esc(String(s.name).slice(0, 28))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
    <calcPr calcId="191029" fullCalcOnLoad="1"/>
  </workbook>`;

  let wbRels = sheets.map((_, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  wbRels += `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;

  const core = OO.xmlHeader() + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
    xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <dc:title>${esc(wb.title || '')}</dc:title><dc:creator>AI Workforce Swarm</dc:creator><cp:lastModifiedBy>AI Workforce Swarm</cp:lastModifiedBy>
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
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
        <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
      </Relationships>`
    },
    { name: 'xl/workbook.xml', data: wbXml },
    { name: 'xl/_rels/workbook.xml.rels', data: OO.xmlHeader() + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels}</Relationships>` },
    { name: 'xl/styles.xml', data: stylesXml() },
    { name: 'docProps/core.xml', data: core },
    {
      name: 'docProps/app.xml',
      data: OO.xmlHeader() + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>AI Workforce Swarm</Application><Company>AI Workforce Swarm</Company></Properties>`
    }
  ].concat(files, sheetRels);

  return OO.zip(all);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
