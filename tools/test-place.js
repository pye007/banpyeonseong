// 배치·순위·명단 읽기 시험 (가짜 학생): node tools/test-place.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const XLSX = require('../src/lib/xlsx.full.min.js');
global.JSZip = require('../src/lib/jszip.min.js'); // 명단 양식 꾸미기
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const body = src.slice(0, src.indexOf('// ================= 시작 =================')) + `
;render = () => {}; toast = m => { last = m; }; persist = () => {}; let last = '';
return { adoptState, runPlace, runBalance, balanceSums, isBalanced, spedIn, pct, undo, BAL_GAP, exportResult, className, classNo, plus, genderRanks, importFiles, totals, warnings, seats, nextRank, setRank, leaveClass, makeSample, form1Blocks, form2Blocks, form3Blocks, newRoster, totalRanks, downloadTemplate, exportClass, twinGroups, setTwin, seats, get S() { return S; }, get last() { return last; } };`;
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : any), apply: () => any, set: () => true });
const asked = [], confirmed = [];
let saved = null; // 내려받은 파일
const win = new Proxy({ __captureDownload: (blob, name) => { saved = { blob, name }; } }, { get: (t, k) => (k in t ? t[k] : any) });
const app = new Function('document', 'window', 'localStorage', 'XLSX', 'confirm', 'prompt', 'setTimeout', 'clearTimeout', body)(
  any, win, { getItem: () => null, setItem() {} }, XLSX, m => { confirmed.push(m); return true; }, (m, d) => { asked.push(m); return d; }, () => 0, () => {});

function make(sizes) {
  const out = [];
  sizes.forEach(([b, g], i) => {
    let no = 0;
    for (const [G, n] of [['남', b], ['여', g]]) for (let k = 1; k <= n; k++) out.push({ id: `${i + 1}${G}${k}`, oldClass: i + 1, oldNo: ++no, name: `가짜${i + 1}${G}${k}`, gender: G });
  });
  return out;
}
const at = id => app.className(app.S.students.find(s => s.id === id).newClass);
const load = (students, more) => app.adoptState({ v: 3, students, ...more });
const ranks = (key = 'learnRank') => app.S.students.map(s => s[key]);

// 1) 1반 남 가·여 나, 2반 남 나·여 다 … 7반 남 사·여 가 — 인원이 달라도 같다
for (const sizes of [Array(7).fill([13, 12]), [[13, 12], [12, 13], [14, 11], [13, 12], [12, 12], [13, 13], [14, 12]]]) {
  load(make(sizes), { settings: { numClasses: 7 } });
  app.runPlace();
  const got = sizes.map((_, i) => at(`${i + 1}남1`) + at(`${i + 1}여1`));
  assert.deepStrictEqual(got, ['가나', '나다', '다라', '라마', '마바', '바사', '사가']);
  assert.strictEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => at(`2남${k}`)).join(''), '나다라마바사가가사');
  assert(app.S.students.every(s => s.newClass === s.snakeClass), '자동으로 옮긴 학생이 없어야 한다');
  const n = Array.from({ length: 7 }, (_, c) => app.S.students.filter(s => s.newClass === c).length);
  console.log('시작 반', got.join(' '), '| 반별 인원', n.join(' '));
  assert(Math.max(...n) - Math.min(...n) <= 1, `반별 인원 ${n.join(' ')}`); // 예전에는 26 25 25 26 25 23 26
}

// 2) 번호순은 순위를 매겨도 그대로, 성적순은 순위를 따른다. 고정한 학생은 그대로
const before = app.S.students.map(s => s.newClass).join();
for (let c = 1; c <= 7; c++) { const cl = app.S.students.filter(s => s.oldClass === c); cl.forEach((s, i) => { s.learnRank = cl.length - i; s.diffRank = i + 1; }); }
app.runPlace();
assert.strictEqual(app.S.students.map(s => s.newClass).join(), before);
app.S.settings.placeBy = 'learn';
const pin = app.S.students[5]; pin.locked = true; pin.newClass = 6;
app.runPlace();
assert.strictEqual(at('3여11'), '라'); // 3반 1위는 맨 끝 번호 여학생
assert.strictEqual(at('3남14'), '다'); // 3반 남학생 가운데 1위 (반 전체 12위)
assert.strictEqual(pin.newClass, 6);
assert.deepStrictEqual([app.genderRanks()['3여11'], app.genderRanks()['3남14']], [1, 1]);

// 1-2) 한 바퀴를 못 채우고 남는 학생은 그 성별 정원이 적은 반(같으면 전체가 적은 반)으로 가서 몇 반에 몰리지 않는다.
// 현재 반 수와 진급 반 수가 달라도, 반마다 남녀 인원이 달라도 반별 인원 · 남녀 수 차이가 1명까지
const spread = a => Math.max(...a) - Math.min(...a);
const countBy = (N, f) => Array.from({ length: N }, (_, c) => app.S.students.filter(s => s.newClass === c && f(s)).length);
let seed = 1;
const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
for (let M = 3; M <= 8; M++) for (const N of [M - 1, M, M + 1]) for (let t = 0; t < 40; t++) {
  const sizes = Array.from({ length: M }, () => [10 + rnd(6), 10 + rnd(6)]);
  load(make(sizes), { settings: { numClasses: N } });
  app.runPlace();
  const all = countBy(N, () => true), boys = countBy(N, s => s.gender === '남'), girls = countBy(N, s => s.gender === '여');
  assert([all, boys, girls].every(a => spread(a) <= 1), `${M}반 → ${N}반 ${JSON.stringify(sizes)}: ${all} / 남 ${boys} / 여 ${girls}`);
  for (let c = 1; c <= M; c++) assert.strictEqual(app.S.students.find(s => s.id === `${c}남1`).newClass, (c - 1) % N); // 시작 반은 그대로
  assert.deepStrictEqual(app.warnings().filter(w => /인원|학생 수/.test(w.t)), []);
}
load(make(Array(4).fill([13, 12])), { settings: { numClasses: 5 } }); // 예전에는 19 19 21 21 20
app.runPlace();
assert.deepStrictEqual(countBy(5, () => true), [20, 20, 20, 20, 20]);

