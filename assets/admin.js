const $ = id => document.getElementById(id);
const csrf = document.querySelector('meta[name=csrf]').content;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = iso => iso.slice(0, 10).split('-').reverse().join('/');

function say(node, text, kind = '') {
  node.className = `msg ${kind}`;
  node.textContent = text;
}

async function post(action, body = new FormData()) {
  body.set('action', action);
  body.set('csrf', csrf);
  const res = await fetch('admin.php', { method: 'POST', body });
  const data = await res.json().catch(() => { throw new Error(`Máy chủ trả về lỗi ${res.status}. Xem log PHP trong aaPanel.`); });
  if (!data.ok) throw new Error(data.error);
  return data;
}

for (const form of document.querySelectorAll('form[data-action]')) {
  form.onsubmit = async e => {
    e.preventDefault();
    const msg = form.querySelector('.msg'), button = form.querySelector('button');
    button.disabled = true;
    say(msg, 'Đang xử lý…');
    try {
      await post(form.dataset.action, new FormData(form));
      if (!form.dataset.done) return location.reload();
      if ('reset' in form.dataset) form.reset();
      say(msg, form.dataset.done, 'ok');
    } catch (err) { say(msg, err.message, 'err'); }
    button.disabled = false;
  };
}

async function run(button, msg, task) {
  button.disabled = true;
  try { await task(); } catch (err) { say(msg, err.message, 'err'); }
  button.disabled = false;
}

if ($('data')) {
  $('logout').onclick = () => post('logout').finally(() => location.reload());

  $('data').onclick = () => run($('data'), $('dataMsg'), async () => {
    let added = 0;
    for (let page = 1; ; page++) {
      say($('dataMsg'), page === 1 ? 'Đang lấy kết quả…' : `Đang tải lịch sử, trang ${page}. Giữ trang này mở…`);
      const body = new FormData();
      body.set('page', page);
      const r = await post('data', body);
      added += r.added;
      if (r.latest) $('dataInfo').textContent = `Kỳ mới nhất: ${fmtDate(r.latest)}. Đang có ${r.total.toLocaleString('vi-VN')} kỳ.`;
      if (!r.more) break;
      await sleep(6500); // gói FREE: 10 request/phút
    }
    say($('dataMsg'), added > 0 ? `Đã thêm ${added} kỳ.` : 'Đã là kết quả mới nhất.', 'ok');
  });

  $('code').onclick = () => run($('code'), $('codeMsg'), async () => {
    say($('codeMsg'), 'Đang tải code từ GitHub…');
    await post('code');
    say($('codeMsg'), 'Update xong. Đang tải lại trang…', 'ok');
    await sleep(1200);
    location.reload();
  });

  post('check').then(
    r => { $('codeInfo').textContent = r.new ? `Có bản mới (${fmtDate(r.date)}): ${r.message}` : 'Đang dùng bản mới nhất.'; },
    err => { $('codeInfo').textContent = err.message; },
  );
}
