#!/usr/bin/env bash
# Build the SanRemes Visual Studio extension and hand-package the .vsix.
# VSSDK.BuildTools packaging cannot run on Linux (MSB4801), so packaging is
# done by scripts/package-vsix.py instead of the VSIX project targets.
set -euo pipefail
cd "$(dirname "$0")/.."
export DOTNET_CLI_TELEMETRY_OPTOUT=1
# The sandbox's egress proxy intercepts .NET's dual-mode IPv6 localhost
# sockets, so testhost never connects without this (see AGENTS.md).
export DOTNET_SYSTEM_NET_DISABLEIPV6=true
export VSTEST_CONNECTION_TIMEOUT=120
DOTNET="${DOTNET:-$HOME/.dotnet/dotnet}"
"$DOTNET" build SanRemes.sln -c Release
"$DOTNET" test tests/SanRemes.VisualStudio.Tests/SanRemes.VisualStudio.Tests.csproj -c Release --no-build
python3 scripts/package-vsix.py
