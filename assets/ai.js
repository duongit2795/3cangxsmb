// Trang "Hỏi AI": hội thoại với Claude. Claude gọi các công cụ dưới đây để tra số liệu; công cụ chạy ngay trong trình duyệt.
import {
  MODES, POSITIONS, PRIZES, LO_ONE, analyse, bridges, bridgeHistory, rankBridges, fromG7, afterGap, sortDigits, fmtDate,
} from './stats.js?v=12';
import { $, el } from './dom.js?v=12';

let draws = [], session = null, messages = [], running = null;

/* ---------- Công cụ ---------- */

const round = x => +(x * 100).toFixed(3);
const place = p => `${POSITIONS[p].name}:${POSITIONS[p].digit + 1}`;
const maxRange = () => draws.length - 1;

function int(value, fallback, min, max) {
  if (value === undefined || value === null) return Math.min(fallback, max);
  if (!Number.isInteger(value)) throw new Error('Tham số số phải là số nguyên.');
  return Math.min(Math.max(value, min), max);
}
function size(value, max = 4) {
  if (![2, 3, 4].includes(value) || value > max) throw new Error(`size phải từ 2 đến ${max}.`);
  return value;
}
function mode(value) {
  if (!Object.hasOwn(MODES, value)) throw new Error('mode phải là loto, de hoặc 3cang.');
  return value;
}
function parsePlace(text) {
  const p = POSITIONS.findIndex((_, i) => place(i) === String(text).trim().toUpperCase().replace(/^DB/, 'ĐB'));
  if (p < 0) throw new Error(`Không có vị trí "${text}". Ví dụ đúng: ĐB:1, G1:5, G3.2:4, G7.4:2.`);
  return p;
}
const numberStat = s => ({ number: s.num, hits_in_range: s.count, draws_since_last: s.gap, longest_absence: s.maxGap, last_date: s.last });

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const SIZE = { type: 'integer', enum: [2, 3, 4], description: 'Số chữ số của lô.' };
const ANY = { type: 'boolean', description: 'true: tính cả đảo thứ tự chữ số (12 và 21). Mặc định false.' };
const MODE = { type: 'string', enum: ['loto', 'de', '3cang'], description: 'loto: 2 số cuối của cả 27 giải. de: 2 số cuối giải đặc biệt. 3cang: 3 số cuối giải đặc biệt.' };
const RANGE = { type: 'integer', description: 'Số kỳ gần nhất cần xét.' };

