import type { Combination, Comparison, Evidence, Indicator, Report, Row, Skill } from './model';

export type Entry = Row | Skill | Combination;
export type Tone = 'normal' | 'accent' | 'muted' | 'warning' | 'selected' | 'read' | 'command' | 'other' | 'rule';
export type Segment = { text: string; tone?: Tone };
export type Line = Segment & { spans?: Segment[] };

export const indicators: Record<Indicator, string> = {
  testCommand: 'Perintah tes', lint: 'Lint', typecheck: 'Pemeriksaan tipe',
  build: 'Build', tests: 'Hasil tes', correction: 'Koreksi pengguna',
};
export const kinds: Record<string, string> = {
  bug: 'Perbaikan bug', feature: 'Fitur', review: 'Ulasan', docs: 'Dokumentasi',
};
export const amount = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const points = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

// Nama, lokasi dan ID dari riwayat tidak boleh mengubah tata letak atau mode terminal.
function plain(text: string): string {
  return text.replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, ' ');
}

export function clip(text: string, width: number): string {
  const safe = plain(text);
  if (Bun.stringWidth(safe) <= width) return safe;
  // Bun.sliceAnsi includes the whole glyph if the cut lands in its second cell.
  const value = Bun.sliceAnsi(safe, 0, width, '…');
  return Bun.stringWidth(value) <= width ? value : Bun.sliceAnsi(safe, 0, width - 1, '…');
}

export function wrap(text: string, width: number): string[] {
  return Bun.wrapAnsi(plain(text), width, { hard: true }).split('\n');
}

export function title(entry: Entry): string {
  return 'skills' in entry ? entry.skills.map(s => s.name).join(' + ') : entry.name;
}

export function source(entry: Entry): string {
  if ('skills' in entry) return entry.skills.map(source).join(' + ');
  return entry.source === '?' ? 'Tidak diketahui' : entry.source;
}

function category(row: Row) {
  return row.category === 'routine' ? 'Rutin' : row.category === 'specific' ? 'Spesifik' : '—';
}

export function totals(report: Report): string {
  const { durationMs, cost } = report;
  const seconds = Math.round((durationMs ?? 0) / 1000);
  const time = durationMs === null ? 'tidak tersedia'
    : `${Math.floor(seconds / 3600)}j ${Math.floor(seconds / 60) % 60}m ${seconds % 60}d`;
  const price = cost === null ? 'tidak tersedia' : `USD ${amount.format(cost)}`;
  return `Sesi utama terkait (durasi penuh) · ${time} · Estimasi ${price}`;
}

export function cell(text: string, width: number): string {
  const value = clip(text, width);
  return value + ' '.repeat(width - Bun.stringWidth(value));
}

// Hanya baris yang terlihat yang perlu diformat. Kolom sesi tetap ada saat lebar terbatas.
export function tableLine(width: number, tab: number, entry?: Entry, rank = 0): string {
  const unused = tab === 2;
  const row = entry && 'sessions' in entry ? entry : undefined;
  const number = entry ? String(rank) : '#';
  const marker = row?.review ? '!' : ' ';
  const prefix = `${marker}${number.padStart(4)}  `;
  if (tab >= 4) {
    const combo = entry && 'skills' in entry ? entry : undefined;
    const label = combo ? title(combo) : tab === 6 ? 'Kombinasi lengkap' : 'Pasangan';
    const count = String(combo?.tasks ?? 'Tugas').padStart(7) + String(combo?.refs.length ?? 'Sesi').padStart(7);
    return prefix + cell(label, width - prefix.length - count.length) + count;
  }
  const originWidth = unused ? Math.floor(width * 0.4) : width >= 64 ? Math.min(32, Math.floor(width / 5)) : 0;
  const origin = originWidth ? cell(entry ? source(entry) : 'Sumber', originWidth) : '';
  let counts = '';
  if (!unused) {
    if (tab !== 1 && width >= 74) counts = (row ? category(row) : 'Pola').padStart(10);
    counts += (row ? String(row.sessions) : 'Sesi').padStart(8);
    if (width >= 46) counts += (row ? String(row.loads) : 'Muat').padStart(8);
    if (width >= 88) counts += (row ? String(row.shared) : 'Bersama').padStart(10);
  }
  const name = cell(entry ? title(entry) : 'Skill', width - prefix.length - originWidth - counts.length - 2);
  return `${prefix}${name}  ${origin}${counts}`;
}

export function trend(row: Row, width: number, period: { date: string }[]): Line[] {
  const observed = Object.keys(row.daily).sort();
  const first = observed[0], last = observed.at(-1);
  if (!last) return [];
  const start = period[0]?.date < first ? period[0].date : first;
  const end = (period.at(-1)?.date ?? '') > last ? period.at(-1)!.date : last;
  const peak = Object.values(row.daily).reduce((max, n) => Math.max(max, n), 1);
  const scale = Math.min(52, width - 21) / peak;
  const lines: Line[] = [];
  // ISO dates here are calendar labels, not instants. Step without local DST shifts.
  const from = Date.parse(start);
  for (let ms = Date.parse(end); ms >= from; ms -= 86_400_000) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const count = row.daily[date] ?? 0;
    const bar = '█'.repeat(count ? Math.max(1, Math.round(count * scale)) : 0);
    lines.push({ text: `${date}  ${String(count).padStart(6)}  ${bar}`, tone: count ? 'read' : 'muted' });
  }
  return lines;
}

