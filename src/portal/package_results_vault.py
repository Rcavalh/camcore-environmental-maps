"""Package the compact C12 snapshot for local unlocking on GitHub Pages."""
import argparse
from base64 import b64encode
from getpass import getpass
from hashlib import pbkdf2_hmac, sha256
import json
from pathlib import Path
import re
from secrets import token_bytes
import shutil

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


ITERATIONS = 1_200_000
SAMPLE = {"EDUN", "EGRA", "EURO"}
PERFORMANCE_CONFIGS = (
    "Hou_M1_Performance_Spatial_Config.js",
    "Hou_M1_Performance_Global_Config.js",
)
KEPT_FOLDERS = ("Data", "downloads", "archived-c11")


def sources(snapshot):
    """Keep the regional heatmap and independent validation for all materials."""
    for item in snapshot.iterdir():
        if item.is_file() and item.suffix in {".html", ".js", ".css", ".json", ".csv"}:
            if item.name not in PERFORMANCE_CONFIGS:
                yield item.relative_to(snapshot).as_posix(), item.read_bytes()
    for folder in KEPT_FOLDERS:
        for item in (snapshot / folder).rglob("*"):
            if item.is_file():
                yield item.relative_to(snapshot).as_posix(), item.read_bytes()
    for name in PERFORMANCE_CONFIGS:
        config_source = (snapshot / name).read_text(encoding="utf-8-sig")
        head, encoded = config_source.rsplit("]={", 1)
        config = json.loads("{" + encoded.strip().removesuffix(";"))
        materials = [r for r in config["materials"] if r["material"] in SAMPLE]
        if {r["material"] for r in materials} != SAMPLE:
            raise ValueError(f"The example species are incomplete in {name}")
        config["materials"] = materials
        yield name, (head + "]=" + json.dumps(config, separators=(",", ":")) + ";\n").encode()
        root = snapshot / config["root"]
        for item in [root / "Grid.js", *(root / "Assets" / (row["asset"] + ".js") for row in materials)]:
            yield item.relative_to(snapshot).as_posix(), item.read_bytes()


def package(snapshot, target, password, template=None):
    target.mkdir(parents=True, exist_ok=False)
    salt, version = token_bytes(16), token_bytes(16).hex()
    payload = target / "payload" / version
    payload.mkdir(parents=True)
    key = pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS, dklen=32)
    cipher = AESGCM(key)
    index = {"version": version, "salt": b64encode(salt).decode(), "iterations": ITERATIONS, "files": []}
    seen = set()
    for name, body in sources(snapshot):
        if name in seen:
            raise ValueError(f"Duplicate path {name}")
        seen.add(name)
        if name == "index.html":
            # The portal snapshot contains links to files outside its delivery
            # package. Keep the visible names and omit those dead links.
            page = body.decode("utf-8-sig")
            page = re.sub(r'<a\b[^>]+\bhref="\.\./[^"]+"[^>]*>(.*?)</a>', r'\1', page, flags=re.S)
            body = page.encode("utf-8")
        asset_id = sha256(name.encode()).hexdigest()
        iv = token_bytes(12)
        data = iv + cipher.encrypt(iv, body, f"{version}:{name}".encode())
        (payload / f"{asset_id}.bin").write_bytes(data)
        index["files"].append(asset_id)
    if template is None:
        template = Path(__file__).parent / "frontend"
    for name in ("index.html", "unlock.js", "vault-worker.js"):
        shutil.copyfile(template / name, target / name)
    (target / "vault.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf8")
    total = sum(p.stat().st_size for p in target.rglob("*") if p.is_file())
    print(f"{len(seen)} encrypted assets, {total / 1e6:.2f} MB")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("snapshot", type=Path)
    args.add_argument("target", type=Path)
    args.add_argument("--template", type=Path)
    opts = args.parse_args()
    phrase = getpass("Dashboard passphrase: ")
    if not phrase:
        raise SystemExit("A passphrase is required.")
    if phrase != getpass("Confirm the passphrase: "):
        raise SystemExit("Passphrases differ.")
    package(opts.snapshot.resolve(strict=True), opts.target, phrase, opts.template)
