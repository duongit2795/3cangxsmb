import { MODES, fmtDate } from './stats.js';

const $ = id => document.getElementById(id);
const WORKFLOW = 'update.yml', CONFIG = 'data/config.json', STORE = 'xsmb-admin';
const SECTIONS = {
  result: 'Kết quả và bảng lô tô', lookup: 'Tra cứu một số', gan: 'Lâu chưa ra nhất', freq: 'Ra nhiều nhất',
  digits: 'Tần suất từng chữ số', matrix: 'Bảng tần suất 00–99', history: 'Giải đặc biệt các kỳ gần đây',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
let auth = null, branch = 'main', config = {};

function say(id, text, kind = '', link) {
  const node = $(id);
  node.className = `msg ${kind}`;
  node.replaceChildren(text);
  if (link) node.append(' ', Object.assign(document.createElement('a'), { href: link, target: '_blank', rel: 'noopener', textContent: 'Xem trên GitHub' }));
}

async function gh(path, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${auth.repo}${path}`, {
    cache: 'no-store', ...options,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${auth.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (res.ok) return res.status === 204 ? null : res.json();
  const messages = {
    401: 'Token sai hoặc đã hết hạn.',
    403: 'Token thiếu quyền. Cần Actions và Contents: Read and write.',
    404: 'Không tìm thấy. Kiểm tra tên repository, quyền của token, và file workflow trên nhánh mặc định.',
    409: 'Cài đặt vừa được thay đổi ở nơi khác. Tải lại trang rồi thử lại.',
  };
  throw new Error(messages[res.status] ?? `GitHub trả về lỗi ${res.status}.`);
}

const encode = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function connect() {
  const repo = await gh('');
  // Đọc repo công khai không cần quyền, nên thử cả quyền Actions.
  await gh(`/actions/workflows/${WORKFLOW}`);
  branch = repo.default_branch;
  $('secretLink').href = `https://github.com/${auth.repo}/settings/secrets/actions`;
  $('pagesLink').href = `https://github.com/${auth.repo}/settings/pages`;
  $('pagesState').textContent = repo.has_pages ? '(đã bật)' : '(chưa bật)';
  const file = await gh(`/contents/${CONFIG}?ref=${encodeURIComponent(branch)}`);
  config = JSON.parse(decode(file.content));
  fillConfig();
  $('login').hidden = true;
  $('panel').hidden = false;
  await showData();
}

async function showData() {
  // Lấy dòng đầu của file kết quả trên GitHub, không phụ thuộc bản Pages đã deploy.
  try {
    const res = await fetch(`https://api.github.com/repos/${auth.repo}/contents/data/results.json?ref=${encodeURIComponent(branch)}`, {
      cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${auth.token}` },
    });
    if (!res.ok) throw 0;
    const data = await res.json();
    $('dataInfo').textContent = `Kỳ mới nhất: ${fmtDate(data.draws[0][0])}. Đang có ${data.draws.length.toLocaleString('vi-VN')} kỳ.`;
  } catch { $('dataInfo').textContent = 'Chưa có dữ liệu.'; }
}

function fillConfig() {
  const f = $('configForm').elements;
  f.title.value = config.title ?? '';
  f.notice.value = config.notice ?? '';
  f.defaultMode.value = config.defaultMode ?? '3cang';
  f.defaultRange.value = config.defaultRange ?? 100;
  f.historyDays.value = config.historyDays ?? 3650;
  for (const key in SECTIONS) f[`s_${key}`].checked = config.sections?.[key] !== false;
}

$('configForm').defaultMode.append(...Object.entries(MODES).map(([k, m]) => new Option(m.label, k)));
$('sections').append(...Object.entries(SECTIONS).map(([key, name]) => {
  const label = Object.assign(document.createElement('label'), { className: 'check' });
  label.append(Object.assign(document.createElement('input'), { type: 'checkbox', name: `s_${key}` }), name);
  return label;
}));

$('loginForm').onsubmit = async e => {
  e.preventDefault();
  auth = { repo: $('repo').value.trim(), token: $('token').value.trim() };
  say('loginMsg', 'Đang kiểm tra…');
  try {
    await connect();
    ($('remember').checked ? localStorage : sessionStorage).setItem(STORE, JSON.stringify(auth));
    $('token').value = '';
    say('loginMsg', '');
  } catch (err) { say('loginMsg', err.message, 'err'); }
};

$('logout').onclick = () => {
  localStorage.removeItem(STORE);
  sessionStorage.removeItem(STORE);
  location.reload();
};

$('update').onclick = async () => {
  const button = $('update');
  button.disabled = true;
  let link;
  try {
    say('updateMsg', 'Đang gửi yêu cầu…');
    const list = `/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=1`;
    const before = (await gh(list)).workflow_runs[0]?.id;
    await gh(`/actions/workflows/${WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: branch }) });

    let run;
    for (let i = 0; i < 20 && !run; i++) {
      await sleep(3000);
      const latest = (await gh(list)).workflow_runs[0];
      if (latest && latest.id !== before) run = latest;
    }
    if (!run) throw new Error('Đã gửi yêu cầu nhưng chưa thấy GitHub chạy. Xem tab Actions của repository.');
    link = run.html_url;
    const start = Date.now();
    while (run.status !== 'completed') {
      say('updateMsg', `${run.status === 'in_progress' ? 'Đang lấy dữ liệu và xuất bản' : 'Đang chờ GitHub'}… ${Math.round((Date.now() - start) / 1000)} giây`, '', link);
      await sleep(5000);
      run = await gh(`/actions/runs/${run.id}`);
    }
    await showData();
    if (run.conclusion !== 'success') throw new Error('Update bị lỗi. Kiểm tra secret XOSO_API_KEY và số lượt gọi API còn lại.');
    const { has_pages } = await gh('');
    if (has_pages) say('updateMsg', 'Đã cập nhật xong.', 'ok', link);
    else say('updateMsg', 'Đã lưu dữ liệu, nhưng GitHub Pages chưa bật nên trang chưa được xuất bản.', 'err', link);
  } catch (err) { say('updateMsg', err.message, 'err', link); }
  button.disabled = false;
};

