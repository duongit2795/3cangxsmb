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
