/* ==========================================================================
   attachments.js — 첨부 파싱 (txt·md·csv·json·docx·xlsx)
   브라우저 내장 API만 사용한다: DecompressionStream(deflate-raw) + DOMParser.
   파싱한 표는 실제 합계·평균·최대값을 계산해 데이터 본부의 근거로 쓴다.
   ========================================================================== */

const MAX_TEXT = 24000;
const MAX_ROWS = 400;

/* ---------------------------------------------------------------- ZIP */
function findEocd(dv, len) {
  const min = Math.max(0, len - 66000);
  for (let i = len - 22; i >= min; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

async function unzip(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  const eocd = findEocd(dv, u8.length);
  if (eocd < 0) throw new Error('ZIP 구조를 찾지 못했습니다');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOff = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    if (localOff + 30 <= u8.length) {
      const lNameLen = dv.getUint16(localOff + 26, true);
      const lExtraLen = dv.getUint16(localOff + 28, true);
      const start = localOff + 30 + lNameLen + lExtraLen;
      files.set(name, { method, data: u8.subarray(start, start + compSize) });
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function entryText(entry) {
  if (!entry) return '';
  if (entry.method === 0) return new TextDecoder('utf-8').decode(entry.data);
  if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 해제(deflate-raw)를 지원하지 않습니다');
  const stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(stream).text();
}

/* ---------------------------------------------------------------- XML */
function decodeEntities(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&amp;/g, '&');
}

function docxText(xml) {
  return decodeEntities(
    xml.replace(/<w:tab[^>]*\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<\/w:tc>/g, '\t')
      .replace(/<[^>]+>/g, '')
  ).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const out = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xml))) {
    const parts = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => decodeEntities(x[1]));
    out.push(parts.join(''));
  }
  return out;
}

function colIndex(ref) {
  const letters = String(ref).replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function xlsxTable(sheetXml, strings) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) && rows.length < MAX_ROWS) {
    const cells = [];
    const cellRe = /<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1] || cm[2] || '';
      const body = cm[3] || '';
      const ref = (attrs.match(/r="([A-Z]+\d+)"/) || [])[1];
      const type = (attrs.match(/t="(\w+)"/) || [])[1];
      const v = (body.match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1];
      const inline = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => decodeEntities(x[1])).join('');
      let val = '';
      if (type === 's' && v !== undefined) val = strings[+v] ?? '';
      else if (type === 'inlineStr' || inline) val = inline;
      else if (v !== undefined) val = decodeEntities(v);
      const idx = ref ? colIndex(ref) : cells.length;
      cells[idx] = val;
    }
    if (cells.some(c => c !== undefined && String(c).trim() !== '')) rows.push(cells.map(c => (c === undefined ? '' : c)));
  }
  return rows;
}

/* ---------------------------------------------------------------- CSV */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch === '\r') { /* skip */ }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

