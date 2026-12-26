// Trang "Cầu lô 2 số".
import { bridges, POSITIONS, MAX_RUN, fmtDate } from './stats.js?v=5';
import { $, el, row, num, nf } from './dom.js?v=5';

const pct = x => `${(x * 100).toFixed(1).replace('.', ',')}%`;
const LIMIT = 100;
let draws = [], both = false, result = null, ready = false;

export function initCau(allDraws) {
  draws = allDraws;
  const ranges = [100, 365, 1000].filter(r => r < draws.length - 1);
  $('cauRange').append(...ranges.map(r => el('option', { value: r }, `${nf.format(r)} kỳ gần nhất`)), el('option', { value: draws.length - 1 }, 'Toàn bộ dữ liệu'));
  $('cauRange').value = ranges.includes(365) ? 365 : draws.length - 1;
  $('cauMin').append(...Array.from({ length: MAX_RUN - 1 }, (_, i) => el('option', { value: i + 2 }, `Chạy từ ${i + 2} kỳ`)));
  $('cauMin').value = 4;
  $('cauRange').onchange = $('cauBoth').onchange = compute;
  $('cauMin').onchange = renderList;
}

/** Tính khi mở trang lần đầu, để không làm chậm trang Tổng hợp. */
export function showCau() {
  if (!ready) { ready = true; compute(); }
}

function compute() {
  both = $('cauBoth').value === '1';
  result = bridges(draws, both, +$('cauRange').value);
  renderList();
  renderCheck();
}

const label = pair => (both && pair[0] !== pair[1] ? `${pair} – ${pair[1]}${pair[0]}` : pair);
const place = p => `${POSITIONS[p].name} chữ số ${POSITIONS[p].digit + 1}`;

function renderList() {
  const min = +$('cauMin').value;
  const list = result.running.filter(c => c.run >= min);
  $('cauNote').textContent = `Tính tới kỳ ${fmtDate(draws[0].date)}. Có ${nf.format(list.length)} cầu đã ra liên tiếp từ ${min} kỳ trở lên.${list.length > LIMIT ? ` Hiển thị ${LIMIT} cầu dài nhất.` : ''} Bấm vào số để xem chi tiết.`;
  $('cauList').replaceChildren(...list.slice(0, LIMIT).map(c => row(
    el('button', { className: 'link', onclick: () => {
      renderDetail(c);
      $('cauDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } }, label(c.pair)), `${c.run} kỳ`, place(c.a), place(c.b))));

  const groups = new Map();
  for (const c of list) {
    const g = groups.get(c.pair) ?? { pair: c.pair, count: 0, max: 0 };
    g.count++;
    g.max = Math.max(g.max, c.run);
    groups.set(c.pair, g);
  }
  $('cauNumbers').replaceChildren(...[...groups.values()].sort((x, y) => y.count - x.count || y.max - x.max || x.pair - y.pair)
    .map(g => row(num(label(g.pair)), nf.format(g.count), `${g.max} kỳ`)));
  if (list.length) renderDetail(list[0]);
  $('cauDetail').hidden = !list.length;
}

/** Số gốc với chữ số thuộc cầu được tô đỏ. */
function source(draw, a, b) {
  const [pa, pb] = [POSITIONS[a], POSITIONS[b]];
  const mark = (p, picked) => el('span', {}, ...[...draw.nums[p.number]].map((c, i) => (picked.includes(i) ? el('span', { className: 'tail' }, c) : c)));
  if (pa.number === pb.number) return mark(pa, [pa.digit, pb.digit]);
  return el('span', {}, mark(pa, [pa.digit]), ' + ', mark(pb, [pb.digit]));
}

function renderDetail({ a, b, run, pair }) {
  $('cauDetailTitle').textContent = `Chi tiết cầu ${label(pair)}`;
  $('cauDetailNote').textContent = `Ghép ${place(a)} với ${place(b)}. Đã ra ${run} kỳ liên tiếp.`;
  $('cauDetailRows').replaceChildren(...draws.slice(0, Math.min(run + 6, draws.length)).map((d, i) => {
    const digit = p => d.nums[POSITIONS[p].number][POSITIONS[p].digit];
    const two = digit(a) + digit(b), next = draws[i - 1];
    const tails = next?.nums.map(x => x.slice(-2)) ?? [];
    const times = tails.filter(t => t === two || (both && t === two[1] + two[0])).length;
    return row(fmtDate(d.date), source(d, a, b), num(label(two)),
      next ? el('span', { className: times ? 'hit' : 'miss' }, times ? `✓ Ra${times > 1 ? ` ${times} lần` : ''}` : 'Không') : 'Chờ kỳ tới');
  }));
}

function renderCheck() {
  const { byRun } = result;
  const total = byRun.reduce((s, r) => s + r.total, 0), hits = byRun.reduce((s, r) => s + r.hits, 0);
  $('cauCheckNote').textContent = `Trong ${nf.format(+$('cauRange').value)} kỳ gần nhất, xét mọi cặp vị trí. Nếu cầu chạy dài thực sự dễ ra tiếp thì tỷ lệ phải tăng dần theo số kỳ đã chạy. Mức chung của mọi cầu là ${pct(hits / total)}. Nhóm dưới 100 lượt quá ít để kết luận.`;
  $('cauCheck').replaceChildren(...byRun.map((r, k) => row(
    k === 0 ? 'Vừa gãy' : k === MAX_RUN ? `Từ ${k} kỳ` : `${k} kỳ`, nf.format(r.total), nf.format(r.hits), num(r.total ? pct(r.hits / r.total) : '–'))));
}
