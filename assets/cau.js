// Trang "Cầu lô" (2, 3 và 4 số).
import { bridges, loTails, sortDigits, POSITIONS, MAX_RUN, fmtDate } from './stats.js?v=11';
import { $, el, row, num, nf } from './dom.js?v=11';

const LIMIT = 100;
// few: số lượt tối thiểu để tỷ lệ ở bảng kiểm chứng có ý nghĩa.
const SIZES = {
  2: { min: 4, any: 'Tính cả lộn (12 – 21)', few: 100, desc: '2 số cuối của cả 27 giải' },
  3: { min: 3, any: 'Tính cả đảo (123, 321…)', few: 1000, desc: '3 số cuối của 23 giải, từ ĐB đến G6 (giải 7 chỉ có 2 chữ số)' },
  4: { min: 2, any: 'Tính cả đảo (1234, 4321…)', few: 10000, desc: '4 số cuối của 20 giải, từ ĐB đến G5 (giải 6 và 7 không đủ 4 chữ số)' },
};
let draws = [], size = 0, any = false, result = null, timer = 0;

const pct = x => `${(x * 100).toFixed(size - 1).replace('.', ',')}%`;

export function initCau(allDraws) {
  draws = allDraws;
  $('cauMin').append(...Array.from({ length: MAX_RUN - 1 }, (_, i) => el('option', { value: i + 2 }, `Chạy từ ${i + 2} kỳ`)));
  $('cauRange').onchange = $('cauAny').onchange = compute;
  $('cauMin').onchange = () => result && renderList();
}

/** Mở trang cầu lô `n` số. Chỉ tính khi cần, để không làm chậm trang Tổng hợp. */
export function showCau(n) {
  if (n === size) return;
  size = n;
  $('cauAny').options[1].textContent = SIZES[n].any;
  $('cauMin').value = SIZES[n].min;
  // Lô 4 số tính nặng nên giới hạn khoảng kiểm chứng.
  const all = draws.length - 1;
  const ranges = (n === 4 ? [50, 100, 365] : [100, 365, 1000]).filter(r => r < all);
  $('cauRange').replaceChildren(...ranges.map(r => el('option', { value: r }, `${nf.format(r)} kỳ gần nhất`)),
    ...(n === 4 && ranges.length === 3 ? [] : [el('option', { value: all }, 'Toàn bộ dữ liệu')]));
  $('cauRange').value = ranges[1] ?? all;
  compute();
}

function compute() {
  any = $('cauAny').value === '1';
  $('cauNote').textContent = $('cauCheckNote').textContent = 'Đang tính…';
  // Nhường một nhịp để trình duyệt kịp hiện chữ "Đang tính"; bấm liên tiếp thì chỉ tính lần cuối.
  clearTimeout(timer);
  timer = setTimeout(() => {
    result = bridges(draws, size, any, +$('cauRange').value);
    renderList();
    renderCheck();
  }, 30);
}

function label(number) {
  if (!any || new Set(number).size === 1) return number;
  return size === 2 ? `${number} – ${number[1]}${number[0]}` : `${number} đảo`;
}
const place = p => `${POSITIONS[p].name} (${POSITIONS[p].digit + 1})`;

function renderList() {
  const min = +$('cauMin').value;
  const list = result.running.filter(c => c.run >= min);
  $('cauNote').textContent = `${SIZES[size].desc}, tính tới kỳ ${fmtDate(draws[0].date)}. `
    + (list.length
      ? `Có ${nf.format(list.length)} cầu đã ra liên tiếp từ ${min} kỳ trở lên.${list.length > LIMIT ? ` Hiển thị ${LIMIT} cầu dài nhất.` : ''} Bấm vào số để xem chi tiết. VD: G3.2 (5) là chữ số thứ 5 của số thứ 2 ở giải 3.`
      : `Không có cầu nào đã ra liên tiếp từ ${min} kỳ trở lên. Chọn số kỳ nhỏ hơn.`);
  $('cauList').replaceChildren(...list.slice(0, LIMIT).map(c => row(
    el('button', { className: 'link', onclick: () => {
      renderDetail(c);
      $('cauDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } }, label(c.number)), `${c.run} kỳ`, c.at.map(place).join(' + '))));

  const groups = new Map();
  for (const c of list) {
    const g = groups.get(c.number) ?? { number: c.number, count: 0, max: 0 };
    g.count++;
    g.max = Math.max(g.max, c.run);
    groups.set(c.number, g);
  }
  $('cauNumbers').replaceChildren(...[...groups.values()].sort((x, y) => y.count - x.count || y.max - x.max || x.number - y.number)
    .slice(0, LIMIT).map(g => row(num(label(g.number)), nf.format(g.count), `${g.max} kỳ`)));
  if (list.length) renderDetail(list[0]);
  $('cauDetail').hidden = !list.length;
}

/** Các số gốc, chữ số thuộc cầu được tô đỏ. */
function source(draw, at) {
  const numbers = [...new Set(at.map(p => POSITIONS[p].number))];
  return el('span', {}, ...numbers.flatMap((n, i) => {
    const picked = at.filter(p => POSITIONS[p].number === n).map(p => POSITIONS[p].digit);
    const marked = [...draw.nums[n]].map((c, k) => (picked.includes(k) ? el('span', { className: 'tail' }, c) : c));
    return i ? [' + ', ...marked] : marked;
  }));
}

function renderDetail({ at, run, number }) {
  $('cauDetailTitle').textContent = `Chi tiết cầu ${label(number)}`;
  $('cauDetailNote').textContent = `Ghép ${at.map(p => `${POSITIONS[p].name} chữ số ${POSITIONS[p].digit + 1}`).join(', ')}. Đã ra ${run} kỳ liên tiếp.`;
  $('cauDetailRows').replaceChildren(...draws.slice(0, run + 6).map((d, i) => {
    const made = at.map(p => d.nums[POSITIONS[p].number][POSITIONS[p].digit]).join('');
    const next = draws[i - 1];
    const times = next ? loTails(next, size).filter(t => (any ? sortDigits(t) === sortDigits(made) : t === made)).length : 0;
    return row(fmtDate(d.date), num(any ? label(sortDigits(made)) : made),
      next ? el('span', { className: times ? 'hit' : 'miss' }, times ? `✓ Ra${times > 1 ? ` ${times} lần` : ''}` : 'Không') : 'Chờ', source(d, at));
  }));
}

function renderCheck() {
  const { byRun } = result;
  const total = byRun.reduce((s, r) => s + r.total, 0), hits = byRun.reduce((s, r) => s + r.hits, 0);
  $('cauCheckNote').textContent = `Trong ${nf.format(+$('cauRange').value)} kỳ gần nhất, xét mọi cách ghép ${size} vị trí. Nếu cầu chạy dài thực sự dễ ra tiếp thì tỷ lệ phải tăng dần theo số kỳ đã chạy. Mức chung của mọi cầu là ${pct(hits / total)}. Nhóm dưới ${nf.format(SIZES[size].few)} lượt quá ít để kết luận.`;
  $('cauCheck').replaceChildren(...byRun.map((r, k) => [r, k]).filter(([r]) => r.total).map(([r, k]) => row(
    k === 0 ? 'Không chạy' : k === MAX_RUN ? `Từ ${k} kỳ` : `${k} kỳ`, nf.format(r.total), nf.format(r.hits), num(pct(r.hits / r.total)))));
}
