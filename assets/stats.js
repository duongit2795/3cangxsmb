// Các hàm thống kê thuần, không phụ thuộc giao diện.
export const PRIZES = [
  ['ĐB', 1], ['G1', 1], ['G2', 2], ['G3', 6], ['G4', 4], ['G5', 6], ['G6', 3], ['G7', 4],
];

export const MODES = {
  '3cang': { label: '3 càng', digits: 3, desc: '3 số cuối giải đặc biệt', pick: n => [n[0].slice(-3)] },
  de: { label: '2 số cuối ĐB', digits: 2, desc: '2 số cuối giải đặc biệt', pick: n => [n[0].slice(-2)] },
  loto: { label: 'Lô tô', digits: 2, desc: '2 số cuối của cả 27 giải', pick: n => n.map(x => x.slice(-2)) },
};

export const parse = raw => raw.draws.map(([date, s]) => ({ date, nums: s.split(' ') }));

/**
 * draws: mới nhất trước. count tính trong `range` kỳ gần nhất;
 * gap/maxGap/last tính trên toàn bộ lịch sử.
 * gap = số kỳ đã qua kể từ lần ra gần nhất (0 = vừa ra kỳ mới nhất).
 * last = null: chưa ra trong dữ liệu đang có, gap khi đó là mức tối thiểu.
 */
export function analyse(draws, mode, range) {
  const { digits, pick } = MODES[mode];
  const stats = Array.from({ length: 10 ** digits }, (_, i) => ({
    num: String(i).padStart(digits, '0'), count: 0, gap: draws.length, maxGap: 0, last: null, prev: -1,
  }));
  draws.forEach((d, i) => {
    for (const n of pick(d.nums)) {
      const s = stats[+n];
      if (i < range) s.count++;
      if (s.last === null) { s.last = d.date; s.gap = i; }
      if (i !== s.prev) s.maxGap = Math.max(s.maxGap, i - s.prev - 1);
      s.prev = i;
    }
  });
  for (const s of stats) { s.maxGap = Math.max(s.maxGap, draws.length - s.prev - 1); delete s.prev; }
  return stats;
}

/** Đếm từng chữ số 0-9 theo vị trí, trong `range` kỳ gần nhất. */
export function digitCounts(draws, mode, range) {
  const { digits, pick } = MODES[mode];
  const out = Array.from({ length: digits }, () => Array(10).fill(0));
  for (const d of draws.slice(0, range)) for (const n of pick(d.nums)) for (let p = 0; p < digits; p++) out[p][n[p]]++;
  return out;
}

export const fmtDate = iso => iso.split('-').reverse().join('/');

/** Mọi bộ 3 số ghép từ các chữ số cho trước. repeat: một chữ số được dùng nhiều lần (VD: 011). */
export function combos(digits, repeat) {
  const out = [];
  for (const a of digits) for (const b of digits) for (const c of digits) {
    if (repeat || (a !== b && b !== c && a !== c)) out.push(a + b + c);
  }
  return out;
}

/**
 * Lấy các chữ số trong giải 7 của mỗi kỳ, so với 3 càng giải đặc biệt của kỳ kế tiếp.
 * Mới nhất trước. Dòng đầu có next = null vì chưa có kỳ kế tiếp.
 */
export function fromG7(draws, repeat) {
  return draws.map((d, i) => {
    const g7 = d.nums.slice(-4);
    const digits = [...new Set(g7.join(''))].sort();
    const n = digits.length;
    const next = draws[i - 1] ?? null;
    const target = next && next.nums[0].slice(-3);
    const hit = !!next && [...target].every(c => digits.includes(c)) && (repeat || new Set(target).size === 3);
    return { date: d.date, g7, digits, size: repeat ? n ** 3 : n * (n - 1) * (n - 2), next, target, hit };
  });
}

/** 107 vị trí chữ số trong bảng kết quả: number = thứ tự trong 27 số, digit = thứ tự chữ số trong số đó. */
export const POSITIONS = (() => {
  const lengths = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2];
  const names = PRIZES.flatMap(([name, count]) => Array.from({ length: count }, (_, i) => (count > 1 ? `${name}.${i + 1}` : name)));
  return lengths.flatMap((len, number) => Array.from({ length: len }, (_, digit) => ({ name: names[number], number, digit })));
})();
export const MAX_RUN = 10;

