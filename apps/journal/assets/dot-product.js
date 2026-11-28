const element = id => document.getElementById('dot-' + id);
const angle = element('theta');
const length = element('size');
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const signed = value => (value < 0 ? '−' : value > 0 ? '+' : '') + format.format(Math.abs(value));

function setPoint(id, xAttribute, yAttribute, x, y) {
  const target = element(id);
  target.setAttribute(xAttribute, x);
  target.setAttribute(yAttribute, y);
}

function draw() {
  const degrees = Number(angle.value);
  const scale = Number(length.value);
  const radians = degrees * Math.PI / 180;
  const cosine = degrees === 90 ? 0 : Math.cos(radians);
  const sine = degrees === 180 ? 0 : Math.sin(radians);
  const component = 4 * cosine;
  const product = scale * component;
  // Both axes on the geometric diagram use 26 SVG units per unit of length.
  const bx = 160 + 26 * component;
  const by = 143 - 104 * sine;
  const ax = 160 + 26 * scale;
  setPoint('b', 'x2', 'y2', bx, by);
  element('a').setAttribute('x2', ax);
  setPoint('label-b', 'x', 'y', bx + (cosine >= 0 ? 7 : -13), by - 6);
  element('label-a').setAttribute('x', ax);
  element('drop').setAttribute('d', 'M' + bx + ' ' + by + 'V143');
  const corner = cosine >= 0 ? -7 : 7;
  element('right').setAttribute('d', 143 - by > 8 && Math.abs(160 - bx) > 8
    ? 'M' + (bx + corner) + ' 143v-7h' + (-corner) : '');
  element('arc').setAttribute('d', degrees > 0
    ? 'M180 143A20 20 0 0 0 ' + (160 + 20 * cosine) + ' ' + (143 - 20 * sine) : '');
  element('bracket').setAttribute('d', 'M160 180H' + bx + ' M160 175v10 M' + bx + ' 175v10');

  const graphX = 40 + 260 * degrees / 180;
  const graphY = 97 - 8 * product;
  element('curve').setAttribute('transform', 'translate(0 97) scale(1 ' + scale + ') translate(0 -97)');
  setPoint('value', 'cx', 'cy', graphX, graphY);
  element('sample').setAttribute('d', 'M' + graphX + ' ' + graphY + 'V161');
  element('degrees').textContent = degrees + '°';
  element('length').textContent = format.format(scale);
  const projectionText = 'Скалярная проекция ' + signed(component) + '.';
  const productText = 'Скалярное произведение ' + signed(product) + '.';
  element('result').textContent = projectionText + ' ' + productText;
  element('plane-desc').textContent = 'Угол ' + degrees + '°. ' + projectionText;
  element('graph-desc').textContent = 'Угол ' + degrees + '°. ' + productText;
}

for (const control of [angle, length]) {
  control.addEventListener('input', draw);
  control.disabled = false;
}
draw();