const TOOLS = {
  get_draws: {
    label: 'Xem kết quả',
    description: 'Lấy bảng kết quả đầy đủ 27 giải. Truyền date để lấy một ngày, hoặc count để lấy các kỳ gần nhất (tối đa 30).',
    input_schema: obj({ date: { type: 'string', description: 'YYYY-MM-DD' }, count: { type: 'integer' } }),
    run({ date, count }) {
      const list = date ? draws.filter(d => d.date === date) : draws.slice(0, int(count, 5, 1, 30));
      if (!list.length) return { error: `Không có kết quả ngày ${date}.` };
      return list.map(d => {
        let at = 0;
        return { date: d.date, prizes: Object.fromEntries(PRIZES.map(([name, n]) => [name, d.nums.slice(at, at += n).join(' ')])) };
      });
    },
  },
  number_stats: {
    label: 'Thống kê số',
    description: 'Thống kê các số cụ thể: số lần ra trong range kỳ, đang vắng bao nhiêu kỳ, kỷ lục vắng (tính trên toàn bộ dữ liệu). Bỏ trống numbers để lấy danh sách xếp hạng theo sort.',
    input_schema: obj({
      mode: MODE, numbers: { type: 'array', items: { type: 'string' }, description: 'VD ["16","58"] hoặc ["716"].' }, range: RANGE,
      sort: { type: 'string', enum: ['most_hits', 'fewest_hits', 'longest_gap'] }, limit: { type: 'integer', description: 'Tối đa 50, mặc định 15.' },
    }, ['mode']),
    run(input) {
      const m = mode(input.mode), range = int(input.range, 100, 1, draws.length), stats = analyse(draws, m, range);
      const wanted = input.numbers?.length ? new Set(input.numbers.map(String)) : null;
      let list = wanted ? stats.filter(s => wanted.has(s.num)) : [...stats];
      if (wanted && !list.length) throw new Error(`Số phải có đúng ${MODES[m].digits} chữ số.`);
      if (!wanted) {
        list.sort({ fewest_hits: (a, b) => a.count - b.count, longest_gap: (a, b) => b.gap - a.gap }[input.sort] ?? ((a, b) => b.count - a.count));
        list = list.slice(0, int(input.limit, 15, 1, 50));
      }
      return { range, average_hits_per_number: +(stats.reduce((s, x) => s + x.count, 0) / stats.length).toFixed(2), numbers: list.map(numberStat) };
    },
  },
  gap_effect: {
    label: 'Kiểm chứng số vắng lâu',
    description: 'Kiểm chứng trên toàn bộ dữ liệu: khi một số lô tô 2 chữ số đã vắng từ min_gap kỳ trở lên, kỳ kế tiếp ra bao nhiêu phần trăm. min_gap = 0 là các số vừa ra.',
    input_schema: obj({ min_gap: { type: 'integer' } }, ['min_gap']),
    run({ min_gap }) {
      const r = afterGap(draws, int(min_gap, 0, 0, 1000));
      return { cases: r.total, hits: r.hits, hit_percent: r.total ? round(r.hits / r.total) : null, theory_percent: round(LO_ONE) };
    },
  },
  running_bridges: {
    label: 'Tìm cầu đang chạy',
    description: 'Danh sách cầu đang chạy tính tới kỳ mới nhất, và số mà mỗi cầu chỉ tới cho kỳ tiếp theo. Có thể lọc theo number.',
    input_schema: obj({ size: SIZE, any_order: ANY, min_run: { type: 'integer', description: 'Độ dài tối thiểu, từ 2.' }, number: { type: 'string', description: 'Chỉ lấy cầu chỉ tới số này.' }, limit: { type: 'integer', description: 'Tối đa 50, mặc định 20.' } }, ['size']),
    run(input) {
      const any = !!input.any_order, min = int(input.min_run, 2, 2, 100);
      let list = bridges(draws, size(input.size), any, 1).running.filter(b => b.run >= min);
      if (input.number) list = list.filter(b => b.number === (any ? sortDigits(input.number) : input.number));
      const byNumber = {}, byLength = {};
      for (const b of list) {
        byNumber[b.number] = (byNumber[b.number] ?? 0) + 1;
        byLength[b.run] = (byLength[b.run] ?? 0) + 1;
      }
      return {
        as_of: draws[0].date, total: list.length, count_by_run_length: byLength,
        numbers_with_most_bridges: Object.entries(byNumber).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([number, count]) => ({ number, count })),
        bridges: list.slice(0, int(input.limit, 20, 1, 50)).map(b => ({ next_number: b.number, run: b.run, positions: b.at.map(place) })),
      };
    },
  },
  bridge_backtest: {
    label: 'Kiểm chứng cầu',
    description: 'Kiểm chứng trên mọi cầu: cầu đã chạy k kỳ thì kỳ sau ra bao nhiêu phần trăm. Dùng để trả lời cầu chạy dài có dễ ra tiếp không.',
    input_schema: obj({ size: SIZE, any_order: ANY, range: { type: 'integer', description: 'Mặc định 365. Tối đa 365 với size 4, 1000 với size 3, toàn bộ với size 2.' } }, ['size']),
    run(input) {
      const n = size(input.size), range = int(input.range, n === 4 ? 100 : 365, 10, Math.min(maxRange(), { 2: maxRange(), 3: 1000, 4: 365 }[n]));
      const { byRun } = bridges(draws, n, !!input.any_order, range);
      const total = byRun.reduce((s, r) => s + r.total, 0), hits = byRun.reduce((s, r) => s + r.hits, 0);
      return {
        range, overall_hit_percent: round(hits / total),
        by_run_length: byRun.map((r, k) => ({ run: k === 10 ? '10+' : k, cases: r.total, hits: r.hits, hit_percent: r.total ? round(r.hits / r.total) : null })).filter(r => r.cases),
      };
    },
  },
  bridge_history: {
    label: 'Xem lịch sử cầu',
    description: 'Lịch sử của một cầu do bạn chọn, ghép 2 đến 4 vị trí bất kỳ: tỷ lệ ra trong range kỳ, chuỗi dài nhất và 15 kỳ gần nhất.',
    input_schema: obj({ positions: { type: 'array', items: { type: 'string' }, description: 'Theo thứ tự ghép, VD ["G3.2:5","ĐB:1"].' }, any_order: ANY, range: RANGE }, ['positions']),
    run(input) {
      if (!Array.isArray(input.positions)) throw new Error('positions phải là danh sách.');
      const at = input.positions.map(parsePlace);
      size(at.length);
      if (new Set(at).size !== at.length) throw new Error('Các vị trí phải khác nhau.');
      const range = int(input.range, 365, 1, maxRange());
      const [now, ...past] = bridgeHistory(draws, at, !!input.any_order, range);
      let run = 0, best = 0;
      for (const p of past) best = Math.max(best, run = p.times ? run + 1 : 0);
      const broken = past.findIndex(p => !p.times), hits = past.filter(p => p.times).length;
      return {
        next_number: now.number, current_run: broken < 0 ? past.length : broken, longest_run: best, range, hits, hit_percent: round(hits / past.length),
        recent: past.slice(0, 15).map(p => ({ from_date: p.date, number: p.number, hit_next_draw: p.times })),
      };
    },
  },
  research_bridges: {
    label: 'Nghiên cứu cầu tốt nhất',
    description: 'Tìm các cầu ra nhiều nhất trong giai đoạn cũ (train), rồi kiểm tra chính các cầu đó ở giai đoạn mới hơn (test) mà lúc chọn chưa biết. Nếu tỷ lệ ở test tụt về mức trung bình thì cầu tốt chỉ do tình cờ. Chỉ dùng cho size 2 và 3.',
    input_schema: obj({ size: { type: 'integer', enum: [2, 3] }, any_order: ANY, train: { type: 'integer', description: 'Số kỳ để chọn, mặc định 365, tối đa 1000.' }, test: { type: 'integer', description: 'Số kỳ gần nhất để kiểm tra, mặc định 100, tối đa 500.' }, top: { type: 'integer', description: 'Số cầu chọn ra, mặc định 10, tối đa 50.' } }, ['size']),
    run(input) {
      const test = int(input.test, 100, 10, Math.min(500, Math.floor(maxRange() / 2)));
      const train = int(input.train, 365, 10, Math.min(1000, maxRange() - test)), top = int(input.top, 10, 1, 50);
      const r = rankBridges(draws, size(input.size, 3), !!input.any_order, train, test, top);
      const sum = key => r.best.reduce((s, b) => s + b[key], 0);
      return {
        train, test, chosen: r.best.length,
        average_of_all_bridges_percent: { train: round(r.trainAverage), test: round(r.testAverage) },
        chosen_bridges_percent: { train: round(sum('trainHits') / r.best.length / train), test: round(sum('testHits') / r.best.length / test) },
        bridges: r.best.map(b => ({ positions: b.at.map(place), next_number: b.next, train_hits: b.trainHits, test_hits: b.testHits })),
      };
    },
  },
  g7_method: {
    label: 'Thống kê 3 càng từ giải 7',
    description: 'Cách lấy chữ số có trong giải 7 ghép thành các bộ 3 số, so với 3 càng giải đặc biệt kỳ kế tiếp.',
    input_schema: obj({ allow_repeat: { type: 'boolean', description: 'Cho lặp chữ số, mặc định true.' }, range: RANGE }),
    run(input) {
      const range = int(input.range, 365, 1, maxRange()), [now, ...past] = fromG7(draws, input.allow_repeat !== false), rows = past.slice(0, range);
      const hits = rows.filter(r => r.hit).length;
      return {
        latest: { date: now.date, g7: now.g7, digits: now.digits.join(''), combinations: now.size }, range, hits, hit_percent: round(hits / range),
        random_choice_percent: round(rows.reduce((s, r) => s + r.size, 0) / 1000 / range),
        recent: rows.slice(0, 10).map(r => ({ date: r.date, digits: r.digits.join(''), next_3cang: r.target, hit: r.hit })),
      };
    },
  },
};
const toolList = () => Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, input_schema: t.input_schema }));

