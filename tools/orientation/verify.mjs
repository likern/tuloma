// Compare the actual WASM with the independent Python Fraction oracle records.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { loadKernel, exactDeterminant, nextUp, nextDown, OrientationError } from '../../apps/journal/assets/orientation-kernel.js';

const wasm = new URL('../../apps/journal/assets/orientation.wasm', import.meta.url);
const kernel = await loadKernel({bytes: await readFile(wasm)});
const records = JSON.parse(await readFile(process.argv[2], 'utf8'));
const counts = {'fast':0,'adaptive':0,'exact-fallback':0};
function sameNumber(actual,expected,id) { assert.ok(actual === expected, `${id}: ${actual} !== ${expected}`); }
for (const record of records) {
  const {p,q,r,expected,native} = record;
  const result=kernel.evaluate(p,q,r);
  assert.equal(result.sign,expected.sign,record.id);
  assert.equal(result.exact.numerator,expected.exactNumerator,record.id);
  assert.equal(result.exact.denominator,expected.exactDenominator,record.id);
  assert.equal(result.path,native.path,record.id);
  sameNumber(result.value,native.value,record.id);
  sameNumber(Number.isFinite(result.naive)?result.naive:null,native.naive,record.id);
  sameNumber(result.fma,native.fma,record.id);
  assert.equal(result.onSegment,native.onSegment,record.id);
  sameNumber(result.detApprox,expected.roundedDeterminant,record.id);
  if (!result.degenerate) assert.equal(kernel.sideOfLine(p,q,r),expected.sign,record.id);
  counts[result.path]++;
}
assert.equal(nextUp(0),Number.MIN_VALUE);
assert.equal(nextDown(0),-Number.MIN_VALUE);
assert.equal(nextDown(nextUp(1)),1);
assert.throws(()=>kernel.evaluate({x:NaN,y:0},{x:1,y:0},{x:0,y:1}),e=>e.code==='NonFiniteInput');
assert.throws(()=>kernel.sideOfLine({x:0,y:0},{x:0,y:0},{x:1,y:1}),e=>e.code==='CoincidentEndpoints');
assert.equal(kernel.onSegment({x:0,y:0},{x:0,y:0},{x:0,y:0}),true);
console.log(JSON.stringify({status:'passed',wasmCases:records.length,paths:counts,independentOracle:'Python fractions.Fraction'},null,2));
