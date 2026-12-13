# Verify native builds and publish a release

Building locally does not authorize a tag, a push or publication. A maintainer must authorize each remote operation.

## Native builds

The [Native builds workflow](../.github/workflows/native.yml) runs on pushes, pull requests and manual dispatches. Each job installs from the frozen lockfile and runs the type check, tests, build and [isolated smoke check](development.md#isolate-test-data) on the target architecture. The musl jobs run inside Alpine. The macOS jobs apply and verify an ad hoc signature. The workflow has read-only repository access and does not publish releases.

For a local check, follow [Build from source](../README.md#build-from-source). Use a clean checkout for each target. When preparing a release:

1. Match the workflow's full commit ID to the release revision. Check all [seven target names](../README.md#installation) and their job results.
2. Download each artifact from that run and extract the outer ZIP. Each `sikill-<target>.tar.gz` must contain `sikill` (`sikill.exe` on Windows), `LICENSE` and `licenses/`. The workflow extracts each archive on its runner, compares it with the tested files and logs its SHA-256. Match the downloaded archive to that digest. Keep the Unix archives intact so the executable bit survives.
3. For an approved multi-platform release, attach the four Linux and two macOS archives alongside the two Windows assets below. Do not describe an ad hoc macOS signature as notarized. Include every published checksum in the notes and compare downloaded files with those hashes after publication.
4. Check the versioned [installation links](../README.md#installation), the [JSON migration notes](../README.md#upgrading-json-consumers) and the latest Windows link. Update the preview images from synthetic sessions whenever the terminal changes.

## Windows release assets

Keep the Windows executable and license ZIP available under their original names so existing download links keep working.

## Choose the revision

1. Use a clean Windows x64 checkout with Bun and Git. Confirm the release commit is on the intended remote branch and has passed the [checks for the changes](../CONTRIBUTING.md#verify-the-change).
2. Verify that the release revision moves the applicable **Unreleased** notes into a dated [changelog entry](../CHANGELOG.md) for the version in [package.json](../package.json). Check that it covers rescan requirements and changes to accepted inputs. The tag is `v` plus that version. Check [existing releases](https://github.com/salmanfaris06/sikill/releases) and tags before choosing it. Never move an existing release tag.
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

The binary just read a cache populated by the source checkout. Repeat the [cache comparison](development.md#compare-cached-and-fresh-reports) with `.\dist\sikill.exe` instead of `bun run start`. Change `fresh.sqlite` to `binary.sqlite` so the binary creates its own cache. Expect the same counts and references.

Check that the [synthetic warning](development.md#inspect-a-synthetic-warning) returns the same `diagnostics` in the binary and source reports. Verify that `--inspect` does not expose the synthetic filename in redirected output.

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
