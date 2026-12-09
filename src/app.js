'use strict';
/* 반편성 도우미 — 학급 명단(엑셀) → 한 칸씩 밀어 배치 → 순위·특이사항 입력 → 교사 조정 → 서식 저장 */

// ================= 상수 =================
const CLASS_NAMES = '가나다라마바사아자차카타파하'.split('');
const TAGS = [
  { key: '생활지도', label: '생활지도 곤란', short: '생', cls: 't-life' },
  { key: '학습부진', label: '학습부진', short: '부', cls: 't-learn' },
  { key: '특수학급', label: '특수학급', short: '특', cls: 't-sped' },
  { key: '쌍둥이', label: '쌍둥이', short: '쌍', cls: 't-twin' },
  { key: '다문화', label: '다문화', short: '다', cls: 't-multi' },
  { key: '전출예정', label: '전출예정', short: '전', cls: 't-move' },
];
const TAG = Object.fromEntries(TAGS.map(t => [t.key, t]));
const BAL_TAGS = TAGS.map(t => t.key); // 반별 균형 표에 세어 보이는 특이사항
// 학급 정원을 셀 때 특수학생(특수학급 표시)은 1명을 더해 2명으로, 전출예정 학생은 곧 떠나 없는 인원이 되므로 0명으로 센다
const SPED = '특수학급', LEAVE = '전출예정';
const leaving = s => s.tags.includes(LEAVE);
const seatOf = s => (leaving(s) ? 0 : s.tags.includes(SPED) ? 2 : 1);
const seats = list => list.reduce((n, s) => n + seatOf(s), 0);
const seatNote = (list = S.students) => [list.some(s => seatOf(s) === 2) && '특수학생은 2명', list.some(leaving) && '전출예정 학생은 0명(인원에서 뺌)'].filter(Boolean).join(', ') + '으로 셉니다';
// 더하고 뺀 인원은 그 학생의 성별 쪽에 붙인다: 남 11+1 · 여 12−1 처럼 보여 준다
const plusSped = list => {
  const up = list.filter(s => seatOf(s) === 2).length, down = list.filter(leaving).length;
  return (up ? `<small class="plus" title="특수학생은 2명으로 셉니다">+${up}</small>` : '') + (down ? `<small class="plus minus" title="전출예정 학생은 인원에서 뺍니다">−${down}</small>` : '');
};
const GENDERS = ['남', '여'];
// 반 전체(남녀 함께) 순위. score 는 엑셀이나 예전 작업에 점수로 적힌 것을 순위로 바꿀 때만 쓴다
const RANKS = [
  { key: 'learnRank', score: 'learnScore', label: '성적', first: () => `성적이 가장 좋음 (${pct().learn}점)` },
  { key: 'diffRank', score: 'diffScore', label: '생활지도곤란도', first: () => '지도가 가장 어려움 (0점)' },
];
// 합산 점수에서 성적과 생활지도곤란도가 차지하는 비율(%). 학년부장이 1단계 기본 설정에서 정한다(기본 성적 40 : 곤란도 60).
// 합산 점수 · 서식1 총점 순위, 다시 배치할 때 비슷한 학생 고르기, 균형 맞추기에 쓴다
const PCT_LEARN = 40;
function pct() {
  const v = S.settings.learnPct, l = Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : PCT_LEARN;
  return { learn: l, diff: 100 - l };
}
const STORE_KEY = 'banpyeon-helper-v1';

// ================= 도우미 =================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
// 엑셀 칸의 순위나 점수: 0 이상의 숫자('3위', '85점'도 됨). 빈칸이나 글자는 null
const plus = v => {
  const t = String(v == null ? '' : v).trim().replace(/\s*[점위등]$/, '');
  const n = t === '' ? NaN : Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const fmtAvg = v => v == null ? '–' : String(Math.round(v * 10) / 10);
const fmtRank = v => v == null ? '–' : v + '위';
// 현재 반: 3 · '3반' · '4학년 3반' · '4-3' → 3
const classNo = v => {
  if (v instanceof Date) return null;
  const t = String(v == null ? '' : v).trim();
  const m = t.match(/(\d+)\s*반/) || t.match(/^[1-6]\s*-\s*(\d+)$/) || t.match(/^(\d+)$/);
  return (m && +m[1]) || null;
};
const num = v => { const n = parseInt(String(v).replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : null; };

function defaultState() {
  const now = new Date();
  const y = now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
  return {
    v: 3,
    settings: {
      curYear: y, curGrade: 4, curClass: 0 /* 0 = 여러 반 */, newYear: y + 1, newGrade: 5, numClasses: 4,
      placeBy: 'number', leaderName: '', learnPct: PCT_LEARN,
    },
    teachers: {},
    students: [],
    relations: [],
    lastMsg: '',
  };
}
let S = defaultState();
const UI = { tab: 'roster', rankClass: null, boardOld: null, boardSort: 'name', preview: 'f1', history: [] };

function className(i) { return i == null ? '' : (CLASS_NAMES[i] || String(i + 1)); }
function classList() { return Array.from({ length: S.settings.numClasses }, (_, i) => i); }
function oldClasses() { return [...new Set(S.students.map(s => s.oldClass))].sort((a, b) => a - b); }
function stuMap() { return new Map(S.students.map(s => [s.id, s])); }
// 화면에서 남·여를 나눌 묶음. 성별이 빈 학생이 있으면 따로 하나 더 둔다
const genderGroups = list => [...GENDERS, ''].filter(g => g || list.some(s => !s.gender));
function group(cls, g) { return S.students.filter(s => s.oldClass === cls && s.gender === g); }

// ================= 저장소(이 컴퓨터의 브라우저) =================
let saveTimer = null;
function persist() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* 저장 불가 환경 */ } }
function commit(opts = {}) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 250);
  if (!opts.silent) render();
}
function restore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || ![1, 2, 3].includes(d.v)) return false;
    UI.notice = rankNote(adoptState(d));
    if (d.v !== 3) persist(); // 예전 판이 저장해 둔 생년월일·연락처를 바로 지운다
    return S.students.length > 0;
  } catch (e) { return false; }
}
// 학생마다 저장하는 것은 이것뿐이다. 생년월일·연락처 같은 개인정보는 두지 않는다
const BLANK = { id: '', oldClass: null, oldNo: null, name: '', gender: '', learnRank: null, diffRank: null, tags: [], nation: '', memo: '', newClass: null, snakeClass: null, locked: false };
function toStudent(s, defaulted = {}) {
  const o = {};
  for (const k in BLANK) o[k] = s[k] === undefined ? BLANK[k] : s[k];
  o.tags = [...o.tags];
  for (const { key, score } of RANKS) {
    if (s[score] != null) o[score] = s[score];
    if (defaulted[`${s.oldClass}|${s.gender}|${key}`]) o[key] = null; // 첫 판이 번호순으로 채워 둔 순위
  }
  return o;
}
function adoptState(d) {
  const base = defaultState();
  for (const k in base.settings) if (d.settings && d.settings[k] != null) base.settings[k] = d.settings[k];
  S = Object.assign(base, { teachers: d.teachers || {}, relations: d.relations || [], lastMsg: d.lastMsg || '' });
  S.students = (d.students || []).map(s => toStudent(s, d.defaulted));
  return settleRanks(S.students);
}

// ================= 순서 · 순위 =================
const byNo = (a, b) => (a.oldNo || 0) - (b.oldNo || 0);
// 순위 없는 학생은 뒤로
const byRank = k => (a, b) => (a[k] == null ? 999 : a[k]) - (b[k] == null ? 999 : b[k]);
const byLearn = (a, b) => byRank('learnRank')(a, b) || byNo(a, b);
const inClass = cls => S.students.filter(s => s.oldClass === cls).sort(byNo);
function placeOrder(cls, g) { return group(cls, g).sort(S.settings.placeBy === 'learn' ? byLearn : byNo); }
// 남녀별 성적 순위(학생 창에 ‘남학생 중 N위’로 보임): 반 전체 성적 순위를 남녀로 나누어 다시 1위부터 센 것
function genderRanks() {
  const m = {};
  for (const cls of oldClasses()) for (const g of GENDERS) {
    group(cls, g).filter(s => s.learnRank != null).sort(byLearn).forEach((s, i) => { m[s.id] = i + 1; });
  }
  return m;
}
const mean = vals => { const a = vals.filter(v => v != null); return a.length ? a.reduce((x, v) => x + v, 0) / a.length : null; };
const avgOf = (list, k) => mean(list.map(s => s[k]));
// 넣어야 하는 순위: 합산 점수 비율이 0% 인 쪽은 넣지 않아도 된다(넣으면 카드에 보이기만 한다)
const rankWeight = r => (r.key === 'learnRank' ? pct().learn : pct().diff);
const needRanks = () => RANKS.filter(r => rankWeight(r) > 0);
const hasRanks = s => needRanks().every(r => s[r.key] != null);
// 합산 점수(100점 만점). 성적은 1위가 성적 비율만큼(기본 40점) → 마지막 0점, 곤란도는 1위(가장 어려움) 0점 → 마지막이 곤란도 비율만큼(기본 60점)이고 사이는 고르게 나눈다.
// 높을수록 상위. 둘 다 매긴 학생만 있다
function totals() {
  const m = {};
  for (const cls of oldClasses()) {
    const list = inClass(cls), n = list.length;
    const { learn, diff } = pct();
    for (const s of list) if (hasRanks(s)) m[s.id] = Math.round(((learn ? learn * (n - s.learnRank) : 0) + (diff ? diff * (s.diffRank - 1) : 0)) / Math.max(1, n - 1));
  }
  return m;
}
const fmtTotal = v => v == null ? '–' : fmtAvg(v) + '점';
// 서식1의 총점 순위: 반 전체(남녀 함께)에서 합산 점수가 높은 차례로 1위부터. 같으면 성적 순위, 번호 차례.
// 넣어야 하는 순위(비율이 0% 가 아닌 쪽)를 다 매긴 학생만 있다
function totalRanks() {
  const m = {};
  for (const cls of oldClasses()) {
    const list = inClass(cls), n = list.length;
    const { learn, diff } = pct();
    const raw = s => (learn ? learn * (n - s.learnRank) : 0) + (diff ? diff * (s.diffRank - 1) : 0); // 합산 점수 × (n − 1), 반 안에서 견주기만 한다
    list.filter(hasRanks).sort((a, b) => raw(b) - raw(a) || byRank('learnRank')(a, b) || byNo(a, b)).forEach((s, i) => { m[s.id] = i + 1; });
  }
  return m;
}

// 아직 쓰지 않은 가장 앞 순위
function nextRank(cls, key) {
  const used = new Set(inClass(cls).map(s => s[key]));
  let r = 1;
  while (used.has(r)) r++;
  return r;
}
// 숫자로 적기. 그 순위에 다른 학생이 있으면 빈 순위가 나올 때까지 한 칸씩 민다. 민 학생 수를 돌려준다
function setRank(s, key, v) {
  const others = inClass(s.oldClass).filter(x => x !== s), n = others.length + 1;
  const at = r => others.find(x => x[key] === r);
  const gapFrom = d => { let r = v; while (r >= 1 && r <= n && at(r)) r += d; return r >= 1 && r <= n ? r : null; };
  let d = s[key] != null && s[key] < v ? -1 : 1; // 뒤로 옮기면 사이의 학생을 앞으로 당긴다
  let gap = gapFrom(d);
  if (gap == null) { d = -d; gap = gapFrom(d); }
  for (let r = gap; r !== v; r -= d) at(r - d)[key] = r;
  s[key] = v;
  return Math.abs(gap - v);
}
// 학생이 반에서 빠질 때: 뒤 순위를 한 칸씩 당긴다
function leaveClass(s) {
  const others = inClass(s.oldClass).filter(x => x !== s);
  for (const { key } of RANKS) {
    if (s[key] != null) others.forEach(x => { if (x[key] > s[key]) x[key]--; });
    s[key] = null;
  }
  fitRanks(others);
}
function looksLikeRanks(vals, n) { return new Set(vals).size === vals.length && vals.every(v => Number.isInteger(v) && v >= 1 && v <= n); }
// 순위가 겹치거나 인원을 넘으면 순서를 지켜 1위부터 다시 매긴다 (첫 판은 남녀 따로 매겨서 겹친다)
function fitRanks(list) {
  let changed = false;
  for (const { key } of RANKS) {
    const a = list.filter(s => s[key] != null).sort((x, y) => x[key] - y[key] || byNo(x, y));
    if (looksLikeRanks(a.map(s => s[key]), list.length)) continue;
    a.forEach((s, i) => { s[key] = i + 1; });
    changed = true;
  }
  return changed;
}
// 점수 → 순위: 높은 점수가 1위, 같으면 번호순. pairs = [[학생, 점수], …]
function rankByScore(pairs, key) { [...pairs].sort((a, b) => b[1] - a[1] || byNo(a[0], b[0])).forEach(([s], i) => { s[key] = i + 1; }); }
// 불러온 자료의 순위를 반마다 정리한다
function settleRanks(students) {
  const out = { scored: false, refit: false };
  for (const cls of new Set(students.map(s => s.oldClass))) {
    const list = students.filter(s => s.oldClass === cls);
    for (const { key, score } of RANKS) {
      const pairs = list.filter(s => s[score] != null).map(s => [s, s[score]]);
      if (pairs.length && !list.some(s => s[key] != null)) {
        if (looksLikeRanks(pairs.map(p => p[1]), list.length)) pairs.forEach(([s, v]) => { s[key] = v; });
        else { rankByScore(pairs, key); out.scored = true; }
      }
      list.forEach(s => { delete s[score]; });
    }
    if (fitRanks(list)) out.refit = true;
  }
  return out;
}
function rankNote(r) {
  return [r.scored && '점수로 적힌 칸은 높은 점수부터 1위로 순위를 매겼습니다 (같은 점수는 번호순)',
    r.refit && '겹치는 순위가 있어 반 전체 순위로 다시 매겼습니다. 순위를 한번 확인해 주세요'].filter(Boolean).join('\n');
}

// ================= 엑셀 읽기 =================
const COLS = [
  ['name', /^(이름|성명|학생명|학생이름|학생성명)$/],
  ['gender', /^(성별|남녀|성)$/],
  ['oldClass', /^(반|학급|현재반|이전반|반명|학반)$/],
  ['newClass', /^진급반$/],
  ['grade', /^(학년|현재학년|이전학년)$/],
  // 반편성 결과 명단의 ‘진급반 기준’ 시트에서 ‘번호’는 진급반 번호다. ‘이전번호’가 있으면 그것이 현재 번호
  ['prevNo', /^(이전|현재)번호$/],
  ['oldNo', /^(번호|출석번호|번|학생번호)$/],
  ['learnRank', /(성적|학습).*(순위|등수|석차)/],
  ['diffRank', /(곤란|생활지도).*(순위|등수|석차)/],
  ['learnScore', /성적|학습(?!부진)/],
  ['diffScore', /곤란|생활지도/],
  ['note', /(특이|비고)/],
  ['nation', /국적/],
  ['memo', /메모/],
];
// 특이사항을 하나씩 나눈 칸(명단 양식의 ○ 고르기 칸). 제목이 이 이름 그대로일 때만
const TAG_COLS = {
  생활지도: /^(생활지도|생활지도곤란|지도곤란)$/,
  학습부진: /^(학습)?부진$/,
  특수학급: /^특수(학급|교육|교육대상)?$/,
  쌍둥이: /^쌍(둥이|생아)$/,
  다문화: /^다문화$/,
  전출예정: /^전출(예정)?$/,
};
function mapHeader(row) {
  const map = {};
  row.forEach((cell, i) => {
    const h = String(cell == null ? '' : cell).replace(/\s|\(.*?\)/g, '');
    if (!h) return;
    const tag = Object.keys(TAG_COLS).find(k => TAG_COLS[k].test(h));
    if (tag) { map.tags = map.tags || {}; if (map.tags[tag] == null) map.tags[tag] = i; return; }
    for (const [key, re] of COLS) {
      if (map[key] != null) continue;
      if (key === 'oldClass' && /진급/.test(h)) continue;
      if (re.test(h)) { map[key] = i; break; }
    }
  });
  if (map.prevNo != null) map.oldNo = map.prevNo;
  return map;
}
// 진급반 칸: '가' · '가반' · '15'(14반 넘게 나눌 때) → 0부터 센 반. '미배정'이나 빈칸은 null
function newClassNo(v) {
  const t = String(v == null ? '' : v).trim().replace(/\s*반$/, '');
  const i = CLASS_NAMES.indexOf(t);
  if (t && i >= 0) return i;
  return /^\d+$/.test(t) && +t >= 1 ? +t - 1 : null;
}
function normGender(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (/^(남|남자|m|male|1|boy)$/.test(s) || s.startsWith('남')) return '남';
  if (/^(여|여자|f|female|2|girl)$/.test(s) || s.startsWith('여')) return '여';
  return '';
}
// '다문화(베트남), 수줍음 많음' → tags + nation + memo
function parseNote(text) {
  let s = String(text == null ? '' : text);
  const tags = [];
  let nation = '';
  const rules = [
    ['생활지도', /생활\s*지도(\s*곤란)?|지도\s*곤란/],
    ['학습부진', /학습\s*부진|부진/],
    ['특수학급', /특수\s*(학급|교육)?|통합\s*학급/],
    ['쌍둥이', /쌍둥이|쌍생아/],
    ['다문화', /다문화(\s*\(([^)]*)\))?/],
    ['전출예정', /전출\s*예정|전출|정원\s*외/],
  ];
  for (const [key, re] of rules) {
    const m = s.match(re);
    if (m) {
      tags.push(key);
      if (key === '다문화' && m[2]) nation = m[2].trim();
      s = s.replace(re, ' ');
    }
  }
  const memo = s.replace(/\s+/g, ' ').replace(/(\s*[,/·;]\s*)+/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '');
  return { tags, nation, memo };
}
// 특이사항 칸: ○ · O · V · ✓ · 예 · 1 · TRUE(엑셀 확인란)처럼 무엇이든 적혀 있으면 해당, 비었거나 X · 아니오 · 0 · FALSE 면 아님.
// 다문화 칸에 ○ 대신 국적(베트남)을 적으면 국적으로 넣는다
const NO_MARK = /^(x|×|✕|✗|n|no|아니오|아니요|아님|없음|무|해당\s*없음|비해당|미해당|-|0|false)$/i;
const YES_MARK = /^(○|◯|〇|o|●|◎|v|✓|✔|☑|y|yes|예|네|해당|있음|유|1|true)$/i;
function tickedTags(r, cols) {
  const tags = [];
  let nation = '';
  for (const [k, i] of Object.entries(cols || {})) {
    const v = String(r[i] == null ? '' : r[i]).trim();
    if (!v || NO_MARK.test(v)) continue;
    tags.push(k);
    if (k === '다문화' && !YES_MARK.test(v)) nation = v.replace(/^다문화\s*\(?\s*|\s*\)$/g, '');
  }
  return { tags, nation };
}
function rowsFromSheet(ws, sheetName, fileName) {
  if (sheetName === GUIDE_SHEET) return { students: [], skipped: true };
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  let hi = -1, map = null;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const m = mapHeader(rows[i]);
    if (m.name != null) { hi = i; map = m; break; }
  }
  if (hi < 0) return { students: [], skipped: true };
  const guessCls = (() => {
    const m = String(fileName).match(/(\d+)\s*반/) || String(fileName).match(/(?:^|[^\d-])[1-6]-(\d{1,2})(?![\d-])/);
    return classNo(sheetName) || (m ? +m[1] : null);
  })();
  const out = [];
  let auto = 0, badNum = 0;
  const readNum = v => { const n = plus(v); if (n == null && String(v == null ? '' : v).trim()) badNum++; return n; };
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    const name = String(r[map.name] == null ? '' : r[map.name]).trim();
    if (!name || /^(이름|성명)$/.test(name)) continue;
    const get = k => (map[k] != null ? r[map[k]] : '');
    const note = parseNote(get('note')), ticked = tickedTags(r, map.tags);
    const nation = String(get('nation') || '').trim() || note.nation || ticked.nation;
    const oldClass = classNo(get('oldClass')) || guessCls;
    auto++;
    out.push(Object.assign({}, BLANK, {
      id: uid(),
      oldClass,
      oldNo: num(get('oldNo')) || auto,
      name,
      gender: normGender(get('gender')),
      learnRank: readNum(get('learnRank')),
      diffRank: readNum(get('diffRank')),
      learnScore: readNum(get('learnScore')),
      diffScore: readNum(get('diffScore')),
      tags: TAGS.map(x => x.key).filter(k => note.tags.includes(k) || ticked.tags.includes(k)),
      nation,
      memo: [note.memo, String(get('memo') || '').trim()].filter(Boolean).join(' / '),
      newClass: newClassNo(get('newClass')),
    }));
  }
  return { students: out, badNum, grade: map.grade != null ? num(rows[hi + 1] && rows[hi + 1][map.grade]) : null };
}

