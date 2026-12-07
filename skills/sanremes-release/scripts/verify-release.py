#!/usr/bin/env python3
"""Verify a SanRemes Windows release has all three files and that
`latest.yml` downloads.

Contract: `python3 scripts/verify-release.py <version>` (e.g. v0.1.41).
Prints one checklist line per file, then VERIFIED or NOT VERIFIED, and
exits 0 only when all three files exist on the release and `latest.yml`
downloads from the release URL. Needs the `gh` CLI signed in.

The three files are the .exe, the .exe.blockmap and latest.yml:
electron-updater needs all three, and shipping only the .exe broke
every installed app's in-app updater in v0.1.23.
"""

import json
import subprocess
import sys
import urllib.request

REPO = "SanthoshKumar020/SanRemes"
REQUIRED_SUFFIXES = (".exe", ".exe.blockmap", "latest.yml")


def gh_release_assets(version: str) -> list[str]:
    result = subprocess.run(
        ["gh", "release", "view", version, "--repo", REPO, "--json", "assets",
         "--jq", ".assets[].name"],
        capture_output=True, text=True, check=False,
    )
    if result.returncode != 0:
        print(f"could not read release {version}: {result.stderr.strip()}")
        return []
    return [name for name in result.stdout.splitlines() if name.strip()]


def latest_yml_downloads(version: str) -> bool:
    url = f"https://github.com/{REPO}/releases/download/{version}/latest.yml"
    try:
        with urllib.request.urlopen(url, timeout=30) as response:
            return response.status == 200 and len(response.read()) > 0
    except Exception as error:  # noqa: BLE001 - any failure means not verified
        print(f"latest.yml did not download from {url}: {error}")
        return False


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: verify-release.py <version>  (e.g. v0.1.41)")
        return 2
    version = argv[1]
    assets = gh_release_assets(version)
    ok = True
    for suffix in REQUIRED_SUFFIXES:
        found = next((name for name in assets if name.endswith(suffix)), None)
        print(f"[{'x' if found else ' '}] {suffix}: {found or 'MISSING'}")
        ok = ok and found is not None
    downloads = latest_yml_downloads(version) if ok else False
    print(f"[{'x' if downloads else ' '}] latest.yml downloads from the release URL")
    ok = ok and downloads
    print("VERIFIED" if ok else "NOT VERIFIED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
