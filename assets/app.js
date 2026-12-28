import { PRIZES, MODES, parse, analyse, digitCounts, fmtDate } from './stats.js?v=12';
import { $, el, row, num, nf, special } from './dom.js?v=12';
import { initG7 } from './g7.js?v=12';
import { initCau, showCau } from './cau.js?v=12';
import { initLo } from './lo.js?v=12';
import { initAi, showAi } from './ai.js?v=12';

const RANGES = [30, 60, 100, 200, 365, 1000];

let draws = [], mode = '3cang', range = 100, index = 0;

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

async function init() {
  const config = await getJson('data/config.json').catch(() => ({}));
  if (config.title) document.title = $('title').textContent = config.title;
  if (config.notice) { $('notice').textContent = config.notice; $('notice').hidden = false; }
  for (const s of document.querySelectorAll('[data-section]')) s.hidden = config.sections?.[s.dataset.section] === false;

  let raw;
  try { raw = await getJson('data/results.json'); } catch { raw = { draws: [] }; }
  draws = parse(raw);
  if (!draws.length) {
    $('updated').textContent = 'Chưa có dữ liệu. Vào trang Admin và bấm Lấy kết quả mới.';
    return;
  }
  $('updated').textContent = `Kỳ mới nhất ${fmtDate(draws[0].date)}. Có ${nf.format(draws.length)} kỳ, từ ${fmtDate(draws.at(-1).date)}. Cập nhật lúc ${new Date(raw.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`;

  if (MODES[config.defaultMode]) mode = config.defaultMode;
  range = Number(config.defaultRange) || range;
  const options = [...new Set([...RANGES, range])].filter(r => r < draws.length).sort((a, b) => a - b);
  $('range').append(...options.map(r => el('option', { value: r }, `${nf.format(r)} kỳ gần nhất`)), el('option', { value: draws.length }, 'Toàn bộ dữ liệu'));
  range = Math.min(range, draws.length);
  $('range').value = range;
  $('range').onchange = e => { range = +e.target.value; renderStats(); };

  $('modes').append(...Object.entries(MODES).map(([key, m]) => {
    const b = el('button', { onclick: () => { mode = key; $('lookup').value = ''; renderStats(); } }, m.label);
    b.dataset.mode = key;
    return b;
  }));

  $('date').min = draws.at(-1).date;
  $('date').max = draws[0].date;
  $('date').onchange = e => {
    const i = draws.findIndex(d => d.date === e.target.value);
    if (i >= 0) { index = i; renderResult(); }
    else if (e.target.value) $('resultNote').textContent = `Không có kết quả ngày ${fmtDate(e.target.value)}. Đang hiển thị kỳ ${fmtDate(draws[index].date)}.`;
  };
  $('prev').onclick = () => { index++; renderResult(); };
  $('next').onclick = () => { index--; renderResult(); };
  $('lookup').oninput = renderLookup;

  initG7(draws);
  initCau(draws);
  initLo(draws);
  initAi(draws);
  const route = () => {
    const links = [...$('nav').children];
    const current = links.find(a => a.hash === location.hash) ?? links[0];
    for (const a of links) {
      a.toggleAttribute('aria-current', a === current);
      $(a.dataset.page).hidden = a.dataset.page !== current.dataset.page;
    }
    if (current.dataset.page === 'cau') showCau(+current.dataset.size);
    if (current.dataset.page === 'ai') showAi();
  };
  onhashchange = () => { route(); scrollTo(0, 0); };
  $('nav').hidden = false;
  route();
  renderResult();
  renderStats();
}

const weekday = iso => ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][new Date(iso + 'T00:00:00Z').getUTCDay()];

function renderResult() {
  const { date, nums } = draws[index];
  $('date').value = date;
  $('prev').disabled = index >= draws.length - 1;
  $('next').disabled = index === 0;
  $('resultNote').textContent = `${weekday(date)}, ${fmtDate(date)}`;
  let at = 0;
  $('result').replaceChildren(...PRIZES.map(([name, count]) => {
    const values = nums.slice(at, at += count);
    if (name === 'ĐB') return row(name, el('div', { className: 'db' }, values[0]));
    const box = el('div', { className: 'nums' }, ...values.map(v => el('span', {}, v)));
    box.style.gridTemplateColumns = `repeat(${count === 6 ? 3 : count}, 1fr)`;
    return row(name, box);
  }));
  const tails = nums.map((n, i) => ({ two: n.slice(-2), db: i === 0 })).sort((a, b) => a.two - b.two);
  $('heads').replaceChildren(...Array.from({ length: 10 }, (_, h) => {
    const items = tails.filter(t => +t.two[0] === h).flatMap((t, i) => [i ? ', ' : '', el('span', { className: t.db ? 'tail' : '' }, t.two[1])]);
    return row(num(String(h)), el('span', {}, ...(items.length ? items : ['–'])));
  }));
}

const lastCell = s => (s.last ? fmtDate(s.last) : 'Chưa ra');
const gapCell = s => (s.last ? nf.format(s.gap) : `trên ${nf.format(s.gap)}`);
let stats = [];