/** Các số lô `size` chữ số của một kỳ. Giải không đủ chữ số thì không tính. */
export const loTails = (draw, size) => draw.nums.filter(x => x.length >= size).map(x => x.slice(-size));
export const sortDigits = s => [...s].sort().join('');

function permutations(s) {
  if (s.length < 2) return [s];
  return [...s].flatMap((c, i) => permutations(s.slice(0, i) + s.slice(i + 1)).map(rest => c + rest));
}

/**
 * Gọi hit(id) cho mỗi cầu `size` số ghép từ kỳ `from` mà ra ở kỳ `to`. id là các vị trí viết theo cơ số 107.
 * Lô 4 số có 124 triệu cầu, nên không duyệt hết: với từng số vừa ra, chỉ tìm các vị trí mang chữ số của nó.
 */
function eachHit(from, to, size, any, hit) {
  const n = POSITIONS.length, at = Array(size);
  const where = Array.from({ length: 10 }, () => []);
  [...from.nums.join('')].forEach((c, p) => where[c].push(p));
  const walk = (target, depth, base) => {
    const list = where[target[depth]];
    for (let j = 0; j < list.length; j++) {
      const p = list[j];
      if (any) { if (depth && p <= at[depth - 1]) continue; }
      else {
        let used = false;
        for (let k = 0; k < depth; k++) if (at[k] === p) used = true;
        if (used) continue;
      }
      if (depth < size - 1) { at[depth] = p; walk(target, depth + 1, base * n + p); } else hit(base * n + p);
    }
  };
  const tails = loTails(to, size);
  for (const t of new Set(any ? tails.flatMap(permutations) : tails)) walk([...t].map(Number), 0, 0);
}

/** Tổng số cầu `size` số. */
function bridgeCount(size, any) {
  let count = 1;
  for (let i = 0; i < size; i++) count = (count * (POSITIONS.length - i)) / (any ? i + 1 : 1);
  return count;
}

function placesOf(id, size) {
  const places = [];
  for (let i = 0, rest = id; i < size; i++, rest = Math.floor(rest / POSITIONS.length)) places.unshift(rest % POSITIONS.length);
  return places;
}
const numberAt = (draw, places) => places.map(p => draw.nums[POSITIONS[p].number][POSITIONS[p].digit]).join('');

/**
 * Cầu lô: ghép chữ số ở `size` vị trí khác nhau của một kỳ thành một số, "ra" nếu số đó có trong lô kỳ kế tiếp.
 * any: tính cả các cách đảo chữ số (12 và 21), khi đó thứ tự vị trí không quan trọng.
 * Trả về cầu đang chạy (từ 2 kỳ trở lên), và bảng kiểm chứng trong `range` kỳ gần nhất:
 * byRun[k] = các lượt cầu đã chạy đúng k kỳ (nhóm cuối gồm từ MAX_RUN trở lên), kỳ kế tiếp ra bao nhiêu lần.
 *
 * Bảng bit nhớ cầu nào trúng kỳ trước; độ dài chỉ lưu cho số ít cầu đã chạy từ 2 kỳ.
 */
export function bridges(draws, size, any, range) {
  const count = bridgeCount(size, any);
  const total = Array(MAX_RUN + 1).fill(0), hits = Array(MAX_RUN + 1).fill(0);
  const wasHit = new Uint8Array(Math.ceil(POSITIONS.length ** size / 8));
  let previous = [], current = [];
  let runs = new Map(), nextRuns = new Map(); // cầu đã chạy từ 2 kỳ => độ dài
  let alive = Array(MAX_RUN + 1).fill(0), next; // số cầu đang chạy, theo độ dài
  let counted;
  const hit = id => {
    current.push(id);
    let before = 0;
    if (wasHit[id >> 3] & (1 << (id & 7))) {
      before = runs.get(id) ?? 1;
      nextRuns.set(id, before + 1);
    }
    if (counted) hits[Math.min(before, MAX_RUN)]++;
    next[Math.min(before + 1, MAX_RUN)]++;
  };

  // Tính lùi thêm vài kỳ để chuỗi ở đầu khoảng được tính đủ; cầu càng nhiều số thì càng hiếm khi chạy dài.
  const start = Math.min(draws.length - 1, range + (size === 4 ? 15 : 60));
  for (let i = start - 1; i >= 0; i--) {
    counted = i < range;
    if (counted) {
      total[0] += count;
      for (let k = 1; k <= MAX_RUN; k++) { total[k] += alive[k]; total[0] -= alive[k]; }
    }
    next = Array(MAX_RUN + 1).fill(0);
    eachHit(draws[i + 1], draws[i], size, any, hit);
    for (const id of previous) wasHit[id >> 3] = 0;
    for (const id of current) wasHit[id >> 3] |= 1 << (id & 7);
    [previous, current] = [current, previous];
    current.length = 0;
    [runs, nextRuns] = [nextRuns, runs];
    nextRuns.clear();
    alive = next;
  }

  const running = [...runs].map(([id, run]) => {
    const at = placesOf(id, size), number = numberAt(draws[0], at);
    return { at, run, number: any ? sortDigits(number) : number };
  }).sort((x, y) => y.run - x.run || x.number - y.number);
  return { running, byRun: total.map((t, k) => ({ total: t, hits: hits[k] })) };
}

