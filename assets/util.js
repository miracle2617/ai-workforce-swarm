/* util.js — 공용 포맷터 (순환 import 방지를 위해 분리) */

export function krw(n) {
  const v = Math.round(Number(n) || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e8) {
    const eok = a / 1e8;
    const txt = eok >= 10 ? Math.round(eok).toLocaleString('ko-KR') : (Math.round(eok * 100) / 100).toString();
    return `${sign}${txt}억원`;
  }
  if (a >= 1e4) return `${sign}${Math.round(a / 1e4).toLocaleString('ko-KR')}만원`;
  return `${sign}${a.toLocaleString('ko-KR')}원`;
}

/* 한국어 조사: josa('신사업','은/는') → '은' */
export function josa(word, pair) {
  const w = String(word || '').trim();
  const parts = String(pair || '은/는').split('/');
  const withJong = parts[0] || '';
  const without = parts[1] || withJong;
  if (!w) return without;
  const code = w.charCodeAt(w.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return without;
  return (code - 0xac00) % 28 === 0 ? without : withJong;
}

export function won(n) {
  return Math.round(Number(n) || 0).toLocaleString('ko-KR');
}