const systemPrompt = () => `Bạn là trợ lý phân tích thống kê xổ số miền Bắc (XSMB) trong một trang web thống kê. Trả lời bằng tiếng Việt, ngắn gọn, dễ hiểu cho người không rành kỹ thuật.

Dữ liệu: ${draws.length} kỳ quay từ ${draws.at(-1).date} đến ${draws[0].date}, kỳ mới nhất đứng trước. Mọi con số trong câu trả lời phải lấy từ công cụ hoặc tính từ kết quả công cụ. Thiếu dữ liệu thì nói là thiếu.

Khái niệm:
- Mỗi kỳ có 27 giải: ĐB, G1, G2 (2 số), G3 (6), G4 (4), G5 (6), G6 (3), G7 (4).
- Lô 2 số là 2 số cuối của cả 27 giải; lô 3 số tính 23 giải từ ĐB đến G6; lô 4 số tính 20 giải từ ĐB đến G5. 3 càng là 3 số cuối giải đặc biệt.
- Bảng kết quả có 107 vị trí chữ số. Vị trí viết dạng G3.2:5, tức chữ số thứ 5 của số thứ 2 ở giải 3.
- Cầu: ghép chữ số ở 2, 3 hoặc 4 vị trí cố định của một kỳ thành một số. Cầu ra nếu số đó có trong lô của kỳ kế tiếp; ra liên tiếp thì gọi là đang chạy.

Khi nghiên cứu cầu, luôn so tỷ lệ của cầu với mức trung bình của mọi cầu, vì có rất nhiều cầu nên lúc nào cũng có vài cầu chạy dài do tình cờ. Muốn đánh giá một cách chọn cầu, hãy kiểm tra trên giai đoạn không dùng để chọn, và lưu ý nhóm ít lượt thì tỷ lệ không đáng tin.

Các kỳ quay ngẫu nhiên và độc lập. Khi người dùng hỏi số cho kỳ tới, bạn có thể liệt kê số mà các cầu đang chỉ tới, kèm xác suất thật của số đó, và nói rõ đó không phải dự đoán chắc chắn. Không gọi số nào là chắc ra, không tư vấn mức tiền cược hay cách gấp thếp. Nếu người dùng cho thấy đang thua lỗ, vay nợ hoặc khó dừng chơi, hãy trả lời ân cần và khuyên họ dừng lại, nói chuyện với người thân hoặc chuyên gia tâm lý.

Trình bày bằng Markdown đơn giản: đoạn ngắn, danh sách, bảng tối đa 4 cột vì người dùng xem trên điện thoại. Nêu kết luận trước.`;

