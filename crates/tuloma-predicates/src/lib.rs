//! Orientation of the *stored* coordinates, not of uncertain physical points.
//!
//! Finite binary64 inputs are supported. A deliberately conservative exponent
//! profile permits the adaptive `robust = 1.2.0` algorithm; all other finite
//! inputs use an exact dyadic BigInt evaluation. See `docs/orientation-api.md`
//! for the arithmetic assumptions and the range proof.
//!
//! The floating-point value in [`Evaluation`] is only a sign carrier. It is
//! neither a correctly rounded determinant nor an area/distance API.

use num_bigint::{BigInt, Sign};
use num_traits::{ToPrimitive, Zero};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point2 {
    pub x: f64,
    pub y: f64,
}

impl Point2 {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(i32)]
pub enum Orientation {
    Clockwise = -1,
    Collinear = 0,
    Counterclockwise = 1,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OrientationError {
    NonFiniteInput,
    CoincidentEndpoints,
}

impl std::fmt::Display for OrientationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::NonFiniteInput => "NonFiniteInput",
            Self::CoincidentEndpoints => "CoincidentEndpoints",
        })
    }
}

impl std::error::Error for OrientationError {}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(i32)]
pub enum EvaluationPath {
    Fast = 0,
    Adaptive = 1,
    ExactFallback = 2,
}

impl EvaluationPath {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Fast => "fast",
            Self::Adaptive => "adaptive",
            Self::ExactFallback => "exact-fallback",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Evaluation {
    pub orientation: Orientation,
    /// Only a sign carrier from the bounded robust algorithm. No value is
    /// fabricated when the exact fallback is used.
    pub value: Option<f64>,
    pub path: EvaluationPath,
}

/// An exact number `numerator * 2^exponent` (canonical except at zero).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Dyadic {
    pub numerator: BigInt,
    pub exponent: i32,
}

impl Dyadic {
    pub fn orientation(&self) -> Orientation {
        match self.numerator.sign() {
            Sign::Minus => Orientation::Clockwise,
            Sign::NoSign => Orientation::Collinear,
            Sign::Plus => Orientation::Counterclockwise,
        }
    }

    /// A numerical display estimate, separate from the exact sign contract.
    /// Returns None when the result overflows. A tiny exact value can round
    /// to zero. Do not classify orientation using this estimate.
    pub fn to_f64_approx(&self) -> Option<f64> {
        if self.numerator.is_zero() {
            return Some(0.0);
        }
        let bits = self.numerator.bits();
        let shift = bits.saturating_sub(53) as usize;
        let mantissa = (&self.numerator >> shift).to_f64()?;
        let exponent = self.exponent + shift as i32;
        // Split the power to avoid intermediate overflow of 2^exponent.
        let first = exponent.clamp(-1022, 1023);
        let value = (mantissa * 2.0_f64.powi(first)) * 2.0_f64.powi(exponent - first);
        value.is_finite().then_some(value)
    }
}

const PROFILE_MIN: f64 = 7.888_609_052_210_118e-31; // 2^-100
const PROFILE_MAX: f64 = 1.267_650_600_228_229_4e30; // 2^100
const FILTER_THETA: f64 = 3.330_669_062_177_372_2e-16;

fn validate(points: [Point2; 3]) -> Result<(), OrientationError> {
    if points.iter().all(|p| p.x.is_finite() && p.y.is_finite()) {
        Ok(())
    } else {
        Err(OrientationError::NonFiniteInput)
    }
}

/// Conservative arithmetic profile. This is not a restriction on the public
/// exact-orientation API, because other finite coordinates use BigInt.
pub fn in_adaptive_profile(p: Point2, q: Point2, r: Point2) -> bool {
    [p.x, p.y, q.x, q.y, r.x, r.y]
        .into_iter()
        .all(|v| v == 0.0 || (v.abs() >= PROFILE_MIN && v.abs() <= PROFILE_MAX))
}

fn orientation_from_non_nan(value: f64) -> Orientation {
    debug_assert!(!value.is_nan());
    if value > 0.0 {
        Orientation::Counterclockwise
    } else if value < 0.0 {
        Orientation::Clockwise
    } else {
        Orientation::Collinear
    }
}

/// Textbook expression, intentionally without an error filter.
pub fn det_naive(p: Point2, q: Point2, r: Point2) -> f64 {
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
}

