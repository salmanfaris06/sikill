# Verify native builds and publish a release

Merging application changes into `main` authorizes automatic publication to GitHub and npm. Review the version impact and migration notes **before merging the application PR**. Local builds do not publish anything. For README-only changes, see [automatic npm README publishing](#automatic-npm-readme-publishing).

## Release pull requests

Only the [release app](#configure-the-release-app) enables auto-merge in this workflow. Developers still decide when to merge application PRs.

1. Merge application changes into `main` through normal PRs. Use a Conventional Commit subject for the squash commit or PR title. `feat:` advances the minor version. `!` before the colon or a `BREAKING CHANGE:` footer advances the major version, even before 1.0. Other application changes, including `fix:`, advance the patch. The largest change wins. Add compatibility or rescan instructions under `## Unreleased` at the top of the [changelog](../CHANGELOG.md). If present, these notes replace the generated commit list.
2. After a successful **Native builds** or **Sync npm README** run on `main`, [Prepare release PR](../.github/workflows/release-pr.yml) compares `main` with the tag for the version in `package.json`. Changes to `src/`, runtime dependencies, `bun.lock`, the build, notices, package builder or npm launcher qualify. Documentation, tests and CI alone do not start a release. Any lockfile change counts because it can change transitive dependencies.
3. The workflow opens or refreshes one PR from `automation/release`. It bumps the higher of the tagged version and `sikill@latest`, dates the changelog and updates all eight README downloads. For example, a fix after native `0.3.3` and launcher `0.3.5` produces `0.3.6`. Do not edit this bot branch. Correct the source on `main` and let the workflow refresh the PR. If the application changes are reverted, it closes the obsolete PR.
4. The app checks the PR author, repository, branches and exact revisions. GitHub merges the generated PR once it is up to date and all seven required native checks pass. The native launcher includes the new README links, so the README workflow skips its separate patch.
5. After all seven builds pass again on the merge commit, **Native builds** checks the merged PR, version and changed files. It verifies archive digests, creates a new tag at that commit and publishes eight GitHub downloads with SHA-256 hashes. It downloads the files again and checks the latest Windows executable. Only then does it start the [npm deployment](#npm-distribution) for that tag using the same build artifacts.

### Configure the release app

1. Install a private GitHub App only on `salmanfaris06/sikill`. Grant **Contents** and **Pull requests** read/write. Keep the default Actions token read-only. The app token lets GitHub run PR checks without asking someone to approve a workflow-created PR.
2. Limit the `release-bot` environment to the `main` branch. Store `RELEASE_APP_PRIVATE_KEY` as its secret and `RELEASE_APP_CLIENT_ID` as its variable. Set the repository variable `RELEASE_BOT_ID` to the numeric user ID of the app's `[bot]` account, not the App ID or installation ID.
3. Restrict creation, updates and deletion of `automation/release` to that app. Restrict creation of `v*` tags to the app. Use a separate tag rule that forbids updates and deletions without exceptions. Do not give the app a bypass on `main`.
4. Require PRs and all seven up-to-date GitHub Actions checks on `main`. Enable **Allow auto-merge** under repository settings and configure the [npm publishers](#npm-distribution). To pause publication, disable **Prepare release PR** and cancel auto-merge on any open release PR before merging more changes.

### Request a distribution patch

To align the published downloads without changing the application, submit a PR with `## Unreleased (distribution patch X.Y.Z)` as the first changelog entry and explain the change below it. Replace `X.Y.Z` with the next patch above both the tagged version and `sikill@latest`. The release PR consumes this heading. If npm advances, update the request. If application changes arrive, use a normal `## Unreleased` heading and review the notes instead. Merging this request starts the same automatic release process.

### Recover a stopped release

- If no proposal appeared, check the last workflow run and the tag for `package.json`. Run **Prepare release PR** manually on `main` to refresh the proposal. A missing tag can mean the previous release is still building.
- If a build failed before tagging, fix the cause and rerun the failed jobs for the approved revision. Never move a tag. If a tag or draft already exists, check its commit and artifacts before completing the [manual publication checks](#publish-and-verify). Do not rerun publication to overwrite an existing release.
- If GitHub succeeded but npm stopped, keep the GitHub release. Check all eight package versions first. If none were published, correct the protection rules or publisher settings, then retry the failed tag run. If only some were published, stop and reconcile their hashes before deciding on a new version. Do not republish a version.

## Native builds

The [Native builds workflow](../.github/workflows/native.yml) runs on pull requests, manual dispatches and pushes to `main`. A push to `main` skips it if every changed file is outside the application: `web/`, `docs/`, `plans/`, `.github/`, `logo.png`, `.gitignore` or a root Markdown file. `CHANGELOG.md` and the workflow itself still start a run. Pushing a branch without a pull request builds nothing. For a pull request limited to the same files, the seven required checks pass without building or testing the application. Each build installs from the frozen lockfile and runs the type check, tests, build and [isolated smoke check](development.md#isolate-test-data) on the target architecture. The musl jobs run inside Alpine. The macOS jobs apply and verify an ad hoc signature. The build jobs have read-only repository access. The automatic npm dispatch reuses the verified build instead of recompiling.

For a local check, follow [Build from source](../README.md#build-from-source). Use a clean checkout for each target. When preparing a release:

1. Match the workflow's full commit ID to the release revision. Check all [seven targets](../README.md#native-downloads) and their job results.
2. Download the `sikill-*` artifacts from that run and extract the outer ZIPs. Each `sikill-<target>.tar.gz` must contain `sikill` (`sikill.exe` on Windows), `LICENSE` and `licenses/`. The workflow extracts each archive on its runner, compares it with the tested files and logs its SHA-256. Match the downloaded archive to that digest. Keep the Unix archives intact so the executable bit survives.
3. For an approved multi-platform release, attach the four Linux and two macOS archives alongside the two Windows assets below. Do not describe an ad hoc macOS signature as notarized. Include every published checksum in the notes and compare downloaded files with those hashes after publication.
4. Check the versioned [native download links](../README.md#native-downloads), the [JSON migration notes](../README.md#upgrading-json-consumers) and the latest Windows link. Update the preview images from synthetic sessions whenever the terminal changes.

## npm distribution

Users run the unscoped [sikill package](../README.md#run-with-npm-or-bun). The root `package.json` sets `private: true` to prevent accidental publication of the checkout. Never publish from the repository root.

After `bun run build` and `bun run smoke`, use Node.js 24 with npm and Bun to run `bun run smoke:npm`. It packs the host binary with its license notices and the launcher with all seven exact-version optional dependencies. It starts a temporary loopback registry, exercises `npx`, `bunx` and `bunx --bun` with synthetic data, then closes the registry. On Windows it uses `bun x` for a cold install and tests `bunx` against a local install. `bun run pack:npm` just creates the two tarballs under `dist/npm/`.

1. Confirm publishing access to `sikill` and the seven `@salmanfarisy/sikill-*` packages. Run `npm view sikill@latest version` before choosing a stable version for `package.json`. The new version must be higher than the published launcher, including README patches. Never reuse an existing Git tag.
2. Inspect the eight `npm-*` artifacts from one successful native run at the approved tag. Read each manifest with `tar -xOf FILE.tgz package/package.json`. Check the version, package names, platform restrictions, executable permissions and license notices.
3. Restrict the GitHub `npm` environment to exactly one rule under **Selected branches and tags**: **Tag** `v*`. Remove required reviewers only after setting up the [release app and tag rules](#configure-the-release-app). In the npm settings for **each** package, configure a [GitHub trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `salmanfaris06/sikill`, workflow `native.yml`, environment `npm`. Allow direct `npm publish`. No npm token is needed.
4. The GitHub Release starts **Native builds** on the matching `vX.Y.Z` tag. The workflow requires a merged app PR at that commit and a published eight-asset release. It checks the original `main` run and publishes the launcher last. For authorized manual recovery, select **Publish all eight packages** on that tag. Supply the original run ID to reuse its artifacts within 14 days. Leave it empty only for an approved rebuild.
5. The workflow checks `latest`, provenance metadata and the SHA-512 of each public tarball against its build artifact. Registry metadata can appear before the tarball is downloadable. The workflow retries reads, never publication. If verification times out, check the exact version before treating a package as missing. Never republish an existing version.
6. In empty directories with fresh caches, run `npx sikill@latest --help` and `bun x --bun sikill@latest --help`. Compare both outputs with `bun run start --help` from the release checkout. Run the [sample import](development.md#try-the-published-cli) with each launcher. GitHub Releases remain a separate operation.

## Automatic npm README publishing

The [README workflow](../.github/workflows/npm-readme.yml) runs when the root `README.md` changes on `main`. It skips native version bumps and identical content. For other changes it increments the launcher's patch version and keeps the published executable dependencies, launcher code and license. It does not change Git versions or tags.

Both npm workflows share the `npm-publish` queue. If the next patch is already published or reserved by `package.json`, the README workflow stops. Finish the native release first, then run **Sync npm README** on `main` if the registry still differs. A native release must use a higher version than `sikill@latest`.

### Configure the publisher

1. In GitHub, restrict the `npm-readme` environment to the `main` branch. Protect changes to `main`, especially workflow and publishing scripts. This environment allows automatic deployment without a reviewer.
2. In npm, add a [trusted publisher](https://docs.npmjs.com/trusted-publishers/) to **sikill only** for `salmanfaris06/sikill`, workflow `npm-readme.yml`, environment `npm-readme`. Enable direct `npm publish`. Keep the native publisher separate. Complete the first publish within two days of adding the publisher.
3. To preview a change, run **Sync npm README** manually on `main` with **dry_run** enabled. Clear it to publish a pending difference. The workflow checks the published SHA-512 before packaging and verifies the new README, `latest` and downloaded tarball after publication. If verification times out, check the registry before starting another run.

## Windows release assets

The following procedure is for manual verification or authorized recovery. For a normal release, use the [release PR](#release-pull-requests).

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