function renderStats() {
  const m = MODES[mode];
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  stats = analyse(draws, mode, range);
  const scope = `${nf.format(range)} kỳ gần nhất`;

  $('ganNote').textContent = `${m.desc}. Tính trên toàn bộ dữ liệu; kỷ lục là chuỗi vắng dài nhất.`;
  const gan = [...stats].sort((a, b) => b.gap - a.gap || a.num - b.num);
  const never = gan.filter(s => !s.last).length;
  if (never) $('ganNote').textContent += ` Có ${nf.format(never)} số chưa ra lần nào.`;
  $('gan').replaceChildren(...gan.slice(0, Math.max(30, Math.min(never + 20, 100))).map(s => row(num(s.num), gapCell(s), s.last ? nf.format(s.maxGap) : '–', lastCell(s))));

  $('freqNote').textContent = `${m.desc}, trong ${scope}.`;
  $('freq').replaceChildren(...[...stats].filter(s => s.count).sort((a, b) => b.count - a.count || a.gap - b.gap).slice(0, 30)
    .map(s => row(num(s.num), nf.format(s.count), gapCell(s), lastCell(s))));

  renderDigits(m, scope);
  renderMatrix(m, scope);
  $('historyNote').textContent = `${scope}. Màu đỏ là 3 càng.`;
  $('history').replaceChildren(...draws.slice(0, range).map(({ date, nums: [db] }) =>
    row(fmtDate(date), weekday(date), special(db), num(db.slice(-3)), String((+db[3] + +db[4]) % 10))));
  $('lookupNote').textContent = `Nhập ${m.digits} chữ số (${m.desc}).`;
  $('lookup').maxLength = m.digits;
  $('lookup').placeholder = m.digits === 3 ? 'VD: 716' : 'VD: 16';
  renderLookup();
}

function renderDigits(m, scope) {
  const names = m.digits === 3 ? ['Càng (hàng trăm)', 'Hàng chục', 'Hàng đơn vị'] : ['Đầu (hàng chục)', 'Đuôi (hàng đơn vị)'];
  const counts = digitCounts(draws, mode, range);
  const max = Math.max(...counts.flat());
  const total = counts[0].reduce((a, b) => a + b, 0);
  $('digitsNote').textContent = `Số lần mỗi chữ số 0–9 xuất hiện ở từng vị trí, trong ${scope}. Trung bình ${nf.format(+(total / 10).toFixed(1))} lần.`;
  $('digits').replaceChildren(...counts.map((c, p) => el('div', {}, el('h3', {}, names[p]),
    el('div', { className: 'bars' }, ...c.map((n, d) => {
      const bar = el('i');
      bar.style.height = `${(n / max) * 100}%`;
      const col = el('div', { className: 'col' }, el('span', {}, nf.format(n)), el('div', { className: 'plot' }, bar), el('b', {}, String(d)));
      col.dataset.tip = `${names[p]} = ${d}: ${nf.format(n)} lần (${((n / total) * 100).toFixed(1).replace('.', ',')}%)`;
      return col;
    })))));
}

const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
const dark = matchMedia('(prefers-color-scheme: dark)');
dark.onchange = () => draws.length && renderStats();

function renderMatrix(m, scope) {
  $('matrix').hidden = m.digits !== 2;
  if (m.digits !== 2) {
    $('matrixNote').textContent = 'Chọn “2 số cuối ĐB” hoặc “Lô tô” ở trên để xem bảng này.';
    return;
  }
  const all = stats.map(s => s.count), min = Math.min(...all), max = Math.max(...all);
  $('matrixNote').textContent = `${m.desc}, trong ${scope}. ${dark.matches ? 'Ô càng sáng' : 'Ô càng đậm'} là ra càng nhiều (từ ${min} đến ${max} lần). Bấm vào ô để tra cứu.`;
  $('matrix').replaceChildren(...stats.map(s => {
    let step = max > min ? Math.round(((s.count - min) / (max - min)) * 6) : 0;
    if (dark.matches) step = 6 - step;
    const b = el('button', { onclick: () => {
      $('lookup').value = s.num;
      renderLookup();
      const card = $('lookup').closest('section');
      if (!card.hidden) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } }, el('b', {}, s.num), el('span', {}, String(s.count)));
    b.style.background = RAMP[step];
    b.style.color = step >= 4 ? '#fff' : '#0b0b0b';
    b.dataset.tip = `Số ${s.num}: ${s.count} lần, ${gapCell(s)} kỳ chưa ra`;
    return b;
  }));
}

function renderLookup() {
  const m = MODES[mode], input = $('lookup'), out = $('lookupOut');
  input.value = input.value.replace(/\D/g, '').slice(0, m.digits);
  if (input.value.length !== m.digits) return out.replaceChildren();
  const s = stats[+input.value];
  const hits = draws.filter(d => m.pick(d.nums).includes(s.num));
  const tile = (label, value) => el('div', {}, el('span', {}, label), el('b', {}, value));
  out.replaceChildren(
    el('div', { className: 'tiles' },
      tile('Số kỳ chưa ra', gapCell(s)), tile('Lần cuối', lastCell(s)),
      tile('Kỷ lục số kỳ vắng', s.last ? nf.format(s.maxGap) : '–'),
      tile(`Số lần trong ${nf.format(range)} kỳ`, nf.format(s.count)),
      tile('Số kỳ có ra, toàn bộ dữ liệu', nf.format(hits.length))),
    el('div', {}, hits.length
      ? `${hits.length > 20 ? '20 lần ra gần nhất' : 'Các lần ra'}: ${hits.slice(0, 20).map(d => fmtDate(d.date)).join(', ')}`
      : `Số ${s.num} chưa ra lần nào trong dữ liệu.`));
}

const tip = $('tip');
document.addEventListener('pointermove', e => {
  const target = e.target.closest?.('[data-tip]');
  tip.hidden = !target;
  if (!target) return;
  tip.textContent = target.dataset.tip;
  tip.style.left = `${Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.max(e.clientY - tip.offsetHeight - 10, 8)}px`;
});

init().catch(e => { $('updated').textContent = `Không tải được trang: ${e.message}`; });
