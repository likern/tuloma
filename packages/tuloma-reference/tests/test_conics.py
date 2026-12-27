"""Algebraic checks independent of the forward/inverse round trip."""
from fractions import Fraction as F
from itertools import product
from math import gcd
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from tuloma_reference.conics import (
    EXAMPLES, affine, classify, forward, inverse, rational_at_infinity,
)


class ConicTests(unittest.TestCase):
    def assertSameClass(self, actual, expected):
        self.assertTrue(any(expected))
        self.assertEqual(gcd(*actual), 1)
        self.assertGreater(next(x for x in actual if x), 0)
        k = next(i for i, x in enumerate(expected) if x)
        self.assertEqual(tuple(x*expected[k] for x in actual),
                         tuple(x*actual[k] for x in expected))

    def test_closed_forms_and_inverse(self):
        for u, v in product(range(-5, 6), repeat=2):
            if not (u or v):
                continue
            formulas = {
                "circle": (u*u - v*v, 2*u*v, u*u + v*v),
                "ellipse": (2*u*u - 8*v*v, 4*u*v, u*u + 4*v*v),
                "parabola": (u*v, v*v, u*u),
                "hyperbola": (u*u + v*v, 2*u*v, u*u - v*v),
            }
            for name, expected in formulas.items():
                with self.subTest(name=name, u=u, v=v):
                    coeffs, base = EXAMPLES[name]
                    self.assertEqual(classify(coeffs), name)
                    self.assertSameClass(forward(coeffs, base, (u, v)), expected)
                    self.assertSameClass(inverse(coeffs, base, expected), (u, v))

    def test_reverse_starting_from_points(self):
        # Enumerate integer representatives without calling forward to find them.
        for coeffs, base in EXAMPLES.values():
            a, b, c, d, e, f = coeffs
            for x, y, z in product(range(-5, 6), repeat=3):
                if not (x or y or z):
                    continue
                if a*x*x + b*x*y + c*y*y + d*x*z + e*y*z + f*z*z == 0:
                    uv = inverse(coeffs, base, (x, y, z))
                    self.assertSameClass(forward(coeffs, base, uv), (x, y, z))

    def test_tangent_is_not_always_vertical(self):
        circle, _ = EXAMPLES["circle"]
        base = (0, 1)
        self.assertEqual(inverse(circle, base, (0, -3, -3)), (1, 0))
        self.assertEqual(affine(forward(circle, base, (1, 0))), base)
        self.assertEqual(affine(forward(circle, base, (0, 1))), (0, -1))
        self.assertEqual(inverse(circle, base, (0, -1, 1)), (0, 1))

    def test_shifted_rotated_ellipse(self):
        # (x,y) = (h,k) + (3U-4V,4U+3V)/5 with U²+4V²=4.
        h, k = F(1, 3), F(-2, 7)
        a, b, c = F(73, 25), F(-72, 25), F(52, 25)
        coeffs = (a, b, c, -2*a*h-b*k, -b*h-2*c*k, a*h*h+b*h*k+c*k*k-4)
        base = (h - F(6, 5), k - F(8, 5))   # (U,V) = (-2,0)
        target = (h - F(4, 5), k + F(3, 5))  # (U,V) = (0,1)
        self.assertEqual(classify(coeffs), "ellipse")
        self.assertEqual(inverse(coeffs, base, (*base, 1)), (4, -3))
        self.assertEqual(inverse(coeffs, base, (*target, 1)), (2, 11))
        for scale in (1, F(-3, 7), 2**127):
            scaled = tuple(scale*x for x in coeffs)
            uv = (2*scale, 11*scale)
            self.assertEqual(affine(forward(scaled, base, uv)), target)

    def test_rational_infinite_points(self):
        hyperbola, base = EXAMPLES["hyperbola"]
        points = rational_at_infinity(hyperbola)
        self.assertCountEqual(points, [(1, 1, 0), (1, -1, 0)])
        for point in points:
            self.assertIsNone(affine(point))
            self.assertEqual(inverse(hyperbola, base, point), point[:2])
        self.assertEqual(rational_at_infinity(EXAMPLES["parabola"][0]), ((0, 1, 0),))
        self.assertEqual(rational_at_infinity(EXAMPLES["circle"][0]), ())
        self.assertEqual(rational_at_infinity((1, 0, -2, 0, 0, -1)), ())
        self.assertCountEqual(rational_at_infinity((0, 1, 0, 0, 0, -1)),
                              [(0, 1, 0), (1, 0, 0)])
        self.assertCountEqual(rational_at_infinity((F(1, 9), 0, -1, 0, 0, -1)),
                              [(3, 1, 0), (3, -1, 0)])
        self.assertEqual(rational_at_infinity((1, 2, 1, 0, 1, 0)), ((1, -1, 0),))

    def test_near_asymptote_exactly_finite(self):
        n = 2**54
        r = forward(*EXAMPLES["hyperbola"], (n, n+1))
        self.assertEqual(r, (2*n*n+2*n+1, 2*n*(n+1), -2*n-1))
        self.assertEqual(affine(r)[0], F(2*n*n+2*n+1, -2*n-1))

    def test_real_type_unchanged_by_rescaling(self):
        examples = {
            (1, 0, 1, 0, 0, -3): "circle",  # has no rational point
            (1, 0, 2, -2, 0, 2): "empty-ellipse",
            (0, 1, 0, 0, 0, -1): "hyperbola",
            (1, 2, 1, 1, -1, 0): "parabola",
            (0, 1, 0, 1, 2, 2): "intersecting-lines",
            (1, 0, 2, -2, 0, 1): "point",
            (1, 2, 1, -2, -2, 1): "double-line",
            (0, 0, 1, 0, 0, -1): "parallel-lines",
            (1, 2, 1, -2, -2, 2): "imaginary-parallel-lines",
        }
        for coeffs, kind in examples.items():
            for scale in (1, F(-2, 9)):
                self.assertEqual(classify(tuple(scale*x for x in coeffs)), kind)

    def test_invalid_inputs(self):
        circle, base = EXAMPLES["circle"]
        singular = (1, 0, -1, 0, 0, 0)
        with self.assertRaises(ValueError):
            classify((0, 0, 0, 1, 1, 1))
        with self.assertRaises(ValueError):
            forward(singular, (1, 1), (1, 1))
        with self.assertRaises(ValueError):
            inverse(singular, (1, 1), (0, 0, 1))
        with self.assertRaises(ValueError):
            forward(circle, (0, 0), (1, 1))
        with self.assertRaises(ValueError):
            forward(circle, base, (0, 0))
        for bad in ((0, 0, 0), (0, 0, 1), (1, 1, 0)):
            with self.assertRaises(ValueError):
                inverse(circle, base, bad)
        with self.assertRaises(ValueError):
            affine((0, 0, 0))
        with self.assertRaises(TypeError):
            forward(circle, base, (1, 1/3))


if __name__ == "__main__":
    unittest.main()
