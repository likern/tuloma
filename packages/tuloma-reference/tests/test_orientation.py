"""Independent Fraction oracle, article fixtures, and mathematical invariants."""
from fractions import Fraction as F
from itertools import permutations
from pathlib import Path
import json
import math
import random
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from tuloma_reference.orientation import (
    CoincidentEndpoints, NonFiniteInput, det_exact, det_i32, det_naive,
    on_segment, orient2d, side_of_line,
)

ROOT = Path(__file__).resolve().parents[3]


class OrientationTests(unittest.TestCase):
    def test_shared_vectors(self):
        cases = json.loads((ROOT / "apps/journal/assets/orientation-cases.json").read_text())
        for case in cases["cases"]:
            with self.subTest(case=case["id"]):
                p, q, r = [tuple(case[key][axis] for axis in ("x", "y")) for key in ("p", "q", "r")]
                # JSON integer syntax is still a Number in JS and an f64 in Rust.
                p, q, r = [tuple(map(float, point)) for point in (p, q, r)]
                expected = case["expected"]
                exact = det_exact(p, q, r)
                self.assertEqual(exact, F(int(expected["exactNumerator"]), int(expected["exactDenominator"])))
                self.assertEqual(orient2d(p, q, r), expected["sign"])
                if expected["naive"] is not None:
                    self.assertEqual(det_naive(p, q, r), expected["naive"])

    def test_permutation_identities_on_exact_inputs(self):
        rng = random.Random(20261129)
        for _ in range(200):
            p, q, r = [tuple(rng.randint(-10**9, 10**9) for _ in range(2)) for _ in range(3)]
            d = det_exact(p, q, r)
            self.assertEqual(d, det_exact(q, r, p))
            self.assertEqual(d, det_exact(r, p, q))
            self.assertEqual(d, -det_exact(p, r, q))
            t = (rng.randint(-100,100), rng.randint(-100,100))
            shifted = [tuple(a+b for a,b in zip(v,t)) for v in (p,q,r)]
            self.assertEqual(d, det_exact(*shifted))
            scaled = [tuple(3*x for x in v) for v in (p,q,r)]
            self.assertEqual(9*d, det_exact(*scaled))

    def test_ieee_rounding_and_input_construction(self):
        n = 1 << 27
        triple = ((0.,0.),(float(n),float(n-1)),(float(n+1),float(n)))
        self.assertEqual(det_naive(*triple), 0.)
        self.assertEqual(det_exact(*triple), 1)
        self.assertEqual(det_exact((0,0),(3,1),(1,F(1,3))), 0)
        self.assertEqual(det_exact((0.,0.),(3.,1.),(1.,1./3.)), -F(1,2**54))

    def test_closed_segment_and_directed_line(self):
        p,q = (0.,0.),(2.,0.)
        for r in [(0.,0.),(1.,0.),(2.,0.)]: self.assertTrue(on_segment(p,q,r))
        for r in [(-1.,0.),(3.,0.),(1.,1.)]: self.assertFalse(on_segment(p,q,r))
        self.assertTrue(on_segment(p,p,p))
        self.assertFalse(on_segment(p,p,q))
        with self.assertRaises(CoincidentEndpoints): side_of_line(p,p,q)
        for bad in [math.nan,math.inf,-math.inf]:
            with self.assertRaises(NonFiniteInput): orient2d((bad,0.),p,q)

    def test_full_i32_range_and_i64_overflow(self):
        lo,hi = -(1<<31),(1<<31)-1
        self.assertEqual(det_i32((lo,lo),(hi,lo),(lo,hi)), ((1<<32)-1)**2)
        self.assertGreater(((1<<64)-1)**2, (1<<127)-1)

    def test_smallest_and_largest_finite(self):
        tiny = math.nextafter(0.,1.)
        huge = sys.float_info.max
        for value in (tiny,1e-200,1e200,huge):
            self.assertEqual(orient2d((0.,0.),(value,0.),(0.,value)), 1)
        self.assertEqual(orient2d((-huge,-huge),(huge,-huge),(-huge,huge)), 1)


if __name__ == "__main__":
    unittest.main()