function evidence(label: string, group: Evidence): string {
  return `${label}: ${group.bad}/${group.known} buruk/dinilai · ${group.unknown} belum diketahui`;
}

function context(c: Comparison): string {
  const label = c.match === 'exact' ? 'Setara' : c.match === 'similar' ? 'Serupa' : 'Tanpa pembanding';
  return `${label} · ${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model}`;
}

export function skillList(skills: Skill[]) {
  return skills.map(s => `${s.name} (${source(s)})`).join(' + ') || 'tidak ada';
}

export function details(entry: Entry, subagent: boolean, width: number): Line[] {
  const lines: Line[] = [];
  function add(text: string, tone?: Line['tone']) {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  }
  if ('skills' in entry) {
    add(`${entry.tasks} tugas · ${entry.refs.length} sesi utama`, 'accent');
    for (const member of entry.skills) add(`${member.name} · ${source(member)}`);
    add('Setiap tugas dihitung sekali, meskipun skill dimuat ulang.', 'muted');
    if (entry.contrasts?.length) {
      add('Kombinasi lengkap dibandingkan dengan satu skill dihapus', 'accent');
      add('Proyek, jenis, model dan pendamping sama. Bukan bukti sebab-akibat.', 'muted');
      for (const c of entry.contrasts) {
        add(`${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model}`, 'accent');
        add(`Hasil buruk: ${c.withSkill.bad}/${c.withSkill.known} lengkap, ${c.baseline.bad}/${c.baseline.known} tanpa ${c.omitted.name} (${source(c.omitted)}). Selisih ${points.format(c.delta)} poin persentase.`);
      }
    }
    add('Referensi sesi', 'accent');
    for (const ref of entry.refs) add(ref);
    return lines;
  }
  add(entry.name, 'accent');
  add(`Sumber: ${source(entry)}`);
  if (!('sessions' in entry)) {
    add('Tidak teramati dalam periode ini.', 'warning');
    add('Skill mungkin baru dipasang atau riwayatnya tidak lengkap.');
    return lines;
  }

  const { sessions, shared, loads, via, comparisons } = entry;
  add(`${sessions} sesi ${subagent ? 'subagen' : 'utama'} · ${shared} sesi bersama skill lain · ${loads} pemuatan`);
  add(`Asal: ${via.command} perintah pengguna · ${via.read} dibaca agen · ${via.autoload} otomatis · ${via.unknown} tidak diketahui`);
  if (!subagent) {
    add(entry.category === null ? 'Pola belum ditentukan: kurang dari 10 sesi utama dengan skill.'
      : `Pola: ${category(entry)} · Rutin jika dimuat di ≥80% sesi utama dengan skill.`);
    add('');
    add('Kualitas per tugas', 'accent');
    add(`${entry.unassessed} tugas tidak memenuhi syarat perbandingan.`);
    if (entry.impact) add(`Bukti teramati: ${entry.impact.observed}/${entry.impact.tasks} tugas. Lihat tab i Impact untuk rinciannya.`, 'muted');
    if (entry.review) add('! Perlu ditinjau: minimal 10 tugas dinilai per kelompok dan selisih hasil buruk ≥20 poin persentase.', 'warning');
    if (!comparisons.length) add('Belum ada kelompok tugas yang dapat dibandingkan.');
    else {
      add('Setara: hanya skill ini yang berbeda. Selisih tidak membuktikan sebab-akibat.', 'muted');
      for (const [i, c] of comparisons.entries()) {
        add('');
        add(`#${i + 1} ${c.review ? '! Perlu ditinjau · ' : ''}${context(c)}`, c.review ? 'warning' : 'accent');
        add(`Pendamping: ${skillList(c.companions)}`);
        add(evidence('Dengan skill', c.withSkill));
        if (c.match === 'unmatched') continue;
        if (c.match === 'similar') {
          add('Skill rutin juga berbeda. Tidak memicu tinjauan.', 'warning');
          add(`Skill pembanding: ${skillList(c.controlSkills)}`);
        }
        add(evidence('Pembanding', c.baseline));
        add(c.delta === null ? 'Kelompok belum sebanding.' : `Selisih hasil buruk: ${points.format(c.delta)} poin persentase`);
      }
    }
  }
  add('');
  add('Referensi sesi', 'accent');
  for (const ref of entry.refs) add(ref);
  if (!subagent) {
    for (const [i, c] of comparisons.entries()) {
      if (!c.withSkill.refs.length && !c.baseline.refs.length) continue;
      add(`#${i + 1} ${context(c)}`, c.review ? 'warning' : 'accent');
      for (const ref of c.withSkill.refs) add(`Dengan skill: ${ref}`);
      for (const ref of c.baseline.refs) add(`Pembanding: ${ref}`);
    }
  }
  return lines;
}