// 한 파일 안에서 같은 학생(반·번호·이름)이 다시 나오면 한 번만 둔다. 반편성 결과 명단은 ‘진급반 기준’과
// ‘이전반 기준’ 두 시트에 같은 학생이 들어 있다. 앞의 학생에 비어 있는 칸은 뒤의 것으로 채운다. 뺀 학생 수를 돌려준다
function dropRepeats(list, from) {
  const seen = new Map(), keep = [];
  let n = 0;
  for (const s of list.slice(from)) {
    const k = `${s.oldClass}|${s.oldNo}|${s.name}`, p = seen.get(k);
    if (!p) { seen.set(k, s); keep.push(s); continue; }
    n++;
    for (const f of ['gender', 'learnRank', 'diffRank', 'learnScore', 'diffScore', 'newClass', 'nation', 'memo']) {
      if ((p[f] == null || p[f] === '') && s[f] != null && s[f] !== '') p[f] = s[f];
    }
    p.tags = [...new Set([...p.tags, ...s.tags])];
  }
  list.splice(from, list.length - from, ...keep);
  return n;
}
async function importFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  let incoming = [];
  const notes = [], mine = S.settings.curClass;
  let badNum = 0;
  for (const f of files) {
    try {
      if (/\.json$/i.test(f.name)) {
        const d = JSON.parse(await f.text());
        const st = d.state || d;
        if (!st.students) throw new Error('작업 파일 형식이 아닙니다');
        if (!S.students.length && files.length === 1) {
          const note = rankNote(adoptState(st));
          UI.history = [];
          toast(`작업 파일을 불러왔습니다 (${S.students.length}명)` + (note ? '\n' + note : ''));
          commit();
          return;
        }
        const list = st.students.map(s => Object.assign(toStudent(s, st.defaulted), { id: uid(), newClass: null, snakeClass: null, locked: false }));
        incoming.push(...list);
        continue;
      }
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      let got = 0;
      const from = incoming.length;
      for (const sn of wb.SheetNames) {
        const r = rowsFromSheet(wb.Sheets[sn], sn, f.name);
        if (r.grade && !S.students.length && !incoming.length) {
          S.settings.curGrade = r.grade;
          S.settings.newGrade = Math.min(6, r.grade + 1);
        }
        got += r.students.length;
        badNum += r.badNum || 0;
        // 반이 적혀 있지 않으면 기본 설정에서 고른 반으로 넣는다. 고르지 않았거나 그 반을 이미 읽었으면
        // 시트마다 따로 묻는다 (시작 반이 현재 반으로 정해지므로 섞이면 안 된다)
        const noCls = r.students.filter(s => s.oldClass == null);
        if (noCls.length) {
          const next = Math.max(0, ...oldClasses(), ...incoming.map(s => s.oldClass)) + 1;
          const c = mine && !incoming.some(s => s.oldClass === mine) ? mine : classNo(prompt(`‘${f.name}’ 파일의 ‘${sn}’ 시트에 반이 적혀 있지 않은 학생이 ${noCls.length}명 있습니다.\n${noCls.slice(0, 3).map(s => s.name).join(', ')}${noCls.length > 3 ? ' …' : ''}\n\n현재 몇 반인가요? (숫자)`, String(next)));
          if (c) noCls.forEach(s => { s.oldClass = c; });
          else notes.push(`${f.name} (${sn}): 반을 알 수 없는 ${noCls.length}명은 빼고 올렸습니다`);
        }
        incoming.push(...r.students.filter(s => s.oldClass != null));
      }
      const twice = dropRepeats(incoming, from);
      if (twice) notes.push(`${f.name}: 여러 시트에 같은 학생이 있어 ${twice}명은 한 번만 올렸습니다`);
      if (!got) notes.push(`${f.name}: '이름' 칸을 찾지 못했습니다`);
    } catch (e) {
      notes.push(`${f.name}: 읽지 못했습니다 (${e.message})`);
    }
  }
  if (!incoming.length) { toast(notes.join('\n') || '올릴 학생이 없습니다', true); return; }

  const incomingCls = [...new Set(incoming.map(s => s.oldClass))].sort((a, b) => a - b);
  if (mine && !incomingCls.includes(mine)) notes.push(`기본 설정의 현재 반은 ${mine}반인데, 파일에 적힌 대로 ${incomingCls.join(', ')}반으로 올렸습니다`);
  const filed = new Set(incoming.filter(s => s.newClass != null)); // 파일에 진급반이 적힌 학생
  const exist = incomingCls.filter(c => S.students.some(s => s.oldClass === c));
  snapshot('명단 올리기 전', true);
  if (exist.length) {
    const ok = confirm(`${exist.join(', ')}반 자료가 이미 있습니다.\n새로 올린 자료로 바꿀까요? 같은 학생의 배치·고정·관계는 그대로 둡니다.\n(취소를 누르면 이 반들은 건너뜁니다)`);
    if (ok) {
      // 배치한 뒤에 순위를 채운 명단을 다시 올려도 배치가 풀리지 않게, 같은 학생(반·이름, 번호가 같으면 먼저)은 이어받는다
      const prev = S.students.filter(s => exist.includes(s.oldClass));
      S.students = S.students.filter(s => !exist.includes(s.oldClass));
      const todo = new Set(incoming);
      for (const sameNo of [true, false]) for (const s of todo) {
        const i = prev.findIndex(p => p.oldClass === s.oldClass && p.name === s.name && (!sameNo || p.oldNo === s.oldNo));
        if (i < 0) continue;
        const [p] = prev.splice(i, 1);
        // 반편성 결과 명단처럼 진급반이 적힌 파일이면 그 반을 따른다
        Object.assign(s, { id: p.id, newClass: s.newClass != null ? s.newClass : p.newClass, snakeClass: p.snakeClass, locked: p.locked });
        todo.delete(s);
      }
      const gone = new Set(prev.map(s => s.id));
      S.relations = S.relations.filter(r => !gone.has(r.a) && !gone.has(r.b));
    } else incoming = incoming.filter(s => !exist.includes(s.oldClass));
  }
  const rn = rankNote(settleRanks(incoming));
  S.students.push(...incoming);
  if (rn) notes.push(rn);
  const placed = incoming.filter(s => filed.has(s));
  if (placed.length) {
    notes.push(`진급반이 적힌 ${placed.length}명은 그 반에 넣었습니다`);
    const need = Math.max(...placed.map(s => s.newClass)) + 1;
    if (need > S.settings.numClasses) {
      S.settings.numClasses = need;
      notes.push(`파일에 ${className(need - 1)}반까지 있어 진급 학급 수를 ${need}개로 늘렸습니다`);
    }
  }
  if (badNum) notes.push(`숫자가 아닌 순위 ${badNum}칸은 비워 두었습니다`);
  const noG = incoming.filter(s => !s.gender).length;
  if (noG) notes.push(`성별을 알 수 없는 학생 ${noG}명 — ‘순위·특이사항’에서 성별을 골라 주세요`);
  if (!oldClasses().includes(UI.rankClass)) UI.rankClass = oldClasses()[0];
  toast(`${[...new Set(incoming.map(s => s.oldClass))].length}개 반, ${incoming.length}명을 올렸습니다` + (notes.length ? '\n' + notes.join('\n') : ''));
  commit();
}

