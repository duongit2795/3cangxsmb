// Lấy kết quả XSMB từ xosoapi.online và gộp vào data/results.json.
// Chạy: XOSO_API_KEY=... node scripts/update.mjs
import { readFile, writeFile } from 'node:fs/promises';

const API = 'https://xosoapi.online/api/v1/vietnam/draws';
const FILE = new URL('../data/results.json', import.meta.url);
const CONFIG = new URL('../data/config.json', import.meta.url);
const PAGE_SIZE = 100;
const PAGE_DELAY = 6500; // gói FREE: 10 request/phút

// [mã giải, số lượng, số chữ số]: tổng cộng 27 số mỗi kỳ
const PRIZES = [['db', 1, 5], ['g1', 1, 5], ['g2', 2, 5], ['g3', 6, 5], ['g4', 4, 4], ['g5', 6, 4], ['g6', 3, 3], ['g7', 4, 2]];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const readJson = async (url, fallback) => {
  try { return JSON.parse(await readFile(url, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
};

/** Trả về [ngày, "27 số cách nhau bởi dấu cách"], hoặc null nếu kỳ quay chưa đủ/sai định dạng. */
export function toRow(draw) {
  const date = String(draw.date).slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const all = [];
  for (const [code, count, len] of PRIZES) {
    const values = draw.prizes?.[code];
    if (!Array.isArray(values) || values.length !== count) return null;
    for (const v of values) {
      if (typeof v !== 'string' || v.length !== len || /\D/.test(v)) return null;
      all.push(v);
    }
  }
  return [date, all.join(' ')];
}

async function fetchPage(page, key) {
  for (let attempt = 1; ; attempt++) {
    let res, problem;
    try {
      res = await fetch(`${API}?region=MB&limit=${PAGE_SIZE}&page=${page}`, {
        headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(60000),
      });
    } catch (e) { problem = `Lỗi mạng: ${e.message}`; }
    if (res?.ok) {
      const body = await res.json();
      if (!Array.isArray(body.data)) throw new Error('API trả về dữ liệu không đúng định dạng.');
      return body;
    }
    if (res) problem = `API trả về lỗi ${res.status}`;
    if (res?.status === 401 || res?.status === 403) throw new Error(`${problem}: API key sai hoặc không có quyền.`);
    if (attempt === 3) throw new Error(`${problem}${res?.status === 429 ? ': đã hết lượt gọi API, thử lại sau.' : ''}`);
    console.log(`${problem}, thử lại...`);
    await sleep(res?.status === 429 ? 61000 : 5000);
  }
}

async function main() {
  const key = process.env.XOSO_API_KEY?.trim();
  if (!key) throw new Error('Thiếu API key. Vào Settings > Secrets and variables > Actions, tạo secret XOSO_API_KEY.');

  const config = await readJson(CONFIG, {});
  const old = await readJson(FILE, { historyFrom: null, draws: [] });
  const days = Math.min(Math.max(Number(config.historyDays) || 3650, 30), 10000);
  const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const complete = old.historyFrom !== null && old.historyFrom <= cutoff;
  const draws = new Map(old.draws);
  const skipped = [];
  let error = null;

  try {
    for (let page = 1; ; page++) {
      const { data, meta } = await fetchPage(page, key);
      const last = data.at(-1);
      const lastDate = String(last?.date).slice(0, 10);
      // Lịch sử đã đủ thì chỉ cần lấy tới khi gặp kỳ đã có.
      const overlaps = complete && draws.has(lastDate);
      for (const d of data) {
        const row = toRow(d);
        if (row) draws.set(...row); else skipped.push(String(d.date).slice(0, 10));
      }
      console.log(`Trang ${page}: ${data.length} kỳ, tới ${lastDate}`);
      if (!last || overlaps || lastDate <= cutoff || page >= (meta?.last_page ?? Infinity)) break;
      await sleep(PAGE_DELAY);
    }
  } catch (e) { error = e; }

  const sorted = [...draws].filter(([d]) => d >= cutoff).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  // historyFrom = null: lần tải này dở dang, lần sau sẽ tải lại toàn bộ.
  const historyFrom = error ? (sorted.length === old.draws.length ? old.historyFrom : null)
    : complete ? old.historyFrom : cutoff;
  const changed = JSON.stringify(sorted) !== JSON.stringify(old.draws);
  if (changed || historyFrom !== old.historyFrom) {
    const lines = sorted.map(r => JSON.stringify(r)).join(',\n');
    await writeFile(FILE, `{"updatedAt":"${new Date().toISOString()}","historyFrom":${JSON.stringify(historyFrom)},"draws":[\n${lines}\n]}\n`);
  }
  if (skipped.length) console.log(`Bỏ qua ${skipped.length} kỳ chưa đủ giải: ${skipped.slice(0, 20).join(', ')}`);
  console.log(`${changed ? 'Đã cập nhật' : 'Không có dữ liệu mới'}. Tổng ${sorted.length} kỳ, mới nhất ${sorted[0]?.[0] ?? '-'}.`);
  if (error) throw error;
}

main().catch(e => {
  console.log(`::error::${e.message}`);
  process.exitCode = 1;
});
