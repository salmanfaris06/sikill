import type { ActivityDay, ActivityProject, ActivitySession, Report } from './model';
import { cell, details, source, tableLine, title, totals, wrap, type Entry, type Line } from './view';
import { combinationEvidence, impactDetails, impactLine } from './impact-view';

export const tabs = {
  o: 'Ringkasan', i: 'Impact', '1': 'Peringkat', '2': 'Subagen', '3': 'Tidak teramati', '4': 'Perlu ditinjau',
  '5': 'Pasangan', '6': 'Tanpa rutin', '7': 'Kombinasi', '8': 'Harian', '9': 'Proyek', s: 'Sesi', a: 'Statistik',
};
export type Tab = keyof typeof tabs;
export const order: Tab[] = ['o', 'i', '1', '8', '9', 's', 'a', '2', '3', '4', '5', '6', '7'];
export type Item = Entry | ActivityDay | ActivityProject | ActivitySession;

export function items(r: Report, tab: Tab): Item[] {
  switch (tab) {
    case 'i': return r.main.toSorted((a, b) => Number(b.review) - Number(a.review)
      || b.impact!.observed - a.impact!.observed || b.impact!.tasks - a.impact!.tasks);
    case '2': return r.subagents;
    case '3': return r.unused;
    case '4': return r.main.filter(row => row.review);
    case '5': return r.pairs;
    case '6': return r.mainSessions < 10 ? [] : r.pairs.filter(pair => !pair.hasRoutine);
    case '7': return r.combinations;
    case '8': return r.activity.daily.toReversed();
    case '9': return r.activity.projects;
    case 's': return r.activity.sessions;
    case 'a': return [];
    default: return r.main;
  }
}

export function emptyMessage(r: Report, tab: Tab) {
  switch (tab) {
    case '2': return 'Belum ada pemuatan di sesi subagen. Pilih periode lain dengan d.';
    case '3': return 'Semua skill dalam inventaris teramati, atau inventaris kosong.';
    case '4': return r.main.some(row => row.comparisons.some(c => c.match === 'exact' && c.baseline.known >= 10 && c.withSkill.known >= 10))
      ? 'Tidak ada selisih yang memenuhi ambang tinjauan.'
      : 'Bukti belum cukup. Perlu 10 tugas terukur per kelompok yang setara.';
    case '5': return 'Belum ada pasangan dalam tugas yang sama.';
    case '6': return r.mainSessions < 10 ? 'Perlu 10 sesi utama dengan skill untuk menentukan pola rutin.' : 'Belum ada pasangan dua skill spesifik.';
    case '7': return 'Belum ada tugas dengan beberapa skill.';
    default: return 'Belum ada pemuatan di sesi utama. Pilih periode lain dengan d.';
  }
}

export function label(item: Item) {
  if ('date' in item) return item.date;
  if ('id' in item) return item.id;
  if ('project' in item) return item.project;
  return title(item);
}

export function sameItem(a: Item, b: Item) {
  if ('date' in a) return 'date' in b && a.date === b.date;
  if ('id' in a) return 'id' in b && a.id === b.id;
  if ('project' in a) return 'project' in b && a.project === b.project;
  return !('date' in b || 'project' in b) && title(a) === title(b) && source(a) === source(b);
}

export function matches(item: Item, needle: string) {
  if (label(item).toLowerCase().includes(needle)) return true;
  if ('project' in item && item.project.toLowerCase().includes(needle)) return true;
  return 'skills' in item && item.skills.some(skill => skill.name.toLowerCase().includes(needle));
}

