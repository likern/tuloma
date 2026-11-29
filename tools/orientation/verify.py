#!/usr/bin/env python3
"""Native + WASM versus independent Fraction, including exponent extremes.

This is correctness validation, not a benchmark. No timing conclusions are made.
"""
from pathlib import Path
from fractions import Fraction
import argparse
import json
import math
import random
import struct
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"packages/tuloma-reference/src"))
from tuloma_reference.orientation import det_exact, on_segment


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--binary",type=Path,default=ROOT/"target/debug/orientation-eval")
    parser.add_argument("--node",default="node")
    args=parser.parse_args()
    cases=json.loads((ROOT/"apps/journal/assets/orientation-cases.json").read_text())["cases"]
    records=[{key:case[key] for key in ("id","p","q","r")} for case in cases]
    rng=random.Random(20261129)
    def add(id,values):
        records.append({"id":id,**{name:dict(zip(("x","y"),values[2*i:2*i+2])) for i,name in enumerate(("p","q","r"))}})
    for i in range(512):
        values=[]
        while len(values)<6:
            v=struct.unpack('>d',rng.getrandbits(64).to_bytes(8,'big'))[0]
            if math.isfinite(v): values.append(v)
        add(f"all-finite-bits-{i}",values)
    for i in range(768):
        values=[math.ldexp(rng.uniform(-1,1),rng.randrange(-98,100)) for _ in range(6)]
        add(f"bounded-dyadics-{i}",values)
    for i in range(256):
        x=float(rng.randrange(1,100)); y=math.nextafter(x,math.inf if i%2 else -math.inf)
        add(f"near-collinear-{i}",[12.,12.,24.,24.,x,y])
    lines=[]
    for record in records:
        triple=[tuple(float(record[name][axis]) for axis in ("x","y")) for name in ("p","q","r")]
        exact=det_exact(*triple)
        try: rounded=float(exact)
        except OverflowError: rounded=None
        record["expected"]={"sign":(exact>0)-(exact<0),"exactNumerator":str(exact.numerator),
                            "exactDenominator":str(exact.denominator),"roundedDeterminant":rounded}
        lines.append(" ".join(repr(v) for p in triple for v in p))
    result=subprocess.run([str(args.binary)],input="\n".join(lines)+"\n",text=True,capture_output=True,check=True)
    outputs=[json.loads(line) for line in result.stdout.splitlines()]
    assert len(outputs)==len(records)
    counts={"fast":0,"adaptive":0,"exact-fallback":0}
    for record,output in zip(records,outputs):
        assert output["sign"]==record["expected"]["sign"],record["id"]
        triple=[tuple(record[name][axis] for axis in ("x","y")) for name in ("p","q","r")]
        assert output["onSegment"]==on_segment(*triple),record["id"]
        counts[output["path"]]+=1
        record["native"]=output
    invalid=subprocess.run([str(args.binary)],input="NaN 0 1 0 0 1\ninf 0 1 0 0 1\n",text=True,capture_output=True,check=True)
    assert all(json.loads(line)=={"error":"NonFiniteInput"} for line in invalid.stdout.splitlines())
    directory=ROOT/"target/orientation-validation"
    directory.mkdir(parents=True,exist_ok=True)
    data=directory/"oracle-records.json"
    data.write_text(json.dumps(records,allow_nan=False))
    subprocess.run([args.node,str(ROOT/"tools/orientation/verify.mjs"),str(data)],check=True)
    report={"status":"passed","seed":20261129,"nativeCases":len(records),"paths":counts,
            "python":sys.version.split()[0],"oracle":"fractions.Fraction(float), exact stored binary64 values",
            "scope":"Correctness checks, not a formal verification or a performance benchmark"}
    (directory/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))


if __name__=="__main__": main()