// ================= 엑셀 쓰기 =================
const GUIDE_SHEET = '작성 안내';
// 특이사항은 하나씩 칸을 나눠, 해당하면 ○ 를 고른다(엑셀 고르기 목록 ▼). 예전 양식의 ‘특이사항’ 글 칸도 그대로 읽는다
const TICK = '○';
const TEMPLATE_HEAD = ['반', '번호', '이름', '성별', '성적순위', '생활지도곤란도순위', ...TAGS.map(x => x.label), '국적', '메모(특이사항 내용)'];
const TEMPLATE_W = [6, 6, 12, 6, 9, 18, 9, 9, 9, 8, 8, 9, 10, 32];
const TEMPLATE_ROWS = 300; // 고르기 목록을 다는 줄 수
function setCols(ws, widths) { ws['!cols'] = widths.map(w => ({ wch: w })); }
function noteText(s, withMemo = true) {
  const t = TAGS.filter(t => s.tags.includes(t.key)).map(t => t.key === '다문화' && s.nation ? `다문화(${s.nation})` : t.key);
  if (withMemo && s.memo) t.push(s.memo);
  return t.join(', ');
}
// SheetJS 무료판은 칸 꾸미기 · 고르기 목록을 쓰지 못해, 만든 파일의 첫 시트를 고쳐 넣는다:
// 제목 줄은 굵게 · 색 · 고정, 특이사항 칸은 노란 바탕에 ○ 고르기 목록, 성별 칸은 남 / 여 고르기 목록. 안 되면 꾸미지 않은 파일
async function dressSheet(buf, head) {
  const zip = await JSZip.loadAsync(buf);
  const sp = 'xl/styles.xml', wp = 'xl/worksheets/sheet1.xml';
  let st = await zip.file(sp).async('string'), ws = await zip.file(wp).async('string');
  const grow = (tag, items) => {
    let at = null;
    st = st.replace(new RegExp(`<${tag}s count="(\\d+)">([\\s\\S]*?)</${tag}s>`), (m, n, inner) => { at = +n; return `<${tag}s count="${at + items.length}">${inner}${items.join('')}</${tag}s>`; });
    if (at == null) throw new Error(tag);
    return at;
  };
  const fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const line = s => `<${s} style="thin"><color rgb="FFA6A6A6"/></${s}>`;
  const bold = grow('font', ['<font><b/><sz val="11"/><color theme="1"/><name val="맑은 고딕"/><family val="2"/></font>']);
  const fl = grow('fill', [fill('DDEBF7'), fill('FFE699'), fill('FFF9E5')]);
  const bd = grow('border', [`<border>${['left', 'right', 'top', 'bottom'].map(line).join('')}<diagonal/></border>`]);
  const mid = '<alignment horizontal="center" vertical="center" wrapText="1"/>';
  const xf = grow('cellXf', [
    `<xf numFmtId="0" fontId="${bold}" fillId="${fl}" borderId="${bd}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${mid}</xf>`,
    `<xf numFmtId="0" fontId="${bold}" fillId="${fl + 1}" borderId="${bd}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${mid}</xf>`,
    `<xf numFmtId="0" fontId="0" fillId="${fl + 2}" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>`,
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>',
  ]);
  const ticks = head.map((h, i) => (TAGS.some(x => x.label === h) ? i : -1)).filter(i => i >= 0);
  const sex = head.indexOf('성별'), col = i => XLSX.utils.encode_col(i), N = TEMPLATE_ROWS + 1;
  ws = ws.replace(/<row r="1"([^>]*)>([\s\S]*?)<\/row>/, (m, a, cells) => `<row r="1" ht="34" customHeight="1"${a}>${cells.replace(/<c r="([A-Z]+)1"/g, (c, l) => `<c r="${l}1" s="${xf + (ticks.includes(XLSX.utils.decode_col(l)) ? 1 : 0)}"`)}</row>`);
  ws = ws.replace(/<col min="(\d+)" max="\1"([^>]*?)\/>/g, (m, n, a) => { const i = n - 1; return ticks.includes(i) ? `<col min="${n}" max="${n}"${a} style="${xf + 2}"/>` : i === sex ? `<col min="${n}" max="${n}"${a} style="${xf + 3}"/>` : m; });
  ws = ws.replace('<sheetView workbookViewId="0"/>', '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>');
  const dv = [];
  if (sex >= 0) dv.push(`<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="0" promptTitle="성별" prompt="▼ 단추로 남 / 여를 고르세요." sqref="${col(sex)}2:${col(sex)}${N}"><formula1>"남,여"</formula1></dataValidation>`);
  if (ticks.length) dv.push(`<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="0" promptTitle="특이사항" prompt="해당하면 ▼ 단추로 ${TICK} 를 고르세요. 아니면 비워 둡니다. 여러 칸에 해도 됩니다." sqref="${ticks.map(i => `${col(i)}2:${col(i)}${N}`).join(' ')}"><formula1>"${TICK}"</formula1></dataValidation>`);
  if (dv.length) ws = ws.replace('</sheetData>', `</sheetData><dataValidations count="${dv.length}">${dv.join('')}</dataValidations>`);
  zip.file(sp, st);
  zip.file(wp, ws);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
async function downloadTemplate() {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEAD]);
  setCols(ws, TEMPLATE_W);
  XLSX.utils.book_append_sheet(wb, ws, '학급명단');
  const guide = XLSX.utils.aoa_to_sheet([
    ['반편성 도우미 — 명단 양식 안내'],
    [],
    ['칸', '필수', '설명'],
    ['반', '○', '현재 반 번호 (숫자). 시트 이름을 "1반"처럼 지으면 이 칸은 비워도 됩니다.'],
    ['번호', '○', '현재 출석 번호'],
    ['이름', '○', '외국인은 김나영(JIN NAYING)처럼 한국어 이름 뒤 괄호에 영문'],
    ['성별', '○', '남 / 여'],
    ['성적순위', '', '반 전체(남녀 함께) 순위. 1 = 성적이 가장 좋음. 비워 두고 앱에서 이름을 눌러 매겨도 됩니다. 칸 이름을 성적점수로 바꾸고 점수를 적으면 높은 순으로 순위를 매깁니다.'],
    ['생활지도곤란도순위', '', '반 전체(남녀 함께) 순위. 1 = 지도가 가장 어려움. 비워 두고 앱에서 이름을 눌러 매겨도 됩니다.'],
    [TAGS.map(x => x.label).join(' / '), '', `노란 칸. 해당하는 학생의 칸을 누르면 생기는 ▼ 단추로 ${TICK} 를 고릅니다(직접 적어도 됨). 아니면 비워 둡니다. 한 학생이 여러 칸에 해당해도 됩니다. 올리면 앱의 특이사항에 바로 체크됩니다.`],
    ['국적', '', '다문화 학생의 국적. 다문화 칸에 ○ 대신 국적을 적어도 됩니다.'],
    ['메모(특이사항 내용)', '', '서식의 특이사항(비고) 칸에 함께 적을 내용'],
    [],
    ['여러 반을 한 시트에 써도 되고, 반마다 시트를 나눠도 됩니다.'],
    ['예전 양식처럼 ‘특이사항’ 칸 하나에 “생활지도, 다문화(베트남)”처럼 글로 적어도 읽습니다.'],
  ]);
  setCols(guide, [44, 6, 90]);
  XLSX.utils.book_append_sheet(wb, guide, GUIDE_SHEET);
  await writeWb(wb, '반편성 명단 양식.xlsx', TEMPLATE_HEAD);
}
function classRows(cls) {
  return S.students.filter(s => s.oldClass === cls).sort((a, b) => a.oldNo - b.oldNo)
    .map(s => [s.oldClass, s.oldNo, s.name, s.gender, s.learnRank, s.diffRank,
      ...TAGS.map(t => (s.tags.includes(t.key) ? TICK : '')), s.nation, s.memo]);
}
async function exportClass(cls) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEAD, ...classRows(cls)]);
  setCols(ws, TEMPLATE_W);
  XLSX.utils.book_append_sheet(wb, ws, `${cls}반`);
  const name = `${S.settings.curYear} ${S.settings.curGrade}학년 ${cls}반 반편성 자료.xlsx`;
  await writeWb(wb, name, TEMPLATE_HEAD);
}
// head 를 주면 첫 시트를 명단 양식처럼 꾸민다(특이사항 ○ 고르기 목록)
async function writeWb(wb, name, head) {
  let buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  if (head) try { buf = await dressSheet(buf, head); } catch (e) { console.warn('엑셀 꾸미기 실패', e); }
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
}
function exportResult() {
  if (!S.students.length) return toast('먼저 명단을 올려 주세요', true);
  const set = S.settings;
  const head = ['진급학년', '진급반', '번호', '이름', '성별', '이전학년', '이전반', '이전번호', '총점순위', '성적순위', '생활지도곤란도순위', '합산점수', '특이사항'];
  const rk = totalRanks(), tot = totals();
  const rows = [];
  for (const c of classList()) for (const r of newRoster(c)) {
    const s = r.s;
    rows.push([set.newGrade, className(c), r.no, s.name, s.gender, set.curGrade, s.oldClass, s.oldNo, rk[s.id] || '', s.learnRank, s.diffRank, tot[s.id], noteText(s)]);
  }
  for (const s of S.students.filter(s => s.newClass == null)) rows.push([set.newGrade, '미배정', '', s.name, s.gender, set.curGrade, s.oldClass, s.oldNo, rk[s.id] || '', s.learnRank, s.diffRank, tot[s.id], noteText(s)]);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
  setCols(ws, [8, 7, 6, 12, 6, 8, 7, 8, 8, 9, 18, 9, 30]);
  XLSX.utils.book_append_sheet(wb, ws, '진급반 기준');
  const rows2 = [...S.students].sort((a, b) => a.oldClass - b.oldClass || a.oldNo - b.oldNo)
    .map(s => [set.curGrade, s.oldClass, s.oldNo, s.name, s.gender, className(s.newClass) || '미배정', rk[s.id] || '', noteText(s)]);
  const ws2 = XLSX.utils.aoa_to_sheet([['학년', '반', '번호', '이름', '성별', '진급반', '총점순위', '특이사항'], ...rows2]);
  setCols(ws2, [6, 6, 6, 12, 6, 8, 8, 30]);
  XLSX.utils.book_append_sheet(wb, ws2, '이전반 기준');
  writeWb(wb, `${set.newYear}학년도 ${set.newGrade}학년 반편성 결과.xlsx`);
}
function saveWork() {
  const blob = new Blob([JSON.stringify({ app: '반편성 도우미', savedAt: new Date().toISOString(), state: S }, null, 1)], { type: 'application/json' });
  const d = new Date();
  const stamp = `${d.getMonth() + 1}월${d.getDate()}일 ${d.getHours()}시${String(d.getMinutes()).padStart(2, '0')}분`;
  download(blob, `반편성 작업 ${S.settings.curGrade}학년 (${stamp}).json`);
}
function download(blob, name) {
  if (typeof window.__captureDownload === 'function') { window.__captureDownload(blob, name); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast(`저장했습니다: ${name}`);
}

// ================= 예시 자료 =================
function makeSample() {
  let seed = 20261126;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const sur = '김이박최정강조윤장임한오서신권황안송류홍전고문양손배백허남심노하곽성차주우구민유나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경'.slice(0, 30).split('');
  const boy = ['민준', '서준', '도윤', '예준', '시우', '하준', '주원', '지호', '지후', '준우', '준서', '건우', '도현', '현우', '우진', '선우', '서진', '민재', '유준', '연우', '정우', '승우', '시윤', '이준', '은우', '지환', '승현', '윤우', '민성', '준혁', '태윤', '로운'];
  const girl = ['서연', '서윤', '지우', '서현', '민서', '하은', '하윤', '윤서', '지유', '지민', '채원', '수아', '지아', '다은', '은서', '예은', '수빈', '소율', '예린', '지원', '유나', '시은', '아린', '하린', '다인', '채은', '유진', '서아', '나은', '예서', '라희', '가온'];
  const used = new Set();
  const nameOf = g => { for (;;) { const n = pick(sur) + pick(g === '남' ? boy : girl); if (!used.has(n)) { used.add(n); return n; } } };
  const students = [];
  const sizes = [25, 24, 26, 25];
  sizes.forEach((size, ci) => {
    const cls = ci + 1;
    const list = [];
    const nb = Math.round(size / 2 + (rnd() - .5) * 3);
    for (let i = 0; i < size; i++) {
      const g = i < nb ? '남' : '여';
      list.push({ name: nameOf(g), gender: g });
    }
    list.sort(byName);
    list.forEach((s, i) => {
      students.push(Object.assign({}, BLANK, s, { id: uid(), oldClass: cls, oldNo: i + 1, tags: [] }));
    });
  });
  // 순위: 반 전체 1위부터 (성적이 낮으면 곤란도가 조금 높게)
  for (let c = 1; c <= sizes.length; c++) {
    const cl = students.filter(s => s.oldClass === c);
    rankByScore(cl.map(s => [s, rnd()]), 'learnRank');
    rankByScore(cl.map(s => [s, rnd() + (s.learnRank > cl.length * .7 ? .35 : 0)]), 'diffRank');
  }
  // 특이사항
  const bySpec = (c, g, cond) => students.filter(s => s.oldClass === c && s.gender === g).sort(cond)[0];
  for (let c = 1; c <= sizes.length; c++) {
    bySpec(c, '남', byRank('diffRank')).tags.push('생활지도');
    if (c % 2) bySpec(c, '여', byRank('diffRank')).tags.push('생활지도');
    bySpec(c, c % 2 ? '남' : '여', (a, b) => b.learnRank - a.learnRank).tags.push('학습부진');
  }
  const sp = students.find(s => s.oldClass === 2 && s.gender === '남' && !s.tags.length);
  sp.tags.push('특수학급'); sp.memo = '특수학급 선생님과 협의 완료';
  const mc = students.find(s => s.oldClass === 3 && s.gender === '여' && !s.tags.length);
  mc.name = '김나영(JIN NAYING)'; mc.tags.push('다문화'); mc.nation = '중국';
  const mv = students.find(s => s.oldClass === 4 && !s.tags.length);
  mv.tags.push('전출예정'); mv.memo = '2월 이사 예정';
  // 쌍둥이(1반·2반) 와 동명이인(1반·3반)
  const t1 = students.find(s => s.oldClass === 1 && s.gender === '남' && !s.tags.length);
  const t2 = students.find(s => s.oldClass === 2 && s.gender === '여' && !s.tags.length);
  t2.name = t1.name.slice(0, 1) + '서윤';
  t1.tags.push('쌍둥이'); t2.tags.push('쌍둥이'); t1.memo = `쌍둥이(${t2.name})`; t2.memo = `쌍둥이(${t1.name})`;
  const d1 = students.find(s => s.oldClass === 1 && s.gender === '여' && !s.tags.length);
  const d3 = students.find(s => s.oldClass === 3 && s.gender === '여' && !s.tags.length && s !== mc);
  d3.name = d1.name;
  // 번호 다시 (가나다순)
  for (let c = 1; c <= sizes.length; c++) students.filter(s => s.oldClass === c).sort(byName).forEach((s, i) => { s.oldNo = i + 1; });
  return { students, twins: [t1.id, t2.id] };
}
function loadSample() {
  if (S.students.length && !confirm('지금 올린 명단을 지우고 예시 자료를 불러올까요?\n(지금 상태는 ‘순간 저장’에 남겨 둡니다)')) return;
  snapshot('예시 자료 불러오기 전', true);
  const keep = S.settings;
  S = defaultState();
  S.settings = Object.assign(S.settings, { curYear: keep.curYear, newYear: keep.newYear, curGrade: 4, newGrade: 5, numClasses: 4 });
  const { students, twins } = makeSample();
  S.students = students;
  S.teachers = { 1: '', 2: '', 3: '', 4: '' };
  S.relations.push({ id: uid(), a: twins[0], b: twins[1], type: 'apart', memo: '쌍둥이 — 학부모가 다른 반 희망' });
  UI.rankClass = 1;
  UI.history = [];
  toast('예시 자료(4개 반, 100명)를 불러왔습니다. 실제 학생이 아닙니다.');
  commit();
}

// ================= 반 배치 =================
function pushHistory(label) {
  UI.history.push({ label, a: S.students.map(s => [s.id, s.newClass, s.snakeClass]), msg: S.lastMsg });
  if (UI.history.length > 60) UI.history.shift();
}
function undo() {
  const h = UI.history.pop();
  if (!h) return toast('되돌릴 작업이 없습니다');
  const m = stuMap();
  for (const [id, nc, sc] of h.a) { const s = m.get(id); if (s) { s.newClass = nc; s.snakeClass = sc; } }
  S.lastMsg = h.msg;
  toast(`되돌렸습니다: ${h.label}`);
  commit();
}

// ================= 순간 저장 =================
// 작업 상태를 통째로 이 컴퓨터의 브라우저에 여러 개 남겨 두고, 그때로 돌아간다.
// 직접 남긴 것은 20개, 큰 작업 앞에서 저절로 남긴 것은 최근 10개까지 둔다
const SNAP_KEY = STORE_KEY + '-snaps', SNAP_MINE = 20, SNAP_AUTO = 10;
function snaps() {
  try { const l = JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
// 저장 공간이 모자라면 저절로 남긴 것부터 오래된 차례로 지운다
function putSnaps(list) {
  for (;;) {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(list)); return true; } catch (e) {
      const i = list.map(x => x.auto).lastIndexOf(true);
      if (i < 0) return false;
      list.splice(i, 1);
    }
  }
}
function snapshot(label, auto) {
  if (!S.students.length) return false;
  const state = JSON.stringify(S);
  let list = snaps();
  if (auto && list[0] && list[0].state === state) return true; // 바로 앞에 남긴 것과 같으면 또 남기지 않는다
  list.unshift({ id: uid(), at: new Date().toISOString(), label: label || '', auto: !!auto, state });
  const mine = list.filter(x => !x.auto).slice(0, SNAP_MINE), autos = list.filter(x => x.auto).slice(0, SNAP_AUTO);
  list = list.filter(x => mine.includes(x) || autos.includes(x));
  if (putSnaps(list)) return true;
  toast('브라우저 저장 공간이 모자라 순간 저장을 남기지 못했습니다. 오래된 순간 저장을 지우거나 ‘작업 파일 저장’을 쓰세요', true);
  return false;
}
function snapWhen(iso) {
  const d = new Date(iso), hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? `오늘 ${hm}` : `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm}`;
}
function snapInfo(st) {
  const list = st.students || [];
  const placed = list.filter(s => s.newClass != null).length, moved = list.filter(s => s.snakeClass != null && s.newClass !== s.snakeClass).length;
  const ranked = list.filter(hasRanks).length;
  return `학생 ${list.length}명 · ${placed ? `${(st.settings || {}).numClasses}개 반에 배치${moved ? ` (옮긴 학생 ${moved}명)` : ''}` : '배치 전'} · 순위 넣은 학생 ${ranked}명${(st.relations || []).length ? ` · 관계 ${st.relations.length}개` : ''}`;
}
// 돌아가기 전 지금 상태도 저절로 남기므로, 앞의 상태를 열어 보고 다시 돌아올 수 있다
function loadSnap(id) {
  const x = snaps().find(y => y.id === id);
  if (!x) return toast('그 순간 저장을 찾지 못했습니다', true);
  if (!confirm(`${snapWhen(x.at)}${x.label ? ` ‘${x.label}’` : ''} 상태로 돌아갈까요?\n지금 상태는 ‘돌아가기 전 상태’로 순간 저장에 남겨 둡니다.`)) return;
  snapshot('돌아가기 전 상태', true);
  const note = rankNote(adoptState(JSON.parse(x.state)));
  UI.history = [];
  if (!oldClasses().includes(UI.rankClass)) UI.rankClass = oldClasses()[0];
  S.lastMsg = `${snapWhen(x.at)}${x.label ? ` ‘${x.label}’` : ''} 상태로 돌아왔습니다. 돌아오기 전 상태는 ‘순간 저장’에 있습니다.`;
  $('#modal-root').innerHTML = '';
  toast(`${snapWhen(x.at)} 상태로 돌아왔습니다 (${S.students.length}명)` + (note ? '\n' + note : ''));
  commit();
}
function snapRows() {
  const list = snaps();
  if (!list.length) return '<p class="hint">아직 남긴 순간 저장이 없습니다.</p>';
  return `<table class="t"><thead><tr><th class="l">남긴 때</th><th class="l">메모</th><th class="l">그때 상태</th><th></th></tr></thead><tbody>${list.map(x => {
    let st = {};
    try { st = JSON.parse(x.state); } catch (e) { /* 깨진 것 */ }
    return `<tr><td class="l" style="white-space:nowrap">${snapWhen(x.at)}</td><td class="l" style="min-width:7em">${x.auto ? '<span class="badge b-auto">저절로</span> ' : ''}${esc(x.label)}</td><td class="l" style="font-size:12px">${snapInfo(st)}</td>
      <td style="white-space:nowrap"><button data-act="snap-load" data-id="${x.id}">이때로 돌아가기</button> <button class="ghost danger" data-act="snap-del" data-id="${x.id}" title="이 순간 저장 지우기" aria-label="지우기">✕</button></td></tr>`;
  }).join('')}</tbody></table>`;
}
function openSnaps() {
  openModal('순간 저장 — 앞의 작업 상태로 돌아가기', `
    <p class="hint" style="margin-top:0">지금 작업 상태를 남겨 두고, 나중에 그때로 돌아갈 수 있습니다. ${helpBtn('snaps')}</p>
    <p class="hint help-box" data-help="snaps"${helpOpen.has('snaps') ? '' : ' hidden'}>명단 · 순위 · 특이사항 · 관계 · 반 배치를 사진 찍듯 남깁니다. 돌아갈 때 지금 상태도 저절로 남으니, 앞의 상태를 열어 보고 다시 돌아와도 됩니다.
    배치하기 · 다시 배치하기 · 명단 다시 올리기 · 모두 지우기처럼 큰 작업 앞에서는 저절로 남깁니다(최근 ${SNAP_AUTO}개). 직접 남긴 것은 ${SNAP_MINE}개까지 둡니다.</p>
    <div class="btn-row" style="margin-bottom:14px">
      <input id="snap-label" placeholder="메모 (예: 1차 배치 뒤 조정 끝)" maxlength="40" style="flex:1">
      <button class="primary" data-act="snap-save" ${S.students.length ? '' : 'disabled'}>📸 지금 상태 남기기</button>
    </div>
    <div id="snap-list">${snapRows()}</div>
    <p class="hint">순간 저장은 이 컴퓨터의 이 브라우저에만 있습니다. 다른 컴퓨터로 옮기려면 ‘작업 파일 저장’을 쓰세요. 이 컴퓨터를 다른 사람과 함께 쓰면, 일을 마친 뒤 <button class="ghost danger" data-act="snap-clear">순간 저장 모두 지우기</button></p>`);
}

// 긴 설명은 접어 두고 ‘ⓘ 설명’ 단추를 눌러야 보인다. 펼친 것은 다시 그려도 펼친 채로 둔다
const helpOpen = new Set();
const helpBtn = key => `<button class="help-btn${helpOpen.has(key) ? ' on' : ''}" data-act="help" data-key="${key}" aria-expanded="${helpOpen.has(key)}" title="설명 보기 / 접기">ⓘ 설명</button>`;
const helpBox = (key, html, tag = 'div') => `<${tag} class="hint help-box" data-help="${key}"${helpOpen.has(key) ? '' : ' hidden'}>${html}</${tag}>`;
function checkReady() {
  if (!S.students.length) { toast('먼저 1단계에서 명단을 올려 주세요', true); return false; }
  const noG = S.students.filter(s => !s.gender);
  if (noG.length) { toast(`성별이 비어 있는 학생이 있습니다: ${noG.slice(0, 5).map(s => s.name).join(', ')}`, true); return false; }
  return true;
}
// 시작 반: 1반 남 가·여 나, 2반 남 나·여 다 … 현재 반마다 한 칸씩 민다
function startClass(cls, g) { return (cls - 1 + (g === '남' ? 0 : 1)) % S.settings.numClasses; }
// k번째(0부터) 학생이 갈 반: 시작 반부터 한 바퀴 돌고, 다음 바퀴는 거꾸로 (ㄹ자)
function placedClass(cls, g, k) {
  const N = S.settings.numClasses, pos = k % N;
  return (startClass(cls, g) + (Math.floor(k / N) % 2 === 0 ? pos : N - 1 - pos)) % N;
}
// 한 반·한 성별의 학생을 차례대로 놓는다. 특수학생은 2명으로 세므로, 그 반은 같은 성별의 다음 차례를
// (다음 현재 반의 차례여도) 한 번 건너뛴다. 그래서 반마다 남학생·여학생 정원이 고르게 들어간다.
// 한 바퀴를 다 채우지 못하고 남는 학생(마지막 바퀴)은 그 바퀴의 남은 차례 가운데 지금까지 그 성별 정원이
// 적은 반, 같으면 전체 정원이 적은 반에 들어간다(그 반들 사이의 차례는 ㄹ자 그대로). 남는 학생을 규칙대로만
// 놓으면 여러 현재 반의 남는 학생이 같은 반에 겹쳐 몇 반에 인원이 몰린다.
// cnt 는 지금까지 놓은 정원(성별마다 · all), place(s, c) 는 학생을 놓고 cnt 에 센다
function placeGroup(cls, g, owe, cnt, place) {
  const N = S.settings.numClasses, list = placeOrder(cls, g).filter(s => !leaving(s));
  let k = 0;
  const put = (s, c) => {
    if (s.tags.includes(SPED)) owe[c] = (owe[c] || 0) + 1;
    place(s, c);
  };
  for (let i = 0; i < list.length;) {
    while (owe[placedClass(cls, g, k)]) owe[placedClass(cls, g, k++)]--;
    const left = list.length - i, slots = N - k % N;
    if (left < slots) {
      const turn = Array.from({ length: slots }, (_, j) => placedClass(cls, g, k + j));
      const pick = turn.map((c, j) => ({ c, j }))
        .sort((a, b) => cnt[g][a.c] - cnt[g][b.c] || cnt.all[a.c] - cnt.all[b.c] || a.j - b.j)
        .slice(0, left).sort((a, b) => a.j - b.j).map(p => p.c);
      for (const c of turn) if (!pick.includes(c) && owe[c]) owe[c]--; // 이번 차례를 건너뛴 반은 빚을 갚은 셈
      pick.forEach((c, j) => put(list[i + j], c));
      break;
    }
    put(list[i++], placedClass(cls, g, k++));
  }
}
// 전출예정 학생은 인원에 넣지 않으므로 ㄹ자 차례를 쓰지 않고 따로 나눈다: 반마다 전출예정 학생 수가 고르게,
// 같으면 그 학생의 현재 반 아이들이 적은 반, 같으면 시작 반부터. at(학생) 은 규칙대로 놓인 반
function placeLeavers(groups, at, place) {
  const N = S.settings.numClasses, cnt = Array(N).fill(0);
  for (const s of S.students) if (leaving(s) && at(s) != null && at(s) < N) cnt[at(s)]++;
  for (const [cls, g] of groups) for (const s of placeOrder(cls, g).filter(leaving)) {
    const mine = Array(N).fill(0);
    for (const o of S.students) if (o.oldClass === cls && !leaving(o) && at(o) != null && at(o) < N) mine[at(o)]++;
    const c = Array.from({ length: N }, (_, i) => (startClass(cls, g) + i) % N).sort((a, b) => cnt[a] - cnt[b] || mine[a] - mine[b])[0];
    place(s, c);
    cnt[c]++;
  }
}
// 교사가 정한 반: 📌고정한 학생, 처음 배치에서 직접 옮긴 학생, 반편성 결과 명단에서 진급반을 받아온 학생(처음 배치가 없음)
const validClass = s => s.newClass != null && s.newClass < S.settings.numClasses;
const isMoved = s => validClass(s) && !s.locked && s.newClass !== s.snakeClass;
// 맞바꿀 학생을 고를 때 견주는 것: 현재 반 안의 성적 · 생활지도곤란도 순위를 0(1위) ~ 1(마지막)로 고른 값
function rankPos(s, size) {
  const n = size[s.oldClass] || 1, at = r => (r == null ? null : n > 1 ? (r - 1) / (n - 1) : 0);
  return { learn: at(s.learnRank), diff: at(s.diffRank) };
}
// 두 학생이 얼마나 다른가(작을수록 비슷). 합산 점수 비율대로(기본 곤란도 60 · 성적 40) 보고, 생활지도 · 학습부진 표시가 다르면 더 멀다.
// 특수학생 여부가 다르면 정원이 달라지므로 가장 멀다
function unlike(a, b, size) {
  const pa = rankPos(a, size), pb = rankPos(b, size);
  let d = 0, w = 0;
  for (const [k, wt] of [['diff', pct().diff / 100], ['learn', pct().learn / 100]]) if (pa[k] != null && pb[k] != null) { d += wt * Math.abs(pa[k] - pb[k]); w += wt; }
  const tagGap = ['생활지도', '학습부진'].filter(t => a.tags.includes(t) !== b.tags.includes(t)).length;
  return (seatOf(a) !== seatOf(b) ? 10 : 0) + tagGap * 0.5 + (w ? d / w : 1);
}
// o 를 to 반으로 옮기면 ‘다른 반 · 같은 반’ 관계가 새로 깨지는가(1) 아닌가(0)
// where: 학생이 지금 어느 반에 있는 것으로 볼지(규칙 자리에서 견줄 때)
function breaksRelation(o, to, where = s => s.newClass) {
  const m = stuMap();
  return S.relations.some(r => {
    if (r.a !== o.id && r.b !== o.id) return false;
    const other = m.get(r.a === o.id ? r.b : r.a);
    if (!other || where(other) == null) return false;
    return r.type === 'apart' ? where(other) === to : where(other) === where(o) && where(other) !== to;
  }) ? 1 : 0;
}
// 규칙대로 놓은 뒤, 교사가 정한 반이 규칙과 다른 학생은 그 반으로 보낸다. 그만큼 인원이 틀어지지 않게, 그 반에 규칙대로 들어간
// 같은 성별 학생 하나를 그 학생의 규칙 자리로 맞바꾼다. 고르는 차례:
//  ① 특수학생 여부가 같은 학생(정원이 같게)
//  ② 현재 반 인원: 바꾼 뒤 현재 반마다 진급반별 학생 수가 덜 치우치는 학생. 보통은 옮긴 학생과 같은 현재 반 학생이라
//     한 반 아이들이 한 진급반에 몰리지 않는다
//  ③ 생활지도곤란도 · 성적이 가장 비슷한 학생(생활지도 · 학습부진 표시도 봄)
// 교사가 정한 학생끼리 서로 자리를 바꾼 꼴이면(특수학생 하나 ↔ 같은 성별 학생 둘도) 따로 바꾸지 않는다.
// kept: 학생 id → 교사가 정한 반, slot: 학생 id → 이번에 규칙대로 놓인 반(교사가 정한 학생 가운데 규칙대로 놓은 학생만)
function keepTeacherClasses(kept, slot, used) {
  const N = S.settings.numClasses, size = {}, mix = {};
  const all = [...kept].map(([id, c]) => ({ s: S.students.find(x => x.id === id), c, at: slot.has(id) ? slot.get(id) : c }));
  for (const k of all) k.s.newClass = k.c;
  for (const s of S.students) {
    size[s.oldClass] = (size[s.oldClass] || 0) + 1;
    (mix[s.oldClass] = mix[s.oldClass] || Array(N).fill(0))[s.newClass] += 1; // 현재 반마다 진급반별 학생 수
  }
  const pairs = [], alone = [];
  const away = all.filter(k => k.at !== k.c && !leaving(k.s)).sort((a, b) => a.s.oldClass - b.s.oldClass || byNo(a.s, b.s));
  const done = new Set();
  for (const a of away) for (const b of away) {
    if (done.has(a) || done.has(b) || a === b || a.s.gender !== b.s.gender || seatOf(a.s) !== seatOf(b.s)) continue;
    if (a.c === b.at && b.c === a.at) done.add(a).add(b);
  }
  // 특수학생 하나(정원 2명)와 같은 성별 학생 둘이 서로 자리를 바꾼 꼴(균형 맞추기가 특수학생을 나눈 것)도 따로 바꾸지 않는다
  for (const a of away) {
    if (done.has(a) || seatOf(a.s) !== 2) continue;
    const two = away.filter(o => !done.has(o) && o.s.gender === a.s.gender && seatOf(o.s) === 1 && o.c === a.at && o.at === a.c).slice(0, 2);
    if (two.length === 2) { done.add(a); two.forEach(o => done.add(o)); }
  }
  for (const k of away) {
    if (done.has(k)) continue;
    // o 를 k.c 에서 k.at 으로 옮길 때 o 의 현재 반이 얼마나 더 치우치는가(제곱합이 늘어나는 만큼)
    const tilt = o => { const m = mix[o.oldClass]; return 2 * (m[k.at] - m[k.c]) + 2; };
    const p = S.students.filter(o => !kept.has(o.id) && !used.has(o.id) && !leaving(o) && o.gender === k.s.gender && o.newClass === k.c)
      .map(o => ({ o, sp: seatOf(o) !== seatOf(k.s), r: breaksRelation(o, k.at), t: tilt(o), d: unlike(k.s, o, size) }))
      .sort((x, y) => x.sp - y.sp || x.r - y.r || x.t - y.t || x.d - y.d || (x.o.oldClass === k.s.oldClass ? 0 : 1) - (y.o.oldClass === k.s.oldClass ? 0 : 1) || x.o.oldClass - y.o.oldClass || byNo(x.o, y.o))[0];
    if (!p) { alone.push(k.s); continue; }
    used.add(p.o.id);
    p.o.newClass = p.o.snakeClass = k.at;
    mix[p.o.oldClass][k.c]--; mix[p.o.oldClass][k.at]++;
    pairs.push([k.s, p.o]);
  }
  return { pairs, alone };
}
// 그래도 반마다 남녀 정원이 1명 넘게 차이 나면(다른 반 선생님이 따로 배치해 보낸 결과 명단이 한쪽에 몰렸을 때 같은) 교사가 정하지 않은
// 학생을 많은 반에서 적은 반으로 하나씩 옮긴다. 고르는 차례: 특수학생이 아닌 학생 → 옮긴 뒤 현재 반 아이들이 덜 치우치는 학생 →
// 생활지도 · 학습부진 표시가 없고 성적 · 곤란도가 가운데에 가까운 학생(반 분위기를 덜 바꾸게). taken 은 이미 맞바꾼 학생.
// slot 을 주면 규칙 자리에서 맞춘다: 특수학생 때문에 규칙대로만 놓아도 정원이 2명 차이 날 때가 있어, 이것까지 규칙으로 친다.
// 교사가 정한 학생도 규칙 자리(slot)에 있는 것으로 보고 그 자리를 옮기므로, 교사가 반을 바꿔도 다시 배치할 때마다 같은 결과가 나온다.
// 정원이 고른데(차이 1명) 특수학생이 있는 반이 정원 적은 쪽이면, 특수학생이 없는 많은 쪽 반에서 하나를 데려온다(why: 'sped').
// 돌려주는 것: [옮긴 학생, 원래 반, 간 반, 'gap' | 'sped'] 들
function evenOut(kept, taken, slot) {
  const N = S.settings.numClasses, size = {}, mix = {}, moved = [];
  const where = s => (slot && slot.has(s.id) ? slot.get(s.id) : s.newClass);
  const movable = o => (slot ? !kept.has(o.id) || slot.has(o.id) : !kept.has(o.id) && !taken.has(o.id));
  for (const s of S.students) {
    size[s.oldClass] = (size[s.oldClass] || 0) + 1;
    (mix[s.oldClass] = mix[s.oldClass] || Array(N).fill(0))[where(s)] += 1;
  }
  const seatsIn = (c, g) => seats(S.students.filter(s => where(s) === c && (!g || s.gender === g)));
  const middle = s => {
    const p = rankPos(s, size);
    const w = pct();
    return (p.diff == null ? w.diff / 200 : w.diff / 100 * Math.abs(p.diff - 0.5)) + (p.learn == null ? w.learn / 200 : w.learn / 100 * Math.abs(p.learn - 0.5))
      + ['생활지도', '학습부진'].filter(t => s.tags.includes(t)).length * 0.5;
  };
  for (let guard = 0; guard < S.students.length; guard++) {
    const cl = classList(), spreadOf = g => { const a = cl.map(c => seatsIn(c, g)); return Math.max(...a) - Math.min(...a); };
    // 옮길 수 있는 (성별, 많은 반, 적은 반): 그 성별 정원이 가장 많은 반 → 가장 적은 반. 남녀는 고른데 전체가 2명 넘게 차이 나면
    // 전체가 가장 많은 반 → 가장 적은 반으로, 그 성별이 한 명 더 많은 쪽
    const top = (list, f) => { const v = Math.max(...list.map(f)); return list.filter(c => f(c) === v); };
    let ways = [];
    const bad = GENDERS.filter(x => spreadOf(x) > 1);
    if (bad.length) {
      const w = Math.max(...bad.map(spreadOf));
      for (const g of bad.filter(x => spreadOf(x) === w))
        for (const src of top(cl, c => seatsIn(c, g))) for (const dst of top(cl, c => -seatsIn(c, g))) ways.push({ g, src, dst });
    } else if (spreadOf() > 1) {
      for (const src of top(cl, c => seatsIn(c))) for (const dst of top(cl, c => -seatsIn(c)))
        for (const g of GENDERS) if (seatsIn(src, g) > seatsIn(dst, g)) ways.push({ g, src, dst });
    } else {
      // 정원이 고르게 나뉘지 않아 한 명 적은 반이 생길 때, 특수학생이 있는 반이 그 적은 쪽이면 특수학생이 없는 많은 쪽 반에서
      // 하나를 데려온다. 특수학생 반은 2명으로 세어 이미 실제 학생이 한 명 적은데, 정원까지 적으면 실제 학생이 2명 적어진다
      // (정원 22 · 23 → 실제 21 · 23명). 데려와도 정원은 22 · 23 그대로, 실제 학생 차이는 1명이 된다
      const sped = c => S.students.some(s => where(s) === c && seatOf(s) === 2), hi = Math.max(...cl.map(c => seatsIn(c)));
      for (const dst of cl.filter(c => sped(c) && seatsIn(c) < hi)) for (const src of cl.filter(c => !sped(c) && seatsIn(c) === hi))
        for (const g of GENDERS) if (seatsIn(src, g) > seatsIn(dst, g)) ways.push({ g, src, dst, why: 'sped' });
    }
    if (!ways.length) break;
    // 그 가운데 옮긴 뒤 현재 반 아이들이 가장 덜 치우치는 학생 하나(같으면 전체 정원이 많은 반 → 적은 반, 가운데에 가까운 학생)
    const p = ways.flatMap(({ g, src, dst, why }) => S.students
      .filter(o => where(o) === src && o.gender === g && movable(o) && !leaving(o))
      .map(o => ({ o, src, dst, why, sp: seatOf(o) === 2 ? 1 : 0, r: breaksRelation(o, dst, where), t: 2 * (mix[o.oldClass][dst] - mix[o.oldClass][src]) + 2, w: seatsIn(dst) - seatsIn(src), d: middle(o) })))
      .sort((x, y) => x.sp - y.sp || x.r - y.r || x.t - y.t || x.w - y.w || x.d - y.d || x.o.oldClass - y.o.oldClass || byNo(x.o, y.o) || x.dst - y.dst)[0];
    if (!p) break;
    if (slot && kept.has(p.o.id)) slot.set(p.o.id, p.dst); else p.o.newClass = p.o.snakeClass = p.dst;
    mix[p.o.oldClass][p.src]--; mix[p.o.oldClass][p.dst]++;
    if (!slot) taken.add(p.o.id);
    moved.push([p.o, p.src, p.dst, p.why || 'gap']);
  }
  return moved;
}
// ‘다른 반 · 같은 반’ 관계가 지켜지지 않으면 관계의 한 학생을 맞는 반으로 보내고, 그 반의 같은 성별 · 같은 정원(특수 · 전출예정)
// 학생 하나와 맞바꿔 반 인원을 그대로 둔다. 고르는 차례: 다른 관계를 깨지 않음 → 현재 반 아이들이 덜 치우침(보통 같은 현재 반 학생) →
// 생활지도곤란도 · 성적이 비슷함. stay(학생)이면 옮기지 않는다. 맞바꾼 [옮긴 학생, 대신 온 학생, 원래 반, 간 반] 들을 돌려준다.
// slot 을 주면 규칙 자리에서 맞춘다(evenOut 처럼): 교사가 정한 학생도 규칙 자리(slot)에 있는 것으로 보고 그 자리를 옮기고, 나머지는
// 처음 배치 기록(snakeClass)도 바꾼다. 그래서 교사가 반을 바꾸거나 균형을 맞춘 뒤 다시 배치해도 같은 결과가 나온다.
// slot 이 없으면 지금 반에서 맞추고, 교사가 옮긴 것으로 남는다
function fixRelations(list, stay, slot) {
  const N = S.settings.numClasses, m = stuMap(), size = {}, mix = {}, out = [];
  const where = s => (slot && slot.has(s.id) ? slot.get(s.id) : s.newClass), placed = s => where(s) != null && where(s) < N;
  const put = (s, c) => { if (slot && slot.has(s.id)) slot.set(s.id, c); else { s.newClass = c; if (slot) s.snakeClass = c; } };
  for (const s of S.students) {
    size[s.oldClass] = (size[s.oldClass] || 0) + 1;
    if (placed(s)) (mix[s.oldClass] = mix[s.oldClass] || Array(N).fill(0))[where(s)]++;
  }
  const broken = r => { const a = m.get(r.a), b = m.get(r.b); return !!(a && b && placed(a) && placed(b) && (r.type === 'apart' ? where(a) === where(b) : where(a) !== where(b))); };
  for (const r of list) {
    if (!broken(r)) continue;
    const a = m.get(r.a), b = m.get(r.b), ways = [];
    for (const [x, y] of [[b, a], [a, b]]) {
      if (stay(x)) continue;
      const from = where(x);
      for (const dst of r.type === 'apart' ? classList().filter(c => c !== where(y)) : [where(y)]) for (const o of S.students) {
        if (o === x || o === y || where(o) !== dst || stay(o) || o.gender !== x.gender || seatOf(o) !== seatOf(x)) continue;
        const mx = mix[x.oldClass], mo = mix[o.oldClass];
        const tilt = x.oldClass === o.oldClass ? 0 : 2 * (mx[dst] - mx[from]) + 2 + 2 * (mo[from] - mo[dst]) + 2;
        ways.push({ x, o, from, dst, r: breaksRelation(x, dst, where) + breaksRelation(o, from, where), t: tilt, d: unlike(x, o, size) });
      }
    }
    const w = ways.sort((p, q) => p.r - q.r || p.t - q.t || p.d - q.d || p.x.oldClass - q.x.oldClass || byNo(p.x, q.x) || p.o.oldClass - q.o.oldClass || byNo(p.o, q.o) || p.dst - q.dst)[0];
    if (!w) continue;
    put(w.x, w.dst); put(w.o, w.from);
    mix[w.x.oldClass][w.from]--; mix[w.x.oldClass][w.dst]++; mix[w.o.oldClass][w.dst]--; mix[w.o.oldClass][w.from]++;
    out.push([w.x, w.o, w.from, w.dst]);
  }
  return out;
}
const swapText = list => list.map(([x, o, f, d]) => `${x.name} ${className(f)}→${className(d)}(대신 ${o.name} ${className(d)}→${className(f)})`).join(', ');
const relOf = (a, b) => S.relations.find(r => (r.a === a.id && r.b === b.id) || (r.a === b.id && r.b === a.id)) || null;
const pairsIn = ms => ms.flatMap((a, i) => ms.slice(i + 1).map(b => [a, b]));
const multiName = n => (['', '', '', '세', '네', '다섯'][n] || n) + '쌍둥이';
// 쌍둥이 · 세쌍둥이 묶음. 쌍둥이 표시를 한 학생끼리 ① 관계를 정했거나 ② 메모에 상대 이름이 있거나(쌍둥이(권예준)) ③ 성이 같고 둘 다
// 메모에 ‘세쌍둥이’라고 적었으면 한 묶음으로 잇는다. ④ 그래도 혼자인 학생 가운데 성이 같은 학생이 둘이면 쌍둥이, 셋이면 세쌍둥이로 본다.
// 못 찾으면 alone(짝을 고르면 관계로 이어진다).
// 묶음마다 ms(현재 반 · 번호 차례), rels(그 안의 관계), type: 모든 두 학생 사이가 같은 관계면 'apart' | 'together',
// 관계가 하나도 없으면 '', 일부만 정했거나 섞였으면 'some'
function twinGroups() {
  const tw = S.students.filter(s => s.tags.includes('쌍둥이')).sort((a, b) => a.oldClass - b.oldClass || byNo(a, b));
  const up = new Map(tw.map(s => [s.id, s.id]));
  const root = id => { while (up.get(id) !== id) id = up.get(id); return id; };
  const join = (a, b) => { const x = root(a.id), y = root(b.id); if (x !== y) up.set(x, y); };
  const byId = new Map(tw.map(s => [s.id, s]));
  for (const r of S.relations) if (byId.has(r.a) && byId.has(r.b)) join(byId.get(r.a), byId.get(r.b));
  for (const a of tw) for (const o of tw) if (a !== o && (a.memo || '').includes(o.name)) join(a, o);
  const sur = s => s.name.trim().charAt(0), many = s => /세\s*쌍|삼\s*쌍|삼둥|[네넷]\s*쌍/.test(s.memo || '');
  for (const a of tw) for (const o of tw) if (a !== o && sur(a) === sur(o) && many(a) && many(o)) join(a, o); // 메모에 ‘세쌍둥이’라 적은 같은 성 학생
  const sizeOf = s => tw.filter(o => root(o.id) === root(s.id)).length;
  const single = tw.filter(s => sizeOf(s) === 1);
  for (const a of single) {
    const same = single.filter(o => sur(o) === sur(a));
    if (same.length === 2 || same.length === 3) same.forEach(o => join(o, same[0]));
  }
  const groups = [], seen = new Set();
  for (const s of tw) {
    const k = root(s.id);
    if (seen.has(k)) continue;
    seen.add(k);
    const ms = tw.filter(o => root(o.id) === k);
    if (ms.length < 2) continue;
    const ts = pairsIn(ms).map(([a, b]) => (relOf(a, b) || {}).type || '');
    groups.push({ ms, rels: pairsIn(ms).map(([a, b]) => relOf(a, b)).filter(Boolean), type: ts.every(t => t === ts[0]) ? ts[0] : 'some' });
  }
  return { groups, alone: tw.filter(s => sizeOf(s) === 1) };
}
// 쌍둥이 · 세쌍둥이(ids)를 모두 다른 반('apart') / 모두 같은 반('together') / 정하지 않음('')으로: 두 학생마다 관계를 정한다.
// 쌍둥이 표시가 없는 학생에는 붙인다. 이미 배치했고 어긋나면 같은 성별 · 비슷한 학생과 맞바꿔 바로 맞춘다(교사가 옮긴 것으로 남음)
function setTwin(ids, type) {
  const m = stuMap(), ms = [...new Set(ids)].map(id => m.get(id)).filter(Boolean);
  if (ms.length < 2) return toast('짝이 될 학생을 먼저 고르세요', true);
  const pairs = pairsIn(ms);
  if (pairs.every(([a, b]) => (relOf(a, b) || {}).type === (type || undefined)) && ms.every(s => s.tags.includes('쌍둥이'))) return;
  const who = ms.map(s => s.name).join(' · ');
  pushHistory(`쌍둥이 ${who}`);
  for (const s of ms) if (!s.tags.includes('쌍둥이')) s.tags = TAGS.map(x => x.key).filter(k => k === '쌍둥이' || s.tags.includes(k));
  const rels = [];
  for (const [a, b] of pairs) {
    let r = relOf(a, b);
    if (!type) { S.relations = S.relations.filter(x => x !== r); continue; }
    if (r) r.type = type;
    else S.relations.push(r = { id: uid(), a: a.id, b: b.id, type, memo: ms.length > 2 ? multiName(ms.length) : '쌍둥이' });
    rels.push(r);
  }
  const label = type === 'apart' ? '다른 반' : type === 'together' ? '같은 반' : '';
  let msg = label ? `${who}: ${ms.length > 2 ? '모두 ' : ''}${label}으로 정했습니다` : `${who}: 정하지 않음으로 바꿨습니다`;
  if (label && ms.every(validClass)) {
    const sw = fixRelations(rels, s => s.locked || (isMoved(s) && !ms.includes(s)));
    const ok = rels.every(r => (type === 'apart') === (m.get(r.a).newClass !== m.get(r.b).newClass));
    msg += sw.length ? `. 맞추려고 맞바꿨습니다: ${swapText(sw)}${ok ? '' : '. 그래도 다 맞지 않아 직접 옮겨 주세요'}`
      : ok ? ` (지금 ${ms.map(s => className(s.newClass) + '반').join(' · ')}이라 그대로)` : '. 맞바꿀 학생이 없어(📌고정 등) 직접 옮겨 주세요';
  }
  S.lastMsg = msg;
  toast(msg);
  commit();
}
// 규칙대로 놓는다. 순위·특이사항으로 학생을 옮기는 일은 교사가 한다. all 이 아니면 교사가 정한 반(고정 · 직접 옮김 · 받아온 반)은
// 그대로 두고, 고정만 남기려면 all
function runPlace(all) {
  if (!checkReady()) return;
  const keep = s => validClass(s) && (s.locked || (!all && s.newClass !== s.snakeClass));
  if (all) {
    const moved = S.students.filter(isMoved).length;
    if (moved && !confirm(`처음 배치에서 옮겼거나 결과 명단에서 반을 받아온 학생 ${moved}명도 규칙대로 다시 놓습니다(📌고정한 학생은 그대로). 계속할까요?`)) return;
  }
  if (S.students.some(s => s.newClass != null)) snapshot(all ? '옮긴 학생도 다시 배치하기 전' : '다시 배치하기 전', true);
  pushHistory(all ? '옮긴 학생도 다시 배치' : '반 배치');
  const kept = new Map(S.students.filter(keep).map(s => [s.id, s.newClass]));
  const owe = Object.fromEntries(GENDERS.map(g => [g, {}]));
  const N = S.settings.numClasses, zero = () => Array(N).fill(0);
  const cnt = Object.fromEntries([...GENDERS, 'all'].map(g => [g, zero()]));
  // 교사가 정한 학생은 처음 배치 기록(snakeClass)을 그대로 둔다. 그래서 다음에 다시 배치해도 계속 ‘옮긴 학생 · 받아온 반’으로 남는다
  const slot = new Map(), rule = new Map(); // rule: 학생 id → 규칙대로 놓인 반
  const place = (s, c) => {
    if (kept.has(s.id)) slot.set(s.id, c); else s.snakeClass = s.newClass = c;
    rule.set(s.id, c);
    const n = seatOf(s);
    cnt[s.gender][c] += n; cnt.all[c] += n;
  };
  // 한 현재 반 · 한 성별이 모두 교사가 정한 반이면(다른 반 선생님이 보낸 결과 명단 같은) 그 묶음은 차례를 쓰지 않고 그 반에 먼저 센다.
  // 그래서 남은 학생이 맞바꿈 없이 ㄹ자로 고르게 들어가, 내 반 아이들이 몇 진급반에 몰리지 않는다
  const groups = oldClasses().flatMap(cls => GENDERS.map(g => [cls, g, group(cls, g)])).filter(([, , list]) => list.length);
  const fixed = ([, , list]) => list.every(s => kept.has(s.id));
  for (const [, , list] of groups.filter(fixed)) for (const s of list) {
    const n = seatOf(s);
    cnt[s.gender][s.newClass] += n; cnt.all[s.newClass] += n;
    rule.set(s.id, s.newClass);
  }
  for (const [cls, g] of groups.filter(x => !fixed(x))) placeGroup(cls, g, owe[g], cnt, place);
  placeLeavers(groups.filter(x => !fixed(x)), s => rule.get(s.id), place);
  const leavers = S.students.filter(leaving).length;
  const ruled = evenOut(kept, new Set(), slot);
  const related = fixRelations(S.relations, s => kept.has(s.id) && !slot.has(s.id), slot); // 받아온 반(통째로 정해진 묶음)만 그대로
  const taken = new Set();
  const { pairs, alone } = keepTeacherClasses(kept, slot, taken);
  const evened = kept.size ? evenOut(kept, taken) : [];
  const names = list => list.slice(0, 6).join(', ') + (list.length > 6 ? ` 외 ${list.length - 6}쌍` : '');
  const moveText = list => list.map(([s, a, b]) => `${s.name} ${className(a)}→${className(b)}`).join(', ');
  const gapFix = ruled.filter(x => x[3] !== 'sped'), spedFix = ruled.filter(x => x[3] === 'sped');
  S.lastMsg = `배치 완료 (${S.settings.placeBy === 'learn' ? '성적순' : '번호순'}). 현재 반마다 시작 반을 한 칸씩 밀었습니다. 한 바퀴를 못 채우고 남는 학생은 그 성별 정원이 적은 반부터 넣어 반 인원을 고르게 했습니다.${S.students.some(s => s.tags.includes(SPED)) ? ' 특수학생은 2명으로 세어, 그 학생이 들어간 반은 같은 성별의 다음 차례를 한 번 건너뛰었습니다(남녀 정원을 고르게).' : ''}${leavers ? ` 전출예정 학생 ${leavers}명은 곧 떠나므로 반 인원에서 빼고, 반마다 고르게 따로 나눴습니다(진급반 명단 ${LEAVE_NO}번부터).` : ''}`
    + (kept.size ? ` 📌고정 · 직접 옮김 · 받아온 반 ${kept.size}명은 그대로 두었습니다.` : '')
    + (pairs.length ? ` 그 반에 있던 같은 성별 학생 ${pairs.length}명을 대신 맞바꿨습니다(같은 현재 반 아이들이 몰리지 않게, 생활지도곤란도 · 성적이 비슷한 학생으로): ${names(pairs.map(([k, p]) => `${k.name} ↔ ${p.name}`))}.` : '')
    + (alone.length ? ` 맞바꿀 학생이 없던 학생: ${alone.map(s => s.name).join(', ')}.` : '')
    + (gapFix.length ? ` 특수학생 때문에 정원이 2명 차이 나서 ${moveText(gapFix)}(으)로 맞췄습니다.` : '')
    + (spedFix.length ? ` 특수학생이 있는 반이 정원 적은 반이 되지 않게(특수학생을 2명으로 세어 실제 학생이 2명까지 적어지지 않게) ${moveText(spedFix)}(으)로 옮겼습니다.` : '')
    + (related.length ? ` ‘다른 반 · 같은 반’ 관계를 지키려고 ${related.length}쌍을 맞바꿨습니다: ${swapText(related)}.` : '')
    + (evened.length ? ` 반 인원을 맞추려고 ${evened.length}명을 옮겼습니다: ${names(evened.map(([s, a, b]) => `${s.name} ${className(a)}→${className(b)}`)).replace('쌍', '명')}.` : '')
    + ' 순위 때문에 자동으로 옮긴 학생은 없습니다.';
  toast('배치를 마쳤습니다');
  commit();
}

// ================= 균형 맞추기 =================
// 같은 현재 반 · 같은 성별(특수학생은 특수학생끼리) 두 학생의 진급반을 맞바꿔, 반마다 남녀별 성적 · 생활지도곤란도 평균 순위와
// 생활지도 곤란 · 특수 · 학습부진 학생 수를 고르게 한다. 반 정원 · 남녀 정원 · 현재 반별 인원은 바뀌지 않는다.
// 생활지도 곤란 학생과 특수학생은 함께 센다: 특수학생이 있는 반은 생활지도 곤란 학생을 그만큼 덜 받는다.
// 특수학생이 한 반에 몰려 있으면 먼저 나눈다(특수학생 하나를 보내고 그 반의 같은 성별 학생 둘을 데려옴, 정원은 같음).
// 교사가 정한 학생(📌고정 · 직접 옮김 · 받아온 반)은 옮기지 않고, 순위가 빈 학생은 맞바꾸지 않으며, 한 학생은 한 번만 옮긴다.
// 옮긴 학생은 ‘옮긴 학생’으로 남아 다시 배치해도 그대로다. 덜 옮기려고, 평균 순위 차이가 BAL_GAP위 · 학생 수 차이가 1명 안이 되면 멈춘다
const BAL_GAP = 1.5;
const BAL_COUNTS = [
  { label: '생활지도 곤란 + 특수', of: s => s.tags.includes('생활지도') + s.tags.includes(SPED) }, // 둘 다인 학생은 2
  { label: '학습부진', of: s => +s.tags.includes('학습부진') },
];
function balanceSums() {
  const cl = classList(), st = S.students.filter(s => validClass(s) && !leaving(s));
  const ser = GENDERS.flatMap(g => RANKS.map(r => ({ g, k: r.key, label: `${r.key === 'learnRank' ? '성적' : '곤란'}(${g})`, sum: cl.map(() => 0), n: cl.map(() => 0) })));
  for (const s of st) for (const x of ser) if (s.gender === x.g && s[x.k] != null) { x.sum[s.newClass] += s[x.k]; x.n[s.newClass]++; }
  const tags = BAL_COUNTS.map(t => ({ ...t, n: cl.map(c => st.filter(s => s.newClass === c).reduce((v, s) => v + t.of(s), 0)) }));
  return { ser, tags };
}
// s 를 from 반에서 to 반으로 옮긴 셈을 더하거나(1) 되돌린다(−1)
function balanceMove(b, s, from, to, sign) {
  for (const x of b.ser) if (x.g === s.gender && s[x.k] != null) { x.sum[from] -= sign * s[x.k]; x.sum[to] += sign * s[x.k]; x.n[from] -= sign; x.n[to] += sign; }
  for (const x of b.tags) { const v = sign * x.of(s); x.n[from] -= v; x.n[to] += v; }
}
const balAvgs = x => x.sum.map((v, c) => (x.n[c] ? v / x.n[c] : null)).filter(v => v != null);
const gapOf = a => (a.length ? Math.max(...a) - Math.min(...a) : 0);
const spreadSq = a => { if (!a.length) return 0; const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length; };
// 반별 평균 순위가 고르지 않은 정도. 성적과 곤란도는 합산 점수 비율대로 무게를 두고(50 : 50 이면 1 : 1, 0% 인 쪽은 맞추지 않음),
// 학생 수 1명 차이는 평균 순위 1.4위 차이쯤으로 친다
const serWeight = x => (x.k === 'learnRank' ? pct().learn : pct().diff) / 50;
const balanceCost = b => b.ser.reduce((v, x) => v + serWeight(x) * spreadSq(balAvgs(x)), 0) + 2 * b.tags.reduce((v, x) => v + spreadSq(x.n), 0);
const isBalanced = b => b.ser.every(x => !serWeight(x) || gapOf(balAvgs(x)) <= BAL_GAP) && b.tags.every(x => gapOf(x.n) <= 1);
const spedIn = () => classList().map(c => S.students.filter(s => validClass(s) && s.newClass === c && seatOf(s) === 2).length);
function balanceClasses() {
  const b = balanceSums(), pairs = [], trios = [], used = new Set(), cl = classList();
  const was = { ser: b.ser.map(x => gapOf(balAvgs(x))), tags: b.tags.map(x => gapOf(x.n)), sped: gapOf(spedIn()) };
  const movable = S.students.filter(s => validClass(s) && !s.locked && !isMoved(s) && !leaving(s));
  const mix = {}; // 현재 반마다 진급반별 학생 수
  for (const s of S.students.filter(validClass)) (mix[s.oldClass] = mix[s.oldClass] || cl.map(() => 0))[s.newClass]++;
  // moves([학생, 원래 반, 갈 반]…)를 하면 현재 반 아이들이 얼마나 더 치우치는가(제곱합이 늘어나는 만큼)
  const tiltOf = moves => {
    const m = new Map(), key = (o, c) => `${o}|${c}`, get = (o, c) => (m.has(key(o, c)) ? m.get(key(o, c)) : mix[o][c]);
    const cells = new Set(moves.flatMap(([s, f, t]) => [key(s.oldClass, f), key(s.oldClass, t)]));
    const sq = () => [...cells].reduce((v, k) => { const [o, c] = k.split('|').map(Number); return v + get(o, c) ** 2; }, 0);
    const before = sq();
    for (const [s, f, t] of moves) { m.set(key(s.oldClass, f), get(s.oldClass, f) - 1); m.set(key(s.oldClass, t), get(s.oldClass, t) + 1); }
    return sq() - before;
  };
  const apply = moves => {
    for (const [s, f, t] of moves) { balanceMove(b, s, f, t, 1); mix[s.oldClass][f]--; mix[s.oldClass][t]++; s.newClass = t; used.add(s); }
  };
  // ① 특수학생 나누기: 특수학생이 가장 많은 반의 특수학생을 가장 적은 반으로 보내고, 그 반의 같은 성별 학생 둘을 데려온다.
  // 고르는 차례: 관계를 깨지 않음 → 현재 반 아이들이 덜 치우침(보통 둘 가운데 하나는 특수학생과 같은 현재 반) → 평균 순위가 고르게
  // 특수학생을 받을 반은 정원 적은 반(한 명 적은 쪽)이 아닌 반을 먼저 고른다. 정원은 바뀌지 않으므로, 적은 반이 받으면 특수학생 반의
  // 실제 학생이 2명 적어진다(배치하기의 evenOut 과 같은 까닭)
  const seatCnt = cl.map(c => seats(S.students.filter(s => validClass(s) && s.newClass === c))), seatHi = Math.max(...seatCnt);
  for (let guard = 0; guard < S.students.length; guard++) {
    const sp = spedIn(), hi = Math.max(...sp), lo = Math.min(...sp);
    if (hi - lo <= 1) break;
    let best = null;
    for (const a of movable) {
      if (used.has(a) || !a.tags.includes(SPED) || sp[a.newClass] !== hi) continue;
      const X = a.newClass;
      for (const Y of cl.filter(c => sp[c] === lo)) {
        if (breaksRelation(a, Y)) continue;
        const pool = movable.filter(o => !used.has(o) && o.newClass === Y && o.gender === a.gender && !o.tags.includes(SPED) && !breaksRelation(o, X));
        for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
          const moves = [[a, X, Y], [pool[i], Y, X], [pool[j], Y, X]];
          const t = tiltOf(moves), short = seatCnt[Y] < seatHi ? 1 : 0;
          for (const [s, f, to] of moves) balanceMove(b, s, f, to, 1);
          const c = balanceCost(b);
          for (const [s, f, to] of moves) balanceMove(b, s, f, to, -1);
          if (!best || short < best.short || (short === best.short && (t < best.t || (t === best.t && c < best.c)))) best = { moves, short, t, c };
        }
      }
    }
    if (!best) break;
    apply(best.moves);
    trios.push(best.moves);
  }
  // ② 같은 현재 반 · 같은 성별 학생끼리 맞바꾸기(순위를 다 넣은 학생만)
  const free = movable.filter(hasRanks);
  const kin = (a, o) => a.oldClass === o.oldClass && a.gender === o.gender && a.tags.includes(SPED) === o.tags.includes(SPED) && a.newClass !== o.newClass;
  let cur = balanceCost(b);
  while (!isBalanced(b)) {
    let best = null;
    for (let i = 0; i < free.length; i++) {
      const a = free[i];
      if (used.has(a)) continue;
      for (let j = i + 1; j < free.length; j++) {
        const o = free[j];
        if (used.has(o) || !kin(a, o)) continue;
        balanceMove(b, a, a.newClass, o.newClass, 1); balanceMove(b, o, o.newClass, a.newClass, 1);
        const c = balanceCost(b);
        balanceMove(b, o, o.newClass, a.newClass, -1); balanceMove(b, a, a.newClass, o.newClass, -1);
        if (c < cur - 1e-9 && (!best || c < best.c) && !breaksRelation(a, o.newClass) && !breaksRelation(o, a.newClass)) best = { a, o, c };
      }
    }
    if (!best) break;
    const { a, o } = best, ca = a.newClass, co = o.newClass;
    apply([[a, ca, co], [o, co, ca]]);
    pairs.push([a, o]);
    cur = best.c;
  }
  return {
    pairs, trios, done: isBalanced(b) && gapOf(spedIn()) <= 1,
    ser: b.ser.map((x, i) => ({ label: x.label, w: serWeight(x), before: was.ser[i], after: gapOf(balAvgs(x)) })).filter(x => x.w),
    tags: b.tags.map((x, i) => ({ label: x.label, before: was.tags[i], after: gapOf(x.n) })),
    sped: { before: was.sped, after: gapOf(spedIn()) },
  };
}
function runBalance() {
  if (!S.students.some(validClass)) return toast('먼저 배치해 주세요', true);
  if (isBalanced(balanceSums()) && gapOf(spedIn()) <= 1) return toast(`이미 고르게 되어 있습니다 (반별 평균 순위 차이 ${BAL_GAP}위 안, 생활지도 곤란 + 특수 · 학습부진 학생 수 차이 1명 안)`);
  snapshot('균형 맞추기 전', true);
  pushHistory('균형 맞추기');
  const { pairs, trios, done, ser, tags, sped } = balanceClasses();
  if (!pairs.length && !trios.length) {
    UI.history.pop();
    return toast('더 고르게 옮길 학생이 없습니다. 📌고정 · 직접 옮긴 학생은 옮기지 않고, 순위가 빈 학생은 맞바꾸지 않습니다', true);
  }
  const f = v => String(Math.round(v * 10) / 10);
  const cn = className;
  const shown = pairs.slice(0, 10).map(([a, o]) => `${a.name} ${cn(o.newClass)}→${cn(a.newClass)} ↔ ${o.name} ${cn(a.newClass)}→${cn(o.newClass)}`);
  S.lastMsg = '균형 맞추기:'
    + (trios.length ? ` 특수학생이 한 반에 몰리지 않게 ${trios.map(([[a, x, y], [o1], [o2]]) => `특수학생 ${a.name}을(를) ${cn(x)}→${cn(y)}반으로 보내고 같은 성별 ${o1.name} · ${o2.name}을(를) ${cn(y)}→${cn(x)}반으로 데려왔습니다`).join(', ')}(정원은 특수학생 2명으로 같음, 반마다 특수학생 수 차이 ${sped.before}→${sped.after}명).` : '')
    + (pairs.length ? ` 같은 현재 반 · 같은 성별 학생 ${pairs.length}쌍(${pairs.length * 2}명)의 반을 맞바꿨습니다.` : '')
    + ` 반 정원 · 남녀 정원은 그대로입니다. 반별 평균 순위 차이 ${ser.map(x => `${x.label} ${f(x.before)}→${f(x.after)}위`).join(' · ')}`
    + ` · 학생 수 차이 ${tags.map(x => `${x.label} ${x.before}→${x.after}명`).join(' · ')}.`
    + (done ? '' : ' 📌고정 · 직접 옮긴 학생 · 순위가 빈 학생 · 관계 조건 때문에 여기까지 맞췄습니다.')
    + (pairs.length ? ` 맞바꾼 학생: ${shown.join(', ')}${pairs.length > 10 ? ` 외 ${pairs.length - 10}쌍` : ''}.` : '')
    + ' 옮긴 학생은 ‘옮긴 학생’으로 남아 다시 배치해도 그대로입니다. 마음에 들지 않으면 ‘되돌리기’를 누르세요.';
  toast(`${trios.length ? `특수학생 ${trios.length}명을 나누고 ` : ''}${pairs.length ? `${pairs.length}쌍을 맞바꿔 ` : ''}균형을 맞췄습니다`);
  commit();
}

