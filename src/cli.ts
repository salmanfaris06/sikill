#!/usr/bin/env bun
import './libc';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { agentSources, ompRoot, type AgentCatalog } from './agents';
import { diagnostic, invalidScope, unknownAgent } from './diagnostics';
import { projectKey } from './identity';
import type { GetReport, Snapshot } from './model';
import { buildReport } from './report';
import { scan, type ScanOptions } from './scan';
import { runTui } from './tui';
import { Inspection } from './inspect';

const help = `Sikill · Local skill usage and task outcomes

  sikill [--agent ID ...] [--sessions DIR] [--skills DIR ...] [--db FILE]
         [--agents] [--json] [--inspect] [--no-motion]

  --agent ID      Scan one agent. Repeat or separate IDs with commas. Default: all.
  --agents        List agent IDs and local evidence across all history, then exit.
  --sessions DIR  Only import transcripts from DIR. Use one --agent ID to label
                  the import. Without --agent, read OMP JSONL as before.
  --skills DIR    Replace the default inventory with a directory of */SKILL.md files.
                  Repeat this option to scan multiple directories.
  --db FILE       New file or existing Sikill cache. Default: ~/.sikill/stats.sqlite.
  --json          Print a 30-day report with scan diagnostics as JSON and exit.
  --inspect       Show local file locations in the interactive warning list only.
  --no-motion     Disable the loading spinner and chart transitions.
  -h, --help      Show this help.

Dashboard: 1 Overview · 2 Skills · 3 Impact · 4 Activity · 5 Patterns
           ← → switch tabs · Tab / Shift+Tab switch views
           Skills: Main / Subagents / Unobserved by name
           Impact: outcomes by name, recommendations by source
           Activity: Daily (Enter for hours) / Projects / Sessions
           Patterns: Pairs / Combinations by skill name across sources
           f toggle Needs review in Impact or exclude routine names in Pairs
           d period · p project · / search · Enter details · t trend
           w scan diagnostics · r rescan · Esc back · m motion · ? help · q quit`;

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' },
      'no-motion': { type: 'boolean' }, inspect: { type: 'boolean' },
      agent: { type: 'string', multiple: true }, agents: { type: 'boolean' },
      sessions: { type: 'string' }, db: { type: 'string' }, skills: { type: 'string', multiple: true },
    },
  });
  if (values.help) { console.log(help); return; }
  const home = homedir();
  const cwd = process.cwd();
  const agent = ompRoot(home, cwd, process.env, process.platform);
  const catalog = agentSources(home, cwd, process.env, process.platform);
  const ids = new Set(values.agent?.flatMap(value => value.split(',').map(id => id.trim().toLowerCase())));
  for (const id of ids) {
    if (!Object.hasOwn(catalog, id)) throw new Error(unknownAgent);
  }
  let sessions: AgentCatalog | string = catalog;
  if (values.sessions !== undefined) {
    if (!values.sessions.trim() || ids.size > 1) throw new Error(invalidScope);
    const [id] = ids;
    sessions = !id ? values.sessions : {
      [id]: { name: catalog[id].name, sources: [{ dir: values.sessions, pattern: /\.(?:json|chat|(?:jsonl|ndjson)(?:\.(?:zst|zstd|gz))?|db|sqlite3?)$/i }] },
    };
  } else if (ids.size && !ids.has('synthetic')) {
    sessions = Object.fromEntries(Object.entries(catalog).filter(([id]) => ids.has(id)));
  }

  const providers = ['.agents', '.claude', '.codex', '.opencode', '.gemini', '.copilot', '.cursor', '.kiro', '.roo', '.cline', '.kimi', '.qwen'];
  const global = [join(agent, 'skills'), join(agent, 'managed-skills'), join(home, '.pi', 'agent', 'skills'),
  ...providers.map(p => join(home, p, 'skills')), join(home, '.config', 'opencode', 'skills')];
  const options: ScanOptions = {
    sessions, explicit: values.sessions !== undefined, filter: ids.size ? ids : undefined,
    database: values.db ?? join(home, '.sikill', 'stats.sqlite'),
    roots: values.skills?.map(dir => ({ dir: resolve(dir), project: null })) ?? [
      ...global.map(dir => ({ dir, project: null, optional: true })),
      ...['.omp', ...providers].map(p => ({ dir: join(cwd, p, 'skills'), project: projectKey(cwd), optional: true })),
    ],
  };
  if (values.agents) {
    const { agents } = await scan({ ...options, roots: [] });
    if (values.json) console.log(JSON.stringify(agents, null, 2));
    else {
      console.log('Agent ID              Local evidence    Sessions   Loads   All history, including subagents');
      for (const row of agents!) {
        const counts = row.sessions ? `${String(row.sessions).padStart(8)}${String(row.loads).padStart(8)}` : '       -       -';
        console.log(`${row.id.padEnd(22)}${row.status.padEnd(16)}${counts}   ${row.name}`);
      }
    }
    return;
  }
  let data: Snapshot | undefined;
  const getReport: GetReport = async (days, project, refresh, signal) => {
    if (refresh || !data) data = await scan(options, signal);
    signal?.throwIfAborted();
    return buildReport(data, days, project);
  };
  if (values.json || !process.stdout.isTTY || !process.stdin.isTTY) {
    console.log(JSON.stringify(await getReport(30, null, true), null, 2));
    return;
  }
  if (values.inspect) options.inspection = new Inspection();
  await runTui(getReport, { inspection: options.inspection, motion: !values['no-motion'] && process.env.SIKILL_REDUCED_MOTION !== '1' });
}

main().catch(error => {
  console.error('Sikill:', diagnostic(error));
  process.exitCode = 1;
});