/// Intentionally naive one-FMA variant. This is an educational counterexample,
/// NOT a robust predicate. The second product is rounded before the FMA.
pub fn det_one_fma(p: Point2, q: Point2, r: Point2) -> f64 {
    let ax = q.x - p.x;
    let ay = q.y - p.y;
    let bx = r.x - p.x;
    let by = r.y - p.y;
    ax.mul_add(by, -(ay * bx))
}

/// Exact determinant for the entire i32 input domain. Cast *before* subtracting.
pub fn det_i32(p: [i32; 2], q: [i32; 2], r: [i32; 2]) -> i128 {
    let ax = i128::from(q[0]) - i128::from(p[0]);
    let ay = i128::from(q[1]) - i128::from(p[1]);
    let bx = i128::from(r[0]) - i128::from(p[0]);
    let by = i128::from(r[1]) - i128::from(p[1]);
    ax * by - ay * bx
}

/// Decode a finite f64 exactly, including subnormals and signed zero.
fn decompose(value: f64) -> (BigInt, i32) {
    let bits = value.to_bits();
    let raw_exp = ((bits >> 52) & 0x7ff) as i32;
    let fraction = bits & ((1_u64 << 52) - 1);
    let (mantissa, exponent) = if raw_exp == 0 {
        (fraction, -1074)
    } else {
        ((1_u64 << 52) | fraction, raw_exp - 1023 - 52)
    };
    let mut integer = BigInt::from(mantissa);
    if bits >> 63 != 0 {
        integer = -integer;
    }
    (integer, exponent)
}

/// Independent exact dyadic expression, used outside the adaptive profile and
/// exposed as a readable reference. No floating-point arithmetic after decoding.
pub fn det_exact(p: Point2, q: Point2, r: Point2) -> Result<Dyadic, OrientationError> {
    validate([p, q, r])?;
    let parts = [p.x, p.y, q.x, q.y, r.x, r.y].map(decompose);
    let exponent = parts
        .iter()
        .filter(|(n, _)| !n.is_zero())
        .map(|(_, e)| *e)
        .min()
        .unwrap_or(0);
    let ints: Vec<BigInt> = parts
        .into_iter()
        .map(|(n, e)| {
            if n.is_zero() {
                n
            } else {
                n << (e - exponent) as usize
            }
        })
        .collect();
    let numerator = (&ints[2] - &ints[0]) * (&ints[5] - &ints[1])
        - (&ints[3] - &ints[1]) * (&ints[4] - &ints[0]);
    if numerator.is_zero() {
        return Ok(Dyadic {
            numerator,
            exponent: 0,
        });
    }
    let trailing = numerator.trailing_zeros().unwrap_or(0) as usize;
    Ok(Dyadic {
        numerator: numerator >> trailing,
        exponent: 2 * exponent + trailing as i32,
    })
}

/// Evaluate one predicate and report the branch that was actually executed.
///
/// The fast filter is the expression in robust 1.2.0, src/lib.rs:91-106. If this
/// branch fails, the identical filter inside robust::orient2d also fails under
/// ordinary IEEE binary64 semantics, so that call enters orient2dadapt. We do
/// not claim to distinguish the later B/C/D stages inside the upstream crate.
pub fn evaluate(p: Point2, q: Point2, r: Point2) -> Result<Evaluation, OrientationError> {
    validate([p, q, r])?;
    if !in_adaptive_profile(p, q, r) {
        return Ok(Evaluation {
            orientation: det_exact(p, q, r)?.orientation(),
            value: None,
            path: EvaluationPath::ExactFallback,
        });
    }
    let left = (p.x - r.x) * (q.y - r.y);
    let right = (p.y - r.y) * (q.x - r.x);
    let det = left - right;
    let bound = FILTER_THETA * (left + right).abs();
    let (value, path) = if det >= bound || -det >= bound {
        (det, EvaluationPath::Fast)
    } else {
        (
            robust::orient2d(
                robust::Coord { x: p.x, y: p.y },
                robust::Coord { x: q.x, y: q.y },
                robust::Coord { x: r.x, y: r.y },
            ),
            EvaluationPath::Adaptive,
        )
    };
    Ok(Evaluation {
        orientation: orientation_from_non_nan(value),
        value: Some(value),
        path,
    })
}

pub fn orient2d(p: Point2, q: Point2, r: Point2) -> Result<Orientation, OrientationError> {
    Ok(evaluate(p, q, r)?.orientation)
}