/** Lịch sử một cầu cụ thể, mới nhất trước. times = null: chờ kỳ tới. */
export function bridgeHistory(draws, at, any, count) {
  return draws.slice(0, count + 1).map((d, i) => {
    const number = numberAt(d, at);
    const times = i ? loTails(draws[i - 1], at.length).filter(t => (any ? sortDigits(t) === sortDigits(number) : t === number)).length : null;
    return { date: d.date, number, times };
  });
}

/**
 * Chọn các cầu ra nhiều nhất trong `train` kỳ cũ rồi kiểm tra chúng ở `test` kỳ gần nhất, là dữ liệu chưa dùng để chọn.
 * Chỉ dùng cho cầu 2 và 3 số.
 */
export function rankBridges(draws, size, any, train, test, top) {
  const score = new Uint16Array(POSITIONS.length ** size);
  let all = 0;
  for (let i = test; i < test + train; i++) eachHit(draws[i + 1], draws[i], size, any, id => { score[id]++; all++; });
  let floor = Math.max(...Array.from({ length: Math.ceil(score.length / 50000) }, (_, k) => Math.max(...score.subarray(k * 50000, (k + 1) * 50000))));
  let best = [];
  for (; floor > 0 && best.length < top; floor--) for (let id = 0; id < score.length && best.length < top; id++) if (score[id] === floor) best.push(id);
  const tested = new Map(best.map(id => [id, 0]));
  let allTest = 0;
  for (let i = 0; i < test; i++) eachHit(draws[i + 1], draws[i], size, any, id => {
    allTest++;
    if (tested.has(id)) tested.set(id, tested.get(id) + 1);
  });
  const count = bridgeCount(size, any);
  return {
    best: best.map(id => {
      const at = placesOf(id, size);
      return { at, next: numberAt(draws[0], at), trainHits: score[id], testHits: tested.get(id) };
    }),
    trainAverage: all / count / train, testAverage: allTest / count / test,
  };
}

/** Xác suất lý thuyết trong một kỳ (27 giải, mỗi giải có 2 số cuối ngẫu nhiên từ 00 đến 99). */
export const LO_ONE = 1 - 0.99 ** 27;
export const LO_ANY2 = 1 - 0.98 ** 27; // ít nhất một trong hai số
export const LO_BOTH = 2 * LO_ONE - LO_ANY2; // cả hai số cùng ra

/** Mỗi kỳ, từng số trong `nums` ra mấy lần. Mới nhất trước. */
export const loTimes = (draws, nums) => draws.map(d => {
  const tails = d.nums.map(x => x.slice(-2));
  return nums.map(n => tails.filter(t => t === n).length);
});

/**
 * Trên toàn bộ dữ liệu và cả 100 số: khi một số đang vắng `gap` kỳ thì kỳ kế tiếp ra bao nhiêu lần.
 * gap = 0: đúng các số vừa ra; gap > 0: các số đã vắng từ `gap` kỳ trở lên.
 */
export function afterGap(draws, gap) {
  const away = Array(100).fill(null); // null: chưa ra lần nào nên chưa biết vắng bao lâu
  let total = 0, hits = 0;
  for (let i = draws.length - 1; i >= 0; i--) {
    const seen = new Set(draws[i].nums.map(x => +x.slice(-2)));
    for (let n = 0; n < 100; n++) {
      const hit = seen.has(n), g = away[n];
      if (g !== null && (gap === 0 ? g === 0 : g >= gap)) { total++; if (hit) hits++; }
      if (hit) away[n] = 0; else if (g !== null) away[n]++;
    }
  }
  return { total, hits };
}
