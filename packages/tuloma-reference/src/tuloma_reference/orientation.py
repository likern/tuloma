"""Readable exact orientation reference, independent of the Rust algorithm.

Only the Python standard library is used. Fraction(float) represents the stored
binary64 value exactly; it does not recover a decimal or a measurement that was
rounded before the call. Fraction inputs can model an exact rational construction.
"""
from __future__ import annotations

from fractions import Fraction
import math
from typing import TypeAlias

Coordinate: TypeAlias = int | float | Fraction
Point: TypeAlias = tuple[Coordinate, Coordinate]


class OrientationError(ValueError):
    """Base class for typed geometric input failures."""


class NonFiniteInput(OrientationError):
    """A NaN or infinity is not a point in the supported Euclidean plane."""


class CoincidentEndpoints(OrientationError):
    """A directed line cannot be defined by two coincident endpoints."""


def _validate(*points: Point) -> None:
    for point in points:
        if len(point) != 2:
            raise OrientationError("Expected two coordinates per point")
        for coordinate in point:
            if not isinstance(coordinate, (int, float, Fraction)):
                raise TypeError("Expected int, float, or Fraction coordinates")
            if isinstance(coordinate, float) and not math.isfinite(coordinate):
                raise NonFiniteInput("NonFiniteInput")


def det_naive(p: Point, q: Point, r: Point) -> float:
    """Textbook binary64 expression. Deliberately NOT a robust predicate."""
    _validate(p, q, r)
    px, py = map(float, p)
    qx, qy = map(float, q)
    rx, ry = map(float, r)
    return (qx - px) * (ry - py) - (qy - py) * (rx - px)


def det_exact(p: Point, q: Point, r: Point) -> Fraction:
    """Exact determinant of the supplied integers, fractions, or stored floats."""
    _validate(p, q, r)
    px, py = map(Fraction, p)
    qx, qy = map(Fraction, q)
    rx, ry = map(Fraction, r)
    return (qx - px) * (ry - py) - (qy - py) * (rx - px)


def orient2d(p: Point, q: Point, r: Point) -> int:
    """Return +1 (CCW), -1 (CW), or 0 (collinear), exactly."""
    determinant = det_exact(p, q, r)
    return (determinant > 0) - (determinant < 0)


def side_of_line(p: Point, q: Point, r: Point) -> int:
    """Exact side of directed line p→q; distinct endpoints are required."""
    _validate(p, q, r)
    if p == q:
        raise CoincidentEndpoints("CoincidentEndpoints")
    return orient2d(p, q, r)


def on_segment(p: Point, q: Point, r: Point) -> bool:
    """Closed-segment membership. A degenerate segment contains one point."""
    return (orient2d(p, q, r) == 0
            and min(p[0], q[0]) <= r[0] <= max(p[0], q[0])
            and min(p[1], q[1]) <= r[1] <= max(p[1], q[1]))


def det_i32(p: tuple[int, int], q: tuple[int, int], r: tuple[int, int]) -> int:
    """Match the Rust i32→i128 contract, using Python's unbounded integers."""
    for point in (p, q, r):
        for coordinate in point:
            if not isinstance(coordinate, int) or not -(1 << 31) <= coordinate < (1 << 31):
                raise OrientationError("Expected coordinates in the i32 domain")
    return ((q[0] - p[0]) * (r[1] - p[1])
            - (q[1] - p[1]) * (r[0] - p[0]))


if __name__ == "__main__":
    n = 1 << 27
    triple = ((0.0, 0.0), (float(n), float(n - 1)), (float(n + 1), float(n)))
    print("naive:", det_naive(*triple))
    print("exact:", det_exact(*triple))
    print("sign:", orient2d(*triple))
