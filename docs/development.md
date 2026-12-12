# Run Sikill with sample data

Use this walkthrough to reproduce a report without reading personal OMP history. It creates one session, one loaded skill and one installed skill with no loads.

## Set up a checkout

Install [Bun](https://bun.sh/) and Git. For a first checkout, follow the [source instructions](../README.md#quick-start) through `bun install --frozen-lockfile`. Stop before launching the dashboard with default inputs. Run the remaining commands from the repository root.

```sh
bun run start --help
```

The help screen should list `--sessions`, `--skills` and `--db`. You don't need a compiled executable to work on the source.

## Isolate test data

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

Expect `audit` with one session and one load. Only `format` should be in `unused`. There is no measured outcome. Run the export again with the same `$inputs` to exercise [cache reuse](architecture.md#cache-and-refresh).

## Inspect the dashboard

In the same PowerShell window, run `bun run start @inputs` without a pipe. Press `3` and check that **Unobserved** shows `format`. Press `i` to inspect the evidence for `audit`, then `q` to quit. Piping output selects JSON instead of the dashboard.

After closing Sikill, remove the temporary directory created above:

```powershell
Remove-Item -LiteralPath $demo -Recurse
```

For an automated regression case, use the temporary directory pattern in [the scan tests](../test/scan.test.ts) or the in-memory renderer in [the terminal tests](../test/tui.test.ts). Choose checks from the [verification table](../CONTRIBUTING.md#verify-the-change). For a distributable build, follow the [release procedure](release.md).