// ================= 확인할 점 =================
function warnings() {
  const out = [];
  const N = S.settings.numClasses;
  const m = stuMap();
  const un = S.students.filter(s => s.newClass == null || s.newClass >= N);
  if (un.length && S.students.some(s => s.newClass != null)) out.push({ lv: 'err', t: `아직 반이 정해지지 않은 학생 ${un.length}명: ${un.slice(0, 8).map(s => s.name).join(', ')}${un.length > 8 ? ' …' : ''}` });
  if (N >= 2) {
    const seen = {};
    for (const s of S.students) if (s.newClass != null) { const k = s.newClass + '|' + s.name.replace(/\(.*\)/, '').trim(); (seen[k] = seen[k] || []).push(s); }
    for (const k in seen) if (seen[k].length > 1) out.push({ lv: 'err', t: `동명이인이 같은 반(${className(seen[k][0].newClass)}반)에 있습니다: ${seen[k].map(s => `${s.name}(${s.oldClass}반)`).join(', ')}`, ids: seen[k].map(s => s.id) });
  }
  for (const r of S.relations) {
    const a = m.get(r.a), b = m.get(r.b);
    if (!a || !b || a.newClass == null || b.newClass == null) continue;
    if (r.type === 'apart' && a.newClass === b.newClass) out.push({ lv: 'err', t: `'다른 반' 조건이 지켜지지 않았습니다: ${a.name} · ${b.name} (${className(a.newClass)}반)`, ids: [a.id, b.id] });
    if (r.type === 'together' && a.newClass !== b.newClass) out.push({ lv: 'err', t: `'같은 반' 조건이 지켜지지 않았습니다: ${a.name}(${className(a.newClass)}반) · ${b.name}(${className(b.newClass)}반)`, ids: [a.id, b.id] });
  }
  if (S.students.some(s => s.newClass != null)) {
    const sizes = classList().map(c => seats(S.students.filter(s => s.newClass === c)));
    const spedNote = S.students.some(s => seatOf(s) !== 1) ? ` — ${seatNote().replace('셉니다', '셈')}` : '';
    if (Math.max(...sizes) - Math.min(...sizes) > 1) out.push({ lv: 'warn', t: `반별 인원 차이가 ${Math.max(...sizes) - Math.min(...sizes)}명입니다 (${sizes.map((v, c) => className(c) + v).join(' · ')})${spedNote}` });
    for (const g of GENDERS) {
      const gs = classList().map(c => seats(S.students.filter(s => s.newClass === c && s.gender === g)));
      if (Math.max(...gs) - Math.min(...gs) > 2) out.push({ lv: 'warn', t: `${g}학생 수가 반마다 ${Math.max(...gs) - Math.min(...gs)}명까지 차이 납니다 (${gs.map((v, c) => className(c) + v).join(' · ')})${spedNote}` });
    }
    // 특수학생 반이 정원 적은 쪽이면 실제 학생이 2명 적다(배치하기는 이렇게 두지 않지만, 직접 옮기면 생길 수 있다)
    const hi = Math.max(...sizes), sped = c => S.students.some(s => s.newClass === c && seatOf(s) === 2);
    const low = classList().filter(c => sped(c) && sizes[c] < hi), full = classList().filter(c => !sped(c) && sizes[c] === hi);
    if (Math.max(...sizes) - Math.min(...sizes) <= 1 && low.length && full.length) {
      const real = c => S.students.filter(s => s.newClass === c && !leaving(s)).length;
      out.push({ lv: 'info', t: `특수학생이 있는 ${low.map(c => `${className(c)}반(정원 ${sizes[c]}명 · 실제 학생 ${real(c)}명)`).join(', ')}이 정원 적은 반이 되어, 특수학생이 없는 ${full.map(c => className(c) + '반').join(' · ')}(${hi}명)보다 실제 학생이 ${hi - Math.min(...low.map(real))}명 적습니다. ${full.length > 1 ? '그 가운데 한 반' : className(full[0]) + '반'}에서 같은 성별 학생 하나를 옮기면 정원 차이는 그대로 1명이고 실제 학생 차이는 줄어듭니다(‘다시 배치하기’도 이렇게 맞춥니다). 일부러 적게 둔 것이면 그대로 두세요.` });
    }
  }
  if (S.settings.placeBy === 'learn' && S.students.some(s => s.newClass != null)) {
    const no = S.students.filter(s => s.learnRank == null).length;
    if (no) out.push({ lv: 'warn', t: `학생 순서가 ‘성적순’인데 성적 순위가 없는 학생이 ${no}명 있습니다. 이 학생들은 현재 반마다 맨 뒤 차례로 들어갑니다.${pct().learn ? '' : ' 성적 비율이 0%라 성적을 넣지 않는다면 학생 순서를 ‘번호순’으로 바꿔 다시 배치하세요.'}` });
  }
  const on = oldClasses().length;
  if (on > 1 && on !== N) out.push({ lv: 'info', t: `현재 반은 ${on}개인데 진급 학급 수는 ${N}개로 되어 있습니다. 다르면 1단계 ‘기본 설정’에서 고친 뒤 다시 배치해 주세요.` });
  // 특수학급 + 전출예정: 곧 떠나는 학생으로 보고 0명으로 센다. 표에는 특수학급 ‘전출 1’로 보여, 특수학생이 있는 반처럼 보일 수 있다
  const both = S.students.filter(s => leaving(s) && s.tags.includes(SPED));
  if (both.length) out.push({ lv: 'info', t: `${both.map(s => `${s.name}(${s.oldClass}반 ${s.oldNo}번${validClass(s) ? ` → ${className(s.newClass)}반` : ''})`).join(', ')}: 특수학급과 전출예정이 함께 표시되어 있어 곧 떠나는 학생으로 보고 반 인원과 균형 맞추기에서 뺐습니다(특수학생 반으로 치지 않음). 전출하지 않는 학생이면 전출예정 표시를 끄고 ‘다시 배치하기’ → ‘균형 맞추기’를 눌러 주세요. 그러면 특수학생 2명으로 세고, 그 반은 생활지도 곤란 학생을 덜 받습니다.` });
  const tg = twinGroups();
  const twins = [...tg.groups.filter(g => g.type === '' || g.type === 'some').flatMap(g => g.ms), ...tg.alone.filter(s => !S.relations.some(r => r.a === s.id || r.b === s.id))];
  if (twins.length) out.push({ lv: 'info', t: `쌍둥이 학생 ${twins.map(s => s.name).join(', ')} — 아래 ‘쌍둥이’ 칸에서 학부모 의견에 따라 다른 반 / 같은 반을 눌러 정해 주세요` });
  return out;
}
function badIds() {
  const set = new Set();
  for (const w of warnings()) if (w.lv === 'err' && w.ids) w.ids.forEach(i => set.add(i));
  return set;
}

