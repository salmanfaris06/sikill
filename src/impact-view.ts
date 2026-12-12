import type { Comparison, Counts, Exploratory, Indicator, OutcomeSummary, Row, SkillImpact, TaskMetrics } from './model';
import { amount, cell, clip, indicators, kinds, points, skillList, source, wrap, type Line } from './view';

const actions = {
  insufficient: 'Kumpulkan bukti', retain: 'Pertahankan sementara',
  review: 'Tinjau', improve: 'Prioritaskan perbaikan',
};
const shortActions = {
  insufficient: 'Kumpulkan', retain: 'Lanjutkan', review: 'Tinjau', improve: 'Perbaiki',
};
const reasons = {
  insufficient: 'Belum ada indikator setara dengan minimal 10 tugas terukur di tiap kelompok.',
  retain: 'Ada indikator setara dengan minimal 10 tugas terukur di tiap kelompok. Tidak ada sinyal tinjauan.',
  review: 'Pada kelompok setara, proporsi hasil buruk dengan skill lebih tinggi minimal 20 poin persentase.',
  improve: 'Sinyal tinjauan konsisten di minimal 2 proyek. Verifikasi secara manual sebelum mengubah skill.',
};

function percent(part: number, total: number): string {
  if (!total) return '—';
  const value = Math.round(100 * part / total);
  if (value === 0 && part) return '<1%';
  if (value === 100 && part < total) return '>99%';
  return `${value}%`;
}

export function impactLine(width: number, row?: Row): string {
  const data = row?.impact;
  const full = width >= 56;
  const originWidth = width >= 86 ? Math.min(32, Math.floor(width / 4)) : 0;
  const origin = originWidth ? cell(row ? source(row) : 'Sumber', originWidth - 1) + ' ' : '';
  const count = data ? `${data.observed}/${data.tasks}` : row ? '—' : full ? 'Teramati/tugas' : 'Bukti';
  const rate = data ? percent(data.observed, data.tasks) : row ? '—' : '%';
  const label = data ? (full ? actions : shortActions)[data.recommendation] : row ? '—' : full ? 'Rekomendasi' : 'Saran';
  const action = cell(label, full ? 22 : 9);
  const countWidth = Math.min(width - action.length - originWidth - 12, Math.max(full ? 14 : 9, count.length));
  const name = cell(row ? row.name : 'Skill', width - originWidth - action.length - countWidth - 7);
  return `${name} ${origin}${clip(count, countWidth).padStart(countWidth)} ${rate.padStart(4)} ${action}`;
}

function result({ bad, known }: Counts): string {
  return known ? `${bad}/${known} (${percent(bad, known)})` : 'belum terukur';
}

type AddLine = (text: string, tone?: Line['tone']) => void;

function writer(lines: Line[], width: number): AddLine {
  return (text, tone) => {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  };
}

function outcomes(summary: OutcomeSummary, add: AddLine) {
  const { tasks, observed, incomplete } = summary;
  add(`Hasil teramati: ${observed}/${tasks} tugas (${percent(observed, tasks)})`, 'accent');
  add(`Hasil belum diketahui: ${tasks - observed} tugas, termasuk ${incomplete} dari sesi tidak lengkap.`);
  if (!observed) return;
  add('Hasil buruk per indikator (buruk/terukur)', 'accent');
  if (summary.outcomes.testCommand) add('Status perintah tes dan hasil tes dihitung terpisah.', 'muted');
  for (const key of Object.keys(indicators) as Indicator[]) {
    const count = summary.outcomes[key];
    if (!count?.known) continue;
    add(`${indicators[key]}: ${result(count)} · ${tasks - count.known} belum diketahui`);
  }
}

export function combinationEvidence(summary: OutcomeSummary, width: number): Line[] {
  const lines: Line[] = [];
  const add = writer(lines, width);
  outcomes(summary, add);
  add('Hasil ini menggambarkan tugas dengan kombinasi tersebut. Penyebabnya belum diketahui.', 'muted');
  return lines;
}