/* ------------------------------------------------------------- 통계 */
export function num(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const cleaned = s.replace(/[₩$€,%\s원]/g, '').replace(/,/g, '').replace(/[−–—]/g, '-').replace(/[()]/g, '');
  if (!/^-?\d*\.?\d+$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return isFinite(n) ? n : null;
}

export function tableStats(table) {
  if (!table || !table.rows || !table.rows.length) return null;
  const header = table.headers && table.headers.length ? table.headers : table.rows[0].map((_, i) => '열' + (i + 1));
  const body = (table.headers && table.headers.length) ? table.rows : table.rows.slice(1);
  const cols = [];
  header.forEach((h, i) => {
    const vals = body.map(r => num(r[i])).filter(v => v !== null);
    const filled = body.map(r => String(r[i] ?? '').trim()).filter(Boolean);
    if (vals.length >= Math.max(2, Math.min(3, filled.length))) {
      const sum = vals.reduce((a, b) => a + b, 0);
      cols.push({
        name: String(h || '열' + (i + 1)), kind: 'number', count: vals.length,
        sum, avg: sum / vals.length, min: Math.min(...vals), max: Math.max(...vals),
        first: vals[0], last: vals[vals.length - 1],
        growth: vals[0] !== 0 ? (vals[vals.length - 1] - vals[0]) / Math.abs(vals[0]) * 100 : null
      });
    } else {
      cols.push({ name: String(h || '열' + (i + 1)), kind: 'text', count: filled.length, distinct: new Set(filled).size });
    }
  });
  return { headers: header, rows: body, rowCount: body.length, cols };
}

/* ---------------------------------------------------------- 진입점 */
export async function parseFile(file) {
  const name = file.name || 'file';
  const ext = (name.split('.').pop() || '').toLowerCase();
  const out = { name, ext, size: file.size, kind: 'text', text: '', table: null, warning: '' };

  if (['txt', 'md', 'markdown'].includes(ext)) {
    out.text = (await file.text()).slice(0, MAX_TEXT);
  } else if (ext === 'csv' || ext === 'tsv') {
    const raw = await file.text();
    const rows = parseCsv(ext === 'tsv' ? raw.replace(/\t/g, ',') : raw);
    out.kind = 'table';
    out.table = { headers: rows[0] || [], rows: rows.slice(1, MAX_ROWS) };
    out.text = raw.slice(0, MAX_TEXT);
  } else if (ext === 'json') {
    const raw = await file.text();
    out.text = raw.slice(0, MAX_TEXT);
    try {
      const data = JSON.parse(raw);
      const arr = Array.isArray(data) ? data
        : (data && Array.isArray(data.data) ? data.data
        : (data && Array.isArray(data.items) ? data.items : null));
      if (arr && arr.length && typeof arr[0] === 'object' && !Array.isArray(arr[0])) {
        const headers = [...new Set(arr.flatMap(o => Object.keys(o)))].slice(0, 14);
        out.kind = 'table';
        out.table = {
          headers,
          rows: arr.slice(0, MAX_ROWS).map(o => headers.map(h => {
            const v = o[h];
            return v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : v);
          }))
        };
      }
    } catch { out.warning = 'JSON 파싱 실패 — 텍스트로만 사용'; }
  } else if (ext === 'docx') {
    const files = await unzip(await file.arrayBuffer());
    const xml = await entryText(files.get('word/document.xml'));
    if (!xml) throw new Error('document.xml 없음');
    out.kind = 'doc';
    out.text = docxText(xml).slice(0, MAX_TEXT);
  } else if (ext === 'xlsx') {
    const files = await unzip(await file.arrayBuffer());
    const strings = parseSharedStrings(await entryText(files.get('xl/sharedStrings.xml')));
    const sheetNames = [...files.keys()].filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
    if (!sheetNames.length) throw new Error('시트를 찾지 못했습니다');
    const rows = xlsxTable(await entryText(files.get(sheetNames[0])), strings);
    out.kind = 'table';
    out.table = { headers: rows[0] || [], rows: rows.slice(1, MAX_ROWS) };
    out.text = rows.slice(0, 25).map(r => r.join('\t')).join('\n').slice(0, MAX_TEXT);
    out.sheets = sheetNames.length;
  } else {
    out.text = (await file.text().catch(() => '')).slice(0, MAX_TEXT);
    out.warning = `지원하지 않는 형식(.${ext}) — 텍스트로만 읽었습니다`;
  }

  if (out.table) out.stats = tableStats(out.table);
  return out;
}

/* 지시문과 첨부를 한 덩어리의 '브리프'로 만든다 */
export function briefText(prompt, attachments) {
  const parts = [String(prompt || '').trim()];
  attachments.forEach(a => {
    if (!a.text) return;
    parts.push(`\n--- 첨부: ${a.name} ---\n${a.text.slice(0, 6000)}`);
  });
  return parts.join('\n').slice(0, MAX_TEXT);
}