// ================= 서식 만들기 =================
// 진급반 번호: 2027학년도부터 남녀 구분 없이 가나다순(학급편성 계획 ‘4. 출석부 작성’).
// 외국인은 김나영(JIN NAYING)처럼 한국어 이름으로 정렬된다.
// 전출예정 학생은 40번부터 매긴다. 떠나도 남는 학생들의 번호가 꼬이지 않는다
const LEAVE_NO = 40;
function newRoster(c) {
  const list = S.students.filter(s => s.newClass === c);
  const leave = s => s.tags.includes('전출예정');
  const order = arr => [...arr].sort((a, b) => byName(a, b) || a.oldClass - b.oldClass || byNo(a, b));
  const stay = order(list.filter(s => !leave(s))), from = Math.max(LEAVE_NO, stay.length + 1);
  return [...stay.map((s, i) => ({ s, no: i + 1 })), ...order(list.filter(leave)).map((s, i) => ({ s, no: from + i }))];
}
// 2027학년도 학급편성 계획의 붙임 서식대로. 서식1에 생년월일, 서식2에 학부모연락처 칸은 없다
function form1Blocks(cls, pageBreak) {
  const set = S.settings;
  const list = S.students.filter(s => s.oldClass === cls).sort((a, b) => a.oldNo - b.oldNo);
  const rk = totalRanks();
  const m = list.filter(s => s.gender === '남').length, f = list.filter(s => s.gender === '여').length;
  const rows = [
    { h: 9, cells: [
      { text: `${set.curYear}학년도  ${set.curGrade}학년 ${cls}반`, cs: 2, bold: true },
      { text: `(남:${m}명  여:${f}명  계:${list.length}명)`, cs: 3 },
      { text: `담임  ${S.teachers[cls] || '　　　'}  (인)`, align: 'right' }] },
    { h: 10, cells: ['번호', '이름', '성별', '총점\n순위', '진급반', '특이사항\n(비고)'].map(t => ({ text: t, head: true })) },
    ...list.map(s => ({ h: 7.5, cells: [
      { text: s.oldNo }, { text: s.name }, { text: s.gender }, { text: rk[s.id] || '' },
      { text: className(s.newClass) }, { text: noteText(s), align: 'left' }] })),
  ];
  return [
    { t: 'p', text: '【서식1】 반편성 기초자료', style: 'small', pageBreak },
    { t: 'p', text: '반편성 기초자료', style: 'title', align: 'center' },
    { t: 'table', cols: [14, 32, 16, 18, 18, 72], headerRows: 2, rows },
  ];
}
function form2Blocks(c, pageBreak) {
  const set = S.settings;
  const ro = newRoster(c), stay = ro.filter(r => !leaving(r.s)), out = ro.length - stay.length;
  const m = stay.filter(r => r.s.gender === '남').length, f = stay.length - m;
  const rows = [
    { h: 9, cells: [
      { text: `${set.newYear}학년도`, cs: 3, bold: true },
      { text: out ? `(남:${m}명 여:${f}명 계:${stay.length}명 / 전출예정 ${out}명)` : `(남:${m}명  여:${f}명  계:${stay.length}명)`, cs: 4 },
      { text: `${set.newGrade}학년 ${className(c)}반   담임　　　　(인)`, cs: 2, align: 'right' }] },
    { h: 7, cells: [
      { text: '학년', rs: 2, head: true }, { text: '반', rs: 2, head: true }, { text: '번호', rs: 2, head: true },
      { text: '이름', rs: 2, head: true }, { text: '성별', rs: 2, head: true }, { text: '이전학적', cs: 3, head: true },
      { text: '비고', head: true }] },
    { h: 7, cells: [{ text: '학년', head: true }, { text: '반', head: true }, { text: '번호', head: true }, { text: '특이사항', head: true }] },
    ...ro.map(({ s, no }) => ({ h: 7.5, cells: [
      { text: set.newGrade }, { text: className(c) }, { text: no }, { text: s.name }, { text: s.gender },
      { text: set.curGrade }, { text: s.oldClass }, { text: s.oldNo }, { text: noteText(s), align: 'left' }] })),
  ];
  return [
    { t: 'p', text: '【서식2】 진급반 반편성 내역', style: 'small', pageBreak },
    { t: 'p', text: '반편성 내역 [진급반 기준]', style: 'title', align: 'center' },
    { t: 'table', cols: [11, 11, 11, 28, 12, 12, 11, 12, 62], headerRows: 3, rows },
  ];
}
function form3Blocks(pageBreak) {
  const set = S.settings, N = set.numClasses, cl = classList();
  const w = +((170 - 46) / (N + 1)).toFixed(2);
  const cols = [20, 26, ...Array(N + 1).fill(w)];
  const inC = (c, f) => S.students.filter(s => s.newClass === c && f(s)).length;
  const here = f => s => !leaving(s) && f(s); // 인원은 전출예정 학생을 빼고 센다
  const rowOf = (label, f, extra) => {
    const v = cl.map(c => inC(c, f));
    return { h: 7.5, cells: [...extra, { text: label }, ...v.map(x => ({ text: x })), { text: v.reduce((a, b) => a + b, 0), bold: true }] };
  };
  const headRow = first => ({ h: 9, cells: [...first, ...cl.map(c => ({ text: className(c) + '반', head: true })), { text: '계', head: true }] });
  const tA = { t: 'table', cols, rows: [
    headRow([{ text: `( ${set.newGrade} )학년`, head: true }, { text: `${set.newYear}학년도`, head: true }]),
    rowOf('남', here(s => s.gender === '남'), [{ text: '총계', rs: 3, bold: true }]),
    rowOf('여', here(s => s.gender === '여'), []),
    rowOf('계', here(() => true), []),
  ] };
  const tagRows = TAGS.map((t, i) => rowOf(t.label, s => s.tags.includes(t.key), i === 0 ? [{ text: '특이\n사항', rs: TAGS.length + 1, bold: true }] : []));
  const tagSum = cl.map(c => TAGS.reduce((a, t) => a + inC(c, s => s.tags.includes(t.key)), 0));
  tagRows.push({ h: 7.5, cells: [{ text: '계' }, ...tagSum.map(x => ({ text: x })), { text: tagSum.reduce((a, b) => a + b, 0), bold: true }] });
  const tB = { t: 'table', cols, rows: [headRow([{ text: '구분', cs: 2, head: true }]), ...tagRows] };
  const cRows = [headRow([{ text: '진급반\n이전반', cs: 2, head: true }])];
  for (const o of oldClasses()) {
    cRows.push(rowOf('남', here(s => s.oldClass === o && s.gender === '남'), [{ text: `${o}반`, rs: 3, bold: true }]));
    cRows.push(rowOf('여', here(s => s.oldClass === o && s.gender === '여'), []));
    cRows.push(rowOf('계', here(s => s.oldClass === o), []));
  }
  const tC = { t: 'table', cols, headerRows: 1, rows: cRows };
  return [
    { t: 'p', text: `【서식3】 ${set.newYear}학년도 반편성 현황`, style: 'small', pageBreak },
    { t: 'p', text: `${set.newYear}학년도 반편성 현황`, style: 'title', align: 'center' },
    { t: 'table', cols: [56, 57, 57], rows: [{ h: 10, cells: [
      { text: `${set.newYear}학년도`, bold: true }, { text: `( ${set.newGrade} )학년` }, { text: `학년부장  ${set.leaderName || '　　　'}  (인)`, align: 'right' }] }] },
    { t: 'p', text: '' }, tA, { t: 'p', text: '' }, tB, { t: 'p', text: '' }, tC,
    ...(S.students.some(leaving) ? [{ t: 'p', text: `※ 전출예정 학생 ${S.students.filter(leaving).length}명은 인원(총계 · 진급반/이전반 표)에서 뺐습니다. 특이사항 표의 ‘전출예정’ 줄에 따로 셉니다.`, style: 'small' }] : []),
  ];
}
function blocksFor(kind) {
  if (kind === 'f1') return oldClasses().flatMap((c, i) => form1Blocks(c, i > 0));
  if (kind === 'f2') return classList().flatMap((c, i) => form2Blocks(c, i > 0));
  if (kind === 'f3') return form3Blocks(false);
  return [...blocksFor('f1'), ...classList().flatMap(c => form2Blocks(c, true)), ...form3Blocks(true)];
}
async function saveHwpx(kind) {
  if (!S.students.length) return toast('먼저 명단을 올려 주세요', true);
  const set = S.settings;
  const un = S.students.filter(s => s.newClass == null).length;
  if (un && kind !== 'f1' && !confirm(`아직 반이 정해지지 않은 학생이 ${un}명 있습니다. 그래도 저장할까요?`)) return;
  const names = {
    f1: `${set.curYear}학년도 ${set.curGrade}학년 반편성 기초자료(서식1).hwpx`,
    f2: `${set.newYear}학년도 ${set.newGrade}학년 반편성 내역(서식2).hwpx`,
    f3: `${set.newYear}학년도 ${set.newGrade}학년 반편성 현황(서식3).hwpx`,
    all: `${set.newYear}학년도 ${set.newGrade}학년 반편성 서식1-3.hwpx`,
  };
  try {
    const blob = await DocWriter.toHwpxBlob(blocksFor(kind), names[kind].replace(/\.hwpx$/, ''));
    download(blob, names[kind]);
  } catch (e) {
    console.error(e);
    toast('한글 파일을 만들지 못했습니다: ' + e.message, true);
  }
}