$('configForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target.elements, button = e.submitter;
  button.disabled = true;
  say('configMsg', 'Đang lưu…');
  try {
    const next = {
      ...config,
      title: f.title.value.trim(), notice: f.notice.value.trim(), defaultMode: f.defaultMode.value,
      defaultRange: +f.defaultRange.value, historyDays: +f.historyDays.value,
      sections: Object.fromEntries(Object.keys(SECTIONS).map(k => [k, f[`s_${k}`].checked])),
    };
    const { sha } = await gh(`/contents/${CONFIG}?ref=${encodeURIComponent(branch)}`);
    await gh(`/contents/${CONFIG}`, {
      method: 'PUT',
      body: JSON.stringify({ message: 'Cập nhật cài đặt trang', content: encode(JSON.stringify(next, null, 2) + '\n'), sha, branch }),
    });
    config = next;
    say('configMsg', 'Đã lưu. Trang sẽ đổi sau khoảng 1 phút.', 'ok');
  } catch (err) { say('configMsg', err.message, 'err'); }
  button.disabled = false;
};

const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'duongit2795';
$('repo').value = `${owner}/${location.hostname.endsWith('.github.io') && location.pathname.split('/')[1] || '3cangxsmb'}`;
const saved = localStorage.getItem(STORE) ?? sessionStorage.getItem(STORE);
if (saved) {
  auth = JSON.parse(saved);
  $('repo').value = auth.repo;
  say('loginMsg', 'Đang đăng nhập…');
  connect().then(() => say('loginMsg', ''), err => say('loginMsg', err.message, 'err'));
}
