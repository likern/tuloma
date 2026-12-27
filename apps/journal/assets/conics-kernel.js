// Integer homogeneous coordinates keep the pencil exact, including Z = 0.
// Q = ax² + bxy + cy² + dx + ey + f. Only the SVG view needs Number.
export const models = {
  circle:    {coeffs: [1n, 0n,  1n, 0n,  0n, -1n], base: [-1n, 0n]},
  ellipse:   {coeffs: [1n, 0n,  4n, 0n,  0n, -4n], base: [-2n, 0n]},
  parabola:  {coeffs: [1n, 0n,  0n, 0n, -1n,  0n], base: [ 0n, 0n]},
  hyperbola: {coeffs: [1n, 0n, -1n, 0n,  0n, -1n], base: [-1n, 0n]},
};

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

function reduce(n, d) {
  if (d === 0n) throw new RangeError('Знаменатель не может быть нулём.');
  const divisor = d < 0n ? -gcd(n, d) : gcd(n, d);
  return [n / divisor, d / divisor];
}

export function parseFraction(text) {
  const value = text.trim().replaceAll('−', '-');
  const parts = /^([+-]?\d{1,48})(?:\s*\/\s*([+-]?\d{1,48}))?$/.exec(value);
  if (!parts) throw new Error('Введите целое число или дробь вида −3/5, до 48 цифр в каждой части.');
  return reduce(BigInt(parts[1]), BigInt(parts[2] ?? '1'));
}

export function formatFraction(n, d) {
  const [a, b] = reduce(n, d);
  return b === 1n ? String(a) : `${a}/${b}`;
}

// The first nonzero coordinate is positive. Z may be negative.
function primitive(coords) {
  let divisor = coords.reduce(gcd, 0n);
  if (!divisor) throw new RangeError('Однородные координаты не могут все быть нулевыми.');
  if (coords.find(x => x !== 0n) < 0n) divisor = -divisor;
  return coords.map(x => x / divisor);
}

export function fromAffine(x, y) {
  const [xn, xd] = parseFraction(x);
  const [yn, yd] = parseFraction(y);
  return primitive([xn * yd, yn * xd, xd * yd]);
}

// det(2M), where F(X,Y,Z) = [X,Y,Z] M [X,Y,Z]ᵀ. Scaling clears halves.
function determinant([a, b, c, d, e, f]) {
  return 2n*a*(4n*c*f - e*e) - b*(2n*b*f - d*e) + d*(b*e - 2n*c*d);
}

export function classify(coeffs) {
  const [a, b, c, d, e, f] = coeffs;
  if (!a && !b && !c) throw new Error('Для коники нужен хотя бы один член второй степени.');
  const det = determinant(coeffs);
  const delta = b*b - 4n*a*c;
  let kind;
  if (det) {
    if (delta > 0n) kind = 'гипербола';
    else if (!delta) kind = 'парабола';
    else if (a*det > 0n) kind = 'мнимый эллипс (нет вещественных точек)';
    else kind = a === c && !b ? 'окружность' : 'эллипс';
  } else if (delta > 0n) kind = 'две пересекающиеся прямые';
  else if (delta < 0n) kind = 'точка';
  else {
    // Rank-one quadratic part. Intersect with a transversal coordinate axis.
    const disc = a ? d*d - 4n*a*f : e*e - 4n*c*f;
    if (!disc) kind = 'двойная прямая';
    else kind = disc > 0n ? 'две параллельные прямые' : 'мнимые параллельные прямые (нет вещественных точек)';
  }
  return {det, delta, kind};
}

function evaluate([a, b, c, d, e, f], x, y, z) {
  return a*x*x + b*x*y + c*y*y + d*x*z + e*y*z + f*z*z;
}

function gradient({coeffs, base: [p, q]}) {
  if (!determinant(coeffs)) throw new Error('Для этого построения требуется невырожденная коника.');
  if (evaluate(coeffs, p, q, 1n)) throw new Error('Базовая точка не лежит на конике.');
  const [a, b, c, d, e] = coeffs;
  return [2n*a*p + b*q + d, b*p + 2n*c*q + e];
}

export function forward(model, direction) {
  const [p, q] = model.base;
  const [gx, gy] = gradient(model);
  const [u, v] = primitive(direction);
  const A = evaluate(model.coeffs, u, v, 0n);
  const L = gx*u + gy*v;
  // Q(P+s(u,v)) = s(L+sA). Homogenize instead of dividing by A.
  const xyz = primitive([p*A - u*L, q*A - v*L, A]);
  return {uv: [u, v], xyz, A, L};
}

export function inverse(model, [X, Y, Z]) {
  const [p, q] = model.base;
  const [gx, gy] = gradient(model);
  if (!X && !Y && !Z) throw new Error('Тройка [0:0:0] не задаёт точку.');
  if (evaluate(model.coeffs, X, Y, Z)) throw new Error('Точка не лежит на выбранной конике.');
  const u = X - p*Z, v = Y - q*Z;
  // At P the secant is replaced by the tangent, orthogonal to the gradient.
  return primitive(u || v ? [u, v] : [-gy, gx]);
}
