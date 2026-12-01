/* Blok JS2c-Evaluasi-Pengaturan — bagian dari JavaScript2.html */
/* ==========================================================================
   MODUL 16 — EVALUASI KINERJA GURU & TENAGA KEPENDIDIKAN
   ========================================================================== */
const Evaluasi = {
  form(id) {
    const data = id ? T('EvaluasiGuru').find(e => e.id === id) || {} : { periode: `Siklus Semester ${App.konfig.SEMESTER || ''}`, tanggal: hariIni() };
    const pegawai = T('Pengguna').filter(p => p.peran !== 'murid');
    const fields = [
      { k: 'pegawaiId', t: 'Pendidik / Tenaga Kependidikan', tipe: 'select', wajib: true, span2: true,
        opsi: pegawai.map(p => ({ v: p.id, t: `${p.nama} — ${p.jabatan || LABEL_PERAN[p.peran]}` })) },
      { k: 'periode', t: 'Periode Penilaian', wajib: true },
      { k: 'tahunAjaran', t: 'Tahun Ajaran', nilai: App.konfig.TAHUN_AJARAN },
      { k: 'skorKbm', t: 'Observasi KBM / Layanan (0–100)', tipe: 'number', wajib: true, min: 0, max: 100 },
      { k: 'skorModul', t: 'Kualitas Modul & Asesmen (0–100)', tipe: 'number', wajib: true, min: 0, max: 100 },
      { k: 'skorKehadiran', t: 'Kehadiran & Kedisiplinan (0–100)', tipe: 'number', wajib: true, min: 0, max: 100 },
      { k: 'skorPerilaku', t: 'Perilaku Kerja BerAKHLAK (0–100)', tipe: 'number', wajib: true, min: 0, max: 100 },
      { k: 'status', t: 'Status Penilaian', tipe: 'select', opsi: ['Draf Observasi', 'Verifikasi Kepsek', 'Disahkan'], nilai: 'Draf Observasi' },
      { k: 'tanggal', t: 'Tanggal Penilaian', tipe: 'date' },
      { k: 'catatan', t: 'Catatan Apresiasi & Bimbingan Pimpinan', tipe: 'textarea', span2: true,
        hint: 'Umpan balik konstruktif, penguatan praktik baik, atau arahan pengembangan kompetensi berkelanjutan.' }
    ];
    const uf = uid();
    window['_e_' + uf] = async () => {
      const isi = Form.ambil(fields); if (!isi) return;
      const p = pegawai.find(x => x.id === isi.pegawaiId) || {};
      const akhir = Math.round((num(isi.skorKbm) * 0.3 + num(isi.skorModul) * 0.25 +
                                num(isi.skorKehadiran) * 0.2 + num(isi.skorPerilaku) * 0.25) * 10) / 10;
      UI.tutup();
      const rec = Object.assign({}, data, isi, {
        pegawaiNama: p.nama || '', nip: p.nip || '',
        jenisGtk: p.peran === 'karyawan' ? 'Tenaga Kependidikan' : 'Pendidik',
        skorAkhir: akhir, predikat: akhir >= 91 ? 'Sangat Baik' : (akhir >= 80 ? 'Baik' : 'Butuh Peningkatan'),
        penilaiId: App.user.id, penilaiNama: App.user.nama
      });
      const baru = !rec.id; if (baru) rec.id = 'tmp_' + uid();
      const arr = App.db.EvaluasiGuru = App.db.EvaluasiGuru || [];
      const i = arr.findIndex(x => x.id === rec.id);
      i >= 0 ? (arr[i] = rec) : arr.unshift(rec);
      Boot.simpanSnapshot(); Nav.invalidate('evaluasi', 'dashboard');
      Toast.ok('Penilaian tersimpan', `Skor akhir ${fmt1(akhir)} — ${rec.predikat}`);
      const kirim = Object.assign({}, rec); if (baru) delete kirim.id;
      try { UI.sync(true); const r = await api('apiSimpan', App.token, 'EvaluasiGuru', [kirim]); UI.sync(false);
        if (!r.success) Toast.bad('Gagal menyimpan', r.message); else Boot.segarkan(false);
      } catch (e) { UI.sync(false); }
      delete window['_e_' + uf];
    };
    UI.modal({
      judul: id ? 'Ubah Penilaian Kinerja' : 'Lembar Penilaian Kinerja Baru',
      sub: 'Bobot: Observasi KBM 30% • Modul & Asesmen 25% • Kehadiran 20% • Perilaku BerAKHLAK 25%',
      lebar: 'wide', isi: Form.bangun(fields, data),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="_e_${uf}()">${ico('send')} Simpan & Terbitkan Umpan Balik</button>`
    });
  }
};

Views.evaluasi = function () {
  const u = App.user, data = T('EvaluasiGuru');
  const bisaNilai = ['admin', 'pimpinan'].includes(u.peran);
  const rata = data.length ? data.reduce((s, e) => s + num(e.skorAkhir), 0) / data.length : 0;
  const selesai = data.filter(e => /disahkan/i.test(e.status)).length;
  const unggul = data.filter(e => num(e.skorAkhir) >= 91).length;
  const totalPegawai = T('Pengguna').filter(p => p.peran !== 'murid').length;

  /* Tampilan non-pimpinan: hanya hasil penilaian sendiri */
  if (!bisaNilai) {
    const milik = data;
    V('evaluasi').innerHTML = Blok.hdr({
      ikon: 'award', warna: 'violet',
      tag: [{ t: esc(u.jabatan || LABEL_PERAN[u.peran]), w: 'primary' }],
      judul: 'Hasil Evaluasi Kinerja Saya',
      sub: 'Capaian penilaian kinerja Anda pada siklus berjalan beserta umpan balik dari pimpinan satuan pendidikan.',
      aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Evaluasi Kinerja')">${ico('print')} Cetak SKP</button>`
    }) + (milik.length ? milik.map(e => `
      <div class="card card-pad mb5">
        <div class="row between mb4"><div>
          <div class="t-micro muted">${esc(e.periode)}</div>
          <div class="t-head-md">${esc(e.pegawaiNama)}</div>
          <div class="t-sm muted">NIP. ${esc(e.nip || '-')} • ${esc(e.jenisGtk)}</div>
        </div><div class="center">
          <div class="t-display num" style="color:var(--${num(e.skorAkhir) >= 91 ? 'emerald-ink' : 'primary'})">${fmt1(e.skorAkhir)}</div>
          ${pil(e.predikat)}</div></div>
        <div class="grid g4 mb4">
          ${[['Observasi KBM', e.skorKbm, 30], ['Modul & Asesmen', e.skorModul, 25],
             ['Kehadiran', e.skorKehadiran, 20], ['Perilaku BerAKHLAK', e.skorPerilaku, 25]]
            .map(([n, v, b]) => `<div class="card card-pad" style="box-shadow:none">
              <div class="t-micro muted">${n} (${b}%)</div>
              <div class="t-head-lg num mt2">${fmt1(v)}</div>
              <div class="stat-bar"><i class="fill-primary" style="width:${num(v)}%"></i></div></div>`).join('')}
        </div>
        ${e.catatan ? `<div class="alert a-info">${ico('info')}<div><b>Catatan Pimpinan</b><br>${esc(e.catatan)}</div></div>` : ''}
        <div class="row between mt4"><span class="t-sm muted">Penilai: ${esc(e.penilaiNama || '-')} • ${tgl(e.tanggal, true)}</span>${pil(e.status)}</div>
      </div>`).join('')
      : UI.kosong('Belum ada penilaian', 'Hasil evaluasi kinerja akan tampil setelah pimpinan menyelesaikan siklus penilaian.'));
    return;
  }

  V('evaluasi').innerHTML = `
    <div class="card card-pad mb5" style="border-left:3px solid var(--primary)">
      <div class="row between" style="gap:16px">
        <div class="row-tight">
          <div class="stat-ico bg-primary" style="width:38px;height:38px">${ico('shield')}</div>
          <div><b class="t-title">Periode Penilaian T.A. ${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}</b>
            <div class="t-sm muted">Sistem penilaian terbuka — mode pimpinan: kepala sekolah &amp; tim asesor</div></div>
        </div>
        <div class="row-tight">${pil('Siklus Aktif')}<span class="pill p-violet no-dot">${ico('cloud')} Terintegrasi e-Kinerja &amp; GAS</span></div>
      </div>
    </div>` +
    Blok.hdr({
      ikon: 'award', warna: 'violet',
      tag: [{ t: `${fmt(totalPegawai)} Pegawai Terdaftar`, w: 'primary' }],
      judul: 'Evaluasi & Penilaian Kinerja Guru & Tenaga Kependidikan',
      sub: 'Instrumen evaluasi terpadu pimpinan sekolah berbasis Kurikulum Merdeka, indikator kompetensi pedagogik, profesional, sosial, kepribadian, serta orientasi perilaku kerja BerAKHLAK.',
      aksi: `<button class="btn btn-ghost" onclick="Ekspor.pilih('Evaluasi_Kinerja', T('EvaluasiGuru'), [
               {t:'Nama',k:'pegawaiNama'},{t:'NIP',k:'nip'},{t:'Jenis GTK',k:'jenisGtk'},{t:'Observasi KBM',k:'skorKbm'},
               {t:'Modul',k:'skorModul'},{t:'Kehadiran',k:'skorKehadiran'},{t:'Perilaku',k:'skorPerilaku'},
               {t:'Skor Akhir',k:'skorAkhir'},{t:'Predikat',k:'predikat'},{t:'Status',k:'status'}])">${ico('download')} Ekspor Rekap SKP</button>
             <button class="btn btn-primary" onclick="Evaluasi.form()">${ico('plus-circle')} Mulai Penilaian Baru</button>`
    }) +
    `<div class="grid g4 mb5">
      ${Blok.stat({ label: 'Total Guru & Tendik', ikon: 'users', warna: 'primary', nilai: fmt(totalPegawai), satuan: 'Orang',
        kaki: `${T('Pengguna').filter(p => p.peran === 'guru').length} pendidik • ${T('Pengguna').filter(p => p.peran === 'karyawan').length} tenaga kependidikan` })}
      ${Blok.stat({ label: 'Progres Penilaian', ikon: 'activity', warna: 'emerald', nilai: fmt1(pct(selesai, totalPegawai)), satuan: '%',
        bar: pct(selesai, totalPegawai), kaki: `${selesai} dari ${totalPegawai} selesai disahkan` })}
      ${Blok.stat({ label: 'Rata-rata Skor Sekolah', ikon: 'target', warna: 'violet', nilai: fmt1(rata), satuan: '/ 100', bar: rata,
        delta: Blok.delta(Math.round((rata - 85) * 10) / 10), kaki: 'dibanding ekspektasi 85' })}
      ${Blok.stat({ label: 'Kandidat Pendidik Unggul', ikon: 'trophy', warna: 'amber', nilai: fmt(unggul), satuan: 'Pendidik',
        kaki: 'Memenuhi syarat SKP istimewa &amp; PKB' })}
    </div>` +
    `<div class="grid g-main-wide">
      ${Blok.kartu({
        judul: 'Daftar Penilaian Kinerja Pendidik & Tendik',
        sub: 'Evaluasi formatif dan sumatif semester berjalan',
        isi: Tbl.html({
          id: 'tEval', data: sortBy(data, 'skorAkhir', true), perHal: 6,
          cari: ['pegawaiNama', 'nip', 'jenisGtk'], cariLabel: 'Cari nama guru, NIP, atau unit kerja…',
          filter: [{ k: 'jenisGtk', label: 'Semua Jenis GTK', opsi: Tbl.opsiUnik(data, 'jenisGtk') },
                   { k: 'status', label: 'Semua Status', opsi: Tbl.opsiUnik(data, 'status') },
                   { k: 'predikat', label: 'Semua Predikat', opsi: Tbl.opsiUnik(data, 'predikat') }],
          kolom: [
            { k: 'pegawaiNama', t: 'Nama Pegawai', r: r => Blok.orang(r.pegawaiNama, `NIP ${r.nip || '-'} • ${r.jenisGtk}`) },
            { t: 'Aspek Kompetensi', r: r => `<div class="t-sm" style="line-height:1.7">
                Observasi KBM: <b class="num">${fmt1(r.skorKbm)}</b><br>
                Modul &amp; Asesmen: <b class="num">${fmt1(r.skorModul)}</b><br>
                Kehadiran: <b class="num">${fmt1(r.skorKehadiran)}</b></div>` },
            { k: 'skorPerilaku', t: 'Perilaku (BerAKHLAK)', w: '160px', r: r => `<b class="num">${fmt1(r.skorPerilaku)}</b>
                <br><span class="pill p-${num(r.skorPerilaku) >= 90 ? 'emerald' : 'amber'} no-dot mt1">${num(r.skorPerilaku) >= 90 ? 'Di Atas Ekspektasi' : 'Sesuai Ekspektasi'}</span>` },
            { k: 'skorAkhir', t: 'Skor Akhir', w: '120px', cls: 'num', r: r => `<b style="font-size:17px;color:var(--${num(r.skorAkhir) >= 91 ? 'emerald-ink' : 'primary'})">${fmt1(r.skorAkhir)}</b>
                <br>${pil(r.predikat)}` },
            { k: 'status', t: 'Status', w: '150px', r: r => pil(r.status) }
          ],
          aksiBaris: r => Blok.aksiBaris([
            { i: 'edit', t: 'Ubah penilaian', on: `Evaluasi.form('${r.id}')` },
            { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'EvaluasiGuru',ids:['${r.id}'],label:'penilaian kinerja',views:['evaluasi','dashboard']})` }
          ]),
          kosong: { judul: 'Belum ada penilaian', pesan: 'Mulai siklus penilaian kinerja untuk guru dan tenaga kependidikan.' }
        })
      })}
      <div class="side-stack">
        ${Blok.kartu({
          judul: 'Distribusi Predikat Kinerja', sub: `Sebaran capaian ${data.length} pegawai dinilai`,
          isi: data.length ? [
            ['Sangat Baik (Di Atas Ekspektasi)', data.filter(e => num(e.skorAkhir) >= 91).length, 'emerald'],
            ['Baik (Sesuai Ekspektasi)', data.filter(e => num(e.skorAkhir) >= 80 && num(e.skorAkhir) < 91).length, 'primary'],
            ['Butuh Peningkatan', data.filter(e => num(e.skorAkhir) < 80).length, 'amber']
          ].map(([n, v, w]) => Blok.meter(n, v, data.length, w, `${v} orang (${fmt1(pct(v, data.length))}%)`)).join('')
            : `<div class="t-sm muted center" style="padding:18px">Belum ada data.</div>`
        })}
        ${Blok.kartu({
          judul: 'Peringkat Capaian Tertinggi',
          isi: sortBy(data, 'skorAkhir', true).slice(0, 5).map((e, i) => `<div class="list-row">
              <div class="date-box" style="width:34px"><b class="num">${i + 1}</b></div>
              <div class="body"><b>${esc(e.pegawaiNama)}</b><small>${esc(e.jenisGtk)} • ${esc(e.predikat)}</small></div>
              <b class="num" style="color:var(--emerald-ink)">${fmt1(e.skorAkhir)}</b>
            </div>`).join('') || `<div class="t-sm muted center" style="padding:18px">Belum ada data.</div>`
        })}
        <div class="alert a-info">${ico('info')}<div><b>Pedoman Bobot Penilaian</b><br>
          Observasi KBM 30% • Kualitas Modul &amp; Asesmen 25% • Kehadiran &amp; Kedisiplinan 20% • Perilaku Kerja BerAKHLAK 25%.
          Skor akhir dihitung otomatis dan siap diekspor ke format e-Kinerja.</div></div>
      </div>
    </div>`;
};

/* ==========================================================================
   MODUL 17 — KELOLA AKUN & HAK AKSES (RBAC)
   ========================================================================== */
const Akses = {
  form(id) {
    const data = id ? T('Pengguna').find(p => p.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Akun Pengguna' : 'Tambah Pengguna Baru',
      sub: id ? '' : 'Akun baru menerima PIN awal 123456 dan wajib menggantinya saat pertama masuk.',
      entitas: 'Pengguna', data, lebar: 'wide', views: ['akun'],
      setelah: () => Boot.segarkan(false),
      fields: [
        { k: 'nama', t: 'Nama Lengkap & Gelar', wajib: true, span2: true },
        { k: 'email', t: 'Email Google Workspace', tipe: 'email',
          hint: 'Wajib untuk peran staf agar dapat masuk melalui Single Sign-On Google.' },
        { k: 'nisn', t: 'NISN (khusus murid)' },
        { k: 'peran', t: 'Peran / Hak Akses', tipe: 'select', wajib: true,
          opsi: [{ v: 'admin', t: 'Administrator' }, { v: 'pimpinan', t: 'Pimpinan (Kepsek/Wakepsek)' },
                 { v: 'guru', t: 'Guru Pengajar' }, { v: 'karyawan', t: 'Karyawan / Petugas UKS' },
                 { v: 'murid', t: 'Peserta Didik' }] },
        { k: 'jabatan', t: 'Jabatan / Unit Kerja' },
        { k: 'nip', t: 'NIP' },
        { k: 'mapel', t: 'Mata Pelajaran Diampu' },
        { k: 'kelasWali', t: 'Wali Kelas / Rombel' },
        { k: 'telepon', t: 'Telepon' },
        { k: 'status', t: 'Status Akun', tipe: 'select', wajib: true, nilai: 'aktif',
          opsi: [{ v: 'aktif', t: 'Aktif' }, { v: 'nonaktif', t: 'Nonaktif / Ditangguhkan' }] },
        /* v1.1 — hanya Petugas / Karyawan UKS yang dapat mengisi menu Layanan UKS */
        { k: 'petugasUks', t: 'Petugas / Karyawan UKS', tipe: 'select', span2: true,
          nilai: data.id ? (petugasUks(data) ? 'ya' : 'tidak') : 'tidak',
          opsi: [{ v: 'tidak', t: 'Bukan petugas UKS' }, { v: 'ya', t: 'Ya — boleh mengisi Layanan UKS, obat & barang, DDTK, kunjungan dinas' }],
          hint: 'Admin dan pimpinan hanya dapat melihat data UKS. Pengisian dilakukan oleh akun yang ditandai sebagai petugas UKS.' }
      ]
    });
  },

  async reset(id, nama) {
    UI.konfirmasi({
      judul: 'Reset Kata Sandi Pengguna',
      pesan: `PIN akun <b>${esc(nama)}</b> akan dikembalikan ke <b>123456</b>. Sampaikan kepada yang bersangkutan untuk segera menggantinya setelah masuk.`,
      tombol: 'Reset PIN',
      onYa: async () => {
        try {
          UI.sync(true);
          const r = await api('apiResetPinOlehAdmin', App.token, id);
          UI.sync(false);
          r.success ? Toast.ok('PIN direset', r.message) : Toast.bad('Gagal', r.message);
          if (r.success) Boot.segarkan(false);
        } catch (e) { UI.sync(false); }
      }
    });
  },

  massal(aksi) {
    const ids = Tbl.terpilih('tAkun');
    if (!ids.length) return Toast.warn('Belum ada pilihan', 'Centang minimal satu akun pengguna.');
    const status = aksi === 'aktif' ? 'aktif' : 'nonaktif';
    UI.konfirmasi({
      judul: (aksi === 'aktif' ? 'Aktifkan' : 'Tangguhkan') + ` ${ids.length} Akun`,
      pesan: `Status ${ids.length} akun akan diubah menjadi <b>${status}</b>. Akun nonaktif tidak dapat masuk ke sistem.`,
      tombol: 'Terapkan',
      onYa: async () => {
        const set = new Set(ids);
        App.db.Pengguna = T('Pengguna').map(p => set.has(p.id) ? Object.assign({}, p, { status }) : p);
        Boot.simpanSnapshot(); Nav.invalidate('akun');
        Toast.ok(`${ids.length} akun diperbarui`, 'Menyinkronkan…');
        try { UI.sync(true); await api('apiUbahStatusMassal', App.token, 'Pengguna', ids, { status }); UI.sync(false); }
        catch (e) { UI.sync(false); }
      }
    });
  }
};

Views.akun = function () {
  const data = T('Pengguna');
  const tab = Tab.state.akun || 'semua';
  const peta = {
    semua: data,
    staf: data.filter(p => p.peran !== 'murid'),
    murid: data.filter(p => p.peran === 'murid'),
    reset: data.filter(p => p.resetDiminta === 'ya')
  };
  const adminAktif = data.filter(p => p.peran === 'admin' && p.status === 'aktif');

  V('akun').innerHTML = Blok.hdr({
    ikon: 'shield', warna: 'primary',
    tag: [{ t: 'Google Workspace Directory Sync', w: 'emerald', i: 'cloud' },
          { t: `T.A. ${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}`, w: 'slate' }],
    judul: 'Manajemen Akun & Hak Akses Pengguna',
    sub: 'Kontrol otentikasi terpadu Google Workspace dan NISN, pembagian peran bertingkat (RBAC), delegasi multi-admin, serta pemantauan sesi login seluruh civitas.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.pilih('Akun_Pengguna', T('Pengguna'), [
             {t:'Nama',k:'nama'},{t:'Email',k:'email'},{t:'NISN',k:'nisn'},{t:'Peran',k:'peran'},
             {t:'Jabatan',k:'jabatan'},{t:'NIP',k:'nip'},{t:'Status',k:'status'},{t:'Terakhir Login',k:'terakhirLogin'}])">${ico('download')} Ekspor Akun</button>
           <button class="btn btn-primary" onclick="Akses.form()">${ico('plus')} Tambah Pengguna Baru</button>`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Total Akun Terdaftar', ikon: 'users', warna: 'primary', nilai: fmt(data.length), satuan: 'Civitas',
      kaki: `${fmt1(pct(data.filter(p => p.status === 'aktif').length, data.length))}% berstatus aktif` })}
    ${Blok.stat({ label: 'Administrator & Delegasi', ikon: 'shield', warna: 'violet', nilai: `${fmt(adminAktif.length)} / 3`, satuan: 'slot',
      bar: pct(adminAktif.length, 3), kaki: 'Kuota maksimum demi keamanan runtime' })}
    ${Blok.stat({ label: 'Pendidik & Tendik', ikon: 'cap', warna: 'emerald', nilai: fmt(peta.staf.length), kaki: 'Akun berbasis Google SSO' })}
    ${Blok.stat({ label: 'Antrean Reset Sandi', ikon: 'key', warna: peta.reset.length ? 'amber' : 'emerald', nilai: fmt(peta.reset.length), satuan: 'permintaan',
      kaki: peta.reset.length ? 'Perlu validasi admin' : 'Tidak ada permintaan tertunda' })}
  </div>` +
  (peta.reset.length ? `<div class="alert a-warn mb5">${ico('key')}<div>
      <b>${peta.reset.length} permintaan reset kata sandi menunggu verifikasi:</b>
      ${peta.reset.map(p => esc(p.nama)).join(' • ')}. Buka tab <b>Permintaan Reset</b> untuk menindaklanjuti.</div></div>` : '') +
  Blok.tabs('akun', [
    { id: 'semua', t: 'Semua Akun', i: 'list', n: data.length },
    { id: 'staf', t: 'Pendidik & Tendik', i: 'cap', n: peta.staf.length },
    { id: 'murid', t: 'Murid & Peserta Didik', i: 'users', n: peta.murid.length },
    { id: 'reset', t: 'Permintaan Reset', i: 'key', n: peta.reset.length }
  ], tab) +
  `<div class="grid g-main-wide">
    ${Blok.kartu({
      judul: 'Daftar Pengguna & Identitas',
      sub: 'Centang beberapa baris untuk mengaktifkan atau menangguhkan akun sekaligus',
      isi: Tbl.html({
        id: 'tAkun', data: peta[tab] || data, perHal: 7, pilih: true,
        cari: ['nama', 'email', 'nisn', 'nip', 'jabatan'], cariLabel: 'Cari pengguna, NIP, atau NISN…',
        filter: [{ k: 'peran', label: 'Semua Peran', opsi: ['admin', 'pimpinan', 'guru', 'karyawan', 'murid'] },
                 { k: 'status', label: 'Semua Status', opsi: ['aktif', 'nonaktif'] }],
        aksiMassal: () => `<button class="btn btn-ghost btn-sm" onclick="Akses.massal('aktif')">${ico('check-circle')} Aktifkan</button>
                           <button class="btn btn-ghost btn-sm" onclick="Akses.massal('nonaktif')">${ico('lock')} Tangguhkan</button>`,
        kolom: [
          { k: 'nama', t: 'Pengguna & Identitas', r: r => `<div class="cell-main">${Blok.avatar(r.nama, 'sm')}
              <div style="min-width:0"><b>${esc(r.nama)}</b>
              <small>${esc(r.email || (r.nisn ? 'NISN ' + r.nisn : '-'))}</small>
              ${r.nip ? `<small class="num">NIP. ${esc(r.nip)}</small>` : ''}</div></div>` },
          { k: 'peran', t: 'Peran & Hak Akses', w: '190px', r: r => `<span class="pill p-${
              r.peran === 'admin' ? 'violet' : (r.peran === 'pimpinan' ? 'amber' : (r.peran === 'guru' ? 'primary' : (r.peran === 'karyawan' ? 'emerald' : 'sky')))} no-dot">${ico('shield')} ${esc(LABEL_PERAN[r.peran] || r.peran)}</span>
              <br><small class="muted">${esc(r.jabatan || '-')}</small>
              ${petugasUks(r) ? `<br><span class="pill p-crimson no-dot mt1">${ico('health')} Petugas UKS</span>` : ''}` },
          { t: 'Metode Login', w: '140px', r: r => r.email
              ? `<span class="pill p-slate no-dot">${ico('mail')} Google SSO</span>`
              : `<span class="pill p-slate no-dot">${ico('id')} NISN + PIN</span>` },
          { k: 'terakhirLogin', t: 'Terakhir Login', w: '150px', r: r => r.terakhirLogin
              ? `<span class="t-sm">${tglJam(r.terakhirLogin)}</span>` : '<span class="t-sm muted">Belum pernah</span>' },
          { k: 'status', t: 'Status', w: '120px', r: r => pil(r.status) +
              (r.resetDiminta === 'ya' ? `<br><span class="pill p-amber no-dot mt1">${ico('key')} Minta Reset</span>` : '') }
        ],
        aksiBaris: r => Blok.aksiBaris([
          { i: 'edit', t: 'Ubah akun', on: `Akses.form('${r.id}')` },
          { i: 'key', t: 'Reset PIN', on: `Akses.reset('${r.id}','${jsq(r.nama)}')` },
          { i: 'trash', t: 'Hapus akun', bahaya: true, on: `Form.hapus({entitas:'Pengguna',ids:['${r.id}'],label:'akun pengguna',views:['akun']})` }
        ]),
        kosong: { judul: 'Tidak ada akun', pesan: 'Belum ada pengguna pada kategori ini.' }
      })
    })}
    <div class="side-stack">
      ${Blok.kartu({
        judul: 'Delegasi Kuota Multi-Admin', aksi: `<span class="pill p-${adminAktif.length >= 3 ? 'crimson' : 'emerald'} no-dot">${adminAktif.length >= 3 ? 'Terkunci Penuh' : 'Tersedia'}</span>`,
        isi: `<p class="t-sm muted" style="margin:0 0 12px;line-height:1.6">Maksimal 3 akun eksekutif. Pembatasan ini meminimalisir risiko eskalasi hak istimewa sekaligus mencegah kegagalan runtime Google Apps Script.</p>
          ${adminAktif.slice(0, 3).map((a, i) => `<div class="list-row">
            <div class="date-box" style="width:30px"><b class="num">${i + 1}</b></div>
            <div class="body"><b>${esc(a.nama)}</b><small>${esc(a.jabatan || 'Administrator')}</small></div>
            ${ico('lock', 'muted')}</div>`).join('')}`
      })}
      ${Blok.kartu({
        judul: 'Matriks Hak Akses (RBAC)', sub: 'Ringkasan kewenangan per modul',
        isi: `<div class="tbl-wrap"><table class="tbl" style="min-width:0;font-size:12px"><thead><tr>
            <th>Modul</th><th class="ctr">Admin</th><th class="ctr">Kepsek</th><th class="ctr">Guru</th><th class="ctr">Murid</th>
          </tr></thead><tbody>
          ${[['Data Murid', 'Penuh', 'Lihat', 'Terbatas', '—'],
             ['Nilai & Rapor', 'Penuh', 'Komentar', 'Isi', 'Lihat'],
             ['Absensi Harian', 'Penuh', 'Audit', 'Isi', 'Lihat'],
             ['Dokumen Ajar', 'Penuh', 'Unduh', 'Unggah', 'Materi'],
             ['Surat Tugas', 'Penuh', 'TTE', 'Ajukan', '—'],
             ['Aduan Sarpras', 'Penuh', 'Lihat', 'Buat', '—'],
             ['Layanan UKS*', 'Lihat', 'Lihat', '—', '—'],
             ['Kelola Akun', 'Penuh', '—', '—', '—']]
            .map(r => `<tr><td><b>${r[0]}</b></td>${r.slice(1).map(c => `<td class="ctr">
              <span class="pill p-${c === 'Penuh' ? 'emerald' : (c === '—' ? 'slate' : 'primary')} no-dot" style="font-size:9.5px">${c}</span></td>`).join('')}</tr>`).join('')}
        </tbody></table></div>
        <p class="t-sm muted" style="margin:10px 0 0">* Layanan UKS hanya dapat diisi oleh akun bertanda <b>Petugas UKS</b>.</p>`
      })}
      <div class="alert a-info">${ico('shield')}<div><b>Keamanan Otentikasi</b><br>
        Kata sandi disimpan sebagai hash SHA-256 ber-salt dan tidak pernah dikirim dalam bentuk teks biasa.
        Token sesi ditandatangani HMAC, berumur 8 jam, dan tidak pernah diletakkan pada URL.</div></div>
    </div>
  </div>`;
};

/* ==========================================================================
   MODUL 18 — PENGATURAN APLIKASI
   ========================================================================== */
Views.pengaturan = function () {
  const k = App.konfig;
  const field = (key, label, hint, tipe = 'text', opsi = null) => `
    <div class="field">
      <label for="cfg_${key}">${esc(label)}</label>
      ${opsi ? `<select class="sel" id="cfg_${key}">${opsi.map(o => `<option value="${esc(o)}" ${String(k[key]) === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
             : `<input class="inp" type="${tipe}" id="cfg_${key}" value="${esc(k[key] || '')}">`}
      ${hint ? `<p class="hint">${hint}</p>` : ''}
    </div>`;

  window._simpanKonfig = async () => {
    const keys = ['APP_NAME', 'TAHUN_AJARAN', 'SEMESTER', 'KKTP', 'TARGET_HADIR', 'MAX_UPLOAD_MB', 'EMAIL_NOTIF'];
    const pasangan = {};
    keys.forEach(x => { const el = document.getElementById('cfg_' + x); if (el) pasangan[x] = el.value; });
    if (num(pasangan.KKTP) < 0 || num(pasangan.KKTP) > 100) return Toast.warn('Nilai tidak valid', 'KKTP harus antara 0 dan 100.');
    Object.assign(App.konfig, pasangan);
    Boot.simpanSnapshot();
    Identitas.terapkan();            // nama aplikasi & tahun ajaran langsung berlaku
    Toast.ok('Pengaturan tersimpan', 'Menyinkronkan ke Google Sheets…');
    try {
      UI.sync(true);
      const r = await api('apiSimpanKonfig', App.token, pasangan);
      UI.sync(false);
      if (!r.success) Toast.bad('Gagal menyimpan', r.message);
      else { App.siap = {}; Nav.go(App.view); }
    } catch (e) { UI.sync(false); }
  };

  V('pengaturan').innerHTML = Blok.hdr({
    ikon: 'settings', warna: 'slate',
    tag: [{ t: `Versi ${esc(k.APP_VERSION || '1.0.0')}`, w: 'primary' }, { t: 'Akses Administrator', w: 'violet', i: 'shield' }],
    judul: 'Pengaturan Aplikasi E-Aljatik',
    sub: 'Konfigurasi identitas aplikasi, parameter akademik, batas unggahan berkas, dan preferensi notifikasi yang berlaku untuk seluruh pengguna.',
    aksi: `<button class="btn btn-ghost" onclick="Boot.segarkan(true)">${ico('sync')} Paksa Sinkron Ulang</button>
           <button class="btn btn-primary" onclick="_simpanKonfig()">${ico('save')} Simpan Pengaturan</button>`
  }) +
  `<div class="grid g2 mb5">
    ${Blok.kartu({
      judul: 'Logo Aplikasi', sub: 'Tampil pada layar masuk dan sidebar seluruh pengguna',
      aksi: `<span class="pill p-violet no-dot">${ico('shield')} Khusus Admin</span>`,
      isi: `<div class="row" style="gap:18px;align-items:center">
          <span class="logo-chip lg ${Logo.data().app ? '' : 'logo-bawaan'}" style="${Logo.data().app ? `background-image:url('${Logo.data().app}')` : ''}" role="img" aria-label="Logo aplikasi saat ini"></span>
          <div style="flex:1;min-width:200px">
            <b class="t-title" style="display:block">${Logo.data().app ? 'Logo khusus sekolah' : 'Logo bawaan (Yayasan)'}</b>
            <p class="t-sm muted" style="margin:4px 0 12px;line-height:1.6">Gunakan PNG berlatar transparan agar rapi. Gambar otomatis diperkecil sebelum diunggah.</p>
            <div class="row-tight">
              <button class="btn btn-primary btn-sm" onclick="Logo.ganti('app')">${ico('upload')} Unggah Logo Baru</button>
              ${Logo.data().app ? `<button class="btn btn-ghost btn-sm" onclick="Logo.hapus('app')">${ico('refresh')} Kembalikan Logo Bawaan</button>` : ''}
            </div>
          </div></div>`
    })}
    ${Blok.kartu({
      judul: 'Identitas & Tahun Ajaran',
      isi: `<div class="form-grid">
        ${field('APP_NAME', 'Nama Aplikasi', 'Tampil pada sidebar dan judul tab peramban.')}
        ${field('TAHUN_AJARAN', 'Tahun Ajaran Aktif', 'Format: 2024/2025')}
        ${field('SEMESTER', 'Semester Aktif', '', 'text', ['Ganjil', 'Genap'])}
      </div>`
    })}
    ${Blok.kartu({
      judul: 'Parameter Akademik',
      isi: `<div class="form-grid">
        ${field('KKTP', 'KKTP Satuan Pendidikan', 'Kriteria Ketercapaian Tujuan Pembelajaran (0–100).', 'number')}
        ${field('TARGET_HADIR', 'Target Kehadiran Minimal (%)', 'Dipakai sebagai garis ambang pada grafik presensi.', 'number')}
      </div>`
    })}
    ${Blok.kartu({
      judul: 'Penyimpanan & Notifikasi',
      isi: `<div class="form-grid">
        ${field('MAX_UPLOAD_MB', 'Batas Unggahan Berkas (MB)', 'Menjaga kuota Google Drive dan kecepatan unduh.', 'number')}
        ${field('EMAIL_NOTIF', 'Notifikasi Gmail', 'Kirim email otomatis untuk aduan baru dan surat tugas.', 'text', ['aktif', 'nonaktif'])}
      </div>`
    })}
    ${Blok.kartu({
      judul: 'Preferensi Tampilan',
      isi: `<div class="switch-row">
          <div><b class="t-title">Mode Gelap</b><div class="t-sm muted">Mengurangi silau pada ruang kerja minim cahaya.</div></div>
          <label class="switch"><input type="checkbox" ${document.documentElement.getAttribute('data-theme') === 'dark' ? 'checked' : ''}
            onchange="UI.tema(this.checked?'dark':'light');Grafik.gambarUlang()"><i></i></label>
        </div>
        <div class="switch-row">
          <div><b class="t-title">Simpan Cache Lokal</b><div class="t-sm muted">Memuat aplikasi seketika saat dibuka kembali (warm boot).</div></div>
          <label class="switch"><input type="checkbox" checked disabled><i></i></label>
        </div>
        <div class="mt4">
          <button class="btn btn-ghost btn-block" onclick="Simpan.del('ealj_snapshot');Toast.ok('Cache lokal dibersihkan','Memuat ulang data dari server…');Boot.segarkan(true)">
            ${ico('trash')} Bersihkan Cache Lokal Peramban</button>
        </div>`
    })}
  </div>` +
  `<div class="grid g3">
    ${Blok.kartu({
      judul: 'Informasi Sistem',
      isi: `<dl style="margin:0">
        <div class="kv"><dt>Versi Aplikasi</dt><dd class="num">${esc(k.APP_VERSION || '1.0.0')}</dd></div>
        <div class="kv"><dt>Basis Data</dt><dd>Google Sheets</dd></div>
        <div class="kv"><dt>Penyimpanan Berkas</dt><dd>Google Drive</dd></div>
        <div class="kv"><dt>Runtime</dt><dd>Google Apps Script</dd></div>
        <div class="kv"><dt>Mode Embed</dt><dd>Iframe-safe (ALLOWALL)</dd></div>
      </dl>`
    })}
    ${Blok.kartu({
      judul: 'Statistik Basis Data',
      isi: Object.keys(App.db).slice(0, 9).map(n =>
        `<div class="kv"><dt>${esc(n)}</dt><dd class="num">${fmt((App.db[n] || []).length)} baris</dd></div>`).join('')
    })}
    ${Blok.kartu({
      judul: 'Pemeliharaan',
      isi: `<div class="col">
          <button class="btn btn-ghost btn-block" onclick="Boot.segarkan(true)">${ico('sync')} Sinkron Ulang Seluruh Data</button>
          <button class="btn btn-ghost btn-block" onclick="Nav.go('profil');Tab.ganti('profil','audit')">${ico('activity')} Buka Audit Log Aktivitas</button>
          <button class="btn btn-ghost btn-block" onclick="Nav.go('akun')">${ico('shield')} Kelola Akun Pengguna</button>
        </div>
        <div class="alert a-warn mt4">${ico('alert')}<div>Setiap perubahan kode pada editor Apps Script memerlukan <b>New Deployment</b> agar berlaku bagi pengguna.</div></div>`
    })}
  </div>
  <section class="card mt5" style="border-color:var(--crimson)">
    <div class="card-head">
      <div style="min-width:0">
        <h3 style="color:var(--crimson-ink)">${ico('alert')} Zona Berbahaya</h3>
        <p>Tindakan di bawah ini menghapus data secara permanen dari Google Sheets.</p>
      </div>
    </div>
    <div class="card-body">
      <div class="row between" style="gap:16px">
        <div style="flex:1 1 320px;min-width:0">
          <b class="t-title" style="display:block">Bersihkan Data Contoh</b>
          <p class="t-sm muted" style="margin:6px 0 0;line-height:1.6">
            Hapus data demo bawaan (murid, nilai, presensi, dokumen, aduan, surat tugas, rekam UKS,
            dan akun contoh) agar aplikasi siap diisi data sekolah yang sebenarnya.
            Pengaturan aplikasi dan akun admin aktif tetap dipertahankan.</p>
        </div>
        <button class="btn btn-danger" onclick="Bersih.buka()">${ico('trash')} Bersihkan Data Contoh</button>
      </div>
    </div>
  </section>`;
};

/* --------------------------------------------------------------------------
   19. PEMBERSIHAN DATA CONTOH (Pengaturan → Zona Berbahaya)
   -------------------------------------------------------------------------- */
const Bersih = {
  grup: [
    { k: 'akademik',     t: 'Data murid & akademik',            d: 'Murid, absensi, nilai, TP, tugas, pengumpulan, catatan BK', tabel: ['Murid','Absensi','Nilai','Tugas','Pengumpulan','CatatanAnak','TujuanPembelajaran'] },
    { k: 'kurikulum',    t: 'Dokumen, jadwal & ekstrakurikuler', d: 'Dokumen ajar, jadwal KBM, kalender, ekskul & anggotanya', tabel: ['Dokumen','Jadwal','Kalender','Ekstrakurikuler','EkskulAnggota'] },
    { k: 'administrasi', t: 'Administrasi & manajemen',          d: 'Aduan sarpras, surat tugas, evaluasi kinerja, struktur organisasi', tabel: ['AduanKerusakan','SuratTugas','EvaluasiGuru','StrukturOrganisasi'] },
    { k: 'uks',          t: 'Layanan & inventaris UKS',          d: 'Rekam kunjungan, obat & barang, mutasi stok, DDTK, kunjungan dinas', tabel: ['UksLayanan','UksInventaris','UksMutasi','UksDdtk','UksKunjunganDinas'] },
    { k: 'log',          t: 'Riwayat audit log',                 d: 'Jejak aktivitas pengguna', tabel: ['LogAktivitas'] }
  ],

  jumlah(tabel) { return tabel.reduce((a, n) => a + T(n).length, 0); },

  buka() {
    if (App.user.peran !== 'admin') return Toast.warn('Akses ditolak', 'Hanya administrator yang dapat membersihkan data.');
    const baris = this.grup.map(g => `
      <label class="switch-row" style="cursor:pointer;align-items:flex-start;gap:12px">
        <input type="checkbox" class="cb bersih-grup" value="${g.k}" checked style="margin-top:3px">
        <span style="flex:1;min-width:0">
          <b class="t-title" style="display:block">${esc(g.t)}</b>
          <span class="t-sm muted">${esc(g.d)}</span>
        </span>
        <b class="num t-sm" style="white-space:nowrap">${fmt(this.jumlah(g.tabel))} baris</b>
      </label>`).join('');

    const akunContoh = T('Pengguna').filter(u => !(u.peran === 'admin' && u.status === 'aktif')).length;

    UI.modal({
      judul: 'Bersihkan Data Contoh', lebar: 'wide',
      sub: 'Tindakan ini permanen dan tidak dapat dibatalkan. Header sheet tetap utuh.',
      isi: `<div class="alert a-bad mb4">${ico('alert')}<div>
              Unduh cadangan terlebih dahulu bila perlu: buka Google Sheets database Anda lalu pilih
              <b>File → Buat salinan</b>. Setelah dibersihkan, data tidak dapat dikembalikan dari aplikasi.</div></div>

            <b class="t-title">Pilih data yang dibersihkan</b>
            <div class="mt3 mb4">${baris}</div>

            <label class="switch-row" style="cursor:pointer;align-items:flex-start;gap:12px;border-top:1px solid var(--border);padding-top:14px">
              <input type="checkbox" class="cb" id="bersihAkun" style="margin-top:3px">
              <span style="flex:1;min-width:0">
                <b class="t-title" style="display:block">Akun contoh (guru, karyawan & murid)</b>
                <span class="t-sm muted">Seluruh akun admin aktif — termasuk akun Anda — selalu dipertahankan.</span>
              </span>
              <b class="num t-sm" style="white-space:nowrap">${fmt(akunContoh)} akun</b>
            </label>

            <label class="switch-row" style="cursor:pointer;align-items:flex-start;gap:12px">
              <input type="checkbox" class="cb" id="bersihProfil" style="margin-top:3px">
              <span style="flex:1;min-width:0">
                <b class="t-title" style="display:block">Profil sekolah</b>
                <span class="t-sm muted">Identitas, visi-misi, dan data kepala sekolah. Isi ulang lewat menu Profil Sekolah.</span>
              </span>
            </label>

            <div class="alert a-warn mt4">${ico('info')}<div>
              Pengaturan aplikasi (tahun ajaran, KKTP, target kehadiran, batas unggahan) <b>tidak</b> ikut terhapus.</div></div>

            <div class="field mt4 mb0">
              <label for="bersihFrasa">Ketik <b>HAPUS DATA CONTOH</b> untuk mengaktifkan tombol</label>
              <input class="inp" id="bersihFrasa" autocomplete="off" spellcheck="false"
                     placeholder="HAPUS DATA CONTOH" oninput="Bersih.cek()">
            </div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-danger" id="bersihJalan" disabled onclick="Bersih.jalankan()">
               ${ico('trash')} Hapus Permanen</button>`
    });
  },

  cek() {
    const v = (document.getElementById('bersihFrasa').value || '').trim();
    document.getElementById('bersihJalan').disabled = v !== 'HAPUS DATA CONTOH';
  },

  async jalankan() {
    const grup = Array.from(document.querySelectorAll('.bersih-grup:checked')).map(c => c.value);
    const akun = document.getElementById('bersihAkun').checked;
    const profil = document.getElementById('bersihProfil').checked;
    const frasa = document.getElementById('bersihFrasa').value;
    if (!grup.length && !akun && !profil) return Toast.warn('Belum ada pilihan', 'Centang minimal satu kelompok data.');

    const btn = document.getElementById('bersihJalan');
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Membersihkan…';
    UI.sync(true);
    try {
      const r = await api('apiBersihkanContoh', App.token, frasa, { grup, akun, profil });
      UI.sync(false);
      UI.tutup();
      if (!r.success) return Toast.bad('Pembersihan gagal', r.message);
      Toast.ok('Data contoh dibersihkan', r.message);
      Simpan.del(KEY.snap);
      await Boot.segarkan(false);
      Nav.lencana();
      if (r.data && r.data.ringkas && r.data.ringkas.length) {
        UI.modal({
          judul: 'Ringkasan Pembersihan', lebar: 'slim',
          isi: `<div class="alert a-ok mb3">${ico('check-circle')}<div>Basis data telah dibersihkan dan aplikasi dimuat ulang.</div></div>
                <div class="col" style="gap:7px">${r.data.ringkas.map(x => `<div class="t-sm">${ico('check', 'muted')} ${esc(x)}</div>`).join('')}</div>`,
          aksi: `<button class="btn btn-primary" onclick="UI.tutup()">Selesai</button>`
        });
      }
    } catch (e) {
      UI.sync(false);
      btn.disabled = false; btn.innerHTML = ico('trash') + ' Hapus Permanen';
      if (String(e.message) !== 'SESSION_EXPIRED') Toast.bad('Gagal terhubung', e.message);
    }
  }
};


window.__ealjBerkas = (window.__ealjBerkas || []).concat('JS2c-Evaluasi-Pengaturan');
