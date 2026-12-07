#!/usr/bin/env python3
"""Hand-package SanRemes for Visual Studio into a .vsix.

VSSDK.BuildTools packaging cannot run on this Linux VM (GeneratePkgDef /
CreateVsixContainer fail with MSB4801: CodeTaskFactory is not supported on
.NET Core MSBuild), so this script zips the VSIX by hand from the build
output. It validates the manifest first and prints size + sha256.
"""

import hashlib
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VS_DIR = ROOT / "src" / "SanRemes.VisualStudio"
OUT_DIR = VS_DIR / "bin" / "Release" / "net472"
MANIFEST = VS_DIR / "source.extension.vsixmanifest"
PKGDEF = VS_DIR / "SanRemes.VisualStudio.pkgdef"
ICON = VS_DIR / "Resources" / "icon.png"
LICENSE = VS_DIR / "LICENSE.txt"
VSIX = ROOT / "SanRemes.VisualStudio.vsix"

CONTENT_TYPES = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="dll" ContentType="application/octet-stream" />
  <Default Extension="vsixmanifest" ContentType="text/xml" />
  <Default Extension="pkgdef" ContentType="text/plain" />
  <Default Extension="png" ContentType="image/png" />
  <Default Extension="txt" ContentType="text/plain" />
</Types>
"""

# Assemblies Visual Studio itself provides; never ship them in the VSIX.
VS_PROVIDED_PREFIXES = (
    "microsoft.visualstudio.",
    "envdte",
    "vslangproj",
    "stdole",
    "microsoft.build",
    "microsoft.servicehub",
    "messagepack",
    "nerdbank.streams",
    "streamjsonrpc",
    # Only reached through the Visual Studio SDK packages, not through the
    # libraries this extension actually uses (OpenXml, QuestPDF, PdfPig,
    # Newtonsoft.Json); Visual Studio provides them at runtime.
    "system.io.pipelines",
    "system.threading.tasks.dataflow",
    "system.diagnostics.diagnosticsource",
)


def fail(message):
    print("package-vsix: error: " + message, file=sys.stderr)
    sys.exit(1)


def main():
    if not OUT_DIR.is_dir():
        fail(f"build output not found: {OUT_DIR} (run build.sh first)")
    for required in (MANIFEST, PKGDEF, ICON, LICENSE):
        if not required.is_file():
            fail(f"missing: {required}")

    ns = {"m": "http://schemas.microsoft.com/developer/vsx-schema/2011"}
    tree = ET.parse(MANIFEST)
    identity = tree.getroot().find("m:Metadata/m:Identity", ns)
    if identity is None:
        fail("manifest has no Metadata/Identity")
    ext_id = identity.get("Id")
    version = identity.get("Version")
    publisher = identity.get("Publisher")
    if not ext_id or not version or not publisher:
        fail("manifest Identity needs Id, Version and Publisher")
    targets = tree.getroot().findall("m:Installation/m:InstallationTarget", ns)
    if not targets:
        fail("manifest has no InstallationTarget")
    print(f"extension: {ext_id} {version} publisher={publisher}")
    for target in targets:
        print(f"  target: {target.get('Id')} {target.get('Version')}")
    # The Marketplace rejects a VSIX targeting VS 2017+ whose manifest has
    # no Prerequisites section ("not built with an up-to-date VSSDK"), and
    # it requires the manifest Publisher (the author name) to equal the
    # Marketplace publisher display name, not the publisher ID.
    prereqs = tree.getroot().findall("m:Prerequisites/m:Prerequisite", ns)
    if not prereqs:
        fail("manifest has no Prerequisites (Marketplace rejects VS 2017+ extensions without them)")
    for prereq in prereqs:
        print(f"  prerequisite: {prereq.get('Id')} {prereq.get('Version')}")
    if publisher != "SanRemes":
        fail(f"manifest Publisher is {publisher!r}, must be 'SanRemes' to match the Marketplace publisher display name")
    assets = tree.getroot().findall("m:Assets/m:Asset", ns)
    for asset in assets:
        path = asset.get("Path")
        if path and "|" in path:
            fail(f"asset Path still has a build-time token: {path}")

    dll = OUT_DIR / "SanRemes.VisualStudio.dll"
    if not dll.is_file():
        fail(f"missing: {dll}")

    entries = {}
    entries["[Content_Types].xml"] = CONTENT_TYPES.encode("utf-8")
    entries["extension.vsixmanifest"] = MANIFEST.read_bytes()
    entries["SanRemes.VisualStudio.pkgdef"] = PKGDEF.read_bytes()
    entries["Resources/icon.png"] = ICON.read_bytes()
    entries["LICENSE.txt"] = LICENSE.read_bytes()

    for file in sorted(OUT_DIR.glob("*.dll")):
        if file.name.lower().startswith(VS_PROVIDED_PREFIXES):
            print(f"  skip VS-provided: {file.name}")
            continue
        entries[file.name] = file.read_bytes()
    for file in sorted(OUT_DIR.glob("*.pdb")):
        if file.name.lower().startswith(VS_PROVIDED_PREFIXES):
            continue
        entries[file.name] = file.read_bytes()

    lato = OUT_DIR / "LatoFont"
    if lato.is_dir():
        for file in sorted(lato.iterdir()):
            if file.is_file():
                entries[f"LatoFont/{file.name}"] = file.read_bytes()

    runtimes = OUT_DIR / "runtimes" / "win-x64" / "native"
    if runtimes.is_dir():
        for file in sorted(runtimes.iterdir()):
            entries[f"runtimes/win-x64/native/{file.name}"] = file.read_bytes()

    with zipfile.ZipFile(VSIX, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in sorted(entries.items()):
            zf.writestr(name, data)

    digest = hashlib.sha256(VSIX.read_bytes()).hexdigest()
    print(f"wrote {VSIX} ({VSIX.stat().st_size} bytes)")
    print(f"sha256 {digest}")
    print("contents:")
    with zipfile.ZipFile(VSIX) as zf:
        for info in zf.infolist():
            print(f"  {info.filename} ({info.file_size} bytes)")


if __name__ == "__main__":
    main()