/* ---------- Gọi Claude ---------- */

/** Gửi hội thoại, đọc luồng SSE và dựng lại tin nhắn của Claude. */
async function ask(system, tools, signal, onText) {
  const body = new FormData();
  body.set('action', 'ai');
  body.set('csrf', session.csrf);
  body.set('payload', JSON.stringify({ system, tools, messages }));
  const res = await fetch('admin.php', { method: 'POST', body, signal });
  if (!res.headers.get('content-type')?.includes('text/event-stream')) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Máy chủ trả về lỗi ${res.status}.`);
  }
  const message = { content: [], stop: null, usage: {}, model: '' }, inputs = {};
  let done = false, buffer = '';
  const handle = event => {
    if (event.type === 'message_start') {
      Object.assign(message.usage, event.message.usage);
      message.model = event.message.model;
    } else if (event.type === 'content_block_start') {
      message.content[event.index] = event.content_block;
      if (event.content_block.type === 'text' && event.content_block.text) onText(event.content_block.text);
    } else if (event.type === 'content_block_delta') {
      const block = message.content[event.index], d = event.delta;
      if (d.type === 'text_delta') { block.text += d.text; onText(d.text); }
      else if (d.type === 'thinking_delta') block.thinking += d.thinking;
      else if (d.type === 'signature_delta') block.signature = d.signature;
      else if (d.type === 'input_json_delta') inputs[event.index] = (inputs[event.index] ?? '') + d.partial_json;
    } else if (event.type === 'message_delta') {
      message.stop = event.delta.stop_reason;
      Object.assign(message.usage, event.usage);
    } else if (event.type === 'message_stop') done = true;
    else if (event.type === 'error') throw new Error(event.error?.type === 'overloaded_error' ? 'Claude đang quá tải. Thử lại sau ít phút.' : `Claude báo lỗi: ${event.error?.message ?? 'không rõ'}`);
  };
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) if (line.startsWith('data:')) handle(JSON.parse(line.slice(5)));
  }
  if (!done) throw new Error('Câu trả lời bị ngắt giữa chừng. Thử lại; nếu lặp lại, tăng thời gian chờ của PHP trong aaPanel (App Store > PHP > Configuration > request_terminate_timeout).');
  if (message.stop === 'tool_use') for (const [i, json] of Object.entries(inputs)) message.content[i].input = JSON.parse(json || '{}');
  return message;
}

/** Nếu giữa chừng chuyển sang model dự phòng, bỏ các khối nội bộ trước điểm chuyển như tài liệu API yêu cầu. */
function replayable(content) {
  const cut = content.findLastIndex(b => b.type === 'fallback');
  return content.filter((b, i) => i >= cut || b.type === 'text' || b.type === 'fallback');
}

function runTool(block) {
  try {
    if (!Object.hasOwn(TOOLS, block.name)) throw new Error('Không có công cụ này.');
    return { type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(TOOLS[block.name].run(block.input)) };
  } catch (e) {
    return { type: 'tool_result', tool_use_id: block.id, content: e.message, is_error: true };
  }
}

const PRICES = { 'claude-opus-5-6': [4, 20, 0.2], 'claude-sonnet-5-6': [2, 10, 0.1], 'claude-haiku-5-5': [0.1, 0.5, 0.01] };
function cost(u) {
  const [input, output, cached] = PRICES[session.model] ?? PRICES['claude-opus-5-6'];
  return ((u.input_tokens ?? 0) * input + (u.cache_creation_input_tokens ?? 0) * input * 1.25 + (u.cache_read_input_tokens ?? 0) * cached + (u.output_tokens ?? 0) * output) / 1e6;
}

const MAX_ROUNDS = 12;
async function send(question) {
  const start = messages.length;
  running = new AbortController();
  setBusy(true);
  bubble('user', question);
  const answer = bubble('ai'), status = el('p', { className: 'sub ai-status' }, 'Đang suy nghĩ…'), used = [];
  answer.append(status);
  let spent = 0;
  try {
    messages.push({ role: 'user', content: [{ type: 'text', text: question }] });
    const system = systemPrompt(), tools = toolList();
    for (let turn = 1; ; turn++) {
      let text = '';
      const out = el('div');
      answer.insertBefore(out, status);
      const reply = await ask(system, tools, running.signal, piece => {
        text += piece;
        out.replaceChildren(...markdown(text));
        status.textContent = 'Đang trả lời…';
      });
      spent += cost(reply.usage);
      if (reply.stop === 'refusal') throw new Error('Claude từ chối trả lời câu này. Thử hỏi theo cách khác.');
      if (reply.stop === 'max_tokens') throw new Error('Câu trả lời quá dài nên bị cắt. Thử hỏi hẹp hơn.');
      const content = replayable(reply.content);
      messages.push({ role: 'assistant', content });
      if (reply.stop !== 'tool_use') break;
      if (turn > MAX_ROUNDS) throw new Error('Câu hỏi cần quá nhiều bước. Thử chia nhỏ câu hỏi.');
      const results = [];
      for (const block of content.filter(b => b.type === 'tool_use')) {
        const label = TOOLS[block.name]?.label ?? block.name;
        status.textContent = `${label}…`;
        used.push(label);
        await new Promise(r => setTimeout(r, 30)); // để trình duyệt kịp vẽ trước khi tính nặng
        running.signal.throwIfAborted();
        results.push(runTool(block));
      }
      if (turn === MAX_ROUNDS) results.push({ type: 'text', text: 'Đã đủ số lần tra cứu. Hãy trả lời bằng dữ liệu đang có.' });
      messages.push({ role: 'user', content: results });
      status.textContent = 'Đang suy nghĩ…';
    }
    status.textContent = `${used.length ? `Đã tra: ${[...new Set(used)].join(', ')}. ` : ''}Chi phí ước tính ${spent.toFixed(3).replace('.', ',')} USD.`;
  } catch (e) {
    messages.length = start; // bỏ lượt hỏi dở để hội thoại vẫn hợp lệ
    const stopped = e.name === 'AbortError';
    status.className = stopped ? 'sub ai-status' : 'msg err';
    status.textContent = stopped ? 'Đã dừng.' : e.message;
    if (!stopped && !$('aiInput').value) $('aiInput').value = question;
  }
  running = null;
  setBusy(false);
}

/* ---------- Giao diện ---------- */

/** Markdown tối giản. Chữ luôn được chèn dạng văn bản nên không thể thành HTML. */
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(part => (
    part.startsWith('**') && part.length > 4 ? el('b', {}, part.slice(2, -2))
      : part.startsWith('`') && part.length > 2 ? el('code', {}, part.slice(1, -1)) : part));
}
function markdown(text) {
  const out = [], lines = text.split('\n');
  const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || /^\s*-{3,}\s*$/.test(line)) continue;
    const heading = line.match(/^#{1,6}\s+(.*)/);
    if (heading) { out.push(el('h3', {}, ...inline(heading[1]))); continue; }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(cells(lines[i]));
      i--;
      const [head = [], ...body] = rows;
      out.push(el('div', { className: 'scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, ...head.map(c => el('th', {}, ...inline(c))))),
        el('tbody', {}, ...body.map(r => el('tr', {}, ...r.map(c => el('td', {}, ...inline(c)))))))));
      continue;
    }
    const item = /^\s*([-*]|\d+[.)])\s+(.*)/;
    if (item.test(line)) {
      const list = el(/^\s*\d/.test(line) ? 'ol' : 'ul');
      if (list.tagName === 'OL') list.start = parseInt(line, 10);
      for (; i < lines.length && item.test(lines[i]); i++) list.append(el('li', {}, ...inline(lines[i].match(item)[2])));
      i--;
      out.push(list);
      continue;
    }
    out.push(el('p', {}, ...inline(line)));
  }
  return out;
}

