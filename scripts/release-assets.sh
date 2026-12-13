#!/usr/bin/env bash
# Run in the directory containing the seven native build artifacts.
set -euo pipefail

archives=(sikill-linux-{x64,arm64}-{gnu,musl}.tar.gz sikill-macos-{x64,arm64}.tar.gz)
for archive in "${archives[@]}" sikill-windows-x64.tar.gz; do
  test -s "$archive"
  test "$(sha256sum "$archive" | cut -d ' ' -f 1)" = "$(cat "$archive.sha256")"
done

tar -xzf sikill-windows-x64.tar.gz sikill.exe LICENSE licenses
# Keep the two Windows download names used by existing installations.
pwsh -NoProfile -Command '$ErrorActionPreference = "Stop"; Compress-Archive -Path LICENSE, licenses -DestinationPath sikill-licenses.zip'
unzip -q sikill-licenses.zip -d notices
cmp LICENSE notices/LICENSE
diff -r licenses notices/licenses
sha256sum "${archives[@]}" sikill.exe sikill-licenses.zip > SHA256SUMS