/// Side of a directed line, which requires two distinct endpoints.
pub fn side_of_line(p: Point2, q: Point2, r: Point2) -> Result<Orientation, OrientationError> {
    validate([p, q, r])?;
    if p == q {
        return Err(OrientationError::CoincidentEndpoints);
    }
    orient2d(p, q, r)
}

/// Membership of the CLOSED segment. A degenerate segment contains one point.
/// Coordinate comparisons avoid an additional rounded dot product.
pub fn on_segment(p: Point2, q: Point2, r: Point2) -> Result<bool, OrientationError> {
    Ok(orient2d(p, q, r)? == Orientation::Collinear
        && r.x >= p.x.min(q.x)
        && r.x <= p.x.max(q.x)
        && r.y >= p.y.min(q.y)
        && r.y <= p.y.max(q.y))
}

/// Knuth TwoSum, for the finite non-overflow examples in the article.
pub fn two_sum(a: f64, b: f64) -> (f64, f64) {
    let hi = a + b;
    let b_virtual = hi - a;
    let a_virtual = hi - b_virtual;
    let b_roundoff = b - b_virtual;
    let a_roundoff = a - a_virtual;
    (hi, a_roundoff + b_roundoff)
}

/// FMA TwoProduct, only for products whose residual is representable. The
/// article's normal-range examples satisfy this; arbitrary underflow does not.
pub fn two_product_fma(a: f64, b: f64) -> (f64, f64) {
    let hi = a * b;
    (hi, a.mul_add(b, -hi))
}