const pad = (number: number) => String(number).padStart(2, '0');
function time(at: number) {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function rowText(width: number, tab: Tab, item?: Item, rank = 0) {
  if (tab === 'i') return impactLine(width, item && 'daily' in item ? item : undefined);
  const count = (value: number | undefined, name: string) => String(value ?? name).padStart(7);
  if (tab === '8') {
    const d = item as ActivityDay | undefined;
    const rest = width >= 58 ? count(d?.via.read, 'Agen') + count(d?.via.command, 'User') + count(d ? d.via.autoload + d.via.unknown : undefined, 'Lain') : '';
    const peak = d?.loads ? `${pad(d.hours.indexOf(Math.max(...d.hours)))}:00` : '—';
    return cell(d?.date ?? 'Tanggal', width - rest.length - 21) + count(d?.sessions, 'Sesi') + rest + count(d?.loads, 'Muat') + (d ? peak : 'Puncak').padStart(7);
  }
  if (tab === '9') {
    const p = item as ActivityProject | undefined;
    const size = Math.floor((width - 14) * 0.5);
    return cell(p?.project ?? 'Proyek', size) + ' ' + cell(p?.skills[0]?.name ?? 'Teratas', width - size - 15) + count(p?.sessions, 'Sesi') + count(p?.loads, 'Muat');
  }
  if (tab === 's') {
    const s = item as ActivitySession | undefined;
    const stamp = width >= 60 ? cell(s ? time(s.last) : 'Terakhir', 18) : '';
    const n = Math.floor((width - stamp.length - 7) * 0.4);
    return stamp + cell(s?.project ?? 'Proyek', n) + ' ' + cell(s ? s.skills.map(skill => skill.name).join(', ') : 'Skill', width - stamp.length - n - 8) + count(s?.loads, 'Muat');
  }
  return tableLine(width, tab === 'o' ? 0 : Number(tab) - 1, item as Entry | undefined, rank);
}

export function detailLines(item: Item, tab: Tab, width: number): Line[] {
  if (tab === 'i' && 'daily' in item) return impactDetails(item, width);
  if (!('date' in item || 'project' in item)) {
    const lines = details(item, tab === '2', width);
    if ('skills' in item && item.evidence) {
      const description = tab === '7' ? 'Kombinasi lengkap dalam satu tugas.' : 'Pasangan ini juga dihitung saat ada skill lain.';
      const summary = combinationEvidence(item.evidence, width);
      const scope = wrap(description, width).map(text => ({ text, tone: 'muted' as const }));
      return [...scope, ...summary, ...lines];
    }
    return lines;
  }
  const lines: Line[] = [];
  function add(text: string, tone?: Line['tone']) {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  }
  if ('id' in item) {
    add(`Proyek ${item.project} · ${item.loads} pemuatan`);
    add(`${time(item.first)} – ${time(item.last)} (lokal)`, 'muted');
    add(`ID sesi: ${item.id}`, 'muted');
  } else add(`${item.loads} pemuatan · ${item.sessions} sesi utama`);
  if ('date' in item) {
    const { read, command, autoload, unknown } = item.via;
    add(`Agen ${read} · Pengguna ${command} · Otomatis ${autoload} · Tak diketahui ${unknown}`, 'muted');
    if (!item.loads) return lines;
    const peak = Math.max(...item.hours);
    add(`Pemuatan per jam lokal · puncak ${peak}`, 'accent');
    item.hours.forEach((value, hour) => {
      const bar = value ? '█'.repeat(Math.max(1, Math.round(Math.min(60, width - 15) * value / peak))) : '';
      add(`${pad(hour)}:00  ${String(value).padStart(5)}  ${bar}`, value === peak ? 'command' : value ? 'read' : 'muted');
    });
  }
  add('Skill menurut jumlah pemuatan', 'accent');
  for (const skill of item.skills) add(`${String(skill.loads).padStart(5)}  ${skill.name} · ${source(skill)}`);
  return lines;
}

export function helpLines(report: Report, width: number, motion: boolean): Line[] {
  const lines: Line[] = [];
  const add = (text: string, tone?: Line['tone']) => {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  };
  add(order.map(key => `${key} ${tabs[key]}`).join('  ·  '), 'accent');
  add('← → atau Tab ganti bagian · ↑ ↓ pilih · PgUp/PgDn gulir · Home/End lompat');
  add('Enter rincian · t tren skill · / cari di daftar · Esc kembali atau hapus pencarian');
  add('d periode · p proyek · r pindai ulang · q keluar');
  add(`m animasi: ${motion ? 'aktif' : 'mati'} · --no-motion untuk mulai tanpa animasi`);
  add('Cakupan laporan', 'accent');
  add('Grafik menghitung pemuatan di sesi utama. Peringkat menghitung sesi unik per skill. Pencarian hanya menyaring daftar.');
  add('Pemuatan bukan bukti penerapan atau dampak. Tab 4 memerlukan kelompok pembanding setara.');
  add('i Impact: pilih skill lalu Enter untuk cakupan, hasil, efisiensi tugas dan rekomendasi. Tab 5–7 menampilkan bukti per kombinasi.');
  add('Eksploratif: proyek, jenis tugas dan model sama. Skill pendamping boleh berbeda. Hanya pembanding setara dapat memicu tinjauan.');
  add(totals(report));
  add('Durasi dan estimasi biaya mencakup sesi utama penuh dengan tugas atau pemuatan dalam periode, bukan biaya per skill.');
  add(`Peringatan pemindaian semua proyek dan periode: ${report.warnings}. Sesi tidak lengkap dengan pemuatan dalam filter (termasuk subagen): ${report.incompleteSessions}.`, 'warning');
  return lines;
}