// 1-3) 다시 배치해도 📌고정 · 직접 옮긴 학생은 그 반에 그대로 둔다. 그만큼 그 반에 규칙대로 들어간 같은 성별 학생을 그 학생의
// 규칙 자리로 맞바꾸는데, 같은 현재 반 학생을 먼저 골라 한 반 아이들이 한 진급반에 몰리지 않게 하고, 그 가운데 생활지도곤란도 ·
// 성적이 가장 비슷한 학생을 고른다(아무나와 바꾸지 않는다)
{
  // 반마다 남 6 · 여 6: 번호가 같으면 성적 · 곤란도 순위가 같다
  load(make(Array(4).fill([6, 6])).map(s => ({ ...s, learnRank: s.oldNo, diffRank: 13 - s.oldNo })), { settings: { numClasses: 4 } });
  app.runPlace();
  const rule = Object.fromEntries(app.S.students.map(s => [s.id, s.newClass]));
  const get = id => app.S.students.find(s => s.id === id);
  const sizes = () => [countBy(4, s => s.gender === '남'), countBy(4, s => s.gender === '여')];
  const mix = () => [1, 2, 3, 4].map(o => countBy(4, s => s.oldClass === o).join(' ')); // 현재 반마다 진급반별 학생 수
  const before = sizes(), mixBefore = mix(), ids = ['1남1', '1남2', '1남3', '1남4', '4여2', '4여1'];
  assert.deepStrictEqual(ids.map(at), ['가', '나', '다', '라', '나', '가']);
  get('1남1').newClass = 1; // 교사가 가반 → 나반으로 옮김. 나반에 규칙대로 들어간 1반 남학생 가운데 가장 비슷한 학생은 1남2
  [get('1남3').newClass, get('1남4').newClass] = [3, 2]; // 교사가 맞바꾼 두 학생(다반 ↔ 라반): 따로 바꿀 학생이 없다
  Object.assign(get('4여2'), { locked: true, newClass: 0 }); // 📌가반에 고정. 가반의 4반 여학생은 4여1
  confirmed.length = 0;
  app.runPlace();
  assert.strictEqual(confirmed.length, 0, '그대로 두니 묻지 않는다');
  assert.deepStrictEqual(ids.map(at), ['나', '가', '라', '다', '가', '나']);
  assert.deepStrictEqual(app.S.students.filter(s => s.newClass !== rule[s.id]).map(s => s.id).sort(), [...ids].sort(), '다른 학생은 그대로');
  assert.deepStrictEqual(sizes(), before, '반마다 남녀 인원도 그대로');
  assert.deepStrictEqual(mix(), mixBefore, '현재 반마다 진급반별 학생 수도 그대로(한 반 아이들이 몰리지 않음)');
  assert(/4명은 그대로 두었습니다/.test(app.S.lastMsg) && /가짜1남1 ↔ 가짜1남2, 가짜4여2 ↔ 가짜4여1\./.test(app.S.lastMsg), app.S.lastMsg);
  // 한 번 더 눌러도 같다(맞바꾼 학생은 ‘직접 옮긴 학생’으로 치지 않는다)
  const once = app.S.students.map(s => s.newClass).join();
  app.runPlace();
  assert.strictEqual(app.S.students.map(s => s.newClass).join(), once);
  // ‘옮긴 학생도 다시 배치’: 먼저 묻고, 📌고정한 학생만 남기고 규칙대로
  app.runPlace(true);
  assert(/받아온 학생 3명도 규칙대로/.test(confirmed[0]), confirmed[0]);
  assert.deepStrictEqual(ids.map(at), ['가', '나', '다', '라', '가', '나']);
}
{
  // 같은 현재 반 안에서는 곤란도(60)가 성적(40)보다 무겁다. 2학급 · 1반 남 6명: 규칙대로면 나반은 1남2 · 1남3 · 1남6.
  // 1남1(성적 1위 · 곤란 6위)을 나반으로 옮기면, 곤란도가 가까운 학생이 성적이 가까운 학생보다 먼저 맞바뀐다
  for (const [near, far] of [['1남2', '1남3'], ['1남3', '1남2']]) {
    const rk = { '1남1': [1, 6], [near]: [6, 5], [far]: [2, 1], '1남4': [3, 2], '1남5': [4, 3], '1남6': [5, 4] }; // [성적, 곤란]
    load(make([[6, 0]]).map(s => ({ ...s, learnRank: rk[s.id][0], diffRank: rk[s.id][1] })), { settings: { numClasses: 2 } });
    app.runPlace();
    assert.deepStrictEqual(['1남1', '1남2', '1남3', '1남4', '1남5', '1남6'].map(at), ['가', '나', '나', '가', '가', '나']);
    app.S.students.find(s => s.id === '1남1').newClass = 1;
    app.runPlace();
    assert.deepStrictEqual([at('1남1'), at(near), at(far)], ['나', '가', '나'], `${near}(곤란도가 가까움)가 가반으로`);
    // 가장 비슷한 학생이 가반의 1남4와 ‘다른 반’이면 그 학생은 건너뛰고 다음으로 비슷한 1남6(성적 5위 · 곤란 4위)과 바꾼다
    app.S.relations = [{ id: 'r', a: app.S.students.find(s => s.id === near).id, b: app.S.students.find(s => s.id === '1남4').id, type: 'apart' }];
    app.runPlace();
    assert.deepStrictEqual([at('1남1'), at(near), at('1남6')], ['나', '나', '가']);
    assert.deepStrictEqual(app.warnings().filter(w => /조건/.test(w.t)), []);
  }
  // 같은 반 학생이 있으면 더 비슷한 다른 반 학생보다 먼저: 2학급 · 1반 남 2명, 2반 남 4명. 나반은 1남2 · 2남1 · 2남4
  load(make([[2, 0], [4, 0]]).map(s => ({ ...s, learnRank: { '1남1': 1, '1남2': 2, '2남1': 1 }[s.id] || +s.id.slice(2), diffRank: { '1남1': 2, '1남2': 1, '2남1': 4 }[s.id] || 5 - +s.id.slice(2) })), { settings: { numClasses: 2 } });
  app.runPlace();
  assert.deepStrictEqual(['1남1', '1남2', '2남1', '2남4'].map(at), ['가', '나', '나', '나']);
  app.S.students.find(s => s.id === '1남1').newClass = 1; // 1남1(성적 1위 · 곤란 2위)과 똑같은 자리는 2남1(성적 1위 · 곤란 4위)이지만 1남2와 바꾼다
  app.runPlace();
  assert.deepStrictEqual(['1남1', '1남2', '2남1'].map(at), ['나', '가', '나']);
}

// 3) 누르는 순서대로 순위: 지우면 그 순위가 비고, 다음에 누른 학생이 그 자리에 들어간다
load(make([[14, 12]]));
const click = i => { const s = app.S.students[i]; s.learnRank = s.learnRank == null ? app.nextRank(1, 'learnRank') : null; return s.learnRank; };
assert.deepStrictEqual([7, 3, 20].map(click), [1, 2, 3]);
assert.strictEqual(click(3), null);
assert.strictEqual(click(5), 2);
assert.strictEqual(click(3), 4);
for (let i = 0; i < 26; i++) if (app.S.students[i].learnRank == null) click(i);
assert.deepStrictEqual([...ranks()].sort((a, b) => a - b), Array.from({ length: 26 }, (_, i) => i + 1));

// 4) 숫자로 적기: 겹치면 한 칸씩 밀고, 언제나 겹치지 않는다
load(make([[5, 0]]));
const st = app.S.students;
const set = (i, v) => app.setRank(st[i], 'learnRank', v);
set(0, 4); set(1, 1);
assert.deepStrictEqual(ranks(), [4, 1, null, null, null]); // 종이를 보고 띄엄띄엄 적어도 그대로
assert.strictEqual(set(2, 4), 1);
assert.deepStrictEqual(ranks(), [5, 1, 4, null, null]);
assert.strictEqual(set(3, 5), 2); // 뒤에 빈자리가 없으면 앞으로
assert.deepStrictEqual(ranks(), [4, 1, 3, 5, null]);
set(4, 2); set(3, 1); // 5위 → 1위
assert.deepStrictEqual(ranks(), [5, 2, 4, 1, 3]);
set(3, 4); // 1위 → 4위: 사이는 앞으로 당긴다
assert.deepStrictEqual(ranks(), [5, 1, 3, 4, 2]);
app.leaveClass(st[1]); st.splice(1, 1);
assert.deepStrictEqual(ranks(), [4, 2, 3, 1]);

// 5) 예전 작업: 남녀 따로 매긴 순위는 반 전체로, 점수는 높은 순으로. 번호순으로 채워 둔 순위와 생년월일·연락처는 버린다
const old = make([[2, 2]]).map((s, i) => ({ ...s, birth: '2016.01.01', phone: '010-0000-0000', learnRank: i % 2 + 1, diffRank: i % 2 + 1, newClass: 2, snakeClass: 1 }));
const r = app.adoptState({ v: 1, settings: { numClasses: 4, wLearn: 3 }, defaulted: { '1|남|diffRank': true, '1|여|diffRank': true }, students: old });
assert.deepStrictEqual([ranks(), ranks('diffRank'), r.refit], [[1, 3, 2, 4], [null, null, null, null], true]);
assert(app.S.students.every(s => !('birth' in s) && !('phone' in s) && s.newClass === 2));
assert(!/2016|010-/.test(JSON.stringify(app.S)));
app.adoptState({ v: 2, students: make([[3, 0]]).map((s, i) => ({ ...s, learnScore: [70, 95, 70][i], diffScore: null })) });
assert.deepStrictEqual([ranks(), ranks('diffRank')], [[2, 1, 3], [null, null, null]]);