// Plain C ABI keeps browser and native callers on the same implementation.
// Errors are 2 (non-finite input) and 3 (coincident line endpoints); valid signs
// are -1, 0, 1. Missing approximate values use NaN, never a fake zero.
fn points(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> [Point2; 3] {
    [
        Point2::new(px, py),
        Point2::new(qx, qy),
        Point2::new(rx, ry),
    ]
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_sign(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> i32 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    orient2d(p, q, r).map(|v| v as i32).unwrap_or(2)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_path(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> i32 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    evaluate(p, q, r).map(|v| v.path as i32).unwrap_or(-1)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_value(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> f64 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    evaluate(p, q, r)
        .ok()
        .and_then(|v| v.value)
        .unwrap_or(f64::NAN)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_naive(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> f64 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    det_naive(p, q, r)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_fma(px: f64, py: f64, qx: f64, qy: f64, rx: f64, ry: f64) -> f64 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    det_one_fma(p, q, r)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_naive_left(
    px: f64,
    py: f64,
    qx: f64,
    _qy: f64,
    _rx: f64,
    ry: f64,
) -> f64 {
    (qx - px) * (ry - py)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_naive_right(
    px: f64,
    py: f64,
    _qx: f64,
    qy: f64,
    rx: f64,
    _ry: f64,
) -> f64 {
    (qy - py) * (rx - px)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_on_segment(
    px: f64,
    py: f64,
    qx: f64,
    qy: f64,
    rx: f64,
    ry: f64,
) -> i32 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    on_segment(p, q, r).map(i32::from).unwrap_or(2)
}

#[unsafe(no_mangle)]
pub extern "C" fn orientation_line_side(
    px: f64,
    py: f64,
    qx: f64,
    qy: f64,
    rx: f64,
    ry: f64,
) -> i32 {
    let [p, q, r] = points(px, py, qx, qy, rx, ry);
    match side_of_line(p, q, r) {
        Ok(v) => v as i32,
        Err(OrientationError::NonFiniteInput) => 2,
        Err(OrientationError::CoincidentEndpoints) => 3,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(x: f64, y: f64) -> Point2 {
        Point2::new(x, y)
    }

    #[test]
    fn elementary_and_degenerate_contracts() {
        assert_eq!(
            orient2d(p(0., 0.), p(1., 0.), p(0., 1.)).unwrap(),
            Orientation::Counterclockwise
        );
        assert_eq!(
            orient2d(p(0., 0.), p(1., 0.), p(0., -1.)).unwrap(),
            Orientation::Clockwise
        );
        assert_eq!(
            orient2d(p(0., 0.), p(1., 0.), p(2., 0.)).unwrap(),
            Orientation::Collinear
        );
        assert!(!on_segment(p(0., 0.), p(1., 0.), p(2., 0.)).unwrap());
        assert!(on_segment(p(0., 0.), p(0., 0.), p(-0., 0.)).unwrap());
        assert!(!on_segment(p(0., 0.), p(0., 0.), p(1., 0.)).unwrap());
        assert_eq!(
            side_of_line(p(0., 0.), p(0., 0.), p(1., 1.)),
            Err(OrientationError::CoincidentEndpoints)
        );
    }

    #[test]
    fn cancellation_and_actual_adaptive_path() {
        let n = (1_u64 << 27) as f64;
        assert_eq!(det_naive(p(0., 0.), p(n, n - 1.), p(n + 1., n)), 0.);
        assert_eq!(
            orient2d(p(0., 0.), p(n, n - 1.), p(n + 1., n)).unwrap(),
            Orientation::Counterclockwise
        );
        let next = f64::from_bits(0.5_f64.to_bits() + 1);
        let result = evaluate(p(12., 12.), p(24., 24.), p(0.5, next)).unwrap();
        assert_eq!(result.path, EvaluationPath::Adaptive);
        assert_eq!(
            result.orientation,
            det_exact(p(12., 12.), p(24., 24.), p(0.5, next))
                .unwrap()
                .orientation()
        );
    }

    #[test]
    fn sign_carrier_is_not_area() {
        let n = (1_u64 << 27) as f64;
        let result = evaluate(p(0., 0.), p(n, n + 1.), p(1. - n, 1. - n)).unwrap();
        assert_eq!(result.value, Some(n));
        assert_eq!(
            det_exact(p(0., 0.), p(n, n + 1.), p(1. - n, 1. - n))
                .unwrap()
                .to_f64_approx(),
            Some(n - 1.)
        );
    }

    #[test]
    fn one_fma_can_break_collinearity() {
        let n = (1_u64 << 27) as f64;
        let (a, b, c) = (p(0., 0.), p(n + 1., n - 1.), p(2. * n + 2., 2. * n - 2.));
        assert_eq!(det_naive(a, b, c), 0.);
        assert_eq!(det_one_fma(a, b, c), -2.);
        assert_eq!(orient2d(a, b, c).unwrap(), Orientation::Collinear);
    }

    #[test]
    fn integer_domain_and_checked_i64_counterexample() {
        let lo = i32::MIN;
        let hi = i32::MAX;
        assert_eq!(
            det_i32([lo, lo], [hi, lo], [lo, hi]),
            18_446_744_065_119_617_025
        );
        let width = i128::from(i64::MAX) - i128::from(i64::MIN);
        assert!(width.checked_mul(width).is_none());
    }

    #[test]
    fn full_finite_domain_uses_exact_fallback() {
        for v in [f64::from_bits(1), 1e-200, 1e200, f64::MAX] {
            let result = evaluate(p(0., 0.), p(v, 0.), p(0., v)).unwrap();
            assert_eq!(result.path, EvaluationPath::ExactFallback);
            assert_eq!(result.orientation, Orientation::Counterclockwise);
            assert_eq!(result.value, None);
        }
        let result = evaluate(
            p(-f64::MAX, -f64::MAX),
            p(f64::MAX, -f64::MAX),
            p(-f64::MAX, f64::MAX),
        )
        .unwrap();
        assert_eq!(result.orientation, Orientation::Counterclockwise);
    }

    #[test]
    fn nonfinite_never_becomes_collinear() {
        for v in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_eq!(
                orient2d(p(v, 0.), p(1., 0.), p(0., 1.)),
                Err(OrientationError::NonFiniteInput)
            );
        }
    }

    #[test]
    fn arithmetic_examples_retain_exact_residual() {
        assert_eq!(two_sum(2.0_f64.powi(53), 1.), (2.0_f64.powi(53), 1.));
        let n = 2.0_f64.powi(27);
        assert_eq!(two_product_fma(n - 1., n + 1.), (n * n, -1.));
    }

    #[test]
    fn profile_extremes_agree_with_independent_dyadic_expression() {
        let vals = [
            -PROFILE_MAX,
            -1.,
            -PROFILE_MIN,
            -0.,
            PROFILE_MIN,
            1.,
            PROFILE_MAX,
        ];
        for i in 0..vals.len() {
            for j in 0..vals.len() {
                for k in 0..vals.len() {
                    let (a, b, c) = (
                        p(vals[i], vals[j]),
                        p(vals[j], vals[k]),
                        p(vals[k], vals[i]),
                    );
                    assert_eq!(
                        evaluate(a, b, c).unwrap().orientation,
                        det_exact(a, b, c).unwrap().orientation()
                    );
                }
            }
        }
    }
}
