// Các hàm giao diện dùng chung.
export const $ = id => document.getElementById(id);
export const nf = new Intl.NumberFormat('vi-VN');

/** Tạo phần tử; chuỗi luôn được chèn dạng văn bản. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
export const row = (...cells) => el('tr', {}, ...cells.map(c => el('td', {}, c)));
export const num = n => el('span', { className: 'num' }, n);
/** Giải đặc biệt với 3 càng tô đỏ. */
export const special = n => el('span', {}, n.slice(0, -3), el('span', { className: 'tail' }, n.slice(-3)));
export const pct = x => `${(x * 100).toFixed(1).replace('.', ',')}%`;
