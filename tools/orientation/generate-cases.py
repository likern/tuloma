#!/usr/bin/env python3
"""Regenerate shared article vectors with Python Fraction and the native kernel.

Expected exact values come from Fraction, not from the Rust implementation.
Native trace/value/FMA fields record the implementation being demonstrated.
"""
from pathlib import Path
import argparse
import itertools
import json
import math
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "packages/tuloma-reference/src"))
from tuloma_reference.orientation import det_exact


def definitions():
    n = float(1 << 27)
    cases = []
    def add(id, title, description, p, q, r, tags):
        cases.append(dict(id=id, title=title, description=description,
                          p=dict(zip(("x","y"),map(float,p))),
                          q=dict(zip(("x","y"),map(float,q))),
                          r=dict(zip(("x","y"),map(float,r))), tags=tags))
    add("left", "Слева", "Обычный положительный определитель.", (1,1),(5,3),(2,5),["geometry"])
    add("right", "Справа", "Обычный отрицательный определитель.", (1,1),(5,3),(4,1),["geometry"])
    add("collinear", "На отрезке", "Коллинеарная точка между концами.", (1,1),(5,3),(3,2),["geometry"])
    add("on-extension", "На продолжении", "Нулевой определитель не доказывает принадлежность отрезку.", (0,0),(1,0),(2,0),["geometry"])
    add("coincident-endpoints", "Совпадающие концы", "Детерминант равен нулю, направленная прямая не определена.", (1,1),(1,1),(3,5),["degenerate"])
    original=((0,0),(n,n-1),(n+1,n))
    add("cancellation-n27", "Потерянная единица", "n=2^27: два округлённых произведения равны, точный D=1.", *original,["roundoff","cancellation"])
    for order in [(1,2,0),(2,0,1),(0,2,1),(2,1,0),(1,0,2)]:
        add("cancellation-n27-"+"".join("pqr"[i] for i in order),
            "Перестановка "+"".join("pqr"[i] for i in order),
            "Математические симметрии не обязаны выполняться у наивного f64.",
            *[original[i] for i in order],["roundoff","permutation"])
    add("unit-scale-n27", "Масштаб около единицы", "Точное масштабирование на2^-27 сохраняет знак и умножает D на2^-54.",
        *[tuple(v/n for v in point) for point in original],["roundoff","scaling"])
    add("adaptive-near-line", "Адаптивная ветвь", "r_y — следующий binary64 после0.5; быстрый фильтр не удостоверяет знак.",
        (12,12),(24,24),(0.5,math.nextafter(0.5,math.inf)),["adaptive","nextafter"])
    add("third-stored-f64", "Округлённая треть", "q=(1,3), r=(RN(1/3),1): exact stored D=2^-54, хотя исходная рациональная конструкция коллинеарна.",
        (0,0),(1,3),(1/3,1),["input-rounding","construction"])
    add("third-stored-f64-mirror", "Округлённая треть: отражение", "Перестановка осей меняет знак на-2^-54.",
        (0,0),(3,1),(1,1/3),["input-rounding","construction","reflection"])
    add("robust-value-not-area", "Знак и величина", "Точный D=134217727; robust carrier=134217728. Это не API площади.",
        (0,0),(n,n+1),(1-n,1-n),["contract","magnitude"])
    add("fma-collinear", "Одной FMA недостаточно", "r=2q, точный D=0, наивный D=0, одна FMA даёт-2.",
        (0,0),(n+1,n-1),(2*n+2,2*n-2),["fma","collinear"])
    lo,hi=-(1<<31),(1<<31)-1
    add("i32-corners", "Все координаты i32", "Полный i32 безопасен в i128; D=(2^32-1)^2.",
        (lo,lo),(hi,lo),(lo,hi),["integers"])
    add("underflow", "Underflow", "D положителен, хотя произведение1e-200·1e-200 исчезает в f64.",
        (0,0),(1e-200,0),(0,1e-200),["fallback","underflow"])
    add("overflow", "Overflow", "Finite входы1e200, но их произведение переполняется; точный знак остаётся доступен.",
        (0,0),(1e200,0),(0,1e200),["fallback","overflow"])
    add("subnormal", "Минимальный subnormal", "Оба ненулевых входа равны2^-1074, точный D=2^-2148.",
        (0,0),(math.nextafter(0,1),0),(0,math.nextafter(0,1)),["fallback","subnormal"])
    maxf=sys.float_info.max
    add("overflow-differences", "Переполнение разностей", "Разность двух конечных координат тоже может не помещаться в f64.",
        (-maxf,-maxf),(maxf,-maxf),(-maxf,maxf),["fallback","overflow"])
    return cases


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, default=ROOT/"target/debug/orientation-eval")
    parser.add_argument("--check", action="store_true")
    args=parser.parse_args()
    cases=definitions()
    triples=[tuple(tuple(case[name][axis] for axis in ("x","y")) for name in ("p","q","r")) for case in cases]
    records="\n".join(" ".join(repr(value) for point in triple for value in point) for triple in triples)+"\n"
    output=subprocess.run([str(args.binary)],input=records,text=True,capture_output=True,check=True).stdout
    results=[json.loads(line) for line in output.splitlines()]
    assert len(results)==len(cases)
    for case,triple,result in zip(cases,triples,results):
        # Rust's shortest JSON decimal may look integral even when the field is
        # binary64. Keep these fields floats for Python readers as well as JS.
        for field in ("value","naive","fma"):
            if result[field] is not None: result[field]=float(result[field])
        exact=det_exact(*triple)
        sign=(exact>0)-(exact<0)
        assert result["sign"]==sign,case["id"]
        case["expected"]={**result,"exactNumerator":str(exact.numerator),"exactDenominator":str(exact.denominator)}
    document={"schemaVersion":1,"coordinateModel":"Exact values of stored IEEE-754 binary64 coordinates; x right, y up",
              "rustToolchain":"1.99.1","robustVersion":"1.2.0","cases":cases,
              "invalidCases":[{"id":"nan","p":{"x":"NaN","y":0},"q":{"x":1,"y":0},"r":{"x":0,"y":1},"expectedError":"NonFiniteInput"},
                              {"id":"infinity","p":{"x":"Infinity","y":0},"q":{"x":1,"y":0},"r":{"x":0,"y":1},"expectedError":"NonFiniteInput"}]}
    destination=ROOT/"apps/journal/assets/orientation-cases.json"
    serialized=json.dumps(document,ensure_ascii=False,indent=2,allow_nan=False)+"\n"
    if args.check:
        assert destination.read_text()==serialized,"Fixtures differ; inspect and regenerate deliberately"
    else:
        destination.write_text(serialized)
    print(f"{len(cases)} exact Fraction fixtures {'verified' if args.check else 'written'}")


if __name__=="__main__": main()