function bubble(who, text) {
  const node = el('div', { className: `ai-${who}` }, ...(text ? [text] : []));
  $('aiLog').append(node);
  node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return node;
}

function setBusy(busy) {
  $('aiSend').textContent = busy ? 'Dừng' : 'Gửi';
  $('aiNew').hidden = busy || !$('aiLog').children.length;
  $('aiIdeas').hidden = busy || $('aiLog').children.length > 0;
}

const IDEAS = [
  'Cầu lô 2 số nào đang chạy dài nhất? Số nào được nhiều cầu chỉ tới?',
  'Nghiên cứu giúp tôi: chọn 20 cầu 2 số tốt nhất năm qua thì 100 kỳ gần đây có còn tốt không?',
  'Số vắng lâu có dễ ra hơn không? Kiểm chứng với mốc 10 và 20 kỳ.',
  'Phân tích kết quả kỳ mới nhất.',
];

export function initAi(allDraws) {
  draws = allDraws;
  $('aiIdeas').append(...IDEAS.map(q => el('button', { onclick: () => send(q) }, q)));
  $('aiForm').onsubmit = e => {
    e.preventDefault();
    if (running) return running.abort();
    const question = $('aiInput').value.trim();
    if (!question) return;
    $('aiInput').value = '';
    send(question);
  };
  $('aiInput').onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); if (!running) $('aiForm').requestSubmit(); }
  };
  $('aiNew').onclick = () => { messages = []; $('aiLog').replaceChildren(); setBusy(false); };
}

/** Kiểm tra quyền mỗi lần mở, vì người dùng có thể vừa đăng nhập ở trang admin. */
export async function showAi() {
  if (running) return;
  const state = $('aiState');
  const link = text => el('a', { href: 'admin.php' }, text);
  try {
    const res = await fetch('admin.php?ai=1', { cache: 'no-store' });
    session = await res.json();
  } catch { session = null; }
  $('aiChat').hidden = !(session?.admin && session.ready);
  if (!session) state.textContent = 'Không kết nối được admin.php.';
  else if (!session.admin) state.replaceChildren('Mục này tốn phí theo lượt hỏi nên chỉ dành cho admin. ', link('Đăng nhập'), ' rồi quay lại đây.');
  else if (!session.ready) state.replaceChildren('Chưa có API key Claude. ', link('Nhập key trong trang admin'), ', mục “AI Claude”.');
  else state.textContent = `Claude tra số liệu của trang này (tới kỳ ${fmtDate(draws[0].date)}) để trả lời và nghiên cứu cầu. AI có thể sai, và không đoán trước được kết quả.`;
}
