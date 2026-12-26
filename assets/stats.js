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

/**
 * Cầu lô: ghép chữ số ở vị trí a và b của một kỳ thành số 2 chữ số, "ra" nếu số đó có trong lô tô kỳ kế tiếp.
 * both: tính cả số lộn (12 và 21).
 * Trả về cầu đang chạy, và bảng kiểm chứng trong `range` kỳ gần nhất:
 * byRun[k] = các lượt cầu đã chạy đúng k kỳ (nhóm cuối gồm từ MAX_RUN trở lên), kỳ kế tiếp ra bao nhiêu lần.
 */
export function bridges(draws, both, range) {
  const n = POSITIONS.length;
  const run = new Uint16Array(n * n);
  const total = new Float64Array(MAX_RUN + 1), hits = new Float64Array(MAX_RUN + 1);
  const digitsOf = d => Uint8Array.from(d.nums.join(''));
  const start = Math.min(draws.length - 1, range + 60); // thêm 60 kỳ để chuỗi đầu khoảng được tính đủ
  let digits = digitsOf(draws[start]);
  for (let i = start - 1; i >= 0; i--) {
    const seen = new Uint8Array(100);
    for (const x of draws[i].nums) {
      const two = x.slice(-2);
      seen[+two] = 1;
      if (both) seen[+(two[1] + two[0])] = 1;
    }
    for (let a = 0; a < n; a++) for (let b = both ? a + 1 : 0; b < n; b++) {
      if (a === b) continue;
      const p = a * n + b, hit = seen[digits[a] * 10 + digits[b]];
      if (i < range) {
        const k = Math.min(run[p], MAX_RUN);
        total[k]++;
        hits[k] += hit;
      }
      run[p] = hit ? run[p] + 1 : 0;
    }
    digits = digitsOf(draws[i]);
  }
  const running = [];
  for (let p = 0; p < run.length; p++) if (run[p]) {
    const a = Math.floor(p / n), b = p % n;
    let pair = `${digits[a]}${digits[b]}`;
    if (both && digits[a] > digits[b]) pair = pair[1] + pair[0];
    running.push({ a, b, run: run[p], pair });
  }
  running.sort((x, y) => y.run - x.run || x.pair - y.pair);
  return { running, byRun: Array.from(total, (t, k) => ({ total: t, hits: hits[k] })) };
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
