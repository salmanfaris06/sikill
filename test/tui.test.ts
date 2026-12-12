import { expect, test } from 'bun:test';
import { createTestRenderer } from '@opentui/core/testing';
import { runTui } from '../src/tui';
import { buildReport } from '../src/report';
import type { GetReport, Snapshot } from '../src/model';

const at = new Date(2026, 4, 15, 14, 30).getTime();
const data: Snapshot = {
  inventory: [], warnings: 2, sessions: [{
    project: 'proyek-a', id: 'sesi-a', subagent: false, durationMs: null, cost: null, incomplete: false,
    tasks: [], loads: [
      { name: 'audit', source: 'global', at, via: 'command' },
      { name: 'audit', source: 'global', at, via: 'read' },
      { name: 'qdpro', source: 'lokal', at: at - 86_400_000, via: 'read' },
    ],
  }]
};
const getReport: GetReport = async (days, project) => buildReport(data, days, project, at);

async function terminal(get: GetReport = getReport, motion = false) {
  const ui = await createTestRenderer({ width: 100, height: 28, kittyKeyboard: true });
  const closed = runTui(get, { renderer: ui.renderer, motion });
  return {
    ...ui, closed,
    async frame(...keys: string[]) {
      for (const key of keys) ui.mockInput.pressKey(key === 'ESCAPE' ? '\x1b[27u' : key);
      await ui.flush();
      return ui.captureCharFrame();
    },
    async [Symbol.asyncDispose]() { await ui.dispose(); await closed; },
  };
}

test('ringkasan interaktif, jam lokal, sesi, proyek, tren dan bantuan', async () => {
  await using ui = await terminal();
  const overview = await ui.waitForFrame(text => text.includes('Peringkat · sesi unik'));
  expect(overview).toContain('1 sesi · 2 skill · 3 muat');
  expect(overview).toContain('audit');
  expect(overview).toContain('gerak:mati');
  expect(await ui.frame('m')).toContain('gerak:aktif');
  expect(await ui.frame('t')).toContain('Tren · sesi unik');
  expect(await ui.frame('ESCAPE', '8', 'RETURN')).toContain('puncak 2');
  expect(await ui.frame('END')).toContain('audit · global');
  expect(await ui.frame('ESCAPE', '9')).toContain('proyek-a');
  expect(await ui.frame('RETURN')).toContain('qdpro · lokal');
  expect(await ui.frame('ESCAPE', 's', 'RETURN')).toContain('ID sesi: sesi-a');
  expect(await ui.frame('ESCAPE', 'a')).toContain('[a Statistik]');
  expect(await ui.frame('[', 'RETURN')).toContain('Detail · 2026-05-14');
  expect(await ui.frame('ESCAPE')).toContain('▣ 2026-05-14');
  expect(await ui.frame('4')).toContain('Bukti belum cukup');
  expect(await ui.frame('?')).toContain('Bantuan · Sikill');
  expect(await ui.frame('ESCAPE', 'o', 'd', 'HOME', 'RETURN')).toContain('7 hari');
  expect(await ui.frame('p', 'END', 'RETURN')).toContain('7 hari · proyek-a');
});

test('Impact memakai tugas unik, membuka bukti pasangan, lalu mengikuti periode', async () => {
  const sample: Snapshot = {
    ...data, sessions: [{
      ...data.sessions[0], loads: [...data.sessions[0].loads, { name: 'lama', source: 'lokal', via: 'read', at: at - 15 * 86_400_000 }],
      tasks: [
        { at, firstLoad: 0, loadCount: 3, model: 'm', kind: 'review', outcomes: { tests: false, testCommand: false } },
        { at: at - 15 * 86_400_000, firstLoad: 3, loadCount: 1, model: 'm', kind: 'review', outcomes: {} },
      ],
    }]
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  const impact = await ui.frame('i');
  expect(impact).toContain('Bukti: 1/2 tugas');
  expect(impact).toContain('lama');
  expect(await ui.frame('RETURN')).toContain('Detail · audit');
  expect(await ui.frame('ESCAPE', 'd', 'HOME', 'RETURN')).toContain('Bukti: 1/1 tugas');
  ui.resize(36, 11);
  const narrow = await ui.frame();
  expect(narrow).toContain('audit');
  expect(narrow).not.toContain('lama');
  expect(narrow).toContain('q keluar');
  ui.resize(80, 24);
  expect(await ui.frame('7', 'RETURN')).toContain('Kombinasi lengkap dalam satu tugas.');
  expect(await ui.frame('ESCAPE', '5', 'RETURN')).toContain('Pasangan ini juga dihitung');
});

test('pencarian tetap terisolasi dari pintasan saat terminal berubah ukuran', async () => {
  await using ui = await terminal();
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(36, 11);
  const narrow = await ui.frame();
  expect(narrow).toContain('Sesi');
  expect(narrow).toContain('q keluar');
  await ui.frame('/');
  await ui.mockInput.typeText('qdp');
  ui.resize(31, 10);
  const tiny = await ui.frame();
  expect(tiny).toContain('Esc batal cari');
  expect(tiny).not.toContain('qdp');
  ui.resize(60, 12);
  expect(await ui.frame()).toContain('qdp');
  const found = await ui.frame('RETURN');
  expect(found).toContain('qdpro');
  expect(found).not.toContain('audit');
  expect(await ui.frame('ESCAPE')).toContain('audit');
});

test('keluar membatalkan pemindaian yang belum selesai', async () => {
  let stopped = false;
  await using ui = await terminal(async (_days, _project, _refresh, signal) => {
    const { promise, reject } = Promise.withResolvers<never>();
    signal!.addEventListener('abort', () => { stopped = true; reject(signal!.reason); }, { once: true });
    return promise;
  }, true);
  expect(await ui.frame()).toContain('Memuat');
  ui.mockInput.pressKey('q');
  await ui.closed;
  expect(stopped).toBe(true);
});

test('pindai manual mempertahankan data, gagal ganti periode lalu coba lagi pada target yang sama', async () => {
  const gate = Promise.withResolvers<void>();
  let calls = 0;
  await using ui = await terminal(async (...args) => {
    ++calls;
    if (calls === 2) await gate.promise;
    if (calls === 3) throw new Error('izin baca');
    return getReport(...args);
  }, true);
  await ui.waitForFrame(text => text.includes('audit'));
  const busy = await ui.frame('ARROW_DOWN', 'r');
  gate.resolve();
  expect(busy).toContain('Memuat');
  expect(busy).toContain('audit');
  await ui.waitForFrame(text => !text.includes('Memuat'));
  expect(await ui.frame('RETURN')).toContain('Detail · qdpro');
  const failed = await ui.frame('ESCAPE', 'd', 'HOME', 'RETURN');
  expect(failed).toContain('Gagal memuat 7 hari');
  expect(failed).toContain('30 hari · Semua proyek');
  await ui.frame('r');
  await ui.waitForFrame(text => text.includes('7 hari · Semua proyek') && text.includes('audit'));
  expect(calls).toBe(4);
});
