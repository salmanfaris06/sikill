# Run Sikill with sample data

Reproduce a report without reading personal agent history. The example creates one session, one loaded skill and one installed skill with no loads. It checks both the default OMP import and a named client.

## Set up a checkout

Install [Bun](https://bun.sh/) and Git. For a first checkout, follow the [source instructions](../README.md#quick-start) through `bun install --frozen-lockfile`. Stop before launching the dashboard with default inputs. Run the remaining commands from the repository root.

```sh
bun run start --help
```

The help screen should list `--agent`, `--agents`, `--sessions`, `--skills`, `--db` and `--inspect`. Unlike `--help`, `--agents` reads local history. Run it with the isolated inputs below.

## Isolate test data

On Linux, macOS or Windows, run `bun run build` followed by `bun run smoke` for an automated check. It copies the executable outside the checkout, verifies the license files, compares CLI help, and checks OMP and Warp imports with a temporary SQLite cache. On Linux and macOS it also opens a pseudo-terminal at 80×24 and 36×11, waits for the sample skill and quits. The script removes its sample data on exit.

Use PowerShell 7 for the example below. Keep all three paths together: `--sessions` replaces the log tree, `--skills` replaces the default inventory and `--db` selects a separate cache. A missing option can expose personal history or write to your normal cache.

```powershell
$demo = Join-Path ([IO.Path]::GetTempPath()) ("sikill-" + [guid]::NewGuid())
$sessions = Join-Path $demo 'sessions'
$skills = Join-Path $demo 'skills'
New-Item -ItemType Directory -Path $sessions | Out-Null
foreach ($name in 'audit', 'format') {
    $dir = New-Item -ItemType Directory -Path (Join-Path $skills $name)
    Set-Content -Path (Join-Path $dir.FullName 'SKILL.md') -Value "# $name"
}
$at = [DateTime]::UtcNow.ToString('o')
$header = @{ type = 'session'; id = 'demo'; cwd = '/example/demo'; timestamp = $at }
$load = @{
    type = 'custom_message'; customType = 'skill-prompt'; attribution = 'user'
    id = 'one'; parentId = $null; timestamp = $at; display = $true
    details = @{ name = 'audit'; path = (Join-Path $skills 'audit/SKILL.md') }
    content = 'Review the example.'
}
$header, $load | ForEach-Object { ConvertTo-Json $_ -Compress } |
    Set-Content -Path (Join-Path $sessions 'demo.jsonl') -Encoding utf8NoBOM
$inputs = @('--sessions', $sessions, '--skills', $skills, '--db', (Join-Path $demo 'stats.sqlite'))
$report = bun run start @inputs --json | ConvertFrom-Json
$report.main | Select-Object name, sessions, loads
$report.unused | Select-Object name
```

Expect `audit` with one session and one load. Only `format` should be in `unused`. There is no measured outcome.

## Compare cached and fresh reports

Keep the same PowerShell window open. Repeat the scan with the existing cache, then change only the cache filename. Keep both databases outside `$sessions`.

```powershell
$warm = bun run start @inputs --json | ConvertFrom-Json
$freshInputs = @('--sessions', $sessions, '--skills', $skills, '--db', (Join-Path $demo 'fresh.sqlite'))
$fresh = bun run start @freshInputs --json | ConvertFrom-Json
foreach ($scan in @($warm, $fresh)) {
    $scan.main | Select-Object name, sessions, loads, refs
    $scan.coverage | Select-Object tasks, observed
}
```

Both reports should show `audit`, one session (`demo`), one load, one task and zero observed outcomes. Compare these fields rather than the report time. The [cache tests](../test/scan.test.ts) also change a link target and damage a cached entry without editing the original log. See [cache recovery](architecture.md#cache-and-refresh) for the expected behavior.

## Check a named import

Keep the same PowerShell window open. The example below labels the same synthetic events as a Warp import. It checks the import path, not Warp's native usage cache.

```powershell
$named = @('--agent', 'warp') + $inputs
$agents = bun run start @named --agents --json | ConvertFrom-Json
$import = bun run start @named --json | ConvertFrom-Json
$agents | Select-Object id, status, sessions, loads
$import.main[0].refs
```

Expect `warp`, `observed`, one session, one load and the reference `warp:demo`. The original `$report.main[0].refs` stays `demo`. Each run reads only the selected directory. For an agent-neutral event format, see [portable imports](../README.md#local-agents-and-imports).

## Inspect the dashboard

Run `bun run start @named` without a pipe. Press `?` then `End` to see `warp` under **Local agents**. Press `Esc` to return. Press `2` then `Shift+Tab` and check that **Unobserved** shows `format`. Press `3` to inspect the evidence for `audit`, then `q` to quit. Piping output selects JSON instead of the dashboard.

## Inspect a synthetic warning

Keep `$inputs` from the example. Add a second OMP session with no working directory. The original `demo` session should still contribute one load.

```powershell
$bad = Join-Path $sessions 'missing-cwd.jsonl'
Set-Content -LiteralPath $bad -Value '{"type":"session","id":"example"}' -Encoding utf8NoBOM
$partial = bun run start @inputs --json | ConvertFrom-Json
$partial.diagnostics | Select-Object agent, code, count
bun run start @inputs --inspect
```

Expect one `invalid-header` warning for `omp`. Press `w`, `Enter`, then `Enter` again. Only the local inspector shows `missing-cwd.jsonl`. The details identify the missing `cwd`. Press `q` to exit. Remove only the synthetic file, then check for zero warnings:

```powershell
Remove-Item -LiteralPath $bad
(bun run start @inputs --json | ConvertFrom-Json).warnings
```

## Clean up the example

After closing Sikill, remove the temporary directory created above:

```powershell
Remove-Item -LiteralPath $demo -Recurse
```

## Test an agent adapter

1. Reproduce the client's directory layout under a temporary home. Check the [registry tests](../test/agents.test.ts) for platform-specific paths. Use a synthetic database or transcript with the native record structure.
2. Run discovery and a named import separately. In a shared store, verify the recorded owner during discovery and the selected ID during import. A portable `skill_loaded` event tests the shared format, not the native reader.
3. Pair a complete result with an omitted or truncated one. Only the complete result should count. For a copied conversation, include a load before the fork and one after it. Only the new load should count.
4. Repeat the scan with a warm cache. Compare the agent ID, project, session references and load timestamps. Check that neither the cache nor the report contains the test prompt, absolute paths or tool output.

Use the temporary directory pattern in [the integration tests](../test/multi-agent.test.ts) or the in-memory renderer in [the terminal tests](../test/tui.test.ts). Choose checks from the [verification table](../CONTRIBUTING.md#verify-the-change). For a distributable build, follow the [release procedure](release.md).
