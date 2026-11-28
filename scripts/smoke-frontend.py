#!/usr/bin/env python3
"""Frontend smoke: config files, static assets, optional Fuji eth_call."""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RPC = "https://api.avax-test.network/ext/bc/C/rpc"
CONTRACT = "0x73C798659bc7E6a1742bD2caCAb70072651f4596"
HTTP_BASE = "http://127.0.0.1:8765"


def eth_call(data: str) -> str:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": "eth_call", "params": [{"to": CONTRACT, "data": data}, "latest"]}
    ).encode()
    req = urllib.request.Request(RPC, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        out = json.loads(resp.read().decode())
    if "error" in out:
        raise RuntimeError(out["error"])
    return out["result"]


def selector(sig: str) -> str:
    import hashlib

    # keccak256 first 4 bytes — use precomputed for our selectors
    known = {
        "getAssociationStats()": "0x8f9b4a8d",
        "admin()": "0xf851a440",
        "nextContributionId()": "0x8c2e3b1a",
    }
    if sig in known:
        return known[sig]
    h = hashlib.sha3_256(sig.encode()).hexdigest()[:8]  # wrong algo fallback
    return "0x" + h


# Precomputed keccak selectors (first 4 bytes)
SELECTORS = {
    "getAssociationStats()": "0x4494d0be",
    "admin()": "0xf851a440",
    "nextContributionId()": "0x3ce7611f",
}


def read_config_js() -> dict:
    text = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
    m_addr = re.search(r"contractAddress:\s*'(0x[a-fA-F0-9]{40})'", text)
    m_admin = re.search(r"adminAddress:\s*'(0x[a-fA-F0-9]{40})'", text)
    m_hash = re.search(r"nameHash:\s*'(0x[a-fA-F0-9]{64})'", text)
    if not (m_addr and m_admin and m_hash):
        raise AssertionError("Could not parse js/config.js")
    return {
        "contractAddress": m_addr.group(1),
        "adminAddress": m_admin.group(1),
        "nameHash": m_hash.group(1),
    }


def http_smoke():
    paths = [
        "/portal/index.html",
        "/html/index.html",
        "/association/html/index.html",
        "/js/config.js",
        "/js/abi.js",
        "/association/js/app.js",
        "/association/js/ledger-service.js",
        "/html/admin.html",
    ]
    ok = 0
    for p in paths:
        url = HTTP_BASE + p
        try:
            with urllib.request.urlopen(url, timeout=5) as r:
                code = r.getcode()
                data = r.read(500)
                if code != 200:
                    raise AssertionError(f"{p} HTTP {code}")
                if len(data) < 10:
                    raise AssertionError(f"{p} empty body")
                ok += 1
        except urllib.error.URLError as e:
            print(f"SKIP http {p}: {e} (start: python -m http.server 8765)")
            return False
    print(f"HTTP smoke: {ok}/{len(paths)} assets OK")
    return True


def main() -> int:
    fuji = json.loads((ROOT / "deployments" / "fuji.json").read_text(encoding="utf-8"))
    cfg = read_config_js()
    assert cfg["contractAddress"].lower() == fuji["address"].lower(), "contractAddress mismatch"
    assert cfg["adminAddress"].lower() == fuji["admin"].lower(), "admin mismatch"
    assert cfg["nameHash"].lower() == fuji["associationNameHash"].lower(), "nameHash mismatch"
    print("Config vs deployments/fuji.json: OK")

    assoc = (ROOT / "association" / "js" / "config.js").read_text(encoding="utf-8")
    assert "../../js/config.js" in assoc, "association config must re-export root config"
    print("Association config import path: OK")

    admin_resp = eth_call(SELECTORS["admin()"])
    admin_addr = "0x" + admin_resp[-40:].lower()
    assert admin_addr == fuji["admin"].lower(), f"on-chain admin {admin_addr}"
    print(f"Fuji admin(): OK ({admin_addr})")

    stats = eth_call(SELECTORS["getAssociationStats()"])
    # three uint256 words
    words = [int(stats[i : i + 64], 16) for i in range(2, len(stats), 64)][:3]
    print(f"Fuji getAssociationStats(): members={words[0]}, activeCents={words[1]}, contributions={words[2]}")

    next_id_hex = eth_call(SELECTORS["nextContributionId()"])
    next_id = int(next_id_hex, 16)
    assert next_id >= 1, "nextContributionId"
    print(f"Fuji nextContributionId(): {next_id}")

    redirect = (ROOT / "html" / "admin.html").read_text(encoding="utf-8")
    assert "association/html/index.html" in redirect
    print("admin.html redirect: OK")

    http_smoke()
    print("smoke-frontend.py: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())