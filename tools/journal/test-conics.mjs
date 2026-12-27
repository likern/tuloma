// Run from any directory with node tools/journal/test-conics.mjs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
  models, parseFraction, formatFraction, fromAffine, classify, forward, inverse,
} from '../../apps/journal/assets/conics-kernel.js';

const reference = fileURLToPath(new URL(
  '../../packages/tuloma-reference/src/tuloma_reference/conics.py', import.meta.url,
));
const cases = JSON.parse(execFileSync(process.env.PYTHON || 'python3',
  ['-B', reference, '--cases'], {encoding: 'utf8'}));
assert.deepEqual(new Set(cases.map(c => c.id)), new Set(Object.keys(models)));
for (const {id, uv, xyz} of cases) {
  const model = models[id];
  const direction = uv.map(BigInt), point = xyz.map(BigInt);
  const result = forward(model, direction);
  assert.deepEqual(result.xyz, point, `${id}, direction [${uv}]`);
  assert.deepEqual(inverse(model, point), direction);
  assert.deepEqual(forward(model, direction.map(n => -7n*n)), result);
  assert.deepEqual(inverse(model, point.map(n => -13n*n)), direction);
}

const {circle, ellipse, parabola, hyperbola} = models;
assert.deepEqual(forward(circle, [2n, 1n]), {
  uv: [2n, 1n], xyz: [3n, 4n, 5n], A: 5n, L: -4n,
});
assert.deepEqual(inverse(circle, fromAffine('-1', '0')), [0n, 1n]);
assert.deepEqual(inverse(ellipse, fromAffine('0', '-1')), [2n, -1n]);
assert.deepEqual(forward(parabola, [0n, 1n]).xyz, [0n, 1n, 0n]);
assert.deepEqual(inverse(parabola, [0n, 0n, 1n]), [1n, 0n]);
assert.deepEqual(forward(hyperbola, [1n, -1n]).xyz, [1n, -1n, 0n]);
const n = 2n**54n;
assert.equal(forward(hyperbola, [n, n+1n]).A, -2n*n-1n); // binary64 would give zero.

// (x+y-3)² + (y-1)² = 1, and xy = 1. Check a sloping tangent and both axes.
const tilted = {coeffs: [1n, 2n, 2n, -6n, -8n, 9n], base: [1n, 1n]};
assert.deepEqual(inverse(tilted, [1n, 1n, 1n]), [1n, -1n]);
assert.deepEqual(forward(tilted, [0n, 1n]).xyz, [1n, 2n, 1n]);
const xy = {coeffs: [0n, 1n, 0n, 0n, 0n, -1n], base: [1n, 1n]};
for (const uv of [[1n, 0n], [0n, 1n]]) {
  assert.deepEqual(forward(xy, uv).xyz, [...uv, 0n]);
  assert.deepEqual(inverse(xy, [...uv, 0n]), uv);
}

assert.deepEqual(fromAffine(' −6 / 10 ', '+12/15'), [3n, -4n, -5n]);
assert.deepEqual(parseFraction('1/-4'), [-1n, 4n]);
assert.equal(formatFraction(0n, -7n), '0');
assert.equal(formatFraction(-12n, -3n), '4');
assert.equal(formatFraction(-10n, 15n), '-2/3');
const large = '9'.repeat(48);
assert.deepEqual(parseFraction(large), [BigInt(large), 1n]);
for (const bad of ['', '1/0', '1/', './1', '0.1', '1e1', '1/2/3', large+'9', '1/'+large+'9']) {
  assert.throws(() => parseFraction(bad), Error);
}
assert.throws(() => formatFraction(1n, 0n), RangeError);
assert.throws(() => forward(circle, [0n, 0n]), RangeError);
assert.throws(() => inverse(circle, [0n, 0n, 0n]), /0:0:0/);
assert.throws(() => inverse(circle, [1n, 0n, 0n]), /не лежит/);
assert.throws(() => forward({...circle, base: [0n, 0n]}, [1n, 0n]), /Базовая/);
assert.throws(() => forward({...xy, coeffs: [0n, 1n, 0n, 0n, 0n, 0n]}, [1n, 0n]), /невырожденная/);

assert.deepEqual(classify(circle.coeffs), {kind: 'окружность', det: -8n, delta: -4n});
assert.throws(() => classify([0n, 0n, 0n, 1n, 1n, 0n]), /второй степени/);
for (const [coeffs, label] of [
  [tilted.coeffs, 'эллипс'],
  [parabola.coeffs, 'парабола'],
  [xy.coeffs, 'гипербола'],
  [[1n, 0n, 1n, 0n, 0n, 1n], 'мнимый эллипс'],
  [[1n, 0n, 1n, -2n, 4n, 5n], 'точка'],
  [[0n, 1n, 0n, 0n, 0n, 0n], 'две пересекающиеся прямые'],
  [[1n, 2n, 1n, 2n, 2n, 1n], 'двойная прямая'],
  [[0n, 0n, 1n, 0n, 0n, -1n], 'две параллельные прямые'],
  [[1n, 2n, 1n, 0n, 0n, 1n], 'мнимые параллельные прямые'],
]) {
  for (const scale of [1n, -n]) {
    assert.ok(classify(coeffs.map(x => scale*x)).kind.startsWith(label), label);
  }
}
console.log(`Conics OK: ${cases.length} Python Fraction vectors, projective scaling, exceptions, parsing and real types.`);
