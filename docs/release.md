# Verify native builds and publish a release

Building locally does not authorize a tag, a push or publication. A maintainer must authorize each remote operation.

## Native builds

The [Native builds workflow](../.github/workflows/native.yml) runs on pushes, pull requests and manual dispatches. Each job installs from the frozen lockfile and runs the type check, tests, build and [isolated smoke check](development.md#isolate-test-data) on the target architecture. The musl jobs run inside Alpine. The macOS jobs apply and verify an ad hoc signature. The workflow has read-only repository access and does not publish releases.

For a local check, follow [Build from source](../README.md#build-from-source). Use a clean checkout for each target. When preparing a release:

1. Match the workflow's full commit ID to the release revision. Check all [seven target names](../README.md#installation) and their job results.
2. Download each artifact from that run and extract the outer ZIP. Each `sikill-<target>.tar.gz` must contain `sikill` (`sikill.exe` on Windows), `LICENSE` and `licenses/`. Keep the tar archive intact for distribution so the Unix executable bit survives.
3. Verify each archive on its target system. Record SHA-256 hashes with `sha256sum` on Linux or `shasum -a 256` on macOS. Do not describe an ad hoc macOS signature as notarized.
4. For an approved multi-platform release, attach the Linux and macOS archives alongside the Windows assets below. Include every checksum in the notes and compare downloaded files with those hashes after publication.

## Windows release assets

Keep the Windows executable and license ZIP available under their original names so existing download links keep working.

## Choose the revision

1. Use a clean Windows x64 checkout with Bun and Git. Confirm the release commit is on the intended remote branch and has passed the [checks for the changes](../CONTRIBUTING.md#verify-the-change).
2. Match the version in [package.json](../package.json) to a dated [changelog entry](../CHANGELOG.md). The tag is `v` plus that version. Check [existing releases](https://github.com/salmanfaris06/sikill/releases) and tags before choosing it. Never move an existing release tag.
3. Record the full commit ID. Build from that revision in a fresh checkout so earlier builds cannot leave unrelated notices in `dist/licenses`.

## Build and inspect

Run from the repository root in PowerShell:

```powershell
git rev-parse HEAD
bun install --frozen-lockfile
bun run check
bun run build
.\dist\sikill.exe --help
```

Stop on any nonzero exit. Compare the binary's options with [CLI and JSON](../README.md#cli-and-json). Run the [isolated example](development.md#isolate-test-data) through [the named import](development.md#check-a-named-import). Before cleanup, run these checks in the same PowerShell window:

```powershell
$omp = .\dist\sikill.exe @inputs --json | ConvertFrom-Json
$warp = .\dist\sikill.exe @named --json | ConvertFrom-Json
.\dist\sikill.exe @named --agents
$omp.main[0].refs
$warp.main[0].refs
```

Compare the skill names, counts and warnings with the source reports. Expect one observed Warp session and one load. The OMP reference is `demo`; the named import is `warp:demo`. Do not run discovery against personal history to verify a release.

The [notice script](../scripts/notices.ts) copies the project license to `dist/LICENSE` and dependency notices to `dist/licenses/`. Check for `LICENSE-OPENTUI`, `LICENSE-OPENTUI-REACT`, `LICENSE-TERMCN`, `LICENSE-CLI-SPINNERS`, `LICENSE-REACT`, `LICENSE-REACT-RECONCILER`, `LICENSE-SCHEDULER` and notices from the Windows native package. Stop if any are missing.

```powershell
Compress-Archive -Path dist/LICENSE, dist/licenses -DestinationPath dist/sikill-licenses.zip
Get-FileHash -Algorithm SHA256 -Path dist/sikill.exe, dist/sikill-licenses.zip
```

Open the ZIP and confirm it contains `LICENSE` and the `licenses/` directory. Record both hashes outside the archive. Keep `dist/` out of commits.

## Publish and verify

1. In [GitHub Releases](https://github.com/salmanfaris06/sikill/releases), draft a release for the approved tag and commit. Confirm that the tag resolves to the exact revision built above.
2. Summarize user-visible changes and compatibility notes. Include the platform, launch command, SHA-256 hashes and location of the license notices. Attach `sikill.exe` and `sikill-licenses.zip` with those exact names.
3. Review the draft and publish only after approval. Mark it as latest only for a stable release meant to replace the current download.
4. Download both assets from the published tag into a separate directory. Compare their SHA-256 hashes with the recorded values and run the downloaded `sikill.exe --help`. For a new latest release, also check the [README download](https://github.com/salmanfaris06/sikill/releases/latest/download/sikill.exe) against the same executable hash.

If an asset or hash differs, stop distribution and notify the maintainer. Record the affected tag and hashes before preparing a corrected release.