// 6) 반·숫자 읽기
assert.deepStrictEqual(['3', 3, '3반', '4학년 3반', '4-3', '', '가', 0].map(app.classNo), [3, 3, 3, 3, 3, null, null, null]);
assert.deepStrictEqual(['85', 85.5, '85 점', '3위', 0, '', '상', '-3', null].map(app.plus), [85, 85.5, 85, 3, 0, null, null, null, null]);

// 7) 예시 자료: 반마다 1위부터 빠짐없이
load(app.makeSample().students);
for (const c of [1, 2, 3, 4]) for (const k of ['learnRank', 'diffRank']) {
  const v = app.S.students.filter(s => s.oldClass === c).map(s => s[k]).sort((a, b) => a - b);
  assert.deepStrictEqual(v, v.map((_, i) => i + 1));
}

// 합산 점수: 성적 1위 40점 → 마지막 0점, 곤란도 1위 0점 → 마지막 60점. 하나라도 비면 없다
load(make([[3, 2]]).map((s, i) => ({ ...s, learnRank: [1, 5, 3, 2, 4][i], diffRank: [5, 1, 3, null, 2][i] })));
assert.deepStrictEqual(app.S.students.map(s => app.totals()[s.id]), [100, 0, 50, undefined, 25]);

// 특수학생은 정원을 셀 때 2명: 가반 4명(특수 1) = 5, 나반 4명 = 4 → 차이 1이라 경고 없음. 나반이 3명이면 차이 2
load(make([[4, 4]]).map((s, i) => ({ ...s, newClass: i < 4 ? 0 : 1, tags: i === 0 ? ['특수학급'] : [] })), { settings: { numClasses: 2 } });
const sizeWarn = () => app.warnings().filter(w => /반별 인원/.test(w.t)).map(w => w.t);
assert.deepStrictEqual([app.seats(app.S.students), sizeWarn()], [9, []]);
app.S.students[7].newClass = null;
assert.deepStrictEqual(sizeWarn(), ['반별 인원 차이가 2명입니다 (가5 · 나3) — 특수학생은 2명으로 셈']);

// 특수학생 남 2명이 규칙대로면 둘 다 가반 → 가반은 남학생 차례를 건너뛰어 남녀 정원이 고르게 들어간다
const boySeats = () => [0, 1, 2, 3].map(c => app.seats(app.S.students.filter(s => s.newClass === c && s.gender === '남')));
load(make(Array(4).fill([6, 6])), { settings: { numClasses: 4 } });
app.runPlace();
assert.deepStrictEqual(['1남1', '2남4'].map(at), ['가', '가']);
const plain = app.S.students.map(s => s.newClass);
for (const id of ['1남1', '2남4']) app.S.students.find(s => s.id === id).tags = ['특수학급'];
assert.deepStrictEqual(boySeats(), [8, 6, 6, 6]); // 옮기기 전: 가반만 2명 많음
app.runPlace();
assert.deepStrictEqual(['1남1', '2남4'].map(at), ['가', '가']);
assert(spread(boySeats()) <= 1, `남학생 정원 ${boySeats()}`); // 예전 규칙으로는 가반 8
assert.deepStrictEqual(app.warnings().filter(w => /인원|학생 수/.test(w.t)), []);
assert(spread([0, 1, 2, 3].map(c => app.seats(app.S.students.filter(s => s.newClass === c)))) <= 1);
// 여학생은 한 바퀴를 다 채운 차례(반마다 1 ~ 4번째)는 그대로이고, 남는 2명만 전체 정원이 적은 반으로 간다
assert(app.S.students.every((s, i) => s.gender === '남' || +s.id.slice(2) > 4 || s.newClass === plain[i]), '여학생 첫 바퀴는 그대로');
// 정원 고르게: 특수학생이 있어도 반별 정원 차이가 2명을 넘지 않는다 (마지막 현재 반의 끝 차례에 있으면 건너뛸 차례가 없어 2명일 수 있다)
for (let t = 0; t < 200; t++) {
  const sizes = Array.from({ length: 5 }, () => [10 + rnd(6), 10 + rnd(6)]);
  const sped = Array.from({ length: 1 + rnd(2) }, () => `${1 + rnd(5)}${rnd(2) ? '남' : '여'}${1 + rnd(10)}`);
  load(make(sizes).map(s => ({ ...s, tags: sped.includes(s.id) ? ['특수학급'] : [] })), { settings: { numClasses: 5 } });
  app.runPlace();
  const seatsBy = f => Array.from({ length: 5 }, (_, c) => app.seats(app.S.students.filter(s => s.newClass === c && f(s))));
  assert([() => true, s => s.gender === '남', s => s.gender === '여'].every(f => spread(seatsBy(f)) <= 2), `${JSON.stringify(sizes)} 특수 ${sped}: ${seatsBy(() => true)}`);
}

// 전출예정 학생은 진급반에서 40번부터 (남는 학생이 40명을 넘으면 그 다음 번호부터)
load(make([[3, 3]]), { settings: { numClasses: 1 } });
app.runPlace();
for (const id of ['1남2', '1여1']) app.S.students.find(s => s.id === id).tags = ['전출예정'];
assert.deepStrictEqual(app.newRoster(0).map(r => `${r.no}${r.s.id}`), ['11남1', '21남3', '31여2', '41여3', '401남2', '411여1']);
assert.deepStrictEqual(app.form2Blocks(0)[2].rows.slice(3).map(r => r.cells[2].text), [1, 2, 3, 4, 40, 41]);
load(make([[23, 22]]), { settings: { numClasses: 1 } });
app.runPlace();
app.S.students[0].tags = ['전출예정'];
assert.deepStrictEqual(app.newRoster(0).map(r => r.no).slice(-2), [44, 45]);

// 2027학년도부터 진급반 번호는 남녀 구분 없이 가나다순 (외국인은 한국어 이름으로), 전출예정은 그대로 40번부터
const mixed = [['다은', '여'], ['가온', '남'], ['나윤', '여'], ['김나영(JIN NAYING)', '여'], ['라온', '남'], ['마루', '남']]
  .map(([name, gender], i) => ({ id: 'm' + i, oldClass: 1, oldNo: i + 1, name, gender, newClass: 0, tags: name === '라온' ? ['전출예정'] : [] }));
load(mixed, { settings: { numClasses: 1 } });
assert.deepStrictEqual(app.newRoster(0).map(r => r.no + r.s.name), ['1가온', '2김나영(JIN NAYING)', '3나윤', '4다은', '5마루', '40라온']);

// 서식1: 2027학년도 계획대로 번호 · 이름 · 성별 · 총점 순위 · 진급반 · 특이사항(비고) — 생년월일 칸 없음.
// 총점 순위는 반 전체에서 합산 점수가 높은 차례 (둘 다 매긴 학생만)
load(make([[3, 2]]).map((s, i) => ({ ...s, learnRank: [1, 5, 3, 2, 4][i], diffRank: [5, 1, 3, null, 2][i], newClass: 0 })), { settings: { numClasses: 1 } });
const f1 = app.form1Blocks(1)[2];
assert.deepStrictEqual(f1.rows[1].cells.map(c => c.text.replace(/\n/g, ' ')), ['번호', '이름', '성별', '총점 순위', '진급반', '특이사항 (비고)']);
assert.deepStrictEqual(f1.rows.slice(2).map(r => r.cells[3].text), [1, 4, 2, '', 3]); // 합산 100 · 0 · 50 · – · 25
// 서식2: 학부모연락처 칸 없이 이전학적(학년 · 반 · 번호) 다음이 비고(특이사항)
const f2 = app.form2Blocks(0)[2];
assert.deepStrictEqual(f2.rows[2].cells.map(c => c.text), ['학년', '반', '번호', '특이사항']);
assert(!JSON.stringify([f1, f2]).includes('생년월일') && !JSON.stringify(f2).includes('연락처'));
// 서식1 · 2 · 3의 표마다 줄의 칸 수(합친 칸 포함)가 열 수와 같다
load(app.makeSample().students, { settings: { numClasses: 4 } });
app.runPlace();
for (const t of [...app.form1Blocks(1), ...app.form2Blocks(0), ...app.form3Blocks()].filter(b => b.t === 'table')) {
  const taken = [];
  t.rows.forEach((r, ri) => {
    let col = 0;
    for (const c of r.cells) {
      while ((taken[ri] || [])[col]) col++;
      for (let y = 0; y < (c.rs || 1); y++) for (let x = 0; x < (c.cs || 1); x++) (taken[ri + y] = taken[ri + y] || [])[col + x] = true;
      col += c.cs || 1;
    }
    assert.strictEqual(taken[ri].filter(Boolean).length, t.cols.length, `${t.rows[0].cells[0].text} 표 ${ri + 1}째 줄`);
  });
}

