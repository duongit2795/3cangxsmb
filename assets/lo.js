// Trang "Phân tích lô".
import { analyse, afterGap, loTimes, LO_ONE, LO_ANY2, LO_BOTH, fmtDate } from './stats.js?v=6';
import { $, el, row, num, nf, pct } from './dom.js?v=6';

let draws = [];

export function initLo(allDraws) {
  draws = allDraws;
  $('loInput').oninput = render;
  $('loForm').onsubmit = e => { e.preventDefault(); $('loInput').blur(); };
  render();
}

const tile = (label, value) => el('div', {}, el('span', {}, label), el('b', {}, value));
const table = (heads, rows) => el('div', { className: 'scroll', tabIndex: 0 }, el('table', {},
  el('thead', {}, el('tr', {}, ...heads.map(h => el('th', {}, h)))), el('tbody', {}, ...rows)));
const ranges = () => [...[30, 100, 365].filter(r => r < draws.length), draws.length];
const rangeName = r => (r === draws.length ? `Toàn bộ ${nf.format(r)} kỳ` : `${r} kỳ gần nhất`);
const rate = (times, r, test) => {
  const hits = times.slice(0, r).filter(test).length;
  return `${nf.format(hits)} (${pct(hits / r)})`;
};

function render() {
  // Gõ liền "1658" hoặc cách "16 58" đều được.
  const digits = $('loInput').value.replace(/\D/g, '').slice(0, 4);
  $('loInput').value = digits.replace(/^(\d\d)(\d)/, '$1 $2');
  const nums = [...new Set(digits.match(/\d\d/g) ?? [])];
  $('loOut').hidden = !nums.length;
  if (!nums.length) return;

  const times = loTimes(draws, nums);
  const stats = analyse(draws, 'loto', draws.length);
  const [a, b] = nums;
  $('loTitle').textContent = `Xác suất kỳ sắp mở, sau kỳ ${fmtDate(draws[0].date)}`;
  $('loChance').replaceChildren(...(b
    ? [tile(`Ít nhất một số ra (${a} hoặc ${b})`, pct(LO_ANY2)), tile(`Riêng ${a} ra`, pct(LO_ONE)), tile(`Riêng ${b} ra`, pct(LO_ONE)), tile('Cả hai cùng ra', pct(LO_BOTH))]
    : [tile(`Số ${a} ra`, pct(LO_ONE)), tile('Không ra', pct(1 - LO_ONE))]));

  const within = (p, n) => pct(1 - (1 - p) ** n);
  $('loAhead').replaceChildren(table(['Trong', ...(b ? ['Riêng từng số', 'Ít nhất một số', 'Cả hai cùng kỳ'] : [`Số ${a} ra`])],
    [1, 2, 3, 5, 7, 10].map(n => row(`${n} kỳ tới`, ...(b ? [within(LO_ONE, n), within(LO_ANY2, n), within(LO_BOTH, n)] : [within(LO_ONE, n)])))));

  $('loEach').replaceChildren(...nums.map((n, i) => {
    const s = stats[+n], after = afterGap(draws, s.gap);
    const state = s.gap === 0 ? 'vừa ra kỳ trước' : `đã vắng từ ${s.gap} kỳ trở lên`;
    const last = times.map((t, k) => [draws[k].date, t[i]]).filter(x => x[1]).slice(0, 10);
    return el('section', { className: 'card' }, el('h2', {}, `Số ${n}`),
      el('div', { className: 'tiles' }, tile('Số kỳ chưa ra', nf.format(s.gap)), tile('Lần cuối', s.last ? fmtDate(s.last) : 'Chưa ra'), tile('Kỷ lục số kỳ vắng', nf.format(s.maxGap))),
      table(['Khoảng', 'Số kỳ có ra'], ranges().map(r => row(rangeName(r), rate(times, r, t => t[i])))),
      el('p', { className: 'sub note' }, after.total
        ? `Trong quá khứ, khi một số bất kỳ ${state}, kỳ kế tiếp ra ${nf.format(after.hits)} / ${nf.format(after.total)} lần, tức ${pct(after.hits / after.total)}.${after.total < 100 ? ' Quá ít lượt để kết luận.' : ''}`
        : `Chưa từng có số nào ${state}.`),
      el('p', { className: 'sub' }, `Các lần ra gần nhất: ${last.map(([d, t]) => fmtDate(d) + (t > 1 ? ` (${t} lần)` : '')).join(', ') || 'không có'}.`));
  }));

  $('loPair').hidden = !b;
  if (!b) return;
  const both = t => t[0] && t[1];
  $('loPairTitle').textContent = `Hai số ${a} và ${b} đi cùng nhau`;
  $('loPairRows').replaceChildren(table(['Khoảng', 'Ít nhất một số', 'Cả hai cùng ra'], [
    ...ranges().map(r => row(rangeName(r), rate(times, r, t => t[0] || t[1]), rate(times, r, both))),
    row(num('Lý thuyết'), num(pct(LO_ANY2)), num(pct(LO_BOTH)))]));
  const dates = draws.filter((_, k) => both(times[k])).slice(0, 10).map(d => fmtDate(d.date));
  $('loPairDates').textContent = dates.length ? `Các kỳ gần nhất cả hai cùng ra: ${dates.join(', ')}.` : 'Hai số chưa từng cùng ra trong dữ liệu.';
}
