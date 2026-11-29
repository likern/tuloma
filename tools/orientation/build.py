#!/usr/bin/env python3
"""Build the shared Rust/WASM kernel and stage reproducible downloadable sources."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tomllib
import zipfile

ROOT=Path(__file__).resolve().parents[2]
ASSETS=ROOT/"apps/journal/assets"
DOWNLOADS=ROOT/"apps/journal/downloads/orientation"


def sha256(path): return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--cargo",default="cargo")
    args=parser.parse_args()
    def cargo(*commands):
        subprocess.run([args.cargo,*commands],cwd=ROOT,check=True)
    cargo("build","--locked","-p","tuloma-predicates","--bin","orientation-eval")
    cargo("build","--locked","-p","tuloma-predicates","--target","wasm32-unknown-unknown","--release","--lib")
    target=Path(os.environ.get("CARGO_TARGET_DIR",ROOT/"target"))
    if not target.is_absolute(): target=ROOT/target
    wasm=target/"wasm32-unknown-unknown/release/tuloma_predicates.wasm"
    ASSETS.mkdir(parents=True,exist_ok=True)
    DOWNLOADS.mkdir(parents=True,exist_ok=True)
    shutil.copy2(wasm,ASSETS/"orientation.wasm")
    workspace=tomllib.loads((ROOT/"Cargo.toml").read_text())["workspace"]["package"]
    bundle=target/"orientation-source-bundle"
    if bundle.exists(): shutil.rmtree(bundle)
    shutil.copytree(ROOT/"crates/tuloma-predicates",bundle)
    manifest=(bundle/"Cargo.toml").read_text()
    for key in ("version","edition","rust-version","repository"):
        manifest=re.sub(rf"^{re.escape(key)}\.workspace = true$",f'{key} = "{workspace[key]}"',manifest,flags=re.MULTILINE)
    (bundle/"Cargo.toml").write_text(manifest+"\n[workspace]\n")
    shutil.copy2(ROOT/"rust-toolchain.toml",bundle/"rust-toolchain.toml")
    shutil.copy2(ROOT/"docs/orientation-api.md",bundle/"CONTRACT.md")
    (bundle/"README.md").write_text('''# tuloma-predicates: автономные исходники

Этот архив содержит отдельный Rust crate. Откройте терминал в каталоге с
этим README и Cargo.toml. Установите Rust через официальный rustup;
rust-toolchain.toml закрепляет версию 1.99.1.

```sh
cargo test --locked
printf '0 0 1 0 0 1\\n' | cargo run --locked --bin orientation-eval
rustup target add wasm32-unknown-unknown --toolchain 1.99.1
cargo build --locked --target wasm32-unknown-unknown --release --lib
```

Вторая команда напечатает sign=1 и выбранную ветвь. Консольная программа
принимает по одной шестёрке px py qx qy rx ry на строку stdin.
Результат WASM: target/wasm32-unknown-unknown/release/tuloma_predicates.wasm.

CONTRACT.md содержит полный контракт, ограничения и первоисточники.
Команды tools/orientation/* в нём относятся к полному репозиторию Tuloma,
а не к этому отдельному архиву. Совместные Python/JavaScript проверки,
сайт и статьи находятся в https://github.com/likern/tuloma.

Зависимости закреплены в Cargo.lock. robust1.2.0 и num-bigint0.4.6
используются на условиях MIT OR Apache-2.0. Ни одно возвращаемое число
sign carrier не является API точной площади.
''')
    shutil.copy2(ROOT/"Cargo.lock",bundle/"Cargo.lock")
    cargo("generate-lockfile","--manifest-path",str(bundle/"Cargo.toml"),"--offline")
    # Fixed member order and timestamps make source archives reproducible.
    with zipfile.ZipFile(DOWNLOADS/"rust-src.zip","w",compression=zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(bundle.rglob("*")):
            if not path.is_file(): continue
            info=zipfile.ZipInfo("tuloma-predicates/"+path.relative_to(bundle).as_posix(),date_time=(2026,11,29,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o100644<<16
            archive.writestr(info,path.read_bytes())
    shutil.copy2(ROOT/"packages/tuloma-reference/src/tuloma_reference/orientation.py",DOWNLOADS/"orientation.py")
    shutil.copy2(ASSETS/"orientation-cases.json",DOWNLOADS/"cases.json")
    shutil.copy2(ROOT/"docs/orientation-api.md",DOWNLOADS/"README.md")
    source_paths=[ROOT/"Cargo.toml",ROOT/"Cargo.lock",ROOT/"rust-toolchain.toml",
                  *sorted((ROOT/"crates/tuloma-predicates").rglob("*.rs")),
                  ROOT/"crates/tuloma-predicates/Cargo.toml"]
    source_hash=hashlib.sha256()
    for path in source_paths:
        source_hash.update(path.relative_to(ROOT).as_posix().encode()+b"\0"+path.read_bytes()+b"\0")
    data={"schemaVersion":1,"rustToolchain":tomllib.loads((ROOT/"rust-toolchain.toml").read_text())["toolchain"]["channel"],
          "target":"wasm32-unknown-unknown","robustVersion":"1.2.0","numBigintVersion":"0.4.6",
          "profile":{"minNonzeroMagnitude":"2^-100","maxMagnitude":"2^100","outside":"exact dyadic BigInt"},
          "wasmSha256":sha256(ASSETS/"orientation.wasm"),"sourceSha256":source_hash.hexdigest(),
          "cargoLockSha256":sha256(ROOT/"Cargo.lock"),"fixturesSha256":sha256(ASSETS/"orientation-cases.json"),
          "rustFlags":os.environ.get("RUSTFLAGS",""),
          "downloadSha256":{path.name:sha256(path) for path in sorted(DOWNLOADS.iterdir()) if path.name!="manifest.json"}}
    serialized=json.dumps(data,indent=2,ensure_ascii=False)+"\n"
    (ASSETS/"orientation-manifest.json").write_text(serialized)
    (DOWNLOADS/"manifest.json").write_text(serialized)
    print(f"Staged orientation.wasm ({wasm.stat().st_size} bytes), SHA-256 {data['wasmSha256']}")
    print("Staged downloads/orientation/{rust-src.zip,orientation.py,cases.json,README.md,manifest.json}")


if __name__=="__main__": main()
