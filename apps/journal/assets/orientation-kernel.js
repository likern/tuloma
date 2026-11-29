// One Rust/WASM predicate for every demonstration. BigInt below is an
// independent exact *display/reference* expression, not a replacement for WASM.
const decoder = new DataView(new ArrayBuffer(8));
const PATHS = ['fast', 'adaptive', 'exact-fallback'];

export class OrientationError extends Error {
  constructor(code) { super(code); this.name = 'OrientationError'; this.code = code; }
}

function coordinates(p, q, r) {
  const values = [p.x, p.y, q.x, q.y, r.x, r.y];
  if (!values.every(v => typeof v === 'number' && Number.isFinite(v))) {
    throw new OrientationError('NonFiniteInput');
  }
  return values;
}

function dyadic(value) {
  decoder.setFloat64(0, value, false);
  const bits = decoder.getBigUint64(0, false);
  const raw = Number((bits >> 52n) & 2047n);
  const fraction = bits & ((1n << 52n) - 1n);
  let n = raw === 0 ? fraction : (1n << 52n) | fraction;
  if (bits >> 63n) n = -n;
  return { n, e: raw === 0 ? -1074 : raw - 1023 - 52 };
}

function exactDyadic(p, q, r) {
  const parts = coordinates(p, q, r).map(dyadic);
  const nonzero = parts.filter(v => v.n !== 0n);
  const exponent = nonzero.length ? Math.min(...nonzero.map(v => v.e)) : 0;
  const values = parts.map(v => v.n === 0n ? 0n : v.n << BigInt(v.e - exponent));
  const [px, py, qx, qy, rx, ry] = values;
  let n = (qx-px)*(ry-py) - (qy-py)*(rx-px);
  let e = 2 * exponent;
  if (n === 0n) return { n: 0n, e: 0 };
  while ((n & 1n) === 0n) { n >>= 1n; e++; }
  return { n, e };
}

function fractionResult({ n, e }) {
  const numerator = e >= 0 ? n << BigInt(e) : n;
  const denominator = e >= 0 ? 1n : 1n << BigInt(-e);
  return {
    numerator: numerator.toString(), denominator: denominator.toString(),
    text: denominator === 1n ? numerator.toString() : `${numerator}/${denominator}`,
  };
}

export function exactDeterminant(p, q, r) { return fractionResult(exactDyadic(p, q, r)); }

export function naiveDeterminant(p, q, r) {
  const [px, py, qx, qy, rx, ry] = coordinates(p, q, r);
  return (qx-px)*(ry-py) - (qy-py)*(rx-px);
}

function roundShift(n, shift) {
  if (shift <= 0) return n << BigInt(-shift);
  const s = BigInt(shift), head = n >> s, tail = n - (head << s), half = 1n << (s-1n);
  return head + (tail > half || (tail === half && (head & 1n) !== 0n) ? 1n : 0n);
}

// Round the exact dyadic for numerical display, with ties to even. The exact
// sign remains separate when a nonzero value underflows to zero.
function dyadicNumber({ n, e }) {
  if (n === 0n) return 0;
  const sign = n < 0n ? -1 : 1;
  if (n < 0n) n = -n;
  const length = n.toString(2).length;
  const exponent = length - 1 + e;
  if (exponent > 1023) return null;
  if (exponent < -1022) {
    const units = roundShift(n, -(e + 1074));
    return sign * Number(units) * Number.MIN_VALUE;
  }
  const mantissa = roundShift(n, length - 53);
  const value = sign * (Number(mantissa) / 2**52) * 2**exponent;
  return Number.isFinite(value) ? value : null;
}

export function nextUp(value) {
  if (Number.isNaN(value) || value === Infinity) return value;
  if (value === 0) return Number.MIN_VALUE;
  decoder.setFloat64(0, value, false);
  decoder.setBigUint64(0, decoder.getBigUint64(0, false) + (value > 0 ? 1n : -1n), false);
  return decoder.getFloat64(0, false);
}

export function nextDown(value) { return -nextUp(-value); }

function nullable(value) { return Number.isFinite(value) ? value : null; }

export function createKernel(exports) {
  const expected = ['orientation_sign', 'orientation_path', 'orientation_value',
    'orientation_naive', 'orientation_fma', 'orientation_on_segment', 'orientation_line_side',
    'orientation_naive_left', 'orientation_naive_right'];
  if (!expected.every(name => typeof exports[name] === 'function')) {
    throw new OrientationError('UnsupportedWasmContract');
  }
  return Object.freeze({
    evaluate(p, q, r) {
      const args = coordinates(p,q,r);
      const sign = exports.orientation_sign(...args);
      if (![-1,0,1].includes(sign)) throw new OrientationError('NonFiniteInput');
      const path = PATHS[exports.orientation_path(...args)];
      if (!path) throw new OrientationError('UnsupportedWasmContract');
      const exact = exactDyadic(p,q,r);
      const detApprox = dyadicNumber(exact);
      const areaApprox = dyadicNumber({n:exact.n, e:exact.e-1});
      const dx = q.x-p.x, dy = q.y-p.y;
      const length = Math.hypot(dx,dy);
      const degenerate = p.x === q.x && p.y === q.y;
      const metricDetAvailable = detApprox !== null && !(detApprox === 0 && exact.n !== 0n);
      return {
        sign, path, value: nullable(exports.orientation_value(...args)),
        naive: exports.orientation_naive(...args),
        naiveProducts: {left: exports.orientation_naive_left(...args), right: exports.orientation_naive_right(...args)},
        fma: nullable(exports.orientation_fma(...args)),
        exact: fractionResult(exact), detApprox, areaApprox,
        signedDistance: !degenerate && Number.isFinite(length) && metricDetAvailable ? nullable(detApprox/length) : null,
        verticalGap: dx !== 0 && Number.isFinite(dx) && metricDetAvailable ? nullable(detApprox/dx) : null,
        side: sign > 0 ? 'left' : sign < 0 ? 'right' : 'collinear',
        onSegment: exports.orientation_on_segment(...args) === 1,
        degenerate,
      };
    },
    sideOfLine(p,q,r) {
      const value = exports.orientation_line_side(...coordinates(p,q,r));
      if (value === 2) throw new OrientationError('NonFiniteInput');
      if (value === 3) throw new OrientationError('CoincidentEndpoints');
      return value;
    },
    onSegment(p,q,r) { return exports.orientation_on_segment(...coordinates(p,q,r)) === 1; },
  });
}

let defaultKernel;
export async function loadKernel(options = {}) {
  if (options.bytes) {
    const { instance } = await WebAssembly.instantiate(options.bytes, {});
    return createKernel(instance.exports);
  }
  if (defaultKernel && !options.url) return defaultKernel;
  const job = (async () => {
    const response = await fetch(options.url ?? new URL('./orientation.wasm', import.meta.url));
    if (!response.ok) throw new Error(`Orientation WASM: HTTP ${response.status}`);
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
    return createKernel(instance.exports);
  })();
  if (!options.url) defaultKernel = job.catch(error => { defaultKernel = undefined; throw error; });
  return options.url ? job : defaultKernel;
}

export async function loadCases(url = new URL('./orientation-cases.json', import.meta.url)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Orientation cases: HTTP ${response.status}`);
  return response.json();
}