// ================= 그리기 =================
function render() {
  const set = S.settings;
  $('#subline').textContent = `${set.curYear}학년도 ${set.curGrade}학년 → ${set.newYear}학년도 ${set.newGrade}학년 · ${set.numClasses}학급` + (S.students.length ? ` · ${S.students.length}명` : '');
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === UI.tab));
  $$('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + UI.tab));
  ({ roster: renderRoster, rank: renderRank, board: renderBoard, save: renderSave })[UI.tab]();
}
const sel = (opts, v) => opts.map(([val, label]) => `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(label)}</option>`).join('');
const tagChips = s => TAGS.filter(t => s.tags.includes(t.key)).map(t => `<span class="tg ${t.cls}">${esc(t.key === '다문화' && s.nation ? `다문화(${s.nation})` : t.key)}</span>`).join('');

function renderRoster() {
  const set = S.settings;
  const grades = [1, 2, 3, 4, 5, 6].map(g => [g, g + '학년']);
  const olds = oldClasses();
  const rows = olds.map(c => {
    const st = S.students.filter(s => s.oldClass === c);
    const m = st.filter(s => s.gender === '남').length, f = st.filter(s => s.gender === '여').length, x = st.length - m - f;
    const left = st.filter(s => !hasRanks(s)).length;
    const tagN = st.filter(s => s.tags.length).length;
    return `<tr>
      <td><b>${c}반</b></td>
      <td><input data-teacher="${c}" value="${esc(S.teachers[c] || '')}" placeholder="담임 이름" style="max-width:130px"></td>
      <td class="num">${m}</td><td class="num">${f}</td><td class="num"><b>${st.length}</b>${x ? ` <span class="badge b-warn">성별 ${x}명 없음</span>` : ''}</td>
      <td>${left ? `<span class="badge b-warn">${left}명 남음</span>` : `<span class="badge b-ok">다 넣음</span>`}</td>
      <td class="num">${tagN}명</td>
      <td><div class="btn-row" style="justify-content:center">
        <button data-act="goto-rank" data-cls="${c}">순위·특이사항</button>
        <button data-act="export-class" data-cls="${c}" title="담임선생님이 학년부장에게 보낼 파일">학급 자료 내보내기</button>
        <button class="danger" data-act="del-class" data-cls="${c}">지우기</button></div></td></tr>`;
  }).join('');
  const tm = S.students.filter(s => s.gender === '남').length, tf = S.students.filter(s => s.gender === '여').length;
  $('#tab-roster').innerHTML = `
  <div class="grid2">
    <div class="panel">
      <div class="btn-row"><h2 style="margin:0">1. 기본 설정</h2>${helpBtn('settings')}</div>
      <div class="form-grid">
        <label>현재 학년도<input type="number" data-set="curYear" value="${set.curYear}"></label>
        <label>현재 학년<select data-set="curGrade">${sel(grades, set.curGrade)}</select></label>
        <label style="grid-column:1/-1">현재 반 (올릴 명단의 반)<select data-set="curClass">${sel([[0, '여러 반을 함께 올림 — 엑셀에 적힌 반대로'], ...CLASS_NAMES.map((_, i) => [i + 1, `${i + 1}반`])], set.curClass)}</select></label>
        <label>진급 학년도<input type="number" data-set="newYear" value="${set.newYear}"></label>
        <label>진급 학년<select data-set="newGrade">${sel(grades, set.newGrade)}</select></label>
        <label>진급 학급 수 (설정한 학급 수)<input type="number" min="1" max="14" data-set="numClasses" value="${set.numClasses}"></label>
        <label style="grid-column:1/-1">합산 점수 비율 — 학년부장이 정함 (성적 : 생활지도곤란도)
          <span class="pct-row">성적 <input type="number" min="0" max="100" step="5" data-set="learnPct" value="${pct().learn}" aria-label="성적 비율(%)"> % : 생활지도곤란도 <b>${pct().diff}</b> %
            ${pct().learn !== PCT_LEARN ? `<button class="ghost" data-act="pct-reset" title="성적 ${PCT_LEARN} : 곤란도 ${100 - PCT_LEARN}으로">기본값으로</button>` : ''}</span></label>
      </div>
      <div class="hint help-box" data-help="settings"${helpOpen.has('settings') ? '' : ' hidden'}>합산 점수(100점 만점)를 성적 ${pct().learn}점 + 생활지도곤란도 ${pct().diff}점으로 셉니다. 서식1 총점 순위, 학생 카드의 합산 점수, 다시 배치할 때 비슷한 학생 고르기, 균형 맞추기(어느 쪽을 더 고르게 맞출지)에 쓰입니다. 한쪽을 0%로 두면 그쪽 순위는 넣지 않아도 됩니다.</div>
      <div class="hint">진급 학급 이름: <span class="chips" style="display:inline-flex">${classList().map(c => `<span class="chip">${className(c)}반</span>`).join('')}</span></div>
      <div class="hint help-box" data-help="settings"${helpOpen.has('settings') ? '' : ' hidden'}>진급반 번호는 남녀 구분 없이 가나다순입니다(2027학년도부터). 전출예정 학생은 진급반 명단의 맨 아래, ${LEAVE_NO}번부터 들어갑니다. 떠나도 다른 학생의 번호가 꼬이지 않습니다.</div>
    </div>
    <div class="panel">
      <div class="btn-row"><h2 style="margin:0">2. 학급 명단 엑셀 올리기</h2>${helpBtn('upload')}</div>
      <div class="drop" id="dropzone">
        <b>${set.curClass ? `${set.curClass}반 명단` : '엑셀 파일'}을 여기로 끌어다 놓으세요</b>
        ${set.curClass ? '' : '여러 반 파일을 한꺼번에 올려도 됩니다 · '}<button class="primary" data-act="pick-files">파일 고르기</button>
      </div>
      <p class="hint help-box" data-help="upload"${helpOpen.has('upload') ? '' : ' hidden'}>담임선생님들이 <b>‘학급 자료 내보내기’</b>로 보낸 엑셀 파일들도 여기에 한꺼번에 올리면 학년 전체로 합쳐집니다. 저장해 둔 작업 파일(.json)도 올릴 수 있습니다.</p>
      <div class="btn-row">
        <button data-act="template">빈 명단 양식 내려받기</button>
        <button data-act="sample">예시 자료로 연습하기</button>
      </div>
      <details style="margin-top:10px"><summary class="hint" style="cursor:pointer">엑셀에 들어갈 칸 보기</summary>
        <div class="scroll"><table class="t" style="margin-top:6px"><tr>${TEMPLATE_HEAD.map(h => `<th${TAGS.some(x => x.label === h) ? ' class="th-tick"' : ''}>${esc(h.replace(/\(.*\)/, ''))}</th>`).join('')}</tr>
        <tr><td>1</td><td>3</td><td>김민준</td><td>남</td><td>2</td><td>10</td>${TAGS.map(x => `<td class="c">${x.key === '생활지도' ? TICK : ''}</td>`).join('')}<td></td><td>쉬는 시간 다툼 잦음</td></tr>
        <tr><td>1</td><td>4</td><td>김나영(JIN NAYING)</td><td>여</td><td>7</td><td>21</td>${TAGS.map(x => `<td class="c">${x.key === '다문화' || x.key === '학습부진' ? TICK : ''}</td>`).join('')}<td>중국</td><td></td></tr></table></div>
        <p class="hint">특이사항은 노란 칸마다 해당하면 ${TICK} 를 고릅니다(빈 명단 양식에서는 칸을 누르면 ▼ 고르기 단추가 생김). 올리면 앱의 특이사항에 바로 체크됩니다. 예전 양식처럼 ‘특이사항’ 칸 하나에 글로 적어도 읽습니다.</p>
        <p class="hint">반·번호·이름·성별만 있어도 됩니다. 칸 순서는 달라도 되고, 첫 줄(제목 줄)의 이름으로 칸을 찾습니다. 나이스에서 내려받은 명단도 ‘성명/성별’ 칸을 알아봅니다. 생년월일·연락처 칸이 있어도 읽지 않습니다.</p>
      </details>
    </div>
  </div>
  <div class="panel">
    <div class="btn-row" style="margin-bottom:10px"><h2 style="margin:0">3. 불러온 학급</h2><span class="spacer"></span>
      ${S.students.length ? `<button class="danger" data-act="reset-all">모두 지우고 새로 시작</button>` : ''}</div>
    ${olds.length ? `<div class="scroll"><table class="t"><thead><tr><th>반</th><th>담임 (서식1 ‘(인)’ 칸)</th><th>남</th><th>여</th><th>계</th><th>순위</th><th>특이사항</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th>합계</th><th></th><th>${tm}</th><th>${tf}</th><th>${S.students.length}</th><th></th><th></th><th></th></tr></tfoot></table></div>
      <div class="btn-row" style="margin-top:10px"><button class="primary" data-tab="board">다음: 반 배치하기 →</button></div>
      <p class="hint">반 평균 인원: ${set.numClasses}학급 기준 ${(S.students.length / set.numClasses).toFixed(1)}명 (남 ${(tm / set.numClasses).toFixed(1)}, 여 ${(tf / set.numClasses).toFixed(1)})${seats(S.students) !== S.students.length
        ? ` · ${[S.students.some(s => seatOf(s) === 2) && `특수학생 ${S.students.filter(s => seatOf(s) === 2).length}명을 2명으로`, S.students.some(leaving) && `전출예정 ${S.students.filter(leaving).length}명을 빼고`].filter(Boolean).join(', ')} 세면 정원 ${(seats(S.students) / set.numClasses).toFixed(1)}명 (${GENDERS.map(g => `${g} ${(seats(S.students.filter(s => s.gender === g)) / set.numClasses).toFixed(1)}`).join(', ')})` : ''}</p>`
      : `<div class="empty"><b>아직 올린 명단이 없습니다</b>엑셀 명단을 올리거나 ‘예시 자료로 연습하기’를 눌러 보세요.<br>입력한 자료는 이 컴퓨터의 브라우저에만 저장되고 인터넷으로 보내지지 않습니다.</div>`}
  </div>`;
  bindDrop();
}

function rankPills() {
  return oldClasses().map(c => `<button class="${c === UI.rankClass ? 'on' : ''}" data-act="rank-class" data-cls="${c}">${c}반<span class="ck" hidden>✓</span></button>`).join('');
}
const rankTile = (s, key) => `<button class="tile ${s.gender === '여' ? 'f' : ''}" draggable="true" data-act="rank" data-key="${key}" data-id="${s.id}"><b></b><span class="tn">${esc(s.name)}</span><span class="tno">${s.oldNo}</span></button>`;
function rankBox(c, r) {
  return `<div class="rankbox" data-key="${r.key}">
    <div class="btn-row"><h3>${r.label} 순위</h3><span class="hint">1위 = ${r.first()}</span>${rankWeight(r) ? '' : `<span class="badge b-ok" title="1단계 기본 설정의 합산 점수 비율에서 ${r.label}이(가) 0%입니다">비율 0% — 넣지 않아도 됩니다</span>`}<span class="spacer"></span><button class="ghost danger" data-act="rank-clear" data-key="${r.key}">모두 지우기</button></div>
    <div class="next"></div>
    <div class="picks">${genderGroups(inClass(c)).map(g => {
      const list = inClass(c).filter(s => s.gender === g);
      return `<div class="names"><h4 class="${g === '여' ? 'f' : ''}">${g ? g + '학생' : '성별 없음'} ${list.length}명</h4>${list.map(s => rankTile(s, r.key)).join('')}</div>`;
    }).join('')}<div class="slots"><h4>순위</h4><div class="slotlist"></div></div></div></div>`;
}
// 순위 숫자만 고쳐 쓴다. 다시 그리면 입력하던 칸과 누르던 단추를 잃는다
function refreshRanks() {
  const m = stuMap(), list = inClass(UI.rankClass);
  $$('#tab-rank .pills button').forEach(b => { $('.ck', b).hidden = !inClass(+b.dataset.cls).every(hasRanks); });
  $$('#tab-rank .rankbox').forEach(box => {
    const key = box.dataset.key, n = list.filter(s => s[key] != null).length;
    $('.next', box).innerHTML = n === list.length ? `<span class="badge b-ok">${n}명 모두 매겼습니다</span>` : `다음에 누르는 학생이 <b>${nextRank(UI.rankClass, key)}위</b> · ${list.length}명 중 ${n}명 매김`;
    $('.slotlist', box).innerHTML = list.map((_, i) => {
      const s = list.find(x => x[key] === i + 1);
      return `<div class="slot" data-rank="${i + 1}">${s ? rankTile(s, key) : `<span class="tile vacant"><b>${i + 1}</b></span>`}</div>`;
    }).join('');
    $$('button.tile', box).forEach(b => {
      const v = m.get(b.dataset.id)[key];
      b.classList.toggle('on', v != null);
      b.setAttribute('aria-pressed', v != null);
      $('b', b).textContent = v == null ? '' : v;
    });
  });
  $$('#tab-rank .rkin').forEach(i => { const v = m.get(i.closest('tr').dataset.id)[i.dataset.f]; i.value = v == null ? '' : v; });
  const tot = totals();
  $$('#tab-rank td.tot').forEach(td => { td.textContent = fmtTotal(tot[td.closest('tr').dataset.id]); });
}
const tagToggle = s => `<div class="tagtoggle">${TAGS.map(t => `<button class="${s.tags.includes(t.key) ? 'on ' + t.cls : ''}" data-act="tag" data-tag="${t.key}" data-id="${s.id}">${t.label}</button>`).join('')}</div>`;
function renderRank() {
  const olds = oldClasses();
  const el = $('#tab-rank');
  if (!olds.length) { el.innerHTML = `<div class="panel"><div class="empty"><b>먼저 1단계에서 명단을 올려 주세요</b></div></div>`; return; }
  if (!olds.includes(UI.rankClass)) UI.rankClass = olds[0];
  const c = UI.rankClass;
  const rowsHtml = inClass(c).map(s => `<tr data-id="${s.id}">
    <td style="min-width:58px"><input type="number" min="1" data-f="oldClass" value="${s.oldClass}" aria-label="${esc(s.name)} 현재 반"></td>
    <td style="min-width:62px"><input type="number" data-f="oldNo" value="${s.oldNo}"></td>
    <td class="l" style="min-width:110px"><input data-f="name" value="${esc(s.name)}"></td>
    <td style="width:66px"><select data-f="gender">${sel([['', '?'], ['남', '남'], ['여', '여']], s.gender)}</select></td>
    <td><b>${className(s.newClass) || '–'}</b></td>
    ${RANKS.map(r => `<td style="width:76px"><input type="text" inputmode="numeric" class="rkin" data-f="${r.key}" aria-label="${esc(s.name)} ${r.label} 순위"></td>`).join('')}
    <td class="tot" style="min-width:56px"></td>
    <td>${tagToggle(s)}</td>
    <td style="width:90px">${s.tags.includes('다문화') ? `<input data-f="nation" value="${esc(s.nation)}" placeholder="국적">` : ''}</td>
    <td class="l" style="min-width:150px"><input data-f="memo" value="${esc(s.memo)}" placeholder="특이사항 내용"></td>
    <td><button class="ghost danger" data-act="del-student" data-id="${s.id}" title="학생 빼기">✕</button></td></tr>`).join('');
  el.innerHTML = `
  <div class="panel">
    <div class="pills">${rankPills()}</div>
    <div class="btn-row" style="margin-bottom:8px"><h2 style="margin:0">${c}반 순위 매기기</h2><span class="spacer"></span>
      <button data-act="export-class" data-cls="${c}">학급 자료 내보내기 (학년부장에게 보낼 엑셀)</button>
      <button class="primary" data-tab="board">배치 화면에서 보고 조정하기 →</button></div>
    <p class="hint"><b>이름을 순위 칸에 끌어다 놓거나, 순서대로 누르면 1위, 2위, 3위…가 됩니다.</b> ${helpBtn('rank')}</p>
    <p class="hint help-box" data-help="rank"${helpOpen.has('rank') ? '' : ' hidden'}>순위는 남녀를 합친 반 전체 순위입니다.
      찬 칸에 놓으면 그 자리에 끼워 넣고 다른 학생이 한 칸씩 밀립니다. 잘못 매긴 이름은 다시 누르거나 왼쪽 명단으로 끌어내면 지워집니다.</p>
    <div class="rankboxes">${RANKS.map(r => rankBox(c, r)).join('')}</div>
  </div>
  <div class="panel">
    <div class="btn-row" style="margin-bottom:8px"><h2 style="margin:0">${c}반 특이사항</h2><span class="spacer"></span>
      <button data-act="add-student" data-cls="${c}">+ 학생 추가</button></div>
    <p class="hint">해당하는 것을 눌러 켜고 끕니다. ${helpBtn('tags')}</p>
    <p class="hint help-box" data-help="tags"${helpOpen.has('tags') ? '' : ' hidden'}>특수학급을 켠 학생은 반 정원을 셀 때 2명으로, 전출예정을 켠 학생은 곧 떠나므로 0명(인원에서 뺌)으로 셉니다. 순위는 여기서 숫자로 고쳐도 됩니다. 이미 있는 순위를 적으면 다른 학생이 한 칸씩 밀립니다.
      엑셀에서 순위나 점수 줄을 복사해 첫 칸에 붙여 넣어도 됩니다. 순위와 특이사항은 배치 화면에 보이기만 하고, 학생을 자동으로 옮기지 않습니다(쌍둥이 다른 반 / 같은 반처럼 정한 관계는 지킴).<br>
      <b>합산</b>은 100점 만점이고 높을수록 상위입니다. 성적은 1위가 ${pct().learn}점·마지막이 0점, 생활지도곤란도는 1위가 0점·마지막이 ${pct().diff}점이며 사이는 고르게 나눕니다(비율은 1단계 기본 설정에서 학년부장이 정함).</p>
    <div class="scroll"><table class="t"><thead>
      <tr><th rowspan="2">반</th><th rowspan="2">번호</th><th rowspan="2" class="l">이름</th><th rowspan="2">성별</th><th rowspan="2" style="min-width:48px">배치</th><th colspan="2" class="grp">순위</th><th rowspan="2">합산<br>100점</th><th colspan="3" class="grp">특이사항</th><th rowspan="2"></th></tr>
      <tr><th>성적</th><th>생활지도<br>곤란도</th><th>해당하는 것 누르기</th><th>국적</th><th class="l">내용 (서식 비고 칸에 들어감)</th></tr></thead>
    <tbody>${rowsHtml}</tbody></table></div>
  </div>`;
  refreshRanks();
}
// 엑셀에서 복사한 순위를 아래로 채운다. 성적 칸에 두 줄(성적·곤란도)을 붙이면 둘 다 채운다.
// 겹치거나 인원을 넘는 숫자면 점수로 보고, 물어본 뒤 높은 순으로 순위를 매긴다
function pasteRanks(input, text) {
  const trs = $$('#tab-rank tr[data-id]'), from = trs.indexOf(input.closest('tr'));
  const use = input.dataset.f === 'learnRank' ? RANKS : RANKS.slice(1);
  const m = stuMap(), pairs = use.map(() => []);
  let bad = 0, over = 0, n = 0;
  text.split('\n').forEach((line, i) => {
    const tr = trs[from + i];
    if (!tr) { over++; return; }
    line.split('\t').slice(0, use.length).forEach((cell, j) => {
      if (!cell.trim()) return;
      const v = plus(cell);
      if (v == null) bad++; else pairs[j].push([m.get(tr.dataset.id), v]);
    });
  });
  use.forEach((r, j) => {
    const a = pairs[j], vals = a.map(p => p[1]);
    if (!a.length) return;
    if (looksLikeRanks(vals, trs.length)) {
      inClass(UI.rankClass).forEach(s => { if (vals.includes(s[r.key])) s[r.key] = null; });
      a.forEach(([s, v]) => { s[r.key] = v; });
    } else {
      if (!confirm(`붙여 넣은 ${r.label} 값은 순위가 아니라 점수로 보입니다 (겹치거나 ${trs.length}보다 큰 숫자가 있음).\n높은 점수부터 1위로 순위를 매길까요? 같은 점수는 번호순입니다.`)) return;
      inClass(UI.rankClass).forEach(s => { s[r.key] = null; });
      rankByScore(a, r.key);
    }
    n += a.length;
  });
  commit();
  toast(`순위 ${n}칸을 채웠습니다` + (bad ? `\n숫자가 아닌 ${bad}칸은 그대로 두었습니다` : '') + (over ? `\n명단보다 많은 ${over}줄은 넣지 않았습니다` : ''), bad + over > 0);
}

