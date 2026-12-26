// Trang "3 càng từ giải 7".
import { fromG7, combos, fmtDate } from './stats.js?v=4';
import { $, el, row, num, nf, special } from './dom.js?v=4';

const pct = x => `${(x * 100).toFixed(1).replace('.', ',')}%`;
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
let draws = [];

export function initG7(allDraws) {
  draws = allDraws;
  const ranges = [30, 60, 100, 200, 365, 1000].filter(r => r < draws.length - 1);
  $('g7Range').append(...ranges.map(r => el('option', { value: r }, `${nf.format(r)} kỳ gần nhất`)), el('option', { value: draws.length - 1 }, 'Toàn bộ dữ liệu'));
  $('g7Range').value = ranges.includes(100) ? 100 : draws.length - 1;
  for (const id of ['g7Range', 'g7Repeat', 'g7Show']) $(id).onchange = render;
  render();
}

function longest(rows, hit) {
  let best = 0, run = 0;
  for (const r of rows) best = Math.max(best, run = r.hit === hit ? run + 1 : 0);
  return best;
}

function render() {
  const repeat = $('g7Repeat').value === '1';
  const [current, ...past] = fromG7(draws, repeat);
  const rows = past.slice(0, +$('g7Range').value);

  const list = combos(current.digits, repeat);
  $('g7NowNote').textContent = `Giải 7 ngày ${fmtDate(current.date)}: ${current.g7.join(', ')}. Dùng để so với giải đặc biệt kỳ kế tiếp.`;
  $('g7Digits').textContent = current.digits.join(' ');
  $('g7ListTitle').textContent = `Xem ${nf.format(list.length)} bộ 3 số`;
  $('g7List').textContent = list.join(' ');

  const hits = sum(rows, r => r.hit);
  const expected = sum(rows, r => r.size / 1000);
  const firstHit = past.findIndex(r => r.hit);
  const tile = (label, value) => el('div', {}, el('span', {}, label), el('b', {}, value));
  $('g7Tiles').replaceChildren(
    tile('Số kỳ ra', `${nf.format(hits)} / ${nf.format(rows.length)}`),
    tile('Tỷ lệ ra', pct(hits / rows.length)),
    tile('Tỷ lệ nếu chọn ngẫu nhiên', pct(expected / rows.length)),
    tile('Số bộ trung bình mỗi kỳ', nf.format(Math.round(sum(rows, r => r.size) / rows.length))),
    tile('Đang chưa ra liên tiếp', `${nf.format(firstHit < 0 ? past.length : firstHit)} kỳ`),
    tile('Chưa ra dài nhất', `${longest(rows, false)} kỳ`),
    tile('Ra liên tiếp dài nhất', `${longest(rows, true)} kỳ`),
  );
  $('g7TilesNote').textContent = `Trong ${nf.format(rows.length)} kỳ gần nhất. “Tỷ lệ nếu chọn ngẫu nhiên” là tỷ lệ trúng khi chọn bừa cùng số lượng bộ 3 số trong 1.000 bộ.`;

  const sizes = [...new Set(rows.map(r => r.digits.length))].sort();
  $('g7Sizes').replaceChildren(...sizes.map(n => {
    const group = rows.filter(r => r.digits.length === n), h = sum(group, r => r.hit);
    return row(num(String(n)), nf.format(group[0].size), nf.format(group.length), nf.format(h), pct(h / group.length), pct(group[0].size / 1000));
  }));

  const show = $('g7Show').value;
  const shown = rows.filter(r => show === 'all' || r.hit === (show === 'hit'));
  $('g7Rows').replaceChildren(...shown.map(r => row(
    fmtDate(r.date), r.g7.join(' '), special(r.next.nums[0]),
    el('span', { className: r.hit ? 'hit' : 'miss' }, r.hit ? '✓ Ra' : 'Không'),
    num(r.digits.join('')), nf.format(r.size), fmtDate(r.next.date))));
}