function metrics(data: SkillImpact, add: AddLine) {
  add('Rerata per tugas · n = jumlah tugas terukur', 'accent');
  add('Angka mencakup seluruh tugas, bukan biaya khusus skill. Sesi tidak lengkap tidak dihitung.', 'muted');
  function metric(key: keyof TaskMetrics, label: string, showTotal = false) {
    const { total, known } = data.metrics[key];
    if (!known) return add(`${label}: belum terukur (n=0)`, 'muted');
    const mean = total / known;
    const value = key === 'cost' ? `USD ${amount.format(mean)}` : key === 'durationMs'
      ? `${amount.format(mean / 1000)} detik` : mean.toLocaleString('id-ID', { maximumFractionDigits: 2 });
    add(`${label}: ${value} (n=${known})${showTotal ? ` · total ${total}` : ''}`);
  }
  metric('tokens', 'Token');
  metric('cost', 'Estimasi biaya');
  metric('durationMs', 'Durasi');
  metric('toolCalls', 'Panggilan alat');
  add('Pemeriksaan setelah kombinasi akhir dimuat', 'accent');
  metric('checks', 'Selesai', true);
  metric('retries', 'Diulang setelah gagal', true);
  metric('recoveries', 'Berhasil setelah gagal', true);
}

const matches = { exact: 'Setara', similar: 'Serupa', unmatched: 'Tanpa pembanding' };

function comparison(c: Comparison | Exploratory, add: AddLine) {
  const match = 'match' in c ? matches[c.match] : 'Eksploratif';
  const review = 'review' in c && c.review;
  add(`${review ? '! Tinjau · ' : ''}${match} · ${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model}`,
    review ? 'warning' : 'accent');
  if ('match' in c) {
    add(`Pendamping: ${skillList(c.companions)}`);
    if (c.match === 'similar') add(`Skill pembanding: ${skillList(c.controlSkills)}`);
  }
  for (const key of ['withSkill', 'baseline'] as const) {
    if (key === 'baseline' && 'match' in c && c.match === 'unmatched') return;
    const group = c[key];
    const unknown = 'unknown' in group ? ` · ${group.unknown} belum diketahui` : '';
    add(`${key === 'withSkill' ? 'Dengan' : 'Tanpa'} skill: ${result(group)}${unknown}`);
  }
  if (c.delta === null) add('Selisih belum diketahui. Salah satu kelompok belum terukur.', 'muted');
  else {
    add(`Selisih hasil buruk: ${points.format(c.delta)} poin persentase`);
    if (c.withSkill.known < 10 || c.baseline.known < 10) add('Sampel kecil: kurang dari 10 tugas terukur di salah satu kelompok.', 'warning');
  }
}

export function impactDetails(row: Row, width: number): Line[] {
  const lines: Line[] = [];
  const add = writer(lines, width);
  if (Bun.stringWidth(row.name) + 'Detail · '.length > width) add(row.name, 'accent');
  add(`Sumber: ${source(row)} · ${row.sessions} sesi · ${row.loads} pemuatan`);
  const data = row.impact;
  if (!data) {
    add('Data dampak belum tersedia.', 'muted');
    return lines;
  }
  const { recommendation } = data;
  add(actions[recommendation], recommendation === 'review' || recommendation === 'improve' ? 'warning' : 'accent');
  add(reasons[recommendation]);
  outcomes(data, add);
  add(`Layak dikelompokkan menurut proyek, model dan jenis: ${data.eligible} tugas.`);
  metrics(data, add);
  add('Perbandingan hasil buruk', 'accent');
  add('Proyek, model, dan jenis tugas sama. Selisih = dengan skill dikurangi tanpa skill. Selisih tidak membuktikan sebab-akibat.', 'muted');
  add('Eksploratif · pendamping bebas', 'accent');
  add('Perbedaan skill lain bisa memengaruhi hasil. Perbandingan ini tidak menentukan rekomendasi.', 'muted');
  if (!data.exploratory.length) add('Belum ada indikator terukur di kedua kelompok.');
  for (const c of data.exploratory) comparison(c, add);
  add('Setara dan serupa', 'accent');
  add('Setara: pendamping sama. Tinjau jika tiap kelompok punya ≥10 tugas terukur dan selisih ≥20 poin persentase.', 'muted');
  add('Serupa: skill rutin juga berbeda. Perbandingan ini tidak menentukan rekomendasi.', 'muted');
  if (!row.comparisons.length) add('Belum ada kelompok tugas yang dapat dibandingkan.');
  for (const c of row.comparisons) comparison(c, add);
  return lines;
}
