#!/usr/bin/env bun
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { projectKey } from './identity';
import type { GetReport, Snapshot } from './model';
import { buildReport } from './report';
import { scan, type ScanOptions } from './scan';
import { runTui } from './tui';

const help = `Sikill · Local OMP skill usage and task outcomes

  sikill [--sessions DIR] [--skills DIR ...] [--db FILE] [--json] [--no-motion]

  --sessions DIR  OMP session logs (JSONL). Defaults to $PI_CODING_AGENT_DIR/sessions
                  or ~/.omp/agent/sessions.
  --skills DIR    Replace the default inventory with a directory of */SKILL.md files.
                  Repeat this option to scan multiple directories.
  --db FILE       Metrics cache. Defaults to ~/.sikill/stats.sqlite.
  --json          Print a 30-day report for all projects as JSON and exit.
  --no-motion     Disable the loading spinner and chart transitions.
  -h, --help      Show this help.

Dashboard: o overview · i impact · 1 ranking · 2 subagents · 3 unobserved
           4 needs review · 5 pairs · 6 non-routine pairs · 7 combinations
           8 daily/hourly · 9 projects · s sessions · a stats
           d period · p project · / search · Enter details · t trend
           Esc back · r refresh · m motion · ? help · q quit`;

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' },
      'no-motion': { type: 'boolean' },
      sessions: { type: 'string' }, db: { type: 'string' }, skills: { type: 'string', multiple: true },
    },
  });
  if (values.help) { console.log(help); return; }
  const home = homedir();
  const agent = process.env.PI_CODING_AGENT_DIR || join(home, '.omp', 'agent');
  const cwd = process.cwd();
  const providers = ['.agents', '.claude', '.codex', '.opencode'];
  const global = [join(agent, 'skills'), join(agent, 'managed-skills'),
  ...providers.map(p => join(home, p, 'skills')), join(home, '.config', 'opencode', 'skills')];
  const options: ScanOptions = {
    sessions: values.sessions ?? join(agent, 'sessions'),
    database: values.db ?? join(home, '.sikill', 'stats.sqlite'),
    roots: values.skills?.map(dir => ({ dir: resolve(dir), project: null })) ?? [
      ...global.map(dir => ({ dir, project: null, optional: true })),
      ...['.omp', ...providers].map(p => ({ dir: join(cwd, p, 'skills'), project: projectKey(cwd), optional: true })),
    ],
  };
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
  await runTui(getReport, { motion: !values['no-motion'] && process.env.SIKILL_REDUCED_MOTION !== '1' });
}

main().catch(error => {
  console.error('Sikill:', error instanceof Error ? error.message : 'Could not open the report.');
  process.exitCode = 1;
});