// 8) 엑셀 올리기
(async () => {
  const file = (name, sheets) => {
    const wb = XLSX.utils.book_new();
    for (const [n, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
    return { name, arrayBuffer: async () => XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) };
  };
  const head = ['번호', '이름', '성별', '생년월일', '성적점수', '생활지도곤란도순위', '학부모연락처'];
  app.adoptState({ v: 3 });
  await app.importFiles([
    file('가.xlsx', [['Sheet1', [head, [1, '가짜가', '남', '2016.01.01', 90, 2, '010-1'], [2, '가짜하', '여', '', 95, 1, '010-2']]], ['작성 안내', [['칸', '필수'], ['이름', '○'], ['성별', '○']]]]),
    file('나.xlsx', [['Sheet1', [head, [1, '가짜나', '여', '', '상', 1, '']]]]),
    file('4-5 명단.xlsx', [['Sheet1', [head, [1, '가짜다', '남', '', '', '', '']]]]),
  ]);
  assert.deepStrictEqual(app.S.students.map(s => [s.name, s.oldClass, s.learnRank, s.diffRank]), [['가짜가', 1, 2, 2], ['가짜하', 1, 1, 1], ['가짜나', 2, null, 1], ['가짜다', 5, null, null]]);
  assert.strictEqual(asked.length, 2); // 반 칸이 없는 파일은 파일마다 따로 묻고, 안내 시트는 읽지 않는다
  assert(/숫자가 아닌 순위 1칸/.test(app.last) && /높은 점수부터 1위/.test(app.last));
  assert(!/2016|010-/.test(JSON.stringify([app.S, app.form1Blocks(1), app.form2Blocks(0)])));

  // 9) 배치한 뒤 순위를 채운 명단을 다시 올려도 배치·고정·관계가 남는다
  app.S.settings.numClasses = 4;
  app.runPlace();
  const [ga, ha] = app.S.students;
  ga.newClass = 3; ga.locked = true;
  app.S.relations.push({ id: 'r', a: ga.id, b: app.S.students[2].id, type: 'apart' });
  await app.importFiles([file('1반.xlsx', [['Sheet1', [['번호', '이름', '성별', '성적순위'], [1, '가짜가', '남', 1], [2, '새 학생', '여', 2]]]])]);
  const now = app.S.students.find(s => s.name === '가짜가');
  assert.deepStrictEqual([now.id, now.newClass, now.locked, now.learnRank], [ga.id, 3, true, 1]);
  assert.strictEqual(app.S.students.find(s => s.name === '새 학생').newClass, null);
  assert(!app.S.students.some(s => s.id === ha.id));
  assert.strictEqual(app.S.relations.length, 1);

  // 10) 기본 설정에서 고른 현재 반: 반이 안 적힌 명단은 묻지 않고 그 반으로, 적혀 있으면 적힌 대로. 두 번째 파일은 묻는다
  const plain = n => [['Sheet1', [['번호', '이름', '성별'], [1, n, '남']]]];
  const classes = () => app.S.students.map(s => s.name + s.oldClass).join();
  const fresh = () => { app.adoptState({ v: 3, settings: { curClass: 3 } }); asked.length = 0; };
  fresh();
  await app.importFiles([file('명단.xlsx', plain('가짜가'))]);
  assert.deepStrictEqual([classes(), asked.length], ['가짜가3', 0]);
  fresh();
  await app.importFiles([file('명단.xlsx', plain('가짜가')), file('명단2.xlsx', plain('가짜나'))]);
  assert.deepStrictEqual([classes(), asked.length], ['가짜가3,가짜나4', 1]);
  fresh();
  await app.importFiles([file('1반.xlsx', plain('가짜가'))]);
  assert.deepStrictEqual([classes(), asked.length], ['가짜가1', 0]);
  assert(/현재 반은 3반인데, 파일에 적힌 대로 1반/.test(app.last));

  // 11) 다른 반 선생님이 보낸 ‘반편성 결과 명단’: 같은 학생이 두 시트(진급반 기준 · 이전반 기준)에 있어도 한 번만,
  // 번호는 ‘이전번호’(진급반 번호가 아님), 진급반은 받은 그대로
  const sample = app.makeSample().students;
  app.adoptState({ v: 3, students: sample.filter(s => s.oldClass === 4), settings: { numClasses: 7 } });
  app.runPlace();
  const moved = app.S.students.find(s => s.memo === '2월 이사 예정'); // 전출예정이라 진급반 40번
  moved.newClass = (moved.snakeClass + 1) % 7; // 담임이 옮긴 학생
  const key = s => [s.oldNo, s.name, s.gender, s.newClass, s.learnRank, s.diffRank, s.tags.join('·'), s.memo].join('/');
  const want = app.S.students.map(key).sort();
  app.exportResult();
  const sent = { name: saved.name, arrayBuffer: () => saved.blob.arrayBuffer() };
  app.adoptState({ v: 3, students: sample.filter(s => s.oldClass === 1), settings: { numClasses: 4 } });
  await app.importFiles([sent]);
  const four = () => app.S.students.filter(s => s.oldClass === 4);
  assert.deepStrictEqual(four().map(key).sort(), want);
  assert.strictEqual(app.S.settings.numClasses, 7);
  assert(/25명은 한 번만/.test(app.last) && /진급반이 적힌 25명/.test(app.last) && /7개로 늘렸습니다/.test(app.last), app.last);
  // 예전 판에서 두 번씩 들어간 4반(진급반 번호 · 미배정)에 같은 파일을 다시 올리면 25명으로 돌아온다
  app.S.students.push(...four().map(s => ({ ...s, id: s.id + 'x', oldNo: 1, newClass: null, tags: [] })));
  await app.importFiles([sent]);
  assert.deepStrictEqual(four().map(key).sort(), want);
  // 다시 배치해도 받아온 반은 그대로이고 묻지 않는다. 내 반(1반) 학생이 둘레를 채운다
  confirmed.length = 0;
  app.runPlace();
  assert.deepStrictEqual([four().map(key).sort(), confirmed.length], [want, 0]);
  assert([() => true, s => s.gender === '남', s => s.gender === '여'].every(f => spread(countBy(7, f)) <= 1), `반별 인원 ${countBy(7, () => true)}`);
  // 받아온 4반은 담임이 한 명(전출예정)을 옮겨 진급반마다 고르지 않다. 그래도 반 인원(전출예정은 뺌)은 1명 차이 안이고, 1반 아이들은 2명 차이까지
  const stay = f => countBy(7, s => f(s) && !s.tags.includes('전출예정'));
  assert(spread(stay(() => true)) <= 1 && spread(countBy(7, s => s.oldClass === 1)) <= 2, `반 인원 ${stay(() => true)} · 1반 아이들 ${countBy(7, s => s.oldClass === 1)}`);
  // ‘옮긴 학생도 다시 배치’는 먼저 묻고, 받아온 반도 규칙대로 놓는다
  app.runPlace(true);
  assert(/받아온 학생 25명도 규칙대로/.test(confirmed[0]), confirmed[0]);
  assert(app.S.students.every(s => s.newClass === s.snakeClass));

  // 12) 순간 저장: 남기고, 앞의 상태로 돌아가고, 돌아가기 전 상태도 남아 다시 돌아올 수 있다.
  // 큰 작업 앞에서는 저절로 남기되 같은 상태는 또 남기지 않고, 저절로 남긴 것은 최근 10개만 둔다
  {
    const store = new Map();
    let limit = Infinity;
    const mem = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (String(v).length > limit) throw new Error('quota'); store.set(k, String(v)); }, removeItem: k => store.delete(k) };
    const said = [];
    const b = new Function('document', 'window', 'localStorage', 'XLSX', 'confirm', 'prompt', 'setTimeout', 'clearTimeout', body.replace('return { adoptState,', 'return { snapshot, snaps, loadSnap, adoptState,'))(
      any, win, mem, XLSX, m => { said.push(m); return true; }, (m, d) => d, () => 0, () => {});
    b.adoptState({ v: 3, students: b.makeSample().students, settings: { numClasses: 4 } });
    b.runPlace();
    assert.strictEqual(b.snaps().length, 0, '처음 배치하기 앞에는 남길 배치가 없다');
    assert(b.snapshot('1차 배치', false));
    const first = b.S.students.map(s => s.newClass);
    const s0 = b.S.students[0], to = (s0.newClass + 1) % 4;
    s0.newClass = to; // 교사가 옮김
    b.runPlace(true);
    assert.deepStrictEqual(b.snaps().map(x => [x.label, x.auto]), [['옮긴 학생도 다시 배치하기 전', true], ['1차 배치', false]]);
    assert.strictEqual(JSON.parse(b.snaps()[0].state).students[0].newClass, to);
    b.snapshot('또', true); b.snapshot('또', true);
    assert.strictEqual(b.snaps().filter(x => x.label === '또').length, 1, '같은 상태는 한 번만');

    s0.newClass = to; s0.learnRank = null; // 옮기고 순위도 지운 뒤 1차 배치로 돌아간다
    b.loadSnap(b.snaps().find(x => x.label === '1차 배치').id);
    assert(/1차 배치.*돌아갈까요/s.test(said.at(-1)), said.at(-1));
    assert.deepStrictEqual(b.S.students.map(s => s.newClass), first);
    assert.notStrictEqual(b.S.students[0].learnRank, null);
    assert.strictEqual(b.snaps()[0].label, '돌아가기 전 상태');
    b.loadSnap(b.snaps()[0].id); // 다시 돌아온다
    assert.deepStrictEqual([b.S.students[0].newClass, b.S.students[0].learnRank], [to, null]);

    for (let i = 0; i < 12; i++) { b.S.lastMsg = `바꿈 ${i}`; b.snapshot(`저절로 ${i}`, true); }
    assert.deepStrictEqual([b.snaps().filter(x => x.auto).length, b.snaps().filter(x => !x.auto).map(x => x.label)], [10, ['1차 배치']]);
    // 저장 공간이 모자라면 저절로 남긴 오래된 것부터 지우고, 직접 남긴 것은 지우지 않는다
    limit = JSON.stringify(b.snaps().slice(0, 4)).length;
    assert(b.snapshot('새로', false));
    const left = b.snaps();
    assert.deepStrictEqual([left.filter(x => !x.auto).map(x => x.label), left.filter(x => x.auto).length <= 3], [['새로', '1차 배치'], true]);
    assert.strictEqual(left[1].label, '저절로 11', '최근 것이 남는다');
  }
  // 13) 균형 맞추기: 같은 현재 반 · 같은 성별 학생끼리만 맞바꿔 반별 남녀 · 현재 반 · 특수 구성은 그대로,
  // 남녀별 성적 · 곤란도 평균 순위 차이는 BAL_GAP위 안. 고정한 학생은 그대로, 관계는 깨지지 않고, 다시 배치해도 남는다
  {
    const { students, twins } = app.makeSample();
    app.adoptState({ v: 3, students, settings: { numClasses: 4, placeBy: 'number' }, relations: [{ id: 'tw', a: twins[0], b: twins[1], type: 'apart' }] });
    app.runPlace();
    const pinned = app.S.students.find(s => s.oldClass === 2 && s.gender === '여');
    pinned.locked = true;
    const looks = () => JSON.stringify(app.S.students.map(s => s.newClass));
    const mix = () => JSON.stringify([0, 1, 2, 3].map(c => app.S.students.filter(s => s.newClass === c).map(s => `${s.oldClass}${s.gender}${s.tags.includes('특수학급') ? '특' : ''}`).sort()));
    const gaps = () => { const b = app.balanceSums(), g = a => Math.max(...a) - Math.min(...a); return b.ser.map(x => g(x.sum.map((v, c) => v / x.n[c]))).concat(b.tags.map(x => g(x.n))); };
    const was = { mix: mix(), gaps: gaps(), at: looks(), pin: pinned.newClass };
    assert(!app.isBalanced(app.balanceSums()), `번호순 예시 자료는 고르지 않다 ${was.gaps.map(v => v.toFixed(1))}`);
    app.runBalance();
    const moved = app.S.students.filter(s => s.newClass !== s.snakeClass);
    const n = +app.S.lastMsg.match(/학생 (\d+)쌍/)[1];
    console.log('균형 맞추기', `${n}쌍`, '차이', was.gaps.map(v => v.toFixed(1)).join(' '), '→', gaps().map(v => v.toFixed(1)).join(' '));
    assert.strictEqual(mix(), was.mix, '반별 남녀 · 현재 반 · 특수 구성은 그대로');
    assert(app.isBalanced(app.balanceSums()), app.S.lastMsg);
    assert(gaps().slice(0, 4).every(v => v <= app.BAL_GAP) && gaps().slice(4).every(v => v <= 1));
    assert.strictEqual(moved.length, 2 * n, '한 학생은 한 번만 맞바꾼다');
    assert(n > 0 && n <= 20, `${n}쌍`);
    assert.strictEqual(pinned.newClass, was.pin);
    assert.deepStrictEqual(app.warnings().filter(w => /조건|다른 반/.test(w.t)), []);
    const after = looks();
    app.runPlace();
    assert.strictEqual(looks(), after, '다시 배치해도 맞바꾼 반이 그대로');
    app.runBalance();
    assert(/이미 고르게/.test(app.last), app.last);
    app.undo(); app.undo(); // 다시 배치 · 균형 맞추기를 되돌린다
    assert.strictEqual(looks(), was.at);
  }
  // 14) 균형 맞추기 — 특수학생 둘이 한 반에 몰리면 하나를 보내고 그 반의 같은 성별 학생 둘을 데려온다(정원 그대로).
  // 생활지도 곤란 학생은 특수학생과 함께 세어 반마다 1명 차이 안. 다시 배치해도 그대로, 되돌리기로 돌아간다
  {
    const base = app.makeSample().students;
    const sped0 = base.find(s => s.tags.includes('특수학급'));
    let two = null;
    for (const cand of base.filter(s => s.gender === sped0.gender && s.oldClass !== sped0.oldClass && !s.tags.length)) {
      const st = app.makeSample().students;
      st.find(s => s.oldClass === cand.oldClass && s.oldNo === cand.oldNo).tags.push('특수학급');
      app.adoptState({ v: 3, students: st, settings: { numClasses: 4, placeBy: 'learn' } });
      app.runPlace();
      if (Math.max(...app.spedIn()) === 2) { two = cand.id; break; }
    }
    assert(two, '특수학생 둘이 한 반에 들어가는 예시를 찾지 못함');
    const seatKey = () => JSON.stringify([0, 1, 2, 3].map(c => ['남', '여'].map(g => app.seats(app.S.students.filter(s => s.newClass === c && s.gender === g)))));
    const k0 = seatKey(), at0 = JSON.stringify(app.S.students.map(s => s.newClass));
    const comb = () => app.balanceSums().tags[0].n;
    console.log('특수', app.spedIn().join(' '), '생활지도+특수', comb().join(' '));
    app.runBalance();
    console.log('  →', app.spedIn().join(' '), '/', comb().join(' '));
    assert(/특수학생이 한 반에 몰리지 않게/.test(app.S.lastMsg), app.S.lastMsg);
    assert.deepStrictEqual([Math.max(...app.spedIn()), seatKey()], [1, k0], '특수학생은 한 반에 하나, 정원은 그대로');
    assert(Math.max(...comb()) - Math.min(...comb()) <= 1, `생활지도 곤란 + 특수 ${comb()}`);
    assert(app.isBalanced(app.balanceSums()), app.S.lastMsg);
    const at1 = JSON.stringify(app.S.students.map(s => s.newClass));
    app.runPlace();
    assert.strictEqual(JSON.stringify(app.S.students.map(s => s.newClass)), at1, '다시 배치해도 그대로');
    app.undo(); app.undo();
    assert.strictEqual(JSON.stringify(app.S.students.map(s => s.newClass)), at0);
  }
  // 15) 합산 점수 비율(성적 : 생활지도곤란도)은 학년부장이 정한다. 예전 작업 파일은 기본 40 : 60, 0 ~ 100 밖은 끝으로
  {
    const st = make([[13, 12]]);
    st.forEach((s, i) => { s.learnRank = i + 1; s.diffRank = i + 1; }); // 1번: 성적 1위 · 곤란 1위(가장 어려움), 25번: 둘 다 25위
    app.adoptState({ v: 3, students: st });
    const [A, B] = ['1남1', '1여12'];
    assert.deepStrictEqual([app.S.settings.learnPct, app.pct()], [40, { learn: 40, diff: 60 }]);
    assert.deepStrictEqual([app.totals()[A], app.totals()[B], app.totalRanks()[B]], [40, 60, 1]);
    app.S.settings.learnPct = 70;
    assert.deepStrictEqual([app.totals()[A], app.totals()[B], app.totalRanks()[A]], [70, 30, 1], '성적 70 : 곤란도 30');
    app.adoptState({ v: 3, students: st, settings: { learnPct: 150 } });
    assert.deepStrictEqual(app.pct(), { learn: 100, diff: 0 });
    // 곤란도 0% 면 균형 맞추기는 곤란도 평균을 맞추지 않는다
    const { students } = app.makeSample();
    app.adoptState({ v: 3, students, settings: { numClasses: 4, learnPct: 100 } });
    app.runPlace();
    app.runBalance();
    const b = app.balanceSums(), gap = x => { const a = x.sum.map((v, c) => v / x.n[c]); return Math.max(...a) - Math.min(...a); };
    assert(b.ser.filter(x => x.k === 'learnRank').every(x => gap(x) <= app.BAL_GAP), '성적은 맞춘다');
    assert(app.isBalanced(b));
  }
  // 16) 비율이 0% 인 쪽 순위는 넣지 않아도 된다: 합산 점수 · 총점 순위 · 균형 맞추기 · ‘다 넣음’이 그대로 된다.
  // 성적순으로 배치했는데 성적이 없으면 확인할 점에 알린다
  {
    const { students } = app.makeSample();
    students.forEach(s => { s.learnRank = null; }); // 성적은 넣지 않음
    app.adoptState({ v: 3, students, settings: { numClasses: 4, learnPct: 0 } });
    const one = app.S.students.filter(s => s.oldClass === 1), n = one.length, top = one.find(s => s.diffRank === n);
    assert(one.every(s => app.totals()[s.id] != null), '곤란도만으로 합산 점수');
    assert.deepStrictEqual([app.totals()[top.id], app.totalRanks()[top.id]], [100, 1], '지도가 가장 쉬운 학생이 100점 · 총점 1위');
    app.runPlace();
    assert.deepStrictEqual(app.warnings().filter(w => /성적순/.test(w.t)), [], '번호순이면 알리지 않음');
    app.runBalance();
    assert(/학생 \d+쌍/.test(app.S.lastMsg) && !/성적\(/.test(app.S.lastMsg), app.S.lastMsg);
    assert(app.isBalanced(app.balanceSums()));
    app.S.settings.placeBy = 'learn';
    app.runPlace(true);
    assert(app.warnings().some(w => /성적순.*성적 순위가 없는 학생이 100명.*번호순/.test(w.t)), JSON.stringify(app.warnings()));
    app.S.settings.learnPct = 40;
    assert(app.S.students.every(s => app.totals()[s.id] == null), '40 : 60 이면 성적도 있어야 한다');
  }
  // 17) 명단 양식 · 학급 자료: 특이사항은 칸마다 ○(고르기 목록), 올리면 그대로 체크된다
  {
    const JSZip = require('../src/lib/jszip.min.js');
    await app.downloadTemplate();
    assert.strictEqual(saved.name, '반편성 명단 양식.xlsx');
    const tpl = XLSX.read(await saved.blob.arrayBuffer(), { type: 'array' });
    const head = XLSX.utils.sheet_to_json(tpl.Sheets[tpl.SheetNames[0]], { header: 1 })[0];
    assert.deepStrictEqual(head.slice(6, 12), ['생활지도 곤란', '학습부진', '특수학급', '쌍둥이', '다문화', '전출예정']);
    const zip = await JSZip.loadAsync(await saved.blob.arrayBuffer());
    const sheet = await zip.file('xl/worksheets/sheet1.xml').async('string');
    assert(/<dataValidation [^>]*sqref="G2:G301 H2:H301 I2:I301 J2:J301 K2:K301 L2:L301"><formula1>"○"<\/formula1>/.test(sheet), '특이사항 ○ 고르기 목록');
    assert(/sqref="D2:D301"><formula1>"남,여"/.test(sheet) && /state="frozen"/.test(sheet) && /<c r="G1" s="\d+"/.test(sheet), '성별 목록 · 제목 고정 · 꾸밈');
    assert(/<\/sheetData><dataValidations count="2">/.test(sheet), '자리(엑셀이 여는 차례)');

    // 학급 자료 내보내기 → 다시 올리면 특이사항 · 국적 · 메모가 그대로
    const sample = app.makeSample().students;
    app.adoptState({ v: 3, students: sample.filter(s => s.oldClass === 2), settings: { numClasses: 4 } });
    const key = s => [s.oldNo, s.name, s.gender, s.learnRank, s.diffRank, s.tags.join('·'), s.nation, s.memo].join('/');
    Object.assign(app.S.students[0], { tags: ['학습부진', '쌍둥이', '다문화'], nation: '베트남', memo: '수줍음, 조용함' }); // 여러 개 · 국적 · 쉼표 메모
    const want = app.S.students.map(key).sort();
    await app.exportClass(2);
    const out = XLSX.read(await saved.blob.arrayBuffer(), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(out.Sheets['2반'], { header: 1 });
    assert(rows.slice(1).some(r => r.slice(6, 12).filter(v => v === '○').length > 1), '○ 로 적힘');
    const back = { name: saved.name, arrayBuffer: () => saved.blob.arrayBuffer() };
    app.adoptState({ v: 3, settings: { numClasses: 4 } });
    await app.importFiles([back]);
    assert.deepStrictEqual(app.S.students.map(key).sort(), want);

    // 선생님이 손으로 채운 칸: ○ · o · V · 엑셀 확인란(TRUE) · 1 은 해당, X · 아니오 · FALSE · 0 · 빈칸은 아님,
    // 다문화 칸의 국적, 예전 ‘특이사항’ 글 칸과 함께
    const hand = [['반', '번호', '이름', '성별', '생활지도 곤란', '학습부진', '특수학급', '쌍둥이', '다문화', '전출예정', '특이사항', '메모(특이사항 내용)'],
      [3, 1, '가짜가', '남', '○', 'o', '', 'X', '', '', '', ''],
      [3, 2, '가짜나', '여', 'V', true, false, 0, '베트남', '아니오', '', '조용함'],
      [3, 3, '가짜다', '남', '', '', 1, '', '○', '', '쌍둥이, 수줍음', ''],
      [3, 4, '가짜라', '여', '', '', '', '', '', '', '', '']];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hand), '3반');
    app.adoptState({ v: 3, settings: { numClasses: 4 } });
    await app.importFiles([{ name: '3반.xlsx', arrayBuffer: async () => XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) }]);
    assert.deepStrictEqual(app.S.students.map(s => [s.name, s.tags.join('·'), s.nation, s.memo]), [
      ['가짜가', '생활지도·학습부진', '', ''],
      ['가짜나', '생활지도·학습부진·다문화', '베트남', '조용함'],
      ['가짜다', '특수학급·쌍둥이·다문화', '', '수줍음'],
      ['가짜라', '', '', ''],
    ]);
    console.log('특이사항 ○ 칸 읽기 · 양식 꾸미기 확인');
  }
  // 18) 전출예정 학생은 반 인원(정원)에서 뺀다: 남는 학생으로 반 인원 · 남녀가 고르고, 전출예정 학생도 반마다 고르게 나뉘며,
  // 다시 배치해도 그대로. 교사가 전출예정 학생을 옮겨도 다른 학생을 맞바꾸지 않는다. 서식2 · 서식3 · 확인할 점도 빼고 센다
  {
    const out = ['1남1', '1남2', '2여3', '3남5', '3여1', '5남7', '6여2', '6여3', '7남13'];
    const st = make(Array(7).fill([13, 12]));
    st.forEach(s => { s.tags = out.includes(s.id) ? ['전출예정'] : []; });
    load(st, { settings: { numClasses: 7 } });
    app.runPlace();
    const gone = s => s.tags.includes('전출예정'), stay = f => countBy(7, s => !gone(s) && f(s));
    assert([() => true, s => s.gender === '남', s => s.gender === '여'].every(f => spread(stay(f)) <= 1), `남는 학생 ${stay(() => true)}`);
    assert(spread(countBy(7, gone)) <= 1, `전출예정 ${countBy(7, gone)}`);
    assert(app.S.students.every(s => s.newClass === s.snakeClass) && /전출예정 학생 9명은 곧 떠나므로/.test(app.S.lastMsg), app.S.lastMsg);
    const before = app.S.students.map(s => s.newClass);
    app.runPlace();
    assert.deepStrictEqual(app.S.students.map(s => s.newClass), before);
    const lv = app.S.students.find(s => s.id === '3남5');
    lv.newClass = (lv.newClass + 1) % 7;
    const want = app.S.students.map(s => s.newClass);
    app.runPlace();
    assert.deepStrictEqual(app.S.students.map(s => s.newClass), want, '전출예정 학생만 옮겨지고 맞바꾼 학생이 없다');
    const head = app.form2Blocks(lv.newClass)[2].rows[0].cells[1].text, ro = app.newRoster(lv.newClass);
    assert(head.includes(`계:${ro.filter(r => !gone(r.s)).length}명`) && new RegExp(`전출예정 ${ro.filter(r => gone(r.s)).length}명`).test(head), head);
    const f3 = app.form3Blocks();
    assert.strictEqual(f3.find(b => b.t === 'table' && b.rows[0].cells[1] && /학년도/.test(b.rows[0].cells[1].text)).rows[3].cells.slice(-1)[0].text, 175 - 9);
    assert(f3.some(b => b.t === 'p' && /전출예정 학생 9명은 인원/.test(b.text)));
    assert(!app.warnings().some(w => /반별 인원 차이|학생 수가 반마다/.test(w.t)), JSON.stringify(app.warnings()));
    console.log('전출예정 9명: 남는 학생', stay(() => true).join(' '), '· 전출예정', countBy(7, gone).join(' '));
  }

  // 19) 쌍둥이: 메모 · 같은 성으로 짝을 찾고, 다른 반 / 같은 반을 누르면 관계가 정해지며 지금 배치도 맞춘다(정원 그대로).
  // 배치하기도 관계를 지키고(규칙 자리로 쳐서 다시 배치해도 같음), 짝을 고른 학생에는 쌍둥이 표시가 붙는다
  {
    const { students, twins } = app.makeSample();
    app.adoptState({ v: 3, students, settings: { numClasses: 4 } });
    let tp = app.twinGroups();
    assert.deepStrictEqual([tp.groups.length, tp.alone.length, tp.groups[0].type, tp.groups[0].ms.length], [1, 0, '', 2]);
    app.runPlace();
    const [a, b] = twins.map(id => app.S.students.find(s => s.id === id));
    const seatMap = () => JSON.stringify([0, 1, 2, 3].map(c => ['남', '여'].map(g => app.seats(app.S.students.filter(s => s.newClass === c && s.gender === g)))));
    const seats0 = seatMap();
    for (const type of ['together', 'apart', 'together']) {
      app.setTwin([a.id, b.id], type);
      assert.strictEqual(a.newClass === b.newClass, type === 'together', `${type}: ${app.S.lastMsg}`);
      assert.strictEqual(seatMap(), seats0, '반 · 남녀 정원 그대로');
    }
    assert.deepStrictEqual(app.S.relations.map(r => r.type), ['together']);
    app.runPlace(true); // 옮긴 학생도 규칙대로: 관계는 배치가 지킨다
    assert(a.newClass === b.newClass && app.S.students.every(s => s.newClass === s.snakeClass), app.S.lastMsg);
    const placed = app.S.students.map(s => s.newClass);
    app.runPlace();
    assert.deepStrictEqual(app.S.students.map(s => s.newClass), placed);
    app.setTwin([a.id, b.id], '');
    assert.deepStrictEqual([app.S.relations.length, app.twinGroups().groups.length], [0, 1]);
    // 짝을 못 찾은 쌍둥이: 짝을 고르면 짝에도 쌍둥이 표시가 붙고 한 쌍이 된다
    const c = app.S.students.find(s => s.oldClass === 3 && !s.name.startsWith(a.name[0]));
    const d = app.S.students.find(s => s.oldClass === 4 && s.gender !== c.gender && !s.name.startsWith(a.name[0]) && !s.name.startsWith(c.name[0]));
    c.tags.push('쌍둥이');
    tp = app.twinGroups();
    assert.deepStrictEqual([tp.groups.length, tp.alone.map(s => s.name)], [1, [c.name]]);
    app.setTwin([c.id, d.id], 'apart');
    tp = app.twinGroups();
    assert(d.tags.includes('쌍둥이') && tp.groups.length === 2 && !tp.alone.length && c.newClass !== d.newClass);
    console.log('쌍둥이 짝 · 다른 반 / 같은 반 확인');
  }

  // 20) 세쌍둥이: 성이 같은 쌍둥이 표시 학생 셋은 한 묶음. ‘모두 다른 반’을 누르면 세 학생 사이 관계가 다 정해지고(셋째도 짝 없음으로
  // 남지 않음) 세 반으로 나뉜다(정원 그대로). 일부만 정하면 ‘some’으로 알려 주고, 다시 배치해도 그대로
  {
    const st = make(Array(7).fill([12, 12])).map(s => ({ ...s, learnRank: s.oldNo, diffRank: 25 - s.oldNo, tags: [] }));
    const tri = ['1남3', '1여2', '5남5']; // 1반의 둘은 규칙대로면 가반 · 나반이 아니라 같은 반이 될 수도 있게 섞음
    tri.forEach((id, i) => Object.assign(st.find(s => s.id === id), { name: `${'김'}${['하나', '두리', '세찌'][i]}`, tags: ['쌍둥이'], memo: '세쌍둥이' }));
    Object.assign(st.find(s => s.id === '2여7'), { name: '박쌍둥', tags: ['쌍둥이'] }); // 짝이 이 학년에 없는 쌍둥이
    load(st, { settings: { numClasses: 7 } });
    let tg = app.twinGroups();
    assert.deepStrictEqual([tg.groups.map(g => g.ms.map(s => s.id)), tg.alone.map(s => s.name)], [[['1남3', '1여2', '5남5']], ['박쌍둥']]);
    app.runPlace();
    const get = id => app.S.students.find(s => s.id === id);
    const seatMap = () => JSON.stringify([0, 1, 2, 3, 4, 5, 6].map(c => ['남', '여'].map(g => app.seats(app.S.students.filter(s => s.newClass === c && s.gender === g)))));
    const seats0 = seatMap();
    // 둘째 · 셋째만 먼저 정하면 일부만 정함
    app.setTwin(['1여2', '5남5'], 'apart');
    assert.strictEqual(app.twinGroups().groups[0].type, 'some');
    assert(app.warnings().some(w => /쌍둥이 학생 김하나, 김두리, 김세찌/.test(w.t)), JSON.stringify(app.warnings()));
    for (const type of ['together', 'apart']) {
      app.setTwin(tri, type);
      tg = app.twinGroups();
      const at3 = tri.map(id => get(id).newClass);
      assert.strictEqual(new Set(at3).size, type === 'apart' ? 3 : 1, `${type}: ${app.S.lastMsg}`);
      assert.deepStrictEqual([tg.groups[0].type, tg.groups[0].rels.length, app.S.relations.length], [type, 3, 3]);
      assert.strictEqual(seatMap(), seats0, '반 · 남녀 정원 그대로');
      assert(/모두/.test(app.S.lastMsg), app.S.lastMsg);
    }
    assert(!app.warnings().some(w => /김하나|조건/.test(w.t)), JSON.stringify(app.warnings()));
    app.runPlace(true); // 옮긴 학생도 규칙대로: 세 관계는 배치가 지킨다
    assert.strictEqual(new Set(tri.map(id => get(id).newClass)).size, 3, app.S.lastMsg);
    const placed = app.S.students.map(s => s.newClass).join();
    app.runPlace();
    assert.strictEqual(app.S.students.map(s => s.newClass).join(), placed, '다시 눌러도 같다');
    // 메모에 ‘세쌍둥이’가 없고 예전처럼 둘만 짝을 정해 두었으면 셋째는 짝을 못 찾은 학생. 셋째에게 짝을 고르면(화면은 그 짝의 묶음 모두를 넘김)
    // 세 학생이 한 묶음이 된다
    for (const id of tri) get(id).memo = '';
    app.S.relations = [];
    app.setTwin(['1여2', '5남5'], 'apart');
    tg = app.twinGroups();
    assert.deepStrictEqual([tg.groups.map(g => g.ms.length), tg.alone.map(s => s.name)], [[2], ['김하나', '박쌍둥']]);
    app.setTwin(['1남3', ...tg.groups[0].ms.map(s => s.id)], 'apart');
    tg = app.twinGroups();
    assert.deepStrictEqual([tg.groups.map(g => [g.ms.length, g.type]), tg.alone.map(s => s.name)], [[[3, 'apart']], ['박쌍둥']]);
    console.log('세쌍둥이', tri.map(id => app.className(get(id).newClass)).join(' · '));
  }

  // 20-2) 특수학급 + 전출예정인 학생은 0명(곧 떠남): 균형 맞추기에서 특수학생으로 치지 않고, 확인할 점에서 알려 준다.
  // 전출예정을 끄고 다시 배치 → 균형 맞추기 하면 특수학생으로 세어 그 반은 생활지도 곤란 학생을 덜 받는다(생활지도 + 특수 차이 1 안)
  {
    const st = make(Array(7).fill([12, 12])).map(s => ({ ...s, learnRank: s.oldNo, diffRank: ((s.oldNo * 7) % 24) + 1, tags: [] }));
    const tag = (id, ...t) => st.find(s => s.id === id).tags.push(...t);
    tag('1남4', '특수학급'); tag('4남9', '특수학급', '전출예정');
    for (let c = 1; c <= 7; c++) { tag(`${c}남2`, '생활지도'); tag(`${c}여5`, '생활지도'); if (c !== 4) tag(`${c}여11`, '전출예정'); }
    load(st, { settings: { numClasses: 7 } });
    app.runPlace(); app.runBalance();
    const comb = () => [0, 1, 2, 3, 4, 5, 6].map(c => app.S.students.filter(s => s.newClass === c && !s.tags.includes('전출예정')).reduce((v, s) => v + s.tags.includes('생활지도') + s.tags.includes('특수학급'), 0));
    assert(spread(comb()) <= 1, `생활지도 + 특수 ${comb()}`);
    assert(app.warnings().some(w => /가짜4남9\(4반 9번 → .반\): 특수학급과 전출예정이 함께/.test(w.t)), JSON.stringify(app.warnings()));
    const before = comb().join(' ');
    const sp = app.S.students.find(s => s.id === '4남9');
    sp.tags = ['특수학급'];
    app.runPlace(); app.runBalance();
    assert(spread(comb()) <= 1, `전출예정을 끈 뒤 생활지도 + 특수 ${comb()}`);
    assert(!app.warnings().some(w => /특수학급과 전출예정/.test(w.t)));
    console.log('특수 + 전출예정은 특수로 치지 않음', before, '→ 전출예정 끄면', comb().join(' '));
  }

  // 21) 정원이 고르게 나뉘지 않으면(22 · 23) 특수학생이 있는 반은 적은 쪽이 되지 않는다. 적은 쪽이면 특수학생 반의 실제 학생이 2명 적다
  // (정원 22 = 실제 21명 + 1, 다른 반 23명). 7개 반 · 전출예정이 반마다 하나여도, 다시 눌러도 같다
  {
    const N = 7, cls = [...Array(N).keys()];
    for (let t = 0; t < 150; t++) {
      const st = [];
      for (let c = 1; c <= N; c++) {
        const size = 22 + rnd(5), b = Math.round(size / 2) + rnd(3) - 1;
        for (let i = 0; i < size; i++) st.push({ id: `${c}-${i}`, oldClass: c, oldNo: i + 1, name: `가짜${c}-${i}`, gender: i < b ? '남' : '여', learnRank: i + 1, diffRank: size - i, tags: [] });
      }
      const free = f => st.filter(s => !s.tags.length && f(s));
      for (let k = 1 + rnd(2); k > 0; k--) { const l = free(() => true); l[rnd(l.length)].tags.push('특수학급'); }
      for (let c = 1; c <= N; c++) { const l = free(s => s.oldClass === c); l[rnd(l.length)].tags.push('전출예정'); }
      load(st, { settings: { numClasses: N } });
      app.runPlace();
      const inC = c => app.S.students.filter(s => s.newClass === c);
      const seat = cls.map(c => app.seats(inC(c))), hi = Math.max(...seat), sped = c => inC(c).some(s => s.tags.includes('특수학급') && !s.tags.includes('전출예정'));
      const msg = `정원 ${seat.join(' ')} · 특수반 ${cls.filter(sped).map(app.className).join('')}`;
      assert(spread(seat) <= 1, msg);
      assert(!(cls.some(c => sped(c) && seat[c] < hi) && cls.some(c => !sped(c) && seat[c] === hi)), msg);
      assert(!app.warnings().some(w => /정원 적은 반/.test(w.t)), msg);
      const once = app.S.students.map(s => s.newClass).join();
      app.runPlace();
      assert.strictEqual(app.S.students.map(s => s.newClass).join(), once, '다시 눌러도 같다');
    }
    // 직접 옮겨 특수학생 반이 적은 쪽이 되면 ‘확인할 점’에 알려 준다
    load(make([[3, 3], [3, 3], [3, 3]]).map(s => ({ ...s, tags: s.id === '1남1' ? ['특수학급'] : [] })), { settings: { numClasses: 3 } }); // 정원 19 = 7 · 6 · 6
    app.runPlace();
    const seat3 = () => [0, 1, 2].map(c => app.seats(app.S.students.filter(s => s.newClass === c)));
    const spedAt = app.S.students.find(s => s.id === '1남1').newClass;
    assert.strictEqual(seat3()[spedAt], Math.max(...seat3()), `정원 ${seat3()}`);
    const mover = app.S.students.find(s => s.newClass === spedAt && s.id !== '1남1');
    const to = [0, 1, 2].find(c => c !== spedAt && seat3()[c] < Math.max(...seat3()));
    mover.newClass = to;
    assert(app.warnings().some(w => /정원 적은 반이 되어/.test(w.t)), `${seat3()} ${JSON.stringify(app.warnings())}`);
    console.log('특수학생 반은 정원 적은 쪽이 되지 않음 · 직접 옮기면 알림');
  }
  console.log('모두 통과');
})().catch(e => { console.error(e); process.exit(1); });