function renderBoard() {
  const el = $('#tab-board');
  if (!S.students.length) { el.innerHTML = `<div class="panel"><div class="empty"><b>먼저 1단계에서 명단을 올려 주세요</b></div></div>`; return; }
  const set = S.settings, N = set.numClasses, cl = classList();
  const assigned = S.students.some(s => s.newClass != null);
  const movedN = S.students.filter(isMoved).length, pinnedN = S.students.filter(s => s.locked && validClass(s)).length;
  const bad = badIds(), tot = totals();
  // 현재 반 탭: 고르면 그 반 학생만 보고 센다(균형 표 · 학생 카드)
  const olds = oldClasses();
  if (!olds.includes(UI.boardOld)) UI.boardOld = null;
  const one = UI.boardOld, view = one == null ? S.students : S.students.filter(s => s.oldClass === one);
  const sorter = {
    name: byName,
    total: (a, b) => (tot[b.id] ?? -1) - (tot[a.id] ?? -1),
    learn: byRank('learnRank'),
    diff: byRank('diffRank'),
    old: (a, b) => a.oldClass - b.oldClass || a.oldNo - b.oldNo,
  }[UI.boardSort];
  const card = s => `<div class="card ${s.gender === '여' ? 'f' : ''} ${bad.has(s.id) ? 'bad' : ''}" draggable="true" data-id="${s.id}" title="${esc(s.name)} · ${s.oldClass}반 ${s.oldNo}번 · 성적 ${fmtRank(s.learnRank)} · 생활지도곤란도 ${fmtRank(s.diffRank)} · 합산 ${fmtTotal(tot[s.id])}${s.memo ? '\n' + esc(s.memo) : ''}">
      <div class="r1"><span class="cn">${esc(s.name)}</span>${tot[s.id] != null ? `<b class="tot">${fmtTotal(tot[s.id])}</b>` : ''}${s.locked ? '<span class="pin" title="고정됨 — 다시 배치할 때 옮기지 않음">📌</span>' : ''}<span class="co">${s.oldClass}-${s.oldNo}</span></div>
      <div class="r2"><span class="pt">성적 <b>${fmtRank(s.learnRank)}</b></span><span class="pt">곤란 <b>${fmtRank(s.diffRank)}</b></span>${s.snakeClass != null && s.newClass !== s.snakeClass ? `<span class="moved" title="처음 배치는 ${className(s.snakeClass)}반이었고 지금은 ${className(s.newClass) || '미배정'}">${className(s.snakeClass)}→${className(s.newClass) || '?'}</span>` : ''}</div>
      ${s.tags.length ? `<div class="r2">${tagChips(s)}</div>` : ''}${s.memo ? `<div class="memo">${esc(s.memo)}</div>` : ''}</div>`;
  const groups = genderGroups(S.students);
  const col = (c, list, label, extraCls) => {
    const n = g => list.filter(s => s.gender === g).length, plus = g => plusSped(list.filter(s => s.gender === g));
    return `<div class="col ${extraCls || ''}" data-cls="${c == null ? '' : c}">
      <div class="col-h"><div class="nm2">${label} <span class="cnt">${list.length}명</span>${seats(list) !== list.length ? `<span class="badge ${list.some(leaving) && !list.some(s => seatOf(s) === 2) ? 't-move' : 't-sped'}" title="${seatNote(list)}">정원 ${seats(list)}명</span>` : ''}</div>
      <div class="cnt"><span class="badge b-m">남 ${n('남')}${plus('남')}</span> <span class="badge b-f">여 ${n('여')}${plus('여')}</span></div>
      <div class="stat">평균 합산 <b class="tot">${fmtTotal(mean(list.map(s => tot[s.id])))}</b></div>
      <div class="stat">평균 순위 성적 ${fmtAvg(avgOf(list, 'learnRank'))} · 곤란 ${fmtAvg(avgOf(list, 'diffRank'))}</div>
      <div class="stat">${TAGS.map(tg => { const k = list.filter(s => s.tags.includes(tg.key) && (tg.key === LEAVE || !leaving(s))).length; return k ? `<span class="tg ${tg.cls}">${tg.short}${k}</span>` : ''; }).join(' ')}</div></div>
      ${groups.map(g => `<div class="sec ${g === '여' ? 'f' : ''}"><h4>${label} ${g ? g + '학생' : '성별 없음'} ${n(g)}명</h4>${list.filter(s => s.gender === g).sort(sorter).map(card).join('')}</div>`).join('')}</div>`;
  };
  const un = view.filter(s => s.newClass == null || s.newClass >= N);
  const cols = (un.length ? [col(null, un, '미배정', 'unassigned')] : []).concat(cl.map(c => col(c, view.filter(s => s.newClass === c), className(c) + '반')));

  // 균형 표
  // 값이 퍼진 정도(표준편차)의 0.3배 넘게 학년(현재 반 탭이면 그 반) 평균에서 벗어난 반을 표시한다
  const cellAvg = (list, get, who = () => true) => {
    const all = view.filter(who).map(get).filter(x => x != null), m = mean(all), v = mean(list.filter(who).map(get));
    if (v == null) return '<td>–</td>';
    const d = v - m, lim = Math.sqrt(mean(all.map(x => (x - m) ** 2))) * 0.3;
    return `<td class="num ${lim && d < -lim ? 'hi' : lim && d > lim ? 'lo' : ''}">${fmtAvg(v)}</td>`;
  };
  const anySped = S.students.some(s => seatOf(s) !== 1);
  const seatHead = [S.students.some(s => seatOf(s) === 2) && '특수 2명', S.students.some(leaving) && '전출 0명'].filter(Boolean).join(' · ');
  const who = one == null ? '학년' : one + '반';
  const pupil = s => `<span class="${s.gender === '여' ? 'nf' : 'nm'}">${esc(s.name)}</span> ${s.learnRank ?? '–'}·${s.diffRank ?? '–'}`;
  // 특이사항 칸은 균형 맞추기처럼 남는 학생만 센다. 전출예정 학생의 특이사항은 ‘전출 1’로 따로 보인다(특수학급 + 전출예정이면 특수 0명)
  // 특수학생이 있으면 균형 맞추기가 함께 세는 ‘생활지도 + 특수’ 칸을 특수학급 칸 뒤에 둔다
  const comb = S.students.some(s => seatOf(s) === 2), balCols = BAL_TAGS.flatMap(t => (t === SPED && comb ? [t, 'comb'] : [t]));
  const combNote = '균형 맞추기는 생활지도 곤란 학생과 특수학생을 함께 세어 반마다 1명 차이 안으로 나눕니다(특수학생이 있는 반은 생활지도 곤란 학생을 그만큼 덜 받음). 전출예정 학생은 세지 않습니다';
  const tagCell = (list, t) => {
    if (t === 'comb') return `<td class="num" title="${combNote}"><b>${list.filter(s => !leaving(s)).reduce((v, s) => v + BAL_COUNTS[0].of(s), 0) || ''}</b></td>`;
    const has = list.filter(s => s.tags.includes(t)), gone = t === LEAVE ? 0 : has.filter(leaving).length;
    return `<td class="num">${has.length - gone || ''}${gone ? `<small class="plus minus" style="white-space:nowrap" title="전출예정 학생이라 세지 않습니다">전출&nbsp;${gone}</small>` : ''}</td>`;
  };
  const balRows = cl.map(c => {
    const list = view.filter(s => s.newClass === c);
    const gc = g => { const l = list.filter(s => s.gender === g); return `<td class="num">${l.length}${plusSped(l)}</td>`; };
    return `<tr><td><b>${className(c)}반</b></td>${gc('남')}${gc('여')}<td class="num"><b>${list.length}</b></td>${anySped ? `<td class="num"><b>${seats(list)}</b></td>` : ''}
      ${cellAvg(list, s => tot[s.id])}${RANKS.flatMap(r => GENDERS.map(g => cellAvg(list, s => s[r.key], s => s.gender === g))).join('')}
      ${balCols.map(t => tagCell(list, t)).join('')}
      <td class="l" style="font-size:12px">${one == null ? olds.map(o => `${o}반 ${list.filter(s => s.oldClass === o).length}`).join(' · ')
        : [...list].sort((a, b) => GENDERS.indexOf(a.gender) - GENDERS.indexOf(b.gender) || byRank('learnRank')(a, b)).map(pupil).join(', ')}</td></tr>`;
  }).join('');
  const ws = warnings();
  const left = S.students.filter(s => !hasRanks(s)).length, tagged = S.students.filter(s => s.tags.length || s.memo).length;
  const tw = twinGroups(), sm = stuMap();
  const twAt = s => `${s.oldClass}반 ${s.oldNo}번${validClass(s) ? ` → <b>${className(s.newClass)}반</b>` : ''}`;
  // attr: 누른 단추가 정할 학생(data-ids · 묶음, data-a · 짝을 고르는 학생), on: 지금 정해진 관계(없으면 null), many: 셋 이상
  const twBtns = (attr, on, many) => `<div class="seg">${[['apart', `${many ? '모두 ' : ''}다른 반`], ['together', `${many ? '모두 ' : ''}같은 반`], ...(on != null ? [['', '정하지 않음']] : [])].map(([v, l]) => `<button class="${on === v ? 'on' : ''}" data-act="twin" ${attr} data-type="${v}">${l}</button>`).join('')}</div>`;
  const twRow = ({ ms, rels, type }) => {
    const placed = ms.every(validClass), kept = r => (r.type === 'apart') === (sm.get(r.a).newClass !== sm.get(r.b).newClass);
    const ok = type === 'some' ? `<span class="badge b-warn">일부만 정함</span>` : !rels.length || !placed ? '' : rels.every(kept) ? '<span class="badge b-ok">지킴</span>' : '<span class="badge b-warn">안 지켜짐</span>';
    return `<div class="twin"><span class="who">${ms.length > 2 ? `<span class="badge t-twin">${multiName(ms.length)}</span> ` : ''}${ms.map(s => `<b>${esc(s.name)}</b> ${twAt(s)}`).join(' · ')}</span>${twBtns(`data-ids="${ms.map(s => s.id).join(',')}"`, type, ms.length > 2)}${ok}</div>`;
  };
  const twSizes = [...new Set(tw.groups.map(g => g.ms.length))].sort((a, b) => a - b);
  const twTitle = twSizes.map(n => { const k = tw.groups.filter(g => g.ms.length === n).length; return n === 2 ? `쌍둥이 ${k}쌍` : `${multiName(n)}${k > 1 ? ` ${k}가족` : ''}`; }).join(' · ') || '쌍둥이';
  const sur = s => s.name.trim().charAt(0);
  const twAlone = s => `<div class="twin"><span class="who"><b>${esc(s.name)}</b> ${twAt(s)} · 짝 <select data-twin-pick="${s.id}"><option value="">고르기</option>${[...S.students].filter(o => o !== s)
    .sort((x, y) => (sur(y) === sur(s)) - (sur(x) === sur(s)) || x.oldClass - y.oldClass || byNo(x, y)).map(o => `<option value="${o.id}">${esc(o.name)} (${o.oldClass}반 ${o.oldNo}번)</option>`).join('')}</select></span>${twBtns(`data-a="${s.id}"`, null, false)}</div>`;
  el.innerHTML = `
  <div class="panel">
    <div class="toolbar">
      <div class="step"><div class="step-h"><b>① 한 칸씩 밀어 배치</b>${helpBtn('place')}</div>
        <div class="starts">${olds.map(o => `<span class="chip"><b>${o}반</b> 남 ${className(startClass(o, '남'))} · 여 ${className(startClass(o, '여'))}</span>`).join('')}</div>
        <div class="row">
          <label>학생 순서<select data-set="placeBy">${sel([['number', '번호순'], ['learn', '성적순']], set.placeBy)}</select></label>
          <button class="primary" data-act="place">${assigned ? '다시 배치하기' : '배치하기'}</button>
          ${movedN ? `<button data-act="place-all" title="직접 옮긴 학생과 받아온 반도 규칙대로 다시 놓습니다(📌고정한 학생은 그대로)">옮긴 학생도 다시 배치</button>` : ''}
        </div>
        ${movedN ? `<div class="hint help-box" data-help="place"${helpOpen.has('place') ? '' : ' hidden'} style="margin:0">‘다시 배치하기’는 📌고정하거나 직접 옮긴 학생 · 결과 명단에서 받아온 반(${movedN + pinnedN}명)을 그대로 둡니다. 그 대신 그 반에 있던 같은 성별 학생 하나와 맞바꿔 반 인원을 맞춥니다. 한 반 아이들이 한 진급반에 몰리지 않게 같은 현재 반 학생을 먼저 고르고, 그 가운데 생활지도곤란도 · 성적이 가장 비슷한 학생을 고릅니다.</div>` : ''}
        <div class="hint help-box" data-help="place"${helpOpen.has('place') ? '' : ' hidden'} style="margin:0">위는 현재 반마다 남·여 첫 번째 학생이 가는 반입니다. 다음 학생부터 한 반씩 옮겨 가고, ${N}개 반을 다 돌면 거꾸로 돌아옵니다(ㄹ자). 한 바퀴를 못 채우고 남는 학생은 그 바퀴의 남은 반 가운데 그 성별 정원이 적은 반(같으면 전체 정원이 적은 반)에 들어가 반 인원이 고르게 됩니다.</div>
      </div>
      <div class="step"><div class="step-h"><b>② 순위·특이사항 · 균형</b>${helpBtn('balance')}</div>
        <div class="hint help-box" data-help="balance"${helpOpen.has('balance') ? '' : ' hidden'} style="margin:0">성적 순위, 생활지도곤란도 순위, 쌍둥이 같은 특이사항을 넣으면 아래 학생 카드에 보입니다. 넣기만 해서는 옮기지 않습니다.</div>
        <div class="row"><button data-tab="rank">순위·특이사항 넣기 →</button>
          <button data-act="balance" ${assigned ? '' : 'disabled'} title="같은 현재 반 · 같은 성별 학생끼리 진급반을 맞바꿔 반별 성적 · 곤란도 평균과 생활지도 곤란 · 특수 · 학습부진 학생 수를 고르게 합니다">⚖ 균형 맞추기</button></div>
        <div class="hint help-box" data-help="balance"${helpOpen.has('balance') ? '' : ' hidden'} style="margin:0">‘균형 맞추기’는 같은 현재 반 · 같은 성별 학생끼리 진급반을 맞바꿔, 반마다 남녀별 성적 · 생활지도곤란도 평균 순위 차이가 ${BAL_GAP}위 안이 될 때까지 맞춥니다. 생활지도 곤란 학생과 특수학생은 함께 세어 반마다 1명 차이 안으로 나눕니다(특수학생이 있는 반은 생활지도 곤란 학생을 그만큼 덜 받음). 학습부진 학생도 1명 차이 안으로 나눕니다. 특수학생이 한 반에 몰려 있으면 먼저 나눕니다(특수학생 하나를 보내고 그 반의 같은 성별 학생 둘을 데려옴). 반 정원 · 남녀 정원은 그대로이고, 📌고정 · 직접 옮긴 학생은 옮기지 않으며 순위가 빈 학생은 맞바꾸지 않습니다. 옮긴 학생은 카드에 ‘가→나’로 보이고, 다시 배치해도 그대로 남습니다.</div>
        <div class="hint" style="margin:0">순위 ${left ? `<span class="badge b-warn">${left}명 남음</span>` : '<span class="badge b-ok">다 넣음</span>'} · 특이사항 ${tagged}명</div>
      </div>
      <div class="step"><div class="step-h"><b>③ 교사 조정</b>${helpBtn('adjust')}</div>
        <div class="hint help-box" data-help="adjust"${helpOpen.has('adjust') ? '' : ' hidden'} style="margin:0">학생 카드를 다른 반으로 끌어다 놓으면 옮겨지고, 다른 학생 카드 위에 놓으면 서로 바뀝니다. 카드를 누르면 자세히 볼 수 있습니다.</div>
        <div class="row">
          <button data-act="relations">학생 관계 설정 (${S.relations.length})</button>
          <button data-act="undo" ${UI.history.length ? '' : 'disabled'} title="반을 옮기거나 배치한 것을 하나씩 되돌립니다">↶ 되돌리기${UI.history.length ? ` (${UI.history.length})` : ''}</button>
          <button data-act="snaps" title="지금 상태를 남겨 두거나, 앞에 남긴 상태로 돌아갑니다">🕘 순간 저장</button>
          <label>카드 정렬<select data-ui="boardSort">${sel([['name', '이름순'], ['total', '합산 점수순'], ['learn', '성적 순위'], ['diff', '곤란도 순위'], ['old', '이전반·번호순']], UI.boardSort)}</select></label>
        </div>
      </div>
    </div>
    ${S.lastMsg ? `<div class="lastmsg">${esc(S.lastMsg)}</div>` : ''}
  </div>
  ${ws.length ? `<div class="panel"><h3>확인할 점</h3><div class="warns">${ws.map(w => `<div class="notice ${w.lv === 'err' ? 'err' : w.lv === 'info' ? 'info' : ''}">${esc(w.t)}${w.act ? ` <button data-act="${w.act}">관계 설정</button>` : ''}</div>`).join('')}</div></div>` : ''}
  ${tw.groups.length || tw.alone.length ? `<div class="panel"><div class="bal-h"><h3>${twTitle}${tw.alone.length ? ` · 짝을 못 찾은 학생 ${tw.alone.length}명` : ''}</h3>${helpBtn('twin')}</div>
    <div class="twins">${tw.groups.map(twRow).join('')}${tw.alone.map(twAlone).join('')}</div>
    <p class="hint help-box" data-help="twin"${helpOpen.has('twin') ? '' : ' hidden'}>쌍둥이로 표시한 학생을 짝지어 보여 줍니다(메모에 적힌 이름이나 같은 성으로 짝을 찾음 · 성이 같은 학생이 셋이면 세쌍둥이로 묶음). 학부모 의견대로 다른 반 / 같은 반을 누르면 ‘학생 관계’로 정해지고, 지금 배치가 어긋나면 한 학생을 같은 성별 · 비슷한 학생과 맞바꿔 바로 맞춥니다. 세쌍둥이는 ‘모두 다른 반’ / ‘모두 같은 반’을 누르면 세 학생 사이 관계가 한꺼번에 정해집니다. 짝을 못 찾은 학생에게 짝을 고르면, 그 짝이 이미 쌍둥이 묶음에 있을 때 그 묶음 모두와 함께 정해집니다. 배치하기 · 다시 배치하기도 이 관계를 지킵니다.</p></div>` : ''}
  ${assigned ? `<div class="panel"><div class="bal-h"><h3>반별 균형${one == null ? '' : ` — ${one}반 학생 ${view.length}명`}</h3>${helpBtn('baltable')}
    ${olds.length > 1 ? `<span class="hint" style="margin:0">현재 반별로 보기</span><div class="seg">${[['', '전체'], ...olds.map(o => [o, o + '반'])].map(([o, l]) => `<button class="${String(one ?? '') === String(o) ? 'on' : ''}" data-act="board-old" data-old="${o}">${l}</button>`).join('')}</div>` : ''}</div>
    <div class="scroll"><table class="t balance"><thead><tr><th>반</th><th>남</th><th>여</th><th>계</th>${anySped ? `<th title="${seatNote()}">정원<br>(${seatHead})</th>` : ''}<th>합산<br>점수</th><th>성적<br>순위(남)</th><th>성적<br>순위(여)</th><th>곤란<br>순위(남)</th><th>곤란<br>순위(여)</th>${balCols.map(t => (t === 'comb' ? `<th title="${combNote}">생활지도<br>+ 특수</th>` : `<th>${TAG[t].label.replace(' 곤란', '')}</th>`)).join('')}<th class="l">${one == null ? '이전반에서 온 학생' : `${one}반 학생 (성적·곤란 순위)`}</th></tr></thead>
    <tbody>${balRows}</tbody></table></div>
    <p class="hint help-box" data-help="baltable"${helpOpen.has('baltable') ? '' : ' hidden'}>점수와 순위는 평균입니다. 합산 점수(성적 ${pct().learn} + 생활지도곤란도 ${pct().diff})는 높을수록 성적이 좋고 지도가 쉬운 반입니다. 순위는 숫자가 작을수록 성적은 잘하는 학생이, 곤란도는 지도가 어려운 학생이 많습니다. ${who} 평균보다 눈에 띄게 작은 반은 <span class="badge" style="background:#fff0e6;color:#a53a12">주황</span>, 큰 반은 <span class="badge" style="background:#eef3ff;color:#1f4fae">파랑</span>입니다.</p>
    <p class="hint">${who} 평균: 합산 ${fmtTotal(mean(view.map(s => tot[s.id])))} · 성적 ${fmtAvg(avgOf(view, 'learnRank'))} · 곤란 ${fmtAvg(avgOf(view, 'diffRank'))}${one == null ? '' : `<br>${one}반 학생만 셉니다. 아래 학생 카드도 ${one}반 학생만 보이고, 끌어 옮기면 그대로 옮겨집니다.`}</p></div>` : ''}
  ${assigned && one != null ? `<div class="notice info" style="margin-bottom:12px">${one}반 학생만 보고 있습니다 (${view.length}명) <button data-act="board-old" data-old="">전체 보기</button></div>` : ''}
  ${assigned ? `<div class="board" style="--n:${cols.length};--rows:${groups.length + 1}">${cols.join('')}</div>`
    : `<div class="panel"><div class="empty"><b>아직 반을 나누지 않았습니다</b>위의 ‘배치하기’를 누르면 규칙대로 나눕니다. 순위는 나중에 넣어도 됩니다.<br>학생 ${S.students.length}명 · ${N}개 반</div></div>`}`;
  bindBoardDnD();
}

function renderSave() {
  const set = S.settings;
  const el = $('#tab-save');
  const has = S.students.length > 0;
  const kinds = [['f1', '서식1 반편성 기초자료'], ['f2', '서식2 반편성 내역'], ['f3', '서식3 반편성 현황']];
  el.innerHTML = `
  <div class="panel">
    <h2>서식 저장 — 학급편성 계획 붙임 서식</h2>
    <div class="save-grid">
      <button data-act="hwp-f1" ${has ? '' : 'disabled'}><b>【서식1】 반편성 기초자료</b><span>이전반(현재 반)마다 한 쪽 · 총점순위·진급반·특이사항</span></button>
      <button data-act="hwp-f2" ${has ? '' : 'disabled'}><b>【서식2】 반편성 내역</b><span>진급반마다 한 쪽 · 남녀 구분 없이 가나다순 번호 · 이전학적·특이사항</span></button>
      <button data-act="hwp-f3" ${has ? '' : 'disabled'}><b>【서식3】 반편성 현황</b><span>학년 1부 · 남녀 총계, 특이사항, 이전반별 인원</span></button>
      <button class="primary" data-act="hwp-all" ${has ? '' : 'disabled'}><b>서식1·2·3 한 파일로</b><span style="color:#dfe8fb">한글(.hwpx) 한 파일에 모두</span></button>
    </div>
    <div class="btn-row">
      <label class="lbl" style="flex-direction:row;align-items:center">서식3 학년부장 이름 <input data-set="leaderName" value="${esc(set.leaderName)}" placeholder="이름" style="width:120px"></label>
      <span class="spacer"></span>
      <button data-act="xlsx-result" ${has ? '' : 'disabled'}>반편성 결과 명단 (엑셀)</button>
      <button data-act="work-save" ${has ? '' : 'disabled'}>작업 파일 저장</button>
      <button data-act="work-load">작업 파일 불러오기</button>
      <button data-act="print" ${has ? '' : 'disabled'}>🖨 인쇄</button>
      ${helpBtn('save')}
    </div>
    <p class="hint help-box" data-help="save"${helpOpen.has('save') ? '' : ' hidden'}>한글 파일은 .hwpx 형식입니다. 한글 2014 이상에서 바로 열립니다. 서식은 2027학년도 학급편성 계획의 붙임 서식대로입니다(서식1에 생년월일, 서식2에 학부모연락처 칸 없음). 서식1의 담임 이름은 1단계 ‘불러온 학급’ 표에서 적을 수 있습니다.</p>
  </div>
  <div class="panel">
    <div class="seg">${kinds.map(([k, l]) => `<button class="${UI.preview === k ? 'on' : ''}" data-act="preview" data-kind="${k}">${l}</button>`).join('')}</div>
    <div class="preview">${has ? DocWriter.toHtml(blocksFor(UI.preview)) : '<div class="empty"><b>미리볼 자료가 없습니다</b></div>'}</div>
  </div>`;
}

