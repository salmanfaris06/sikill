# Sikill: penggunaan skill dan sinyal kualitas di OMP

Sikill dirancang untuk membantu satu pengguna memilih skill yang perlu dipertahankan, diperbaiki, atau dinonaktifkan. **Frekuensi dihitung per sesi. Kualitas dibandingkan per tugas.** Riwayat OMP dapat menunjukkan apa yang terjadi setelah instruksi dimuat, tetapi tidak membuktikan bahwa skill menyebabkan hasilnya.

## Fakta dari sumber primer

### Apa yang bisa diambil dari Tokscale

Tokscale memakai pembaca khusus tiap klien. Untuk OMP, Tokscale [membaca sesi utama dan subagen secara terpisah](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/omp.rs#L1-L29) dan mengambil [data `usage` dari pesan asisten](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/pi.rs#L735-L745). Untuk Codex, [dua catatan token bisa mewakili satu respons](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/codex.rs#L83-L86). Tokscale menyeragamkan data dalam [`UnifiedMessage`](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/mod.rs#L148-L187), lalu [merangkum token, pesan, biaya, dan asal nilai biaya](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/COST_PROVENANCE.md#L3-L22).

Pola yang bisa dipakai ulang ialah membaca per klien, menyamakan arti peristiwa, lalu menghapus duplikat sebelum menghitung. Total token satu respons tidak menunjukkan skill mana yang memengaruhi hasilnya.

### Empat tingkat bukti

[Spesifikasi Agent Skills](https://agentskills.io/specification#progressive-disclosure) memisahkan metadata, isi `SKILL.md`, dan berkas pendukung. [Panduan integrasi](https://agentskills.io/client-implementation/adding-skills-support#step-4-activate-skills) menjelaskan bahwa klien bisa menyisipkan instruksi langsung tanpa panggilan baca.

| Status yang disarankan | Bukti minimum | Yang belum terbukti |
| --- | --- | --- |
| Tersedia | Klien mengizinkan skill untuk sesi dan pemanggil tersebut. | Pengguna atau model memilihnya. |
| Diminta | Klien mengenali perintah pengguna atau agen meminta instruksi. | Pemuatan berhasil. |
| Dimuat | Klien menyisipkan isi instruksi atau alat mengembalikannya ke konteks. Tandai jika terpotong. | Agen mengikuti instruksi. |
| Diterapkan | Tindakan atau hasil memenuhi aturan spesifik yang dapat diperiksa, misalnya laporan mencantumkan bukti untuk setiap temuan. | Skill menyebabkan perbaikan. |

### Bukti pemuatan dalam JSONL OMP

Lokasi bawaan ialah [`~/.omp/agent/sessions/<encoded-cwd>/<timestamp>_<sessionId>.jsonl`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L39-L47). Berkas baru dapat dimulai dengan baris `title`. Cari [header `type: "session"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L65-L106) untuk `id`, `version`, dan `cwd`. `session_init.skills` adalah [daftar skill yang diizinkan untuk subagen](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L536-L538), bukan bukti pemuatan instruksi.

| Jalur | Bukti dan aturan hitung |
| --- | --- |
| `/skill:<nama>` | Cari [`type: "custom_message"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/session-entries.ts#L545-L555) dengan [`customType: "skill-prompt"` dan `attribution: "user"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/transcript/messages.ts#L349-L352). Periksa keberadaan isi instruksi dan [`details.name` serta `details.path`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/transcript/messages.ts#L111-L118). Abaikan `excludeFromContext: true`. Teks perintah saja tidak cukup. |
| `autoloadSkills` | [Subagen menerima `skill-prompt` dengan `display: false`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/task/executor.ts#L6387-L6399). Hitung instruksi yang masuk konteks walaupun tersembunyi. Jika asalnya tidak jelas, jangan menganggap pengguna yang meminta. |
| `read` | Pada `type: "message"`, cari [blok `toolCall` dengan `name: "read"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1359-L1364) di `message.content` asisten. Pasangkan `id` blok dengan [`message.role: "toolResult"` dan `toolCallId`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1804-L1824) pada cabang yang sama. Periksa `toolName`, `isError: false`, target efektif dan isi hasil. [Nama peran di berkas bukan `tool_result`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L182-L213). |

Untuk `read`, [`skill://<nama>` menunjuk ke `SKILL.md`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L194-L208). Terima juga `skill://<nama>/SKILL.md` atau jalur langsung bila cocok dengan berkas utama skill yang teridentifikasi. Pertahankan [nama berawalan namespace](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L138-L149). [URI yang sama bisa dilayani MCP](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L236-L240). Jangan mengambil ulang sumber eksternal untuk mengenalinya.

Periksa [`details.meta.source`, `resolvedPath`, dan penanda pemotongan](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/tools/read.md#L65-L84). Jangan hitung daftar direktori, berkas pendukung, hasil gagal, atau panggilan tanpa hasil. Jika hasil hanya cuplikan, sudah dipangkas tanpa bukti lain, atau identitas berkas meragukan, catat sebagai bukti tidak lengkap.

### Sesi, cabang, dan subagen

- [Setiap entri punya `id` dan `parentId`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L112-L123). `parentId` menunjuk ke entri, bukan sesi induk. [Cabang bisa menyalin riwayat ke ID sesi baru](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L609-L619). Jangan menghubungkan hasil di cabang saudara hanya karena waktunya lebih akhir.
- [`parentSession` dapat berupa jalur atau ID](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L104-L106). `rewind`, `edit`, dan `retry` dapat menyertakan `branchOf` dan `forkedAt`. [Subagen yang menulis berkas](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/task/executor.ts#L5895-L5902) menggunakan `forkTrigger: "task"` dan bisa menyimpan jalur sesi induk. Sesi yang hanya berada di memori tidak tercakup oleh pemindaian berkas.

### Bukti dampak di luar riwayat sesi

[Agent Skills](https://agentskills.io/skill-creation/evaluating-skills#spawning-runs) menganjurkan konteks baru dan masukan identik. [Anthropic `skill-creator`](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/skill-creator/SKILL.md#L169-L234) membandingkan skill baru dengan kondisi tanpa skill, atau revisi dengan versi lama. Penilai mencatat bukti per kriteria, durasi, dan token.

Dalam [SkillsBench](https://arxiv.org/abs/2602.12670), peneliti menguji 87 tugas pada 18 kombinasi model dan perangkat agen. Rata-rata kelulusan naik dari 33,9% menjadi 50,5% dengan skill pilihan peneliti (+16,6 poin persentase). [Analisis ulang data percobaan](https://arxiv.org/abs/2611.33943v2) menemukan bahwa sebagian selisih bergantung pada cara penilaian. Sedikit pengulangan juga menyulitkan deteksi penurunan per tugas.

## Batas bukti

- **Tes:** [OMP menandai kegagalan perintah Bash dan batas waktu dengan `isError`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/tools/bash.md#L95-L115). `details.exitCode` bisa tidak ada saat sukses. Peluncuran proses latar bukan hasil akhir. Perintah yang selesai normal tidak membuktikan ada tes yang dijalankan atau semua tes lulus.
- **Koreksi:** [`role: "user"` juga bisa menandai pesan sintetis atau arahan agen induk](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1563-L1581). Pesan manusia berikutnya bisa berupa tugas baru. Penanda `retry` atau `edit` tidak menjelaskan alasannya. Metadata ini tidak cukup untuk memastikan pengguna meminta koreksi.
- Kajian ini hanya memakai sumber publik. Tidak ada pemeriksaan sesi pribadi. Bukti pemuatan menunjukkan bahwa OMP menyiapkan instruksi dalam konteks, bukan bahwa penyedia model memprosesnya. [OMP dapat membuang panggilan tanpa pasangan saat memulihkan konteks](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L623-L643).
- Riwayat tugas yang berbeda hanya menunjukkan hubungan. Tugas sulit bisa memicu lebih banyak skill sekaligus memerlukan lebih banyak waktu. Angka SkillsBench tidak memprediksi dampak satu skill pada proyek tertentu.

## Keputusan produk yang disepakati

Bagian ini mencatat keputusan wawancara untuk versi pertama. Ambang tinjauan adalah pilihan pengguna, bukan standar OMP atau hasil penelitian.

### Laporan pribadi di terminal

Dasbor interaktif membaca riwayat lokal OMP saat dibuka dan saat pengguna meminta pembaruan. Tidak ada pemantauan latar. Tampilan awal mencakup semua proyek selama 30 hari terakhir. Pengguna dapat memilih proyek, mengganti periode ke 7 hari, 90 hari atau seluruh riwayat, lalu membuka rincian skill dan tren harian.

Proses isi sesi di perangkat pengguna. Simpan hanya metrik dan referensi lokal yang diperlukan untuk menelusuri bukti. Jangan menyalin isi pesan, kode, perintah, atau keluaran alat ke penyimpanan Sikill. Tampilkan waktu dan biaya secara terpisah dari kualitas jika datanya tersedia. Jangan membebankan seluruh biaya tugas kepada setiap skill.

### Membaca aktivitas

- `o` menampilkan ringkasan. Grafik menghitung **pemuatan** berdasarkan waktu lokal. Peringkat di bawahnya menghitung **sesi unik**. Satu sesi yang aktif dua hari tetap satu sesi dalam peringkat periode.
- `8` membuka daftar harian. Pilih tanggal dan tekan `Enter` untuk melihat pemuatan per jam dan daftar skill hari itu. `a` membuka kalender, distribusi jam, hari aktif, serta rentetan hari aktif. Rentetan saat ini berakhir hari ini. Jika hari ini kosong, nilainya nol. Semua angka mengikuti periode dan proyek.
- Di kalender, gunakan `[` dan `]` untuk memilih tanggal. Tekan `Enter` untuk membuka rincian per jam dan `Esc` untuk kembali. Tren `t` menyertakan hari kosong. Kolom **Bersama** hanya menghitung sesi yang memuat sedikitnya dua skill berbeda dalam periode.
- `9` mengurutkan proyek menurut jumlah pemuatan. Skill teratas di setiap proyek juga berdasarkan pemuatan. `s` menampilkan sesi utama yang memuat skill. Rincian sesi hanya mencakup identitas lokal, waktu pemuatan, dan statistik skill.
- `m` mengubah pengaturan animasi selama aplikasi terbuka. Gunakan `--no-motion` untuk mulai tanpa animasi. `?` menampilkan bantuan. Pencarian `/` hanya menyaring daftar, bukan agregat periode.

**Batas data.** Peringatan pemindaian mencakup semua proyek dan periode. Berkas yang tidak dapat dibaca atau tidak dikenali sebagai sesi juga dapat memicu peringatan. Jumlah sesi tidak lengkap hanya mencakup sesi dengan pemuatan dalam filter, termasuk subagen. Durasi dan estimasi biaya di bantuan mencakup seluruh sesi utama yang memiliki tugas atau pemuatan dalam periode. Angka itu bisa mencakup aktivitas sebelum awal periode.

Sikill membaca struktur folder sesi bawaan OMP. Berkas dalam subfolder di bawah folder proyek dianggap sesi subagen, begitu pula sesi dengan `forkTrigger: task`. Memindahkan sesi utama ke folder arsip di bawah proyek dapat mengubah klasifikasi. Jika beberapa berkas memiliki ID sesi yang sama, Sikill memakai salinan pertama yang ditemukan dalam filter proyek.

### Peringkat pemakaian

- Hitung satu pasangan unik `(ID sesi utama, identitas skill)` per periode jika ada bukti pemuatan instruksi. Lima pemuatan dalam satu sesi memberi satu angka di peringkat dan lima pemuatan di rincian. Hitung ulang sesi unik untuk seluruh periode, jangan jumlahkan angka harian.
- Pisahkan pemanggilan pengguna, pemuatan otomatis dan pembacaan oleh agen jika sumbernya jelas. Tampilkan statistik subagen di bagian terpisah. Jangan tambahkan pemuatan subagen ke peringkat sesi utama. Abaikan riwayat yang disalin saat membuat cabang.
- Cari berdasarkan nama. Pisahkan statistik skill bernama sama jika sumbernya berbeda. Tandai sumber yang tidak diketahui. Jangan menebak lokasi lama dari inventaris hari ini.
- Cocokkan riwayat dengan inventaris skill yang terpasang saat ini. Tampilkan skill tanpa bukti pemuatan di bagian "Tidak teramati dalam periode ini". Skill itu mungkin baru dipasang atau riwayatnya tidak lengkap.

### Kualitas per tugas

Gunakan aturan lokal yang dapat diperiksa untuk mengenali jenis tugas, misalnya perbaikan bug, fitur, ulasan, atau dokumentasi. Hitung pasangan dan kombinasi lengkap per tugas utama. Jika satu tugas memuat A, B, A, lalu C, hitung tiga pasangan (A+B, A+C, B+C) dan satu kombinasi lengkap (A+B+C). Jangan gabungkan pemuatan dari tugas berbeda.

Dalam filter aktif, skill rutin muncul pada sedikitnya 80% sesi utama yang memuat skill. Skill lain disebut spesifik. Jika jumlah sesi tersebut kurang dari 10, jangan tetapkan kategori. Di terminal, tekan `5` untuk semua pasangan, `6` untuk pasangan dua skill spesifik, dan `7` untuk kombinasi lengkap.

Ambil hasil setelah semua skill dalam kombinasi sudah dimuat pada cabang dan tugas yang sama. Pemuatan ulang skill yang sama tidak menghapus hasil. Abaikan tugas campuran, batas tugas yang meragukan dan catatan yang tidak lengkap untuk perbandingan. Tampilkan jumlah yang tidak bisa dinilai.

| Indikator | Bukti yang dihitung | Batas penafsiran |
| --- | --- | --- |
| Status perintah | Status akhir perintah terakhir yang selesai untuk tiap jenis pemeriksaan. | Perintah berhasil tidak membuktikan semua tes lulus. |
| Hasil tes | Ringkasan hasil tes terakhir yang dapat dibaca untuk jenis pemeriksaan tersebut. | Jika hasil akhir tidak tersedia atau tidak jelas, tandai "belum diketahui". |
| Koreksi pengguna | Pengguna secara eksplisit menyebut kesalahan hasil sebelumnya pada tugas itu. | Permintaan fitur baru bukan koreksi. Ketiadaan koreksi bukan persetujuan. |

### Membaca tab Impact

Tekan `i`, pilih skill, lalu tekan `Enter`. Tekan `d` untuk memperluas periode ke 90 hari atau seluruh riwayat. Saat pertama kali dibuka setelah pembaruan, Sikill membaca ulang berkas sesi lokal untuk menghitung metrik tugas. Berkas OMP tetap utuh.

**Cakupan bukti** menunjukkan berapa tugas yang punya setidaknya satu hasil terbaca. Angka di atas daftar menghitung setiap tugas utama sekali. Satu tugas dengan A dan B masuk ke rincian kedua skill. Jangan jumlahkan baris skill untuk mendapat total tugas. Sikill hanya menyertakan tugas yang semua pemuatan skill-nya berada dalam periode. Pemuatan tanpa tugas yang dapat dikenali tetap terlihat di peringkat.

- Tugas dari sesi tidak lengkap masuk penyebut cakupan, tetapi tidak menyumbang hasil, metrik efisiensi, atau pembanding.
- Hasil dari tugas yang jenis atau modelnya tidak jelas tetap masuk ringkasan deskriptif. Untuk membentuk kelompok pembanding, Sikill perlu mengetahui proyek, jenis tugas, dan model.
- Setiap indikator punya penyebut sendiri. Misalnya, 14 tes lulus dari 14 tugas dengan hasil tes terbaca tidak menjelaskan hasil 185 tugas lain yang tidak memiliki ringkasan tes.
- Token, estimasi biaya, durasi, dan panggilan alat menggambarkan seluruh tugas yang memuat skill itu. Durasi dihitung dari permintaan sampai aktivitas asisten atau alat terakhir yang tercatat. Rerata hanya memakai tugas dengan nilai yang tersedia. Hitungan ulang menunjukkan pemeriksaan sejenis setelah kegagalan, bukan jumlah revisi kode. Pemulihan berarti pemeriksaan berikutnya berhasil.

**Eksploratif** membandingkan tugas yang memuat skill dengan tugas tanpa pemuatan skill tersebut dalam kelompok proyek, jenis tugas, dan model yang sama. Skill lain boleh berbeda. Sikill menampilkan selisih hanya jika kedua kelompok memiliki hasil untuk indikator yang sama. Angka positif berarti proporsi hasil buruk lebih tinggi saat skill dimuat. Pemuatan sebelumnya di sesi yang sama masih bisa memengaruhi tugas berikutnya. Jangan menafsirkan selisih sebagai sebab-akibat.

Tab `5` dan `6` merangkum hasil pasangan, termasuk tugas yang memuat skill lain. Tab `7` hanya menghitung kombinasi lengkap. Jika tersedia, rinciannya membandingkan kombinasi lengkap dengan kombinasi yang sama tanpa satu skill.

**Rekomendasi** hanya memakai pembanding setara. Kumpulkan bukti bila belum ada satu indikator dengan 10 tugas terukur di tiap kelompok. Pertahankan sementara bila ada pembanding yang memenuhi ukuran itu dan tidak ada sinyal tinjauan. Tinjau jika ambang di bawah terpenuhi. Prioritaskan pemeriksaan untuk perbaikan jika indikator yang sama memicu tinjauan pada sedikitnya dua proyek berbeda. Verifikasi contoh tugas sebelum mengubah skill. Hasil eksploratif dan perbandingan serupa tidak mengubah rekomendasi.

Pada keluaran `--json`, lihat `coverage` untuk total tugas, `main[].impact` untuk bukti tiap skill, `pairs[].evidence` dan `combinations[].evidence` untuk hasil bersama, serta `combinations[].contrasts` jika ada pembanding setara. `metrics` menyajikan jumlah nilai (`total`) dan jumlah tugas dengan nilai yang diketahui (`known`). Jika `known` nol, nilai rerata tidak tersedia.

### Daftar "Perlu ditinjau"

Bandingkan tugas pada **proyek, jenis tugas, dan model yang sama**. Untuk menilai B, pembanding setara bagi A+B adalah A. Untuk B saja, pembanding setara adalah tugas tanpa pemuatan teramati. Jika ada perbedaan lain yang hanya menyangkut skill rutin, tampilkan hasil sebagai "Serupa", terpisah dan tanpa rekomendasi. Jangan tampilkan selisih bila salah satu kelompok tidak memiliki bukti. Tampilkan jumlah hasil buruk, jumlah tugas yang dapat dinilai, dan jumlah yang tidak diketahui per indikator.

Tandai skill hanya pada perbandingan setara jika tiap kelompok memiliki sedikitnya 10 tugas yang dapat dinilai untuk indikator itu dan proporsi hasil buruk pada kelompok skill lebih tinggi sedikitnya 20 poin persentase. Sertakan alasan dan referensi sesi. Sikill tidak mengubah atau menonaktifkan skill.

Contoh: hasil tes akhir gagal pada 4 dari 10 tugas dengan skill dan 2 dari 10 tugas pembanding. Selisihnya 20 poin persentase. Skill masuk daftar tinjauan. Jika hanya 9 tugas pembanding yang bisa dinilai, tampilkan jumlahnya tanpa tanda tinjauan. Selisih ini belum mengendalikan tingkat kesulitan tugas dan tidak membuktikan hubungan sebab-akibat.
