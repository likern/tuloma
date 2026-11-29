//! One whitespace-separated `px py qx qy rx ry` record per stdin line.
//! One JSON result per line. Used by the independent Python/WASM audit.
use std::io::{self, BufRead};
use tuloma_predicates::{Point2, det_naive, det_one_fma, evaluate, on_segment};

fn json_float(value: f64) -> String {
    if value.is_finite() {
        value.to_string()
    } else {
        "null".to_string()
    }
}

fn main() {
    for line in io::stdin().lock().lines() {
        let line = line.expect("stdin read failed");
        if line.trim().is_empty() {
            continue;
        }
        let coords: Result<Vec<f64>, _> = line.split_whitespace().map(str::parse).collect();
        let Ok(v) = coords else {
            println!("{{\"error\":\"InvalidInput\"}}");
            continue;
        };
        if v.len() != 6 {
            println!("{{\"error\":\"InvalidInput\"}}");
            continue;
        }
        let (p, q, r) = (
            Point2::new(v[0], v[1]),
            Point2::new(v[2], v[3]),
            Point2::new(v[4], v[5]),
        );
        match evaluate(p, q, r) {
            Err(error) => println!("{{\"error\":\"{error}\"}}"),
            Ok(result) => println!(
                "{{\"sign\":{},\"value\":{},\"path\":\"{}\",\"naive\":{},\"fma\":{},\"degenerate\":{},\"onSegment\":{}}}",
                result.orientation as i32,
                result
                    .value
                    .map(json_float)
                    .unwrap_or_else(|| "null".to_string()),
                result.path.as_str(),
                json_float(det_naive(p, q, r)),
                json_float(det_one_fma(p, q, r)),
                p == q,
                on_segment(p, q, r).unwrap()
            ),
        }
    }
}