// ================= 끌어 놓기 =================
function bindDrop() {
  const dz = $('#dropzone');
  if (!dz) return;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); importFiles(e.dataTransfer.files); });
}
// 순위: 이름을 순위 칸에 놓으면 그 순위가 되고, 명단 쪽에 놓으면 지워진다. 성적과 곤란도 사이로는 옮기지 않는다
function bindRankDnD() {
  const tab = $('#tab-rank');
  let drag = null;
  const spot = e => { const t = drag && e.target.closest('.slot, .names'); return t && t.closest('.rankbox') === drag.box ? t : null; };
  const unmark = () => $$('.over,.dragging', tab).forEach(x => x.classList.remove('over', 'dragging'));
  tab.addEventListener('dragstart', e => {
    const b = e.target.closest && e.target.closest('button.tile'); if (!b) return;
    drag = { id: b.dataset.id, box: b.closest('.rankbox') };
    b.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', b.dataset.id);
  });
  tab.addEventListener('dragend', () => { drag = null; unmark(); });
  tab.addEventListener('dragover', e => {
    const t = spot(e);
    $$('.over', tab).forEach(x => { if (x !== t) x.classList.remove('over'); });
    if (t) { e.preventDefault(); t.classList.add('over'); }
  });
  tab.addEventListener('drop', e => {
    const t = spot(e); if (!t) return;
    e.preventDefault();
    const s = stuMap().get(drag.id), key = drag.box.dataset.key;
    if (t.dataset.rank) setRank(s, key, +t.dataset.rank); else s[key] = null;
    drag = null;
    unmark();
    commit({ silent: true });
    refreshRanks();
  });
}
function bindBoardDnD() {
  let dragId = null;
  const board = $('.board');
  if (!board) return;
  board.addEventListener('dragstart', e => {
    const c = e.target.closest('.card'); if (!c) return;
    dragId = c.dataset.id; c.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  board.addEventListener('dragend', () => { $$('.dragging,.over,.dropswap').forEach(x => x.classList.remove('dragging', 'over', 'dropswap')); });
  board.addEventListener('dragover', e => {
    const col = e.target.closest('.col'); if (!col || !dragId) return;
    e.preventDefault();
    $$('.col.over,.card.dropswap').forEach(x => x.classList.remove('over', 'dropswap'));
    const c = e.target.closest('.card');
    if (c && c.dataset.id !== dragId) c.classList.add('dropswap'); else col.classList.add('over');
  });
  board.addEventListener('drop', e => {
    const col = e.target.closest('.col'); if (!col || !dragId) return;
    e.preventDefault();
    const m = stuMap();
    const s = m.get(dragId);
    const c = e.target.closest('.card');
    const target = col.dataset.cls === '' ? null : +col.dataset.cls;
    if (c && c.dataset.id !== dragId) {
      const o = m.get(c.dataset.id);
      if (o.newClass === s.newClass) return;
      pushHistory(`${s.name} ↔ ${o.name}`);
      [s.newClass, o.newClass] = [o.newClass, s.newClass];
      S.lastMsg = `${s.name}(${className(s.newClass) || '미배정'}) ↔ ${o.name}(${className(o.newClass) || '미배정'}) 맞바꿈`;
    } else {
      if (s.newClass === target) return;
      pushHistory(`${s.name} 옮김`);
      s.newClass = target;
      S.lastMsg = `${s.name}을(를) ${target == null ? '미배정' : className(target) + '반'}으로 옮겼습니다`;
    }
    dragId = null;
    commit();
  });
}

// ================= 대화상자 =================
function openModal(title, body, onMount) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="backdrop"><div class="modal" role="dialog" aria-modal="true"><div class="modal-h"><h3>${title}</h3><button class="ghost" data-act="close-modal" aria-label="닫기">✕</button></div><div class="modal-b">${body}</div></div></div>`;
  root.querySelector('.backdrop').addEventListener('mousedown', e => { if (e.target.classList.contains('backdrop')) closeModal(); });
  if (onMount) onMount(root.querySelector('.modal'));
}
function closeModal() { $('#modal-root').innerHTML = ''; if (UI.tab === 'board') render(); }
function studentOptions(excludeId) {
  return S.students.filter(s => s.id !== excludeId).sort((a, b) => a.oldClass - b.oldClass || a.oldNo - b.oldNo)
    .map(s => `<option value="${s.id}">${esc(s.name)} (${s.oldClass}반 ${s.oldNo}번${s.newClass != null ? ' → ' + className(s.newClass) + '반' : ''})</option>`).join('');
}
function relationRows(filterId) {
  const m = stuMap();
  const list = S.relations.filter(r => !filterId || r.a === filterId || r.b === filterId);
  if (!list.length) return '<p class="hint">설정한 관계가 없습니다.</p>';
  return `<table class="t"><thead><tr><th class="l">학생</th><th>조건</th><th class="l">메모</th><th>지금</th><th></th></tr></thead><tbody>${list.map(r => {
    const a = m.get(r.a), b = m.get(r.b);
    if (!a || !b) return '';
    const ok = a.newClass == null || b.newClass == null ? '-' : (r.type === 'apart' ? a.newClass !== b.newClass : a.newClass === b.newClass) ? '<span class="badge b-ok">지킴</span>' : '<span class="badge b-warn">안 지켜짐</span>';
    return `<tr><td class="l">${esc(a.name)} (${a.oldClass}반) · ${esc(b.name)} (${b.oldClass}반)</td><td>${r.type === 'apart' ? '다른 반' : '같은 반'}</td><td class="l">${esc(r.memo || '')}</td><td>${ok}</td><td><button class="ghost danger" data-act="del-rel" data-id="${r.id}">✕</button></td></tr>`;
  }).join('')}</tbody></table>`;
}
function openRelations(prefA) {
  openModal('학생 관계 설정', `
    <p class="hint" style="margin-top:0">사이가 안 좋은 학생은 ‘다른 반’, 함께 있어야 하는 학생은 ‘같은 반’으로 정하세요. ${helpBtn('rel')}</p>
    ${helpBox('rel', '배치하기 · 다시 배치하기는 이 관계를 지키도록 한 학생을 같은 성별 · 비슷한 학생과 맞바꿉니다(📌고정한 학생은 옮기지 않음). 그래도 지켜지지 않으면 ‘확인할 점’과 학생 카드가 빨갛게 나옵니다. 같은 반에 놓인 동명이인은 따로 정하지 않아도 알려 줍니다.', 'p')}
    <div class="form-grid">
      <label>학생 1<select id="rel-a">${studentOptions()}</select></label>
      <label>학생 2<select id="rel-b">${studentOptions()}</select></label>
      <label>조건<select id="rel-t"><option value="apart">다른 반으로</option><option value="together">같은 반으로</option></select></label>
      <label>메모 (서식에는 나오지 않음)<input id="rel-m" placeholder="예: 다툼이 잦음"></label>
    </div>
    <div class="btn-row" style="margin-bottom:14px"><button class="primary" data-act="add-rel">관계 추가</button></div>
    <div id="rel-list">${relationRows()}</div>`, m => { if (prefA) m.querySelector('#rel-a').value = prefA; });
}
function openStudent(id) {
  const s = stuMap().get(id);
  if (!s) return;
  const rk = genderRanks();
  openModal(esc(s.name), `
    <div class="form-grid">
      <div class="lbl">이전 학적<span style="font-weight:400;color:var(--ink)">${S.settings.curGrade}학년 ${s.oldClass}반 ${s.oldNo}번 · ${s.gender}</span></div>
      <div class="lbl">순위 (${s.oldClass}반 전체)<span style="font-weight:400;color:var(--ink)">성적 ${fmtRank(s.learnRank)}${rk[s.id] ? ` (${s.gender}학생 중 ${rk[s.id]}위)` : ''} · 생활지도곤란도 ${fmtRank(s.diffRank)} · 합산 <b class="tot">${fmtTotal(totals()[s.id])}</b></span></div>
      <label>진급반<select data-stu="${s.id}" data-sf="newClass">${sel([['', '미배정'], ...classList().map(c => [c, className(c) + '반'])], s.newClass == null ? '' : s.newClass)}</select></label>
      <label>다시 배치할 때<select data-stu="${s.id}" data-sf="locked">${sel([[false, '규칙대로 (직접 옮겼으면 그대로)'], [true, '📌 이 반에 고정 (언제나 그대로)']], s.locked)}</select></label>
    </div>
    <div class="lbl" style="margin-bottom:12px">특이사항 (눌러서 켜고 끄기 · 특수학급은 정원 2명으로 셈)${tagToggle(s).replace('class="tagtoggle"', 'class="tagtoggle" style="justify-content:flex-start"')}
      ${s.memo || s.nation ? `<span style="font-weight:400;color:var(--ink)">${esc([s.nation && `국적 ${s.nation}`, s.memo].filter(Boolean).join(' · '))}</span>` : ''}</div>
    <h3>관계</h3>
    <div id="rel-list">${relationRows(s.id)}</div>
    <div class="btn-row" style="margin-top:10px">
      <select id="rel-b" style="flex:1">${studentOptions(s.id)}</select>
      <select id="rel-t"><option value="apart">다른 반으로</option><option value="together">같은 반으로</option></select>
      <input type="hidden" id="rel-a" value="${s.id}"><input id="rel-m" placeholder="메모" style="width:120px">
      <button class="primary" data-act="add-rel" data-from="${s.id}">추가</button>
    </div>`);
}

// ================= 알림 =================
function toast(msg, err) {
  const d = document.createElement('div');
  if (err) d.className = 'err';
  d.style.whiteSpace = 'pre-line';
  d.textContent = msg;
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), err ? 6000 : 3500);
}

// ================= 이벤트 =================
document.addEventListener('click', e => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) { UI.tab = tabBtn.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const menu = $('#save-menu');
  if (!e.target.closest('.dd')) menu.hidden = true;
  const card = e.target.closest('.card');
  if (card && !e.target.closest('[data-act]')) { openStudent(card.dataset.id); return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  const cls = b.dataset.cls != null ? +b.dataset.cls : null;
  const m = stuMap();
  switch (act) {
    case 'toggle-save-menu': menu.hidden = !menu.hidden; return;
    case 'snaps': openSnaps(); return;
    case 'pct-reset': S.settings.learnPct = PCT_LEARN; commit(); return;
    case 'snap-save': {
      const inp = $('#snap-label');
      if (!snapshot(inp ? inp.value.trim() : '', false)) return;
      if (inp) inp.value = '';
      $('#snap-list').innerHTML = snapRows();
      toast('지금 상태를 순간 저장에 남겼습니다');
      return;
    }
    case 'snap-load': loadSnap(b.dataset.id); return;
    case 'snap-del':
      if (!confirm('이 순간 저장을 지울까요?')) return;
      putSnaps(snaps().filter(x => x.id !== b.dataset.id));
      $('#snap-list').innerHTML = snapRows();
      return;
    case 'snap-clear': {
      const n = snaps().length;
      if (!n) return toast('지울 순간 저장이 없습니다');
      if (!confirm(`이 브라우저에 남긴 순간 저장 ${n}개를 모두 지울까요? 되돌릴 수 없습니다.\n(지금 작업은 그대로 둡니다)`)) return;
      try { localStorage.removeItem(SNAP_KEY); } catch (e) { /* 저장 불가 환경 */ }
      $('#snap-list').innerHTML = snapRows();
      toast('순간 저장을 모두 지웠습니다');
      return;
    }
    case 'pick-files': $('#file-input').click(); return;
    case 'template': downloadTemplate(); return;
    case 'sample': loadSample(); return;
    case 'goto-rank': UI.rankClass = cls; UI.tab = 'rank'; render(); window.scrollTo(0, 0); return;
    case 'export-class': exportClass(cls); return;
    case 'del-class': {
      if (!confirm(`${cls}반 학생 ${S.students.filter(s => s.oldClass === cls).length}명을 목록에서 지울까요?\n(지금 상태는 ‘순간 저장’에 남겨 둡니다)`)) return;
      snapshot(`${cls}반 지우기 전`, true);
      const gone = new Set(S.students.filter(s => s.oldClass === cls).map(s => s.id));
      S.students = S.students.filter(s => !gone.has(s.id));
      S.relations = S.relations.filter(r => !gone.has(r.a) && !gone.has(r.b));
      commit(); return;
    }
    case 'reset-all':
      if (!confirm('올린 명단과 순위, 배정 결과를 모두 지웁니다. 계속할까요?\n(지금 상태는 ‘순간 저장’에 남겨 둡니다. 다른 컴퓨터로 옮기려면 먼저 ‘작업 파일 저장’을 하세요)')) return;
      snapshot('모두 지우기 전', true);
      { const keep = S.settings; S = defaultState(); Object.assign(S.settings, { curYear: keep.curYear, newYear: keep.newYear, curGrade: keep.curGrade, curClass: keep.curClass, newGrade: keep.newGrade, numClasses: keep.numClasses }); UI.history = []; }
      commit(); return;
    case 'rank-class': UI.rankClass = cls; render(); return;
    case 'board-old': UI.boardOld = b.dataset.old === '' ? null : +b.dataset.old; render(); return;
    case 'rank': {
      const s = m.get(b.dataset.id), key = b.dataset.key;
      s[key] = s[key] == null ? nextRank(s.oldClass, key) : null;
      commit({ silent: true });
      refreshRanks();
      return;
    }
    case 'rank-clear': {
      const r = RANKS.find(x => x.key === b.dataset.key);
      if (!confirm(`${UI.rankClass}반의 ${r.label} 순위를 모두 지울까요?`)) return;
      snapshot(`${UI.rankClass}반 ${r.label} 순위 지우기 전`, true);
      inClass(UI.rankClass).forEach(s => { s[r.key] = null; });
      commit({ silent: true });
      refreshRanks();
      return;
    }
    case 'tag': {
      const s = m.get(b.dataset.id), t = b.dataset.tag;
      s.tags = s.tags.includes(t) ? s.tags.filter(x => x !== t) : [...s.tags, t];
      commit();
      if (b.closest('#modal-root')) openStudent(s.id); // 학생 카드에서 눌렀으면 그 창을 새로 그린다
      return;
    }
    case 'add-student': {
      const list = S.students.filter(s => s.oldClass === cls);
      const no = list.reduce((a, s) => Math.max(a, s.oldNo || 0), 0) + 1;
      S.students.push({ ...BLANK, id: uid(), oldClass: cls, oldNo: no, name: '새 학생', tags: [] });
      commit(); toast('맨 아래에 학생을 추가했습니다. 이름과 성별을 적어 주세요.'); return;
    }
    case 'del-student': {
      const s = m.get(b.dataset.id);
      if (!confirm(`${s.name} 학생을 목록에서 뺄까요?`)) return;
      leaveClass(s);
      S.students = S.students.filter(x => x.id !== s.id);
      S.relations = S.relations.filter(r => r.a !== s.id && r.b !== s.id);
      commit(); return;
    }
    case 'place': runPlace(); return;
    case 'place-all': runPlace(true); return;
    case 'undo': undo(); return;
    case 'balance': runBalance(); return;
    case 'relations': openRelations(); return;
    case 'help': {
      const k = b.dataset.key, on = !helpOpen.has(k);
      if (on) helpOpen.add(k); else helpOpen.delete(k);
      $$(`[data-help="${k}"]`).forEach(x => { x.hidden = !on; });
      $$(`[data-act="help"][data-key="${k}"]`).forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-expanded', on); });
      return;
    }
    case 'twin': {
      let ids = b.dataset.ids ? b.dataset.ids.split(',') : null;
      if (!ids) { // 짝을 못 찾은 학생: 고른 짝이 이미 묶음에 있으면 그 묶음 모두와 함께(세쌍둥이의 셋째처럼)
        const pick = $(`[data-twin-pick="${b.dataset.a}"]`), o = pick ? pick.value : '';
        const g = o && twinGroups().groups.find(x => x.ms.some(s => s.id === o));
        ids = [b.dataset.a, ...(g ? g.ms.map(s => s.id) : [o])];
      }
      setTwin(ids, b.dataset.type);
      return;
    }
    case 'add-rel': {
      const a = $('#rel-a').value, bb = $('#rel-b').value;
      if (!a || !bb || a === bb) return toast('서로 다른 두 학생을 골라 주세요', true);
      if (S.relations.some(r => (r.a === a && r.b === bb) || (r.a === bb && r.b === a))) return toast('이미 관계가 있는 두 학생입니다', true);
      S.relations.push({ id: uid(), a, b: bb, type: $('#rel-t').value, memo: $('#rel-m').value.trim() });
      commit({ silent: true });
      $('#rel-list').innerHTML = relationRows(b.dataset.from || null);
      $('#rel-m').value = '';
      toast('관계를 추가했습니다');
      return;
    }
    case 'del-rel': {
      S.relations = S.relations.filter(r => r.id !== b.dataset.id);
      commit({ silent: true });
      const from = $('#modal-root #rel-a[type=hidden]');
      $('#rel-list').innerHTML = relationRows(from ? from.value : null);
      return;
    }
    case 'close-modal': closeModal(); return;
    case 'hwp-f1': case 'hwp-f2': case 'hwp-f3': case 'hwp-all': menu.hidden = true; saveHwpx(act.slice(4)); return;
    case 'xlsx-result': menu.hidden = true; exportResult(); return;
    case 'work-save': menu.hidden = true; if (!S.students.length) return toast('저장할 자료가 없습니다', true); saveWork(); return;
    case 'work-load': $('#work-input').click(); return;
    case 'preview': UI.preview = b.dataset.kind; render(); return;
    case 'print': window.print(); return;
  }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'file-input') { importFiles(t.files).finally(() => { t.value = ''; }); return; }
  if (t.id === 'work-input') {
    const f = t.files[0]; t.value = '';
    if (!f) return;
    if (S.students.length && !confirm('지금 작업을 이 작업 파일로 바꿀까요?\n(지금 상태는 ‘순간 저장’에 남겨 둡니다)')) return;
    snapshot('작업 파일 불러오기 전', true);
    f.text().then(txt => {
      const d = JSON.parse(txt); const st = d.state || d;
      if (!st.students) throw new Error('작업 파일 형식이 아닙니다');
      const note = rankNote(adoptState(st));
      UI.history = []; toast(`작업 파일을 불러왔습니다 (${S.students.length}명)` + (note ? '\n' + note : '')); commit();
    }).catch(err => toast('불러오지 못했습니다: ' + err.message, true));
    return;
  }
  if (t.dataset.set) {
    const k = t.dataset.set, set = S.settings;
    let v = t.value;
    if (['curYear', 'newYear', 'curGrade', 'curClass', 'newGrade', 'numClasses'].includes(k)) v = num(v) || 0;
    if (k === 'learnPct') { const n = num(v); v = n == null ? PCT_LEARN : Math.max(0, Math.min(100, n)); }
    if (k === 'curClass' && v) UI.rankClass = v;
    if (k === 'numClasses') {
      v = Math.max(1, Math.min(14, v || 1));
      const over = S.students.filter(s => s.newClass != null && s.newClass >= v).length;
      if (over) { S.students.forEach(s => { if (s.newClass != null && s.newClass >= v) s.newClass = null; }); toast(`없어진 반에 있던 ${over}명을 ‘미배정’으로 돌렸습니다`); }
    }
    if (k === 'curYear' && set.newYear === set.curYear + 1) set.newYear = v + 1;
    if (k === 'curGrade' && set.newGrade === Math.min(6, set.curGrade + 1)) set.newGrade = Math.min(6, v + 1);
    set[k] = v;
    commit();
    return;
  }
  if (t.dataset.ui) { UI[t.dataset.ui] = t.value; render(); return; }
  if (t.dataset.teacher) { S.teachers[t.dataset.teacher] = t.value.trim(); commit({ silent: true }); return; }
  if (t.dataset.stu) {
    const s = stuMap().get(t.dataset.stu);
    if (t.dataset.sf === 'newClass') { pushHistory(`${s.name} 옮김`); s.newClass = t.value === '' ? null : +t.value; S.lastMsg = `${s.name}을(를) ${t.value === '' ? '미배정' : className(s.newClass) + '반'}으로 옮겼습니다`; }
    if (t.dataset.sf === 'locked') s.locked = t.value === 'true';
    commit({ silent: true });
    return;
  }
  const tr = t.closest('tr[data-id]');
  if (tr && t.dataset.f) {
    const s = stuMap().get(tr.dataset.id), f = t.dataset.f;
    if (f === 'oldNo') { s.oldNo = num(t.value) || s.oldNo; commit(); return; }
    if (f === 'gender') { s.gender = t.value; commit(); return; }
    if (f === 'oldClass') {
      const v = classNo(t.value);
      if (!v || v === s.oldClass) { t.value = s.oldClass; return; }
      leaveClass(s); // 반 안의 순위라 옮긴 반에서 다시 매긴다
      s.oldClass = v; commit();
      toast(`${s.name}: 현재 반을 ${v}반으로 고쳤습니다` + (s.newClass != null ? '\n다시 배치하면 시작 반에 반영됩니다' : ''));
      return;
    }
    if (f === 'learnRank' || f === 'diffRank') {
      const n = inClass(s.oldClass).length, v = plus(t.value);
      if (t.value.trim() && !(Number.isInteger(v) && v >= 1 && v <= n)) { toast(`순위는 1부터 ${n}까지 적어 주세요`, true); t.value = s[f] == null ? '' : s[f]; return; }
      const pushed = v == null ? 0 : setRank(s, f, v);
      if (v == null) s[f] = null;
      commit({ silent: true });
      refreshRanks();
      if (pushed) toast(`${s.name} ${v}위 — 겹치지 않게 다른 학생 ${pushed}명의 순위를 한 칸씩 옮겼습니다`);
      return;
    }
    s[f] = t.value.trim();
    commit({ silent: f !== 'name' });
  }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('rkin') || e.isComposing) return;
  const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const list = $$(`#tab-rank .rkin[data-f="${t.dataset.f}"]`), next = list[list.indexOf(t) + step];
  if (next) { next.focus(); next.select(); } else t.blur();
});
document.addEventListener('paste', e => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('rkin')) return;
  const text = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '');
  if (!/[\n\t]/.test(text)) return;
  e.preventDefault();
  pasteRanks(t, text);
});
bindRankDnD();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal(); });
window.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
window.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length && !e.target.closest('#dropzone')) { e.preventDefault(); importFiles(e.dataTransfer.files); } });

// ================= 시작 =================
if (restore()) {
  UI.rankClass = S.settings.curClass || oldClasses()[0];
  setTimeout(() => toast(`지난번 작업을 이어서 불러왔습니다 (${S.students.length}명)` + (UI.notice ? '\n' + UI.notice : '')), 300);
}
render();
