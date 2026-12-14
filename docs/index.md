# Sikill documentation

[Run Sikill with npx or Bun](../README.md#run-with-npm-or-bun) without a checkout. To try it without scanning personal history, follow the [sample data guide](development.md).

- [Install the global command](../README.md#global-install) or [download a standalone executable](../README.md#native-downloads).
- [Build from source](../README.md#build-from-source) to test local changes.
- [Troubleshoot installation](../README.md#troubleshooting) or [choose CLI options](../README.md#usage).

## Read a report

| Question | Read |
| --- | --- |
| Where does Sikill look for my agent? | [Agent IDs and local stores](../README.md#supported-agents) and [shared stores](../README.md#shared-stores) |
| Why is an agent listed without any loads? | [Agent status](metrics.md#agent-status) and [data gaps](metrics.md#data-gaps) |
| Which file triggered a warning, and what can I do? | [Find a scan warning](../README.md#find-a-scan-warning) or [try a synthetic warning](development.md#inspect-a-synthetic-warning) |
| Which formats can I import, and which agent gets credit? | [Local agents and imports](../README.md#local-agents-and-imports) and [shared stores](../README.md#shared-stores) |
| What if Sikill rejects my cache? | [Troubleshooting](../README.md#troubleshooting) and [cache recovery](architecture.md#cache-and-refresh) |
| Why did a second skill load clear a test result? | [Installations and task outcomes](metrics.md#what-qualifies-as-an-outcome) |
| Which keys open Daily, filters or a skill's history? | [Keyboard shortcuts](../README.md#keyboard-shortcuts) |
| How do a load, a session and a task differ? | [Sikill vocabulary](../CONTEXT.md) |
| Why do the chart, ranking and Unobserved list show different counts? | [Counting rules](metrics.md) |
| Does a higher percentage mean a skill helped? | [Reading Impact](../README.md#reading-the-impact-tab) and [recommendations](metrics.md#recommendations) |
| How do I choose inputs or export a report? | [CLI and JSON](../README.md#cli-and-json) |
| Why did my skill rows change after upgrading? | [JSON migration](../README.md#upgrading-json-consumers) and [per-source evidence](metrics.md#recommendations) |
| What's safe to share? | [Privacy](../README.md#privacy) |

## Work on Sikill

| Task | Read |
| --- | --- |
| Reproduce a problem without reading personal logs | [Development and isolated data](development.md) |
| Check a repeat scan against a fresh cache | [Compare cached and fresh reports](development.md#compare-cached-and-fresh-reports) |
| Follow a value from a log into the dashboard or JSON | [Architecture](architecture.md) |
| Add a reader or change how sessions are attributed | [Discovery and attribution](architecture.md#discovery-and-attribution) and [adapter tests](development.md#test-an-agent-adapter) |
| Understand why extraction changes can require a rescan | [Decision 0001: cache derived facts](adr/0001-cache-derived-facts.md) |
| Change a terminal view | [Terminal design](../DESIGN.md) |
| Preview the website without scanning history | [Homepage and design decision](website.md) |
| Work as a coding agent | [Repository instructions](../AGENTS.md) |
| Report a bug, submit a change or review one | [Contribution guide](../CONTRIBUTING.md) |
| Sync the GitHub README to npm | [Automatic npm README publishing](release.md#automatic-npm-readme-publishing) |
| Package and verify a release | [Release pull requests](release.md#release-pull-requests), [npm distribution](release.md#npm-distribution), [native builds](release.md#native-builds) and [version history](../CHANGELOG.md) |

## Research

The [original study of skill usage and impact](research/penggunaan-dan-dampak-skill.md) includes proposals and measurement limitations. Use the [metrics reference](metrics.md) for what Sikill currently counts.
