#!/usr/bin/env bun
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { projectKey } from './identity';
import type { GetReport, Snapshot } from './model';
import { buildReport } from './report';
import { scan, type ScanOptions } from './scan';
import { runTui } from './tui';

const help = `Sikill · Statistik skill OMP lokal

  sikill [--sessions DIR] [--skills DIR ...] [--db FILE] [--json] [--no-motion]

  --sessions DIR  Folder JSONL OMP. Bawaan: $PI_CODING_AGENT_DIR/sessions
                  atau ~/.omp/agent/sessions.
  --skills DIR    Ganti inventaris bawaan dengan folder berisi */SKILL.md.
                  Ulangi untuk beberapa folder.
  --db FILE       Cache metrik. Bawaan: ~/.sikill/stats.sqlite
  --json          Cetak laporan 30 hari untuk semua proyek dan keluar.
  --no-motion     Matikan indikator bergerak dan transisi grafik.
  -h, --help      Tampilkan panduan ini.

Terminal: 1–4 daftar skill · 5 pasangan · 6 pasangan tanpa rutin · 7 kombinasi
          o ringkasan · i Impact · 8 harian/jam · 9 proyek · s sesi · a statistik
          d periode · p proyek · / cari · Enter rincian · ? bantuan
          t tren · Esc kembali · r muat ulang · q keluar`;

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
  console.error('Sikill:', error instanceof Error ? error.message : 'Gagal membuka laporan.');
  process.exitCode = 1;
});
