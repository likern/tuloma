"""Exact plane conics for Tuloma. Standalone, standard library only.

Coefficients (a,b,c,d,e,f) denote ax² + bxy + cy² + dx + ey + f.
Use integers or Fraction throughout, e.g. Fraction(1, 3), never 1/3.
The pencil at an affine point P has direction [u:v], slope v/u.
"""
from __future__ import annotations

from fractions import Fraction
from math import gcd, isqrt, lcm
from typing import TypeAlias

Scalar: TypeAlias = int | Fraction
Coefficients: TypeAlias = tuple[Scalar, Scalar, Scalar, Scalar, Scalar, Scalar]
Pair: TypeAlias = tuple[Scalar, Scalar]
Triple: TypeAlias = tuple[Scalar, Scalar, Scalar]

EXAMPLES = {
    "circle": ((1, 0, 1, 0, 0, -1), (-1, 0)),
    "ellipse": ((1, 0, 4, 0, 0, -4), (-2, 0)),
    "parabola": ((1, 0, 0, 0, -1, 0), (0, 0)),
    "hyperbola": ((1, 0, -1, 0, 0, -1), (-1, 0)),
}


def _exact(*values: Scalar) -> tuple[Fraction, ...]:
    if not all(isinstance(x, (int, Fraction)) for x in values):
        raise TypeError("Use integers or Fraction, not floating-point coordinates")
    return tuple(map(Fraction, values))


def _coefficients(coeffs: Coefficients) -> Coefficients:
    a, b, c, d, e, f = _exact(*coeffs)
    if not (a or b or c):
        raise ValueError("The polynomial must have degree two")
    return a, b, c, d, e, f


def _primitive(*values: Scalar) -> tuple[int, ...]:
    """Clear denominators and choose the sign of the first nonzero entry."""
    scale = lcm(*(x.denominator for x in values))
    nums = tuple(x.numerator * (scale // x.denominator) for x in values)
    divisor = gcd(*nums)
    if not divisor:
        raise ValueError("A zero tuple has no projective class")
    if next(x for x in nums if x) < 0:
        divisor = -divisor
    return tuple(x // divisor for x in nums)


def _det4(coeffs: Coefficients) -> Scalar:
    """Four times the determinant of the symmetric homogeneous matrix."""
    a, b, c, d, e, f = coeffs
    return (4*a*c - b*b)*f + b*d*e - a*e*e - c*d*d


def classify(coeffs: Coefficients) -> str:
    """Real affine type, distinguishing the two ways the real locus can be empty."""
    a, b, c, d, e, f = coeffs = _coefficients(coeffs)
    delta = b*b - 4*a*c
    det = _det4(coeffs)
    if det:
        if delta > 0:
            return "hyperbola"
        if delta == 0:
            return "parabola"
        # At the centre F = det/(4ac-b²), and the quadratic part has sign a.
        if a*det > 0:
            return "empty-ellipse"
        return "circle" if a == c and not b else "ellipse"
    if delta > 0:
        return "intersecting-lines"
    if delta < 0:
        return "point"
    # The rank-one quadratic part and linear part use the same linear form.
    disc = d*d - 4*a*f if a else e*e - 4*c*f
    if disc == 0:
        return "double-line"
    return "parallel-lines" if disc > 0 else "imaginary-parallel-lines"


def rational_at_infinity(coeffs: Coefficients) -> tuple[tuple[int, int, int], ...]:
    """Distinct rational points at Z=0. Irrational real directions are omitted."""
    a, b, c, *_ = _coefficients(coeffs)
    if not c:  # X(aX + bY) = 0
        vertical = (0, 1, 0)
        return (vertical, _primitive(b, -a, 0)) if b else (vertical,)
    delta = b*b - 4*a*c
    if delta < 0:
        return ()
    root = Fraction(isqrt(delta.numerator), isqrt(delta.denominator))
    if root*root != delta:
        return ()
    # X ≠ 0, so solve c t² + b t + a = 0 with t = Y/X.
    roots = (root, -root) if root else (root,)
    return tuple(_primitive(2*c, -b + s, 0) for s in roots)


def _value(coeffs: Coefficients, x: Scalar, y: Scalar, z: Scalar) -> Scalar:
    a, b, c, d, e, f = coeffs
    return a*x*x + b*x*y + c*y*y + d*x*z + e*y*z + f*z*z


def _pencil(coeffs: Coefficients, base: Pair):
    if not _det4(coeffs):
        raise ValueError("The projective conic is singular")
    p, q = _exact(*base)
    if _value(coeffs, p, q, 1):
        raise ValueError("The base point is not on the conic")
    a, b, c, d, e, _ = coeffs
    return p, q, 2*a*p + b*q + d, b*p + 2*c*q + e


def forward(coeffs: Coefficients, base: Pair, uv: Pair) -> tuple[int, int, int]:
    """Second intersection in P²(Q), including tangency and points at infinity."""
    a, b, c, *_ = coeffs = _coefficients(coeffs)
    p, q, fx, fy = _pencil(coeffs, base)
    u, v = _exact(*uv)
    if not (u or v):
        raise ValueError("Direction [0:0] is undefined")
    # F(P + s(u,v)) = s(L + sA). Use homogeneous coordinates even when A=0.
    quadratic = a*u*u + b*u*v + c*v*v
    linear = fx*u + fy*v
    return _primitive(p*quadratic - u*linear, q*quadratic - v*linear, quadratic)


def inverse(coeffs: Coefficients, base: Pair, xyz: Triple) -> tuple[int, int]:
    """Recover [u:v] by projection, using the tangent at the base point."""
    coeffs = _coefficients(coeffs)
    p, q, fx, fy = _pencil(coeffs, base)
    x, y, z = _exact(*xyz)
    if not (x or y or z) or _value(coeffs, x, y, z):
        raise ValueError("Expected a projective point on the conic")
    u, v = x - p*z, y - q*z
    if not (u or v):
        return _primitive(-fy, fx)
    return _primitive(u, v)


def affine(xyz: Triple) -> tuple[Fraction, Fraction] | None:
    """Coordinates in the chart Z≠0. None denotes a valid point at infinity."""
    x, y, z = _exact(*xyz)
    if not (x or y or z):
        raise ValueError("Point [0:0:0] is undefined")
    return (x/z, y/z) if z else None


def cases():
    """Portable exact vectors for browser tests. No rounding by JSON.parse."""
    n = 2**54
    for key, (coeffs, base) in EXAMPLES.items():
        for uv in ((2, 1), (1, 0), (0, 1), (1, 1), (1, -1), (2, -3), (n, n+1)):
            xyz = forward(coeffs, base, uv)
            yield {"id": key, "uv": list(map(str, uv)), "xyz": list(map(str, xyz))}


def _demo() -> None:
    for key, (coeffs, base) in EXAMPLES.items():
        print(f"\n{key}   P = {base}")
        for uv in ((2, 1), (1, 0), (0, 1), (1, 1), (1, -1)):
            xyz = forward(coeffs, base, uv)
            xy = affine(xyz)
            point = "∞" if xy is None else f"({xy[0]}, {xy[1]})"
            recovered = inverse(coeffs, base, xyz)
            print(f"  [{uv[0]}:{uv[1]}] → [{xyz[0]}:{xyz[1]}:{xyz[2]}]"
                  f"  {point} → [{recovered[0]}:{recovered[1]}]")


if __name__ == "__main__":
    import argparse
    import json

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", action="store_true", help="emit JSON test vectors")
    if parser.parse_args().cases:
        print(json.dumps(list(cases()), indent=2))
    else:
        _demo()
