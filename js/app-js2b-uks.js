/* Blok JS2b-UKS — bagian dari JavaScript2.html */
/* ==========================================================================
   MODUL 14 — LAYANAN KESEHATAN UKS
   ========================================================================== */
const Uks = {
  tgl: '', bulan: '',
  bisa() { return petugasUks(App.user); },
  jamKini() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
  /** Siswa yang saat ini masih berada di ruang UKS (hari ini, belum keluar). */
  sedangDiUks() {
    return T('UksLayanan').filter(d => d.tanggal === hariIni() && /istirahat/i.test(d.statusPasien || '') && !d.jamKeluar);
  },
  /** Rekam lama yang masih berstatus istirahat tetapi bukan hari ini (lupa ditutup). */
  belumDitutup() {
    return T('UksLayanan').filter(d => d.tanggal && d.tanggal < hariIni() && /istirahat/i.test(d.statusPasien || '') && !d.jamKeluar);
  },
  tolak() { Toast.warn('Khusus Petugas UKS', 'Layanan UKS hanya dapat diisi oleh Petugas / Karyawan UKS.'); },

  form(id) {
    if (!this.bisa()) return this.tolak();
    const data = id ? T('UksLayanan').find(x => x.id === id) || {} : { tanggal: hariIni(), jam: this.jamKini(), petugas: App.user.nama, statusPasien: 'Sedang Istirahat' };
    const murid = T('Murid').filter(m => m.status === 'aktif');
    const obat = sortBy(T('UksInventaris'), 'nama');
    const obatTerkunci = !!(id && data.obatId);
    const fields = [
      { k: 'muridId', t: 'Nama Siswa / NISN', tipe: 'select', wajib: true, span2: true,
        opsi: murid.map(m => ({ v: m.id, t: `${m.namaLengkap} — ${m.kelas} (NISN ${m.nisn})` })) },
      { k: 'tanggal', t: 'Tanggal', tipe: 'date', wajib: true },
      { k: 'jam', t: 'Jam Masuk UKS', tipe: 'time' },
      { k: 'keluhan', t: 'Keluhan / Gejala Utama', wajib: true, span2: true },
      { k: 'jenisLayanan', t: 'Jenis Layanan', tipe: 'select', wajib: true,
        opsi: ['Rawat / Istirahat', 'Pemberian Obat', 'P3K / Trauma', 'Skrining Berkala', 'Konsultasi Kesehatan', 'Rujukan Faskes'] },
      { k: 'tindakan', t: 'Tindakan / Terapi Diberikan', tipe: 'textarea', span2: true, wajib: true },
      { k: 'obatId', t: 'Obat / Barang yang Diberikan', tipe: 'select', baca: obatTerkunci,
        opsi: obat.map(o => ({ v: o.id, t: `${o.nama} — sisa ${o.stok} ${o.satuan}` })),
        hint: obatTerkunci ? 'Stok sudah dipotong saat rekam dibuat.' : 'Opsional. Stok otomatis berkurang & tercatat di laporan barang.' },
      { k: 'jumlahObat', t: 'Jumlah Diberikan', tipe: 'number', min: 0, langkah: '0.5', baca: obatTerkunci, hint: 'Dalam satuan item (mis. 1 tablet, 1 pcs).' },
      { k: 'suhu', t: 'Suhu Tubuh (°C)', tipe: 'number', langkah: '0.1', min: 30, max: 45 },
      { k: 'tensi', t: 'Tekanan Darah' },
      { k: 'bed', t: 'Alokasi Bed', tipe: 'select', opsi: ['-', 'Bed 1', 'Bed 2', 'Bed 3', 'Bed 4', 'Bed 5', 'Bed 6', 'Bed 7', 'Bed 8'] },
      { k: 'statusPasien', t: 'Status Pasien', tipe: 'select', wajib: true,
        opsi: ['Sedang Istirahat', 'Kembali ke Kelas', 'Dijemput Wali', 'Dirujuk Faskes', 'Teratasi', 'Skrining Rutin'] },
      { k: 'jamKeluar', t: 'Jam Keluar UKS', tipe: 'time', hint: 'Kosongkan bila siswa masih berada di UKS.' },
      { k: 'petugas', t: 'Petugas UKS', nilai: App.user.nama },
      { k: 'rujukan', t: 'Rujukan Faskes' },
      { k: 'notifikasiWali', t: 'Kirim Notifikasi ke Wali Murid', tipe: 'select', opsi: [{ v: 'ya', t: 'Ya' }, { v: 'tidak', t: 'Tidak' }], nilai: 'tidak' }
    ];
    const uf = uid();
    window['_u_' + uf] = async () => {
      const isi = Form.ambil(fields); if (!isi) return;
      const m = murid.find(x => x.id === isi.muridId) || {};
      if (obatTerkunci) { delete isi.obatId; delete isi.jumlahObat; }
      const potong = !obatTerkunci && isi.obatId && num(isi.jumlahObat) > 0;
      if (isi.obatId && !potong && !obatTerkunci) return Toast.warn('Jumlah obat', 'Isi jumlah obat/barang yang diberikan.');
      if (potong) {
        const o = obat.find(x => x.id === isi.obatId) || {};
        if (num(isi.jumlahObat) > num(o.stok)) return Toast.warn('Stok tidak cukup', `${o.nama} tersisa ${o.stok} ${o.satuan}.`);
      }
      if (!/istirahat/i.test(isi.statusPasien) && !isi.jamKeluar && isi.tanggal === hariIni()) isi.jamKeluar = this.jamKini();
      UI.tutup();
      const rec = Object.assign({}, data, isi, { muridNama: m.namaLengkap || '', nisn: m.nisn || '', kelas: m.kelas || '' });
      const baru = !rec.id; if (baru) rec.id = 'tmp_' + uid();
      const arr = App.db.UksLayanan = App.db.UksLayanan || [];
      const i = arr.findIndex(x => x.id === rec.id);
      i >= 0 ? (arr[i] = rec) : arr.unshift(rec);
      Boot.simpanSnapshot(); Nav.invalidate('uks', 'dashboard'); Nav.lencana();
      Toast.ok(baru ? 'Rekam kunjungan tersimpan' : 'Rekam kunjungan diperbarui', 'Menyinkronkan ke Google Sheets…');
      const kirim = Object.assign({}, rec); if (baru) delete kirim.id;
      try {
        UI.sync(true);
        const r = await api('apiSimpan', App.token, 'UksLayanan', [kirim]);
        if (!r.success) { UI.sync(false); return Toast.bad('Gagal menyimpan', r.message); }
        const idAsli = baru && r.data.records && r.data.records[0] ? r.data.records[0].id : rec.id;
        if (potong) {
          const mt = await api('apiUksMutasi', App.token, { jenis: 'Keluar', itemId: isi.obatId, jumlah: num(isi.jumlahObat), tanggal: isi.tanggal,
            sumberTujuan: `${m.namaLengkap || ''} (${m.kelas || ''})`, keterangan: 'Layanan UKS: ' + isi.keluhan, layananId: idAsli });
          if (!mt.success) Toast.bad('Stok belum terpotong', mt.message);
        }
        UI.sync(false);
        Boot.segarkan(false);
      } catch (e) { UI.sync(false); }
      delete window['_u_' + uf];
    };
    UI.modal({
      judul: id ? 'Ubah Rekam Kunjungan UKS' : 'Catat Kunjungan / Insiden UKS',
      sub: 'Tercatat pada buku register kesehatan sekolah. Obat yang diberikan otomatis mengurangi stok.',
      lebar: 'wide', isi: Form.bangun(fields, data),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="_u_${uf}()">${ico('save')} Simpan & Rekam</button>`
    });
  },

  /** Menutup kunjungan: siswa keluar dari ruang UKS. */
  async keluar(id, status) {
    if (!this.bisa()) return this.tolak();
    const arr = App.db.UksLayanan || [], d = arr.find(x => x.id === id); if (!d) return;
    d.statusPasien = status; d.jamKeluar = d.tanggal === hariIni() ? this.jamKini() : (d.jamKeluar || '-');
    Boot.simpanSnapshot(); Nav.invalidate('uks', 'dashboard'); Nav.lencana();
    Toast.ok('Status diperbarui', `${d.muridNama} — ${status}`);
    try {
      UI.sync(true);
      const r = await api('apiSimpan', App.token, 'UksLayanan', [{ id, statusPasien: status, jamKeluar: d.jamKeluar }]);
      UI.sync(false);
      if (!r.success) Toast.bad('Gagal menyimpan', r.message);
    } catch (e) { UI.sync(false); }
  },

  kolomRekam: [
    { t: 'Tanggal', k: 'tanggal' }, { t: 'Jam Masuk', k: 'jam' }, { t: 'Jam Keluar', k: 'jamKeluar' }, { t: 'Nama', k: 'muridNama' },
    { t: 'NISN', k: 'nisn' }, { t: 'Kelas', k: 'kelas' }, { t: 'Keluhan', k: 'keluhan' }, { t: 'Layanan', k: 'jenisLayanan' },
    { t: 'Tindakan', k: 'tindakan' }, { t: 'Obat/Barang', v: r => { const o = T('UksInventaris').find(x => x.id === r.obatId); return o ? `${o.nama} (${r.jumlahObat} ${o.satuan})` : ''; } },
    { t: 'Suhu', k: 'suhu' }, { t: 'Tensi', k: 'tensi' }, { t: 'Status', k: 'statusPasien' }, { t: 'Petugas', k: 'petugas' }
  ],
  unduhHarian() {
    const t = this.tgl || hariIni();
    Ekspor.pilih('Kunjungan_UKS_' + t, sortBy(T('UksLayanan').filter(d => d.tanggal === t), 'jam'), this.kolomRekam, 'Rekap Kunjungan UKS ' + tgl(t));
  },
  unduhBulanan() {
    const b = (this.tgl || hariIni()).slice(0, 7);
    const data = T('UksLayanan').filter(d => String(d.tanggal || '').slice(0, 7) === b);
    const per = kelompok(data, 'tanggal');
    const jenis = Tbl.opsiUnik(T('UksLayanan'), 'jenisLayanan');
    const baris = Object.keys(per).sort().map(t => {
      const a = per[t], o = { tanggal: t, total: a.length, rujuk: a.filter(x => /rujuk/i.test(x.statusPasien)).length,
        dijemput: a.filter(x => /jemput/i.test(x.statusPasien)).length, kelas: a.filter(x => /kelas/i.test(x.statusPasien)).length };
      jenis.forEach(j => { o['j_' + j] = a.filter(x => x.jenisLayanan === j).length; });
      return o;
    });
    Ekspor.pilih('Rekap_Harian_UKS_' + b, baris, [{ t: 'Tanggal', v: r => tgl(r.tanggal) }, { t: 'Jumlah Kunjungan', k: 'total' }]
      .concat(jenis.map(j => ({ t: j, k: 'j_' + j })))
      .concat([{ t: 'Kembali ke Kelas', k: 'kelas' }, { t: 'Dijemput Wali', k: 'dijemput' }, { t: 'Dirujuk', k: 'rujuk' }]),
      'Rekap Kunjungan Harian UKS — ' + b);
  }
};

Views.uks = function () {
  const data = T('UksLayanan'), obat = T('UksInventaris'), bisa = Uks.bisa();
  const tab = Tab.state.uks || 'register';
  const hariIniData = data.filter(d => d.tanggal === hariIni());
  const diUks = Uks.sedangDiUks(), lupa = Uks.belumDitutup();
  const bulanIni = data.filter(d => String(d.tanggal || '').slice(0, 7) === hariIni().slice(0, 7));
  const rujuk = bulanIni.filter(d => /rujuk/i.test(d.statusPasien) || d.rujukan);
  const bedTerpakai = {}; diUks.forEach(d => { if (d.bed && d.bed !== '-') bedTerpakai[d.bed] = d.muridNama; });
  const keluhan = {};
  data.forEach(d => { const k = String(d.keluhan || '').split(/[/,]/)[0].trim() || 'Lainnya'; keluhan[k] = (keluhan[k] || 0) + 1; });
  const topKeluhan = Object.keys(keluhan).map(k => ({ nama: k, nilai: keluhan[k] })).sort((a, b) => b.nilai - a.nilai).slice(0, 5);
  const tombolKeluar = d => bisa ? `<div class="row-tight mt2">
      <button class="btn btn-soft btn-xs" onclick="Uks.keluar('${d.id}','Kembali ke Kelas')">${ico('check')} Kembali ke Kelas</button>
      <button class="btn btn-ghost btn-xs" onclick="Uks.keluar('${d.id}','Dijemput Wali')">${ico('home')} Dijemput Wali</button>
      <button class="btn btn-ghost btn-xs" onclick="Uks.keluar('${d.id}','Dirujuk Faskes')">${ico('send')} Dirujuk</button></div>` : '';

  const kartuBed = Blok.kartu({
    judul: 'Status Bed Ruang UKS', sub: `${8 - Object.keys(bedTerpakai).length} dari 8 bed tersedia`,
    isi: `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(64px,1fr));gap:9px">
      ${Array.from({ length: 8 }, (_, i) => {
        const b = 'Bed ' + (i + 1), isi = bedTerpakai[b];
        return `<div class="card card-pad" style="padding:11px;text-align:center;box-shadow:none;${isi ? 'border-color:var(--amber);background:var(--amber-bg)' : ''}">
          <div class="t-micro muted">BED ${i + 1}</div>
          <div style="color:var(--${isi ? 'amber' : 'emerald'});margin:5px 0">${ico('bed')}</div>
          <div class="t-sm" style="font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"
               title="${isi ? esc(isi) : 'Tersedia'}">${isi ? esc(String(isi).split(' ')[0]) : 'Tersedia'}</div>
        </div>`;
      }).join('')}</div>`
  });

  let konten;
  if (tab === 'harian') {
    const t = Uks.tgl || (Uks.tgl = hariIni());
    const hari = sortBy(data.filter(d => d.tanggal === t), 'jam');
    const jk = id => ((T('Murid').find(m => m.id === id) || {}).jenisKelamin || '');
    const L = hari.filter(d => /^l/i.test(jk(d.muridId))).length, P = hari.filter(d => /^p/i.test(jk(d.muridId))).length;
    const perJenis = kelompok(hari, 'jenisLayanan'), perKelas = kelompok(hari, 'kelas');
    const hariLalu = Array.from({ length: 14 }, (_, i) => { const d = new Date(t + 'T00:00:00'); d.setDate(d.getDate() - 13 + i);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    konten = `<div class="card card-pad mb5"><div class="row" style="gap:14px;flex-wrap:wrap">
        <div class="field mb0"><label for="uksTgl">Tanggal rekap</label>
          <input class="inp" type="date" id="uksTgl" value="${t}" onchange="Uks.tgl=this.value;Views.uks()"></div>
        <div class="row-tight right">
          <button class="btn btn-ghost btn-sm" onclick="Uks.unduhHarian()">${ico('download')} Unduh Rekap Hari Ini</button>
          <button class="btn btn-ghost btn-sm" onclick="Uks.unduhBulanan()">${ico('download')} Rekap Harian Sebulan</button>
          <button class="btn btn-ghost btn-sm" onclick="Ekspor.cetak('Rekap Kunjungan UKS')">${ico('print')} Cetak</button></div></div></div>
      <div class="grid g4 mb5">
        ${Blok.stat({ label: 'Kunjungan', ikon: 'users', warna: 'primary', nilai: fmt(hari.length), satuan: 'siswa', kaki: tgl(t) })}
        ${Blok.stat({ label: 'Laki-laki / Perempuan', ikon: 'user', warna: 'violet', nilai: `${L} / ${P}`, kaki: 'berdasarkan data murid' })}
        ${Blok.stat({ label: 'Kembali ke Kelas', ikon: 'check-circle', warna: 'emerald', nilai: fmt(hari.filter(d => /kelas|teratasi/i.test(d.statusPasien)).length) })}
        ${Blok.stat({ label: 'Dijemput / Dirujuk', ikon: 'send', warna: 'crimson', nilai: fmt(hari.filter(d => /jemput|rujuk/i.test(d.statusPasien)).length) })}
      </div>
      <div class="grid g-main-wide">
        ${Blok.kartu({
          judul: `Daftar Kunjungan ${tgl(t)}`, sub: `${hari.length} kunjungan`,
          isi: Tbl.html({
            id: 'tUksHarian', data: hari, perHal: 15,
            kolom: [
              { k: 'jam', t: 'Masuk–Keluar', w: '110px', r: r => `<b class="num">${esc(r.jam || '-')}</b> – <span class="num">${esc(r.jamKeluar || '…')}</span>` },
              { k: 'muridNama', t: 'Siswa', r: r => Blok.orang(r.muridNama, `${r.kelas} • NISN ${r.nisn}`) },
              { k: 'keluhan', t: 'Keluhan & Layanan', r: r => `<b>${esc(r.keluhan)}</b><br><small class="muted">${esc(r.jenisLayanan)} • ${esc(r.tindakan || '')}</small>` },
              { k: 'statusPasien', t: 'Status', r: r => pil(r.statusPasien) }
            ],
            kosong: { judul: 'Tidak ada kunjungan', pesan: 'Belum ada siswa yang berkunjung ke UKS pada tanggal ini.' }
          })
        })}
        <div class="side-stack">
          ${Blok.kartu({ judul: 'Kunjungan 14 Hari Terakhir',
            isi: `<div id="chUksHarian">${Grafik.batang('chUksHarian', hariLalu.map(d => ({ nama: d.slice(8), nilai: data.filter(x => x.tanggal === d).length, aktif: d === t })), {})}</div>` })}
          ${Blok.kartu({ judul: 'Per Jenis Layanan',
            isi: Object.keys(perJenis).length ? Object.keys(perJenis).map((k, i) => Blok.meter(k, perJenis[k].length, hari.length,
              ['primary', 'amber', 'crimson', 'violet', 'emerald'][i % 5], `${perJenis[k].length} siswa`)).join('')
              : `<div class="t-sm muted center" style="padding:14px">Belum ada data.</div>` })}
          ${Blok.kartu({ judul: 'Per Kelas',
            isi: Object.keys(perKelas).length ? Object.keys(perKelas).sort().map(k => `<div class="kv"><dt>Kelas ${esc(k)}</dt><dd class="num">${perKelas[k].length}</dd></div>`).join('')
              : `<div class="t-sm muted center" style="padding:14px">Belum ada data.</div>` })}
        </div>
      </div>`;
  } else if (tab === 'dirawat') {
    konten = `${lupa.length ? `<div class="alert a-warn mb5">${ico('alert')}<div><b>${lupa.length} rekam hari sebelumnya masih berstatus "Sedang Istirahat".</b>
        ${bisa ? 'Tutup statusnya agar hitungan siswa di UKS akurat.' : ''}
        ${lupa.slice(0, 6).map(d => `<div class="row-tight mt2"><span class="t-sm">${esc(d.muridNama)} • ${tgl(d.tanggal)}</span>
          ${bisa ? `<button class="btn btn-ghost btn-xs" onclick="Uks.keluar('${d.id}','Teratasi')">Tandai Teratasi</button>` : ''}</div>`).join('')}</div></div>` : ''}
      <div class="grid g-main-wide">
        ${Blok.kartu({
          judul: `${diUks.length} Siswa Sedang Berada di UKS`, sub: `Per ${tgl(hariIni())} pukul ${Uks.jamKini()}`,
          aksi: bisa ? `<button class="btn btn-primary btn-sm" onclick="Uks.form()">${ico('plus')} Catat Kunjungan</button>` : '',
          isi: diUks.length ? diUks.map(d => `<div class="list-row" style="align-items:flex-start">
              ${Blok.avatar(d.muridNama, 'sm')}
              <div class="body"><b>${esc(d.muridNama)}</b> <span class="pill p-slate no-dot">${esc(d.kelas)}</span>
                ${d.bed && d.bed !== '-' ? `<span class="pill p-amber no-dot">${ico('bed')} ${esc(d.bed)}</span>` : ''}
                <small>Masuk ${esc(d.jam || '-')} WIB • ${esc(d.keluhan)}${d.suhu ? ' • ' + esc(d.suhu) + '°C' : ''}</small>
                <small class="muted">${esc(d.tindakan || '')}</small>${tombolKeluar(d)}</div></div>`).join('')
            : `<div class="alert a-ok">${ico('check-circle')}<div>Tidak ada siswa yang sedang berada di ruang UKS.</div></div>`
        })}
        <div class="side-stack">${kartuBed}</div>
      </div>`;
  } else {
    konten = `<div class="grid g-main-wide">
    ${Blok.kartu({
      judul: 'Buku Register Kunjungan UKS',
      sub: 'Sinkronisasi realtime Google Sheets',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Ekspor.pilih('Rekam_Medis_UKS', Tbl._saring('tUks'), Uks.kolomRekam, 'Buku Register UKS')">${ico('download')} Unduh Rekap</button>`,
      isi: Tbl.html({
        id: 'tUks', data: sortBy(data, 'tanggal', true), perHal: 8,
        cari: ['muridNama', 'keluhan', 'nisn', 'kelas'], cariLabel: 'Cari nama siswa, NISN, atau keluhan…',
        filter: [{ k: 'jenisLayanan', label: 'Semua Jenis Layanan', opsi: Tbl.opsiUnik(data, 'jenisLayanan') },
                 { k: 'kelas', label: 'Semua Kelas', opsi: Tbl.opsiUnik(data, 'kelas') }],
        kolom: [
          { k: 'muridNama', t: 'Nama Siswa & NISN', r: r => Blok.orang(r.muridNama, `${r.kelas} • NISN ${r.nisn}`) },
          { k: 'keluhan', t: 'Keluhan / Pemeriksaan', r: r => `<b>${esc(r.keluhan)}</b>
              <br><small class="muted">${esc(r.jenisLayanan)}</small>` },
          { k: 'tindakan', t: 'Tindakan / Terapi', r: r => {
              const o = r.obatId ? T('UksInventaris').find(x => x.id === r.obatId) : null;
              return `<span class="t-sm" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(r.tindakan)}</span>
              ${o ? `<br><span class="pill p-emerald no-dot">${ico('pill')} ${esc(o.nama)} • ${esc(r.jumlahObat)} ${esc(o.satuan)}</span>` : ''}
              ${r.suhu || r.tensi ? `<br><span class="t-sm muted num">${r.suhu ? r.suhu + '°C' : ''} ${r.tensi ? '• ' + esc(r.tensi) : ''}</span>` : ''}`; } },
          { k: 'jam', t: 'Waktu & Petugas', w: '160px', r: r => `<b class="num">${esc(r.jam || '-')}${r.jamKeluar ? '–' + esc(r.jamKeluar) : ''} WIB</b>
              <br><small class="muted">${tgl(r.tanggal)}</small><br><small class="muted">${esc(r.petugas || '-')}</small>` },
          { k: 'statusPasien', t: 'Status Pasien', w: '150px', r: r => pil(r.statusPasien) +
              (r.bed && r.bed !== '-' ? `<br><span class="pill p-slate no-dot mt1">${ico('bed')} ${esc(r.bed)}</span>` : '') }
        ],
        aksiBaris: bisa ? r => Blok.aksiBaris([
          { i: 'edit', t: 'Ubah rekam', on: `Uks.form('${r.id}')` },
          { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'UksLayanan',ids:['${r.id}'],label:'rekam kunjungan',views:['uks','dashboard']})` }
        ]) : null,
        kosong: { judul: 'Belum ada kunjungan', pesan: 'Rekam kunjungan akan tampil setelah pasien pertama dicatat.' }
      })
    })}
    <div class="side-stack">
      ${kartuBed}
      ${Blok.kartu({
        judul: 'Distribusi Keluhan Terbanyak', sub: `Dari ${data.length} rekaman kunjungan`,
        isi: topKeluhan.length ? topKeluhan.map((k, i) => Blok.meter(k.nama, k.nilai, data.length,
          ['primary', 'amber', 'crimson', 'violet', 'emerald'][i % 5],
          `${fmt1(pct(k.nilai, data.length))}% (${k.nilai})`)).join('')
          : `<div class="t-sm muted center" style="padding:18px">Belum ada data keluhan.</div>`
      })}
      ${Blok.kartu({
        judul: 'Stok Obat & Barang Kritis',
        aksi: `<button class="btn btn-soft btn-xs" onclick="Nav.go('obat')">Kelola ${ico('chev-right')}</button>`,
        isi: (() => {
          const kritis = obat.filter(o => num(o.stok) <= num(o.stokMin));
          return kritis.length ? kritis.slice(0, 5).map(o => `<div class="list-row">
              <div class="stat-ico bg-crimson" style="width:30px;height:30px">${ico('pill')}</div>
              <div class="body"><b>${esc(o.nama)}</b><small style="color:var(--crimson-ink)">Sisa ${esc(o.stok)} ${esc(o.satuan)} • minimum ${esc(o.stokMin)}</small></div>
            </div>`).join('')
            : `<div class="alert a-ok">${ico('check-circle')}<div>Seluruh obat & barang berada di atas batas minimum.</div></div>`;
        })()
      })}
    </div>
  </div>`;
  }

  V('uks').innerHTML = Blok.hdr({
    ikon: 'health', warna: 'crimson',
    tag: [{ t: 'Tersinkron Google Sheets', w: 'emerald', i: 'cloud' },
          bisa ? { t: `Petugas UKS: ${esc(App.user.nama)}`, w: 'slate', i: 'user' } : { t: 'Mode lihat — hanya Petugas UKS yang dapat mengisi', w: 'amber', i: 'lock' }],
    judul: 'Layanan Kesehatan Sekolah (UKS)',
    sub: 'Rekap kunjungan harian, siswa yang sedang berada di UKS, rekam tindakan & pemberian obat, serta rujukan Puskesmas/RS.',
    aksi: `<button class="btn btn-ghost" onclick="Nav.go('obat')">${ico('pill')} Obat & Barang</button>
           ${bisa ? `<button class="btn btn-primary" onclick="Uks.form()">${ico('plus-circle')} Catat Kunjungan</button>` : ''}`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Kunjungan Hari Ini', ikon: 'users', warna: 'primary', nilai: fmt(hariIniData.length), satuan: 'siswa',
      kaki: `${bulanIni.length} kunjungan bulan ini` })}
    ${Blok.stat({ label: 'Sedang di UKS', ikon: 'bed', warna: diUks.length ? 'amber' : 'emerald', nilai: fmt(diUks.length), satuan: 'siswa',
      bar: pct(Object.keys(bedTerpakai).length, 8), kaki: `${Object.keys(bedTerpakai).length} dari 8 bed terpakai` })}
    ${Blok.stat({ label: 'Pemberian Obat (bulan ini)', ikon: 'pill', warna: 'violet', nilai: fmt(bulanIni.filter(d => d.obatId).length),
      kaki: 'otomatis memotong stok' })}
    ${Blok.stat({ label: 'Rujukan Faskes (bulan ini)', ikon: 'send', warna: rujuk.length ? 'crimson' : 'emerald', nilai: fmt(rujuk.length),
      kaki: 'Didampingi guru piket / wali' })}
  </div>` +
  Blok.tabs('uks', [
    { id: 'register', t: 'Buku Register', i: 'list' },
    { id: 'harian', t: 'Rekap Kunjungan Harian', i: 'calendar', n: hariIniData.length },
    { id: 'dirawat', t: 'Sedang di UKS', i: 'bed', n: diUks.length }
  ], tab) + konten;
};

/* ==========================================================================
   MODUL 15 — OBAT & BARANG UKS (stok, mutasi, laporan bulanan)
   ========================================================================== */
const GOLONGAN_UKS = ['Obat Bebas', 'Obat Bebas Terbatas', 'Obat Luar', 'Antiseptik', 'Suplemen', 'Alat Kesehatan', 'Barang Habis Pakai', 'Barang Inventaris', 'Lainnya'];
const SATUAN_UKS = ['pcs', 'lempeng', 'strip', 'tablet', 'kapsul', 'botol', 'box', 'tube', 'rol', 'lembar', 'sachet', 'pak', 'unit', 'set'];

const Obat = {
  bulan: '',
  form(id) {
    if (!Uks.bisa()) return Uks.tolak();
    const d = id ? T('UksInventaris').find(x => x.id === id) || {} : { satuan: 'pcs', stokMin: 0 };
    Form.crud({
      judul: id ? 'Ubah Item Obat / Barang' : 'Tambah Item Obat / Barang', entitas: 'UksInventaris', data: d,
      lebar: 'wide', views: ['obat', 'uks', 'dashboard'],
      fields: [
        { k: 'kode', t: 'Kode / SKU', wajib: true }, { k: 'nama', t: 'Nama Obat / Barang', wajib: true },
        { k: 'golongan', t: 'Golongan', tipe: 'select', wajib: true, opsi: GOLONGAN_UKS },
        { k: 'kemasan', t: 'Kemasan', ph: 'mis. 1 strip isi 10 tablet' },
        { k: 'stok', t: id ? 'Stok Saat Ini' : 'Stok Awal', tipe: 'number', wajib: true, min: 0, baca: !!id,
          hint: id ? 'Ubah stok melalui tombol Mutasi (masuk / keluar / stok opname) agar tercatat di laporan.' : '' },
        { k: 'satuan', t: 'Satuan (isi bebas)', wajib: true, saran: SATUAN_UKS, ph: 'pcs, lempeng, strip, botol…',
          hint: 'Ketik satuan sesuai kebutuhan, mis. "pcs", "1 lempeng", "botol 60 ml".' },
        { k: 'stokMin', t: 'Batas Stok Minimum', tipe: 'number', min: 0, wajib: true },
        { k: 'batch', t: 'Nomor Batch' },
        { k: 'kadaluarsa', t: 'Tanggal Kadaluarsa', tipe: 'date', hint: 'Kosongkan untuk barang yang tidak memiliki masa kadaluarsa.' },
        { k: 'lokasiRak', t: 'Lokasi Rak / Kotak' },
        { k: 'keterangan', t: 'Keterangan', tipe: 'textarea', span2: true }
      ]
    });
  },

  mutasi(itemId, jenis) {
    if (!Uks.bisa()) return Uks.tolak();
    const items = sortBy(T('UksInventaris'), 'nama');
    if (!items.length) return Toast.warn('Belum ada item', 'Tambahkan item obat / barang terlebih dahulu.');
    const fields = [
      { k: 'itemId', t: 'Obat / Barang', tipe: 'select', wajib: true, span2: true, opsi: items.map(o => ({ v: o.id, t: `${o.nama} (${o.kode}) — stok ${o.stok} ${o.satuan}` })) },
      { k: 'jenis', t: 'Jenis Mutasi', tipe: 'select', wajib: true,
        opsi: [{ v: 'Masuk', t: 'Barang Masuk (pengadaan / bantuan)' }, { v: 'Keluar', t: 'Barang Keluar (pemakaian / rusak / kadaluarsa)' }, { v: 'Penyesuaian', t: 'Stok Opname (hitung fisik)' }] },
      { k: 'tanggal', t: 'Tanggal', tipe: 'date', wajib: true },
      { k: 'jumlah', t: 'Jumlah', tipe: 'number', wajib: true, min: 0, langkah: '0.5', hint: 'Untuk Stok Opname, isi jumlah fisik terbaru.' },
      { k: 'sumberTujuan', t: 'Sumber / Tujuan', ph: 'mis. Puskesmas, Koperasi, pemakaian kelas 3B' },
      { k: 'keterangan', t: 'Keterangan', tipe: 'textarea', span2: true }
    ];
    const uf = uid();
    window['_m_' + uf] = async () => {
      const isi = Form.ambil(fields); if (!isi) return;
      const btn = document.getElementById('btnMutasi'); if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Menyimpan…'; }
      try {
        UI.sync(true);
        const r = await api('apiUksMutasi', App.token, isi);
        UI.sync(false);
        if (!r.success) { if (btn) { btn.disabled = false; btn.innerHTML = `${ico('save')} Simpan Mutasi`; } return Toast.bad('Gagal', r.message); }
        UI.tutup();
        const o = (App.db.UksInventaris || []).find(x => x.id === isi.itemId); if (o) o.stok = r.data.stok;
        (App.db.UksMutasi = App.db.UksMutasi || []).unshift(r.data.mutasi);
        Boot.simpanSnapshot(); Nav.invalidate('obat', 'uks', 'dashboard');
        Toast.ok('Mutasi tersimpan', r.message);
      } catch (e) { UI.sync(false); if (btn) { btn.disabled = false; btn.innerHTML = `${ico('save')} Simpan Mutasi`; } }
      delete window['_m_' + uf];
    };
    UI.modal({
      judul: 'Mutasi Stok Obat & Barang', sub: 'Setiap mutasi tercatat otomatis pada laporan bulanan.', lebar: 'wide',
      isi: Form.bangun(fields, { itemId: itemId || '', jenis: jenis || 'Masuk', tanggal: hariIni() }),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" id="btnMutasi" onclick="_m_${uf}()">${ico('save')} Simpan Mutasi</button>`
    });
  },

  /** Laporan bulanan: stok awal dihitung mundur dari stok sekarang dikurangi mutasi sesudah awal bulan. */
  laporan(bulan) {
    const awal = bulan + '-01';
    const akhirBln = bulan + '-' + String(new Date(+bulan.slice(0, 4), +bulan.slice(5, 7), 0).getDate()).padStart(2, '0');
    const mut = T('UksMutasi');
    const net = m => m.jenis === 'Keluar' ? -num(m.jumlah) : num(m.jumlah);
    return sortBy(T('UksInventaris'), 'nama').map(o => {
      const milik = mut.filter(m => m.itemId === o.id);
      const sesudahAwal = milik.filter(m => String(m.tanggal) >= awal);
      const dalam = sesudahAwal.filter(m => String(m.tanggal) <= akhirBln);
      const stokAwal = num(o.stok) - sesudahAwal.reduce((s, m) => s + net(m), 0);
      const masuk = dalam.filter(m => m.jenis === 'Masuk').reduce((s, m) => s + num(m.jumlah), 0);
      const keluar = dalam.filter(m => m.jenis === 'Keluar').reduce((s, m) => s + num(m.jumlah), 0);
      const sesuai = dalam.filter(m => m.jenis === 'Penyesuaian').reduce((s, m) => s + num(m.jumlah), 0);
      const sk = selisihHari(o.kadaluarsa);
      return { id: o.id, kode: o.kode, nama: o.nama, golongan: o.golongan, satuan: o.satuan, stokAwal, masuk, keluar, sesuai,
        stokAkhir: stokAwal + masuk - keluar + sesuai, stokMin: o.stokMin, kadaluarsa: o.kadaluarsa,
        catatan: [stokAwal + masuk - keluar + sesuai <= num(o.stokMin) ? 'Stok kritis' : '', sk !== null && sk < 0 ? 'Kadaluarsa' : (sk !== null && sk <= 60 ? 'Hampir kadaluarsa' : '')].filter(Boolean).join(', ') };
    });
  },
  KOLOM_LAPORAN: [
    { t: 'Kode', k: 'kode' }, { t: 'Nama Obat / Barang', k: 'nama' }, { t: 'Golongan', k: 'golongan' }, { t: 'Satuan', k: 'satuan' },
    { t: 'Stok Awal', k: 'stokAwal' }, { t: 'Masuk', k: 'masuk' }, { t: 'Keluar', k: 'keluar' }, { t: 'Penyesuaian', k: 'sesuai' },
    { t: 'Stok Akhir', k: 'stokAkhir' }, { t: 'Kadaluarsa', k: 'kadaluarsa' }, { t: 'Catatan', k: 'catatan' }
  ]
};

Views.obat = function () {
  const data = T('UksInventaris'), mut = T('UksMutasi'), bisa = Uks.bisa();
  const tab = Tab.state.obat || 'stok';
  const kritis = data.filter(o => num(o.stok) <= num(o.stokMin));
  const kadaluarsa = data.filter(o => { const s = selisihHari(o.kadaluarsa); return s !== null && s <= 60; });
  const bln = Obat.bulan || (Obat.bulan = hariIni().slice(0, 7));
  const mutBln = mut.filter(m => String(m.tanggal || '').slice(0, 7) === hariIni().slice(0, 7));
  window._obatForm = id => Obat.form(id);           // kompatibel dengan tombol lama

  let konten;
  if (tab === 'mutasi') {
    konten = Blok.kartu({
      judul: 'Riwayat Mutasi Stok', sub: 'Barang masuk, keluar (termasuk pemberian obat dari layanan UKS), dan stok opname',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Ekspor.pilih('Mutasi_Stok_UKS', Tbl._saring('tMutasi'), [
               {t:'Tanggal',k:'tanggal'},{t:'Kode',k:'itemKode'},{t:'Nama',k:'itemNama'},{t:'Jenis',k:'jenis'},{t:'Jumlah',k:'jumlah'},
               {t:'Satuan',k:'satuan'},{t:'Stok Sebelum',k:'stokSebelum'},{t:'Stok Sesudah',k:'stokSesudah'},
               {t:'Sumber/Tujuan',k:'sumberTujuan'},{t:'Keterangan',k:'keterangan'},{t:'Petugas',k:'petugas'}], 'Riwayat Mutasi Stok UKS')">${ico('download')} Unduh</button>
             ${bisa ? `<button class="btn btn-soft btn-sm" onclick="Obat.mutasi('','Keluar')">${ico('up')} Barang Keluar</button>
             <button class="btn btn-primary btn-sm" onclick="Obat.mutasi('','Masuk')">${ico('down')} Barang Masuk</button>` : ''}`,
      isi: Tbl.html({
        id: 'tMutasi', data: mut.slice().sort((a, b) => String(b.tanggal + b.createdAt).localeCompare(String(a.tanggal + a.createdAt))), perHal: 12,
        cari: ['itemNama', 'itemKode', 'sumberTujuan', 'keterangan'], cariLabel: 'Cari item atau keterangan…',
        filter: [{ k: 'jenis', label: 'Semua Jenis', opsi: ['Masuk', 'Keluar', 'Penyesuaian'] },
                 { k: 'itemNama', label: 'Semua Item', opsi: Tbl.opsiUnik(mut, 'itemNama') }],
        kolom: [
          { k: 'tanggal', t: 'Tanggal', w: '110px', r: r => tgl(r.tanggal) },
          { k: 'itemNama', t: 'Obat / Barang', r: r => `<b>${esc(r.itemNama)}</b><br><small class="muted">${esc(r.itemKode)}</small>` },
          { k: 'jenis', t: 'Jenis', r: r => `<span class="pill ${r.jenis === 'Masuk' ? 'p-emerald' : (r.jenis === 'Keluar' ? 'p-crimson' : 'p-amber')} no-dot">${esc(r.jenis === 'Penyesuaian' ? 'Stok Opname' : r.jenis)}</span>` },
          { k: 'jumlah', t: 'Jumlah', cls: 'num', r: r => `<b>${r.jenis === 'Keluar' ? '−' : (num(r.jumlah) >= 0 ? '+' : '')}${fmt1(r.jumlah)}</b> ${esc(r.satuan)}` },
          { t: 'Stok', cls: 'num', r: r => `${fmt1(r.stokSebelum)} → <b>${fmt1(r.stokSesudah)}</b>` },
          { k: 'sumberTujuan', t: 'Sumber / Tujuan', r: r => `<span class="t-sm">${esc(r.sumberTujuan || '-')}</span><br><small class="muted">${esc(r.keterangan || '')}</small>` },
          { k: 'petugas', t: 'Petugas', r: r => `<span class="t-sm">${esc(r.petugas || '-')}</span>` }
        ],
        kosong: { judul: 'Belum ada mutasi', pesan: 'Catat barang masuk/keluar atau berikan obat lewat layanan UKS.' }
      })
    });
  } else if (tab === 'laporan') {
    const lap = Obat.laporan(bln);
    const nm = BULAN_P[parseInt(bln.slice(5), 10) - 1] + ' ' + bln.slice(0, 4);
    konten = Blok.kartu({
      judul: `Laporan Barang & Obat-obatan — ${nm}`, sub: 'Stok awal + masuk − keluar ± stok opname = stok akhir',
      aksi: `<input class="inp" type="month" value="${bln}" style="min-height:34px;max-width:170px" aria-label="Bulan laporan" onchange="Obat.bulan=this.value;Views.obat()">
             <button class="btn btn-ghost btn-sm" onclick="Ekspor.pilih('Laporan_Obat_Barang_UKS_${bln}', Obat.laporan('${bln}'), Obat.KOLOM_LAPORAN, 'Laporan Barang & Obat-obatan UKS — ${nm}')">${ico('download')} Unduh</button>
             <button class="btn btn-ghost btn-sm" onclick="Ekspor.cetak('Laporan Obat & Barang UKS')">${ico('print')} Cetak</button>`,
      isi: lap.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>
          <th>Obat / Barang</th><th>Satuan</th><th class="num">Stok Awal</th><th class="num">Masuk</th><th class="num">Keluar</th>
          <th class="num">Opname ±</th><th class="num">Stok Akhir</th><th>Catatan</th></tr></thead><tbody>
          ${lap.map(r => `<tr class="${/kritis|kadaluarsa/i.test(r.catatan) ? 'danger-row' : ''}">
            <td><b>${esc(r.nama)}</b><br><small class="muted">${esc(r.kode)} • ${esc(r.golongan)}</small></td><td>${esc(r.satuan)}</td>
            <td class="num">${fmt1(r.stokAwal)}</td><td class="num" style="color:var(--emerald-ink)">${r.masuk ? '+' + fmt1(r.masuk) : '—'}</td>
            <td class="num" style="color:var(--crimson-ink)">${r.keluar ? '−' + fmt1(r.keluar) : '—'}</td><td class="num">${r.sesuai ? fmt1(r.sesuai) : '—'}</td>
            <td class="num"><b>${fmt1(r.stokAkhir)}</b></td><td class="t-sm">${esc(r.catatan || '-')}</td></tr>`).join('')}
          <tr><td colspan="3"><b>Total pergerakan</b></td><td class="num"><b>${fmt1(lap.reduce((s, r) => s + r.masuk, 0))}</b></td>
            <td class="num"><b>${fmt1(lap.reduce((s, r) => s + r.keluar, 0))}</b></td><td colspan="3"></td></tr>
          </tbody></table></div>` : UI.kosong('Belum ada item', 'Tambahkan item obat / barang terlebih dahulu.')
    });
  } else {
    konten = (kritis.length ? `<div class="alert a-bad mb5">${ico('alert')}<div><b>${kritis.length} item memerlukan restock segera:</b>
      ${kritis.map(o => `${esc(o.nama)} (sisa ${esc(o.stok)} ${esc(o.satuan)}, minimum ${esc(o.stokMin)})`).join(' • ')}</div></div>` : '') +
    Blok.kartu({
      judul: 'Daftar Stok Obat & Barang',
      sub: 'Klik judul kolom untuk mengurutkan data',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Ekspor.pilih('Stok_Obat_Barang_UKS', T('UksInventaris'), [
             {t:'Kode',k:'kode'},{t:'Nama',k:'nama'},{t:'Golongan',k:'golongan'},{t:'Kemasan',k:'kemasan'},{t:'Stok',k:'stok'},
             {t:'Satuan',k:'satuan'},{t:'Minimum',k:'stokMin'},{t:'Batch',k:'batch'},
             {t:'Kadaluarsa',k:'kadaluarsa'},{t:'Rak',k:'lokasiRak'}], 'Stok Obat & Barang UKS')">${ico('download')} Unduh Stok</button>`,
      isi: Tbl.html({
        id: 'tObat', data, perHal: 10, urut: 'nama',
        cari: ['nama', 'kode', 'golongan', 'batch'], cariLabel: 'Cari nama obat/barang, kode, atau batch…',
        filter: [{ k: 'golongan', label: 'Semua Golongan', opsi: Tbl.opsiUnik(data, 'golongan') },
                 { k: 'lokasiRak', label: 'Semua Lokasi Rak', opsi: Tbl.opsiUnik(data, 'lokasiRak') }],
        barisCls: r => num(r.stok) <= num(r.stokMin) ? 'danger-row' : '',
        kolom: [
          { k: 'nama', t: 'Kode & Item', r: r => `<div class="cell-main">
              <div class="stat-ico bg-${/alat|inventaris/i.test(r.golongan) ? 'sky' : (/suplemen/i.test(r.golongan) ? 'violet' : (/barang/i.test(r.golongan) ? 'amber' : 'emerald'))}" style="width:32px;height:32px">${ico(/barang|alat|inventaris/i.test(r.golongan) ? 'box' : 'pill')}</div>
              <div style="min-width:0"><b>${esc(r.nama)}</b>
                <small>${esc(r.kode)} • ${esc(r.golongan)} • ${esc(r.lokasiRak || '-')}</small></div></div>` },
          { k: 'stok', t: 'Ketersediaan Stok', w: '200px', r: r => {
              const p = pct(num(r.stok), Math.max(num(r.stokMin) * 2.5, num(r.stok), 1));
              const bahaya = num(r.stok) <= num(r.stokMin);
              return `<div><b class="num">${fmt(r.stok)} ${esc(r.satuan)}</b>
                <span class="t-sm muted"> / min ${esc(r.stokMin)}</span>
                <div class="stat-bar mt2"><i class="fill-${bahaya ? 'crimson' : 'emerald'}" style="width:${Math.min(100, p)}%"></i></div>
                <small style="color:var(--${bahaya ? 'crimson-ink' : 'emerald-ink'})">${bahaya ? 'Stok kritis — segera restock' : 'Stok aman'}</small></div>`; } },
          { k: 'kemasan', t: 'Kemasan & Batch', r: r => `${esc(r.kemasan || '-')}<br><small class="muted num">Batch ${esc(r.batch || '-')}</small>` },
          { k: 'kadaluarsa', t: 'Kadaluarsa (EXP)', w: '150px', r: r => {
              if (!r.kadaluarsa) return '<span class="t-sm muted">Tidak ada</span>';
              const s = selisihHari(r.kadaluarsa);
              return `<b>${tgl(r.kadaluarsa)}</b><br>${s === null ? '' :
                pil(s < 0 ? 'Kadaluarsa' : (s <= 60 ? `Perhatian (${s} hari)` : 'Aman'))}`; } },
          { k: 'keterangan', t: 'Keterangan', r: r => `<span class="t-sm muted">${esc(r.keterangan || '-')}</span>` }
        ],
        aksiBaris: bisa ? r => Blok.aksiBaris([
          { i: 'sync', t: 'Mutasi stok', on: `Obat.mutasi('${r.id}','Masuk')` },
          { i: 'edit', t: 'Ubah item', on: `Obat.form('${r.id}')` },
          { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'UksInventaris',ids:['${r.id}'],label:'item obat/barang',views:['obat','uks','dashboard']})` }
        ]) : null,
        kosong: { judul: 'Belum ada item', pesan: 'Tambahkan obat atau barang UKS untuk mulai memantau stok.' }
      })
    });
  }

  V('obat').innerHTML = Blok.hdr({
    ikon: 'pill', warna: 'emerald',
    tag: [{ t: 'Tersinkron Google Sheets', w: 'emerald', i: 'cloud' },
          ...(kritis.length ? [{ t: `${kritis.length} Item Stok Kritis`, w: 'crimson', i: 'alert' }] : []),
          ...(bisa ? [] : [{ t: 'Mode lihat', w: 'amber', i: 'lock' }])],
    judul: 'Obat & Barang UKS',
    sub: 'Stok obat dan barang habis pakai dengan satuan bebas (pcs, lempeng, strip, botol…), mutasi masuk/keluar, stok opname, dan laporan bulanan.',
    aksi: bisa ? `<button class="btn btn-ghost" onclick="Obat.mutasi('','Masuk')">${ico('sync')} Mutasi Stok</button>
           <button class="btn btn-primary" onclick="Obat.form()">${ico('plus-circle')} Tambah Item</button>` : ''
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Jenis Obat & Barang', ikon: 'box', warna: 'primary', nilai: fmt(data.length), satuan: 'Item', kaki: `${data.filter(o => /barang|alat|inventaris/i.test(o.golongan)).length} barang • ${data.filter(o => !/barang|alat|inventaris/i.test(o.golongan)).length} obat` })}
    ${Blok.stat({ label: 'Stok Kritis', ikon: 'alert', warna: kritis.length ? 'crimson' : 'emerald', nilai: fmt(kritis.length), satuan: 'Item',
      kaki: kritis.length ? 'Segera ajukan pengadaan' : 'Seluruh stok aman' })}
    ${Blok.stat({ label: 'Mendekati Kadaluarsa', ikon: 'clock', warna: kadaluarsa.length ? 'amber' : 'emerald', nilai: fmt(kadaluarsa.length), satuan: 'Item',
      kaki: 'Kurang dari 60 hari kalender' })}
    ${Blok.stat({ label: 'Mutasi Bulan Ini', ikon: 'sync', warna: 'violet', nilai: fmt(mutBln.length),
      kaki: `${mutBln.filter(m => m.jenis === 'Masuk').length} masuk • ${mutBln.filter(m => m.jenis === 'Keluar').length} keluar` })}
  </div>` +
  Blok.tabs('obat', [
    { id: 'stok', t: 'Stok Obat & Barang', i: 'box', n: kritis.length },
    { id: 'mutasi', t: 'Mutasi Masuk / Keluar', i: 'sync' },
    { id: 'laporan', t: 'Laporan Bulanan', i: 'file' }
  ], tab) + konten;
};

/* ==========================================================================
   MODUL 15B — DDTK (Deteksi Dini Tumbuh Kembang)
   ========================================================================== */
const Ddtk = {
  umur(tglLahir, pada) {
    if (!tglLahir) return '';
    const a = new Date(tglLahir + 'T00:00:00'), b = new Date((pada || hariIni()) + 'T00:00:00');
    if (isNaN(a)) return '';
    let bl = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) bl--;
    return bl < 0 ? '' : `${Math.floor(bl / 12)} th ${bl % 12} bl`;
  },
  imt(bb, tb) { bb = num(bb); tb = num(tb) / 100; return bb && tb ? Math.round(bb / (tb * tb) * 10) / 10 : ''; },
  perluTindak(r) {
    const vis = v => !v || /6\/6|normal/i.test(v);
    return (r.statusGizi && !/baik|normal/i.test(r.statusGizi)) || !vis(r.visusKanan) || !vis(r.visusKiri)
      || (r.pendengaran && !/normal/i.test(r.pendengaran)) || (r.gigiMulut && !/sehat/i.test(r.gigiMulut))
      || (r.perkembangan && !/sesuai/i.test(r.perkembangan));
  },
  form(id) {
    if (!Uks.bisa()) return Uks.tolak();
    const d = id ? T('UksDdtk').find(x => x.id === id) || {} : { tanggal: hariIni(), pendengaran: 'Normal', gigiMulut: 'Sehat', kebersihanDiri: 'Baik', perkembangan: 'Sesuai Usia' };
    const murid = T('Murid').filter(m => m.status === 'aktif');
    Form.crud({
      judul: id ? 'Ubah Pemeriksaan DDTK' : 'Pemeriksaan DDTK Baru', sub: 'Deteksi Dini Tumbuh Kembang — IMT dan umur dihitung otomatis.',
      entitas: 'UksDdtk', data: d, lebar: 'wide', views: ['ddtk', 'dashboard'],
      fields: [
        { k: 'muridId', t: 'Nama Siswa', tipe: 'select', wajib: true, span2: true, opsi: murid.map(m => ({ v: m.id, t: `${m.namaLengkap} — ${m.kelas} (NISN ${m.nisn})` })) },
        { k: 'tanggal', t: 'Tanggal Pemeriksaan', tipe: 'date', wajib: true },
        { k: 'beratBadan', t: 'Berat Badan (kg)', tipe: 'number', langkah: '0.1', min: 5, max: 150, wajib: true },
        { k: 'tinggiBadan', t: 'Tinggi Badan (cm)', tipe: 'number', langkah: '0.1', min: 50, max: 200, wajib: true },
        { k: 'lingkarKepala', t: 'Lingkar Kepala (cm)', tipe: 'number', langkah: '0.1' },
        { k: 'statusGizi', t: 'Status Gizi (IMT/U)', tipe: 'select', opsi: ['Gizi Buruk', 'Gizi Kurang', 'Gizi Baik', 'Gizi Lebih', 'Obesitas'],
          hint: 'Tentukan dari tabel IMT menurut umur (z-score) Kemenkes; IMT dihitung otomatis.' },
        { k: 'visusKanan', t: 'Tajam Penglihatan Kanan', saran: ['6/6', '6/9', '6/12', '6/18', '6/60', 'Normal', 'Perlu Rujukan'] },
        { k: 'visusKiri', t: 'Tajam Penglihatan Kiri', saran: ['6/6', '6/9', '6/12', '6/18', '6/60', 'Normal', 'Perlu Rujukan'] },
        { k: 'pendengaran', t: 'Pendengaran', tipe: 'select', opsi: ['Normal', 'Gangguan Kanan', 'Gangguan Kiri', 'Gangguan Keduanya', 'Serumen'] },
        { k: 'gigiMulut', t: 'Gigi & Mulut', tipe: 'select', opsi: ['Sehat', 'Karies', 'Karang Gigi', 'Gusi Bermasalah', 'Lainnya'] },
        { k: 'kebersihanDiri', t: 'Kebersihan Diri', tipe: 'select', opsi: ['Baik', 'Cukup', 'Kurang'] },
        { k: 'perkembangan', t: 'Perkembangan (KPSP/KMME)', tipe: 'select', opsi: ['Sesuai Usia', 'Meragukan', 'Perlu Pemantauan', 'Penyimpangan'] },
        { k: 'catatan', t: 'Catatan Pemeriksaan', tipe: 'textarea', span2: true },
        { k: 'tindakLanjut', t: 'Tindak Lanjut / Rujukan', tipe: 'textarea', span2: true }
      ],
      sebelum: (isi, rec) => {
        const m = murid.find(x => x.id === rec.muridId) || {};
        Object.assign(rec, { muridNama: m.namaLengkap || '', nisn: m.nisn || '', kelas: m.kelas || '', jenisKelamin: m.jenisKelamin || '',
          umur: Ddtk.umur(m.tanggalLahir, rec.tanggal), imt: Ddtk.imt(rec.beratBadan, rec.tinggiBadan), petugas: rec.petugas || App.user.nama });
      }
    });
  },
  KOLOM: [
    { t: 'Tanggal', k: 'tanggal' }, { t: 'NISN', k: 'nisn' }, { t: 'Nama', k: 'muridNama' }, { t: 'Kelas', k: 'kelas' }, { t: 'L/P', k: 'jenisKelamin' },
    { t: 'Umur', k: 'umur' }, { t: 'BB (kg)', k: 'beratBadan' }, { t: 'TB (cm)', k: 'tinggiBadan' }, { t: 'IMT', k: 'imt' }, { t: 'Status Gizi', k: 'statusGizi' },
    { t: 'LK (cm)', k: 'lingkarKepala' }, { t: 'Visus Ka', k: 'visusKanan' }, { t: 'Visus Ki', k: 'visusKiri' }, { t: 'Pendengaran', k: 'pendengaran' },
    { t: 'Gigi & Mulut', k: 'gigiMulut' }, { t: 'Kebersihan', k: 'kebersihanDiri' }, { t: 'Perkembangan', k: 'perkembangan' },
    { t: 'Tindak Lanjut', k: 'tindakLanjut' }, { t: 'Petugas', k: 'petugas' }
  ]
};

Views.ddtk = function () {
  const data = T('UksDdtk'), bisa = Uks.bisa();
  const aktif = T('Murid').filter(m => m.status === 'aktif');
  const thn = hariIni().slice(0, 4);
  const terakhir = {}; sortBy(data, 'tanggal').forEach(r => { terakhir[r.muridId] = r; });
  const diperiksa = aktif.filter(m => terakhir[m.id] && String(terakhir[m.id].tanggal).slice(0, 4) === thn);
  const tindak = Object.values(terakhir).filter(Ddtk.perluTindak);
  const gizi = kelompok(Object.values(terakhir).filter(r => r.statusGizi), 'statusGizi');
  const perKelas = kelompok(aktif, 'kelas');

  V('ddtk').innerHTML = Blok.hdr({
    ikon: 'ruler', warna: 'violet',
    tag: [{ t: 'Deteksi Dini Tumbuh Kembang', w: 'violet' }, ...(bisa ? [] : [{ t: 'Mode lihat', w: 'amber', i: 'lock' }])],
    judul: 'DDTK — Deteksi Dini Tumbuh Kembang',
    sub: 'Pengukuran berat & tinggi badan, IMT, status gizi, tajam penglihatan, pendengaran, gigi-mulut, kebersihan diri, dan perkembangan siswa.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.pilih('DDTK_Siswa', Tbl._saring('tDdtk'), Ddtk.KOLOM, 'Rekap Pemeriksaan DDTK Siswa')">${ico('download')} Unduh Rekap</button>
           ${bisa ? `<button class="btn btn-primary" onclick="Ddtk.form()">${ico('plus-circle')} Pemeriksaan Baru</button>` : ''}`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: `Siswa Diperiksa ${thn}`, ikon: 'users', warna: 'primary', nilai: fmt(diperiksa.length), satuan: `/ ${aktif.length}`,
      bar: pct(diperiksa.length, aktif.length), kaki: `Cakupan ${fmt1(pct(diperiksa.length, aktif.length))}%` })}
    ${Blok.stat({ label: 'Total Pemeriksaan', ikon: 'activity', warna: 'violet', nilai: fmt(data.length), kaki: 'seluruh riwayat' })}
    ${Blok.stat({ label: 'Gizi Tidak Normal', ikon: 'alert', warna: 'amber', nilai: fmt(Object.keys(gizi).filter(k => !/baik/i.test(k)).reduce((s, k) => s + gizi[k].length, 0)), kaki: 'berdasarkan pemeriksaan terakhir' })}
    ${Blok.stat({ label: 'Perlu Tindak Lanjut', ikon: 'send', warna: tindak.length ? 'crimson' : 'emerald', nilai: fmt(tindak.length), kaki: 'gizi, visus, dengar, gigi, perkembangan' })}
  </div>
  <div class="grid g-main-wide">
    ${Blok.kartu({
      judul: 'Riwayat Pemeriksaan DDTK',
      isi: Tbl.html({
        id: 'tDdtk', data: sortBy(data, 'tanggal', true), perHal: 10,
        cari: ['muridNama', 'nisn', 'kelas'], cariLabel: 'Cari nama siswa atau NISN…',
        filter: [{ k: 'kelas', label: 'Semua Kelas', opsi: Tbl.opsiUnik(data, 'kelas') },
                 { k: 'statusGizi', label: 'Semua Status Gizi', opsi: Tbl.opsiUnik(data, 'statusGizi') }],
        barisCls: r => Ddtk.perluTindak(r) ? 'danger-row' : '',
        kolom: [
          { k: 'muridNama', t: 'Siswa', r: r => Blok.orang(r.muridNama, `${r.kelas} • ${r.jenisKelamin || '-'} • ${r.umur || '-'}`) },
          { k: 'tanggal', t: 'Tanggal', w: '105px', r: r => tgl(r.tanggal) },
          { k: 'imt', t: 'BB / TB / IMT', r: r => `<span class="num">${esc(r.beratBadan)} kg • ${esc(r.tinggiBadan)} cm</span><br><b class="num">IMT ${esc(r.imt || '-')}</b> ${r.statusGizi ? pil(r.statusGizi) : ''}` },
          { t: 'Visus Ka/Ki', r: r => `<span class="num">${esc(r.visusKanan || '-')} / ${esc(r.visusKiri || '-')}</span>` },
          { t: 'Dengar • Gigi', r: r => `<span class="t-sm">${esc(r.pendengaran || '-')} • ${esc(r.gigiMulut || '-')}</span>` },
          { k: 'perkembangan', t: 'Perkembangan', r: r => pil(r.perkembangan || '-') },
          { k: 'tindakLanjut', t: 'Tindak Lanjut', r: r => `<span class="t-sm muted">${esc(r.tindakLanjut || '-')}</span>` }
        ],
        aksiBaris: bisa ? r => Blok.aksiBaris([
          { i: 'edit', t: 'Ubah', on: `Ddtk.form('${r.id}')` },
          { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'UksDdtk',ids:['${r.id}'],label:'pemeriksaan DDTK',views:['ddtk']})` }
        ]) : null,
        kosong: { judul: 'Belum ada pemeriksaan', pesan: 'Catat pemeriksaan tumbuh kembang siswa pertama.' }
      })
    })}
    <div class="side-stack">
      ${Blok.kartu({ judul: 'Cakupan per Kelas', sub: `Tahun ${thn}`,
        isi: Object.keys(perKelas).sort().map(k => { const n = perKelas[k].filter(m => diperiksa.includes(m)).length;
          return Blok.meter('Kelas ' + k, n, perKelas[k].length, n === perKelas[k].length ? 'emerald' : 'amber', `${n}/${perKelas[k].length}`); }).join('')
          || `<div class="t-sm muted center" style="padding:14px">Belum ada data murid.</div>` })}
      ${Blok.kartu({ judul: 'Sebaran Status Gizi',
        isi: Object.keys(gizi).length ? Object.keys(gizi).map((k, i) => Blok.meter(k, gizi[k].length, Object.values(terakhir).length,
          /baik/i.test(k) ? 'emerald' : (/buruk|obes/i.test(k) ? 'crimson' : 'amber'), `${gizi[k].length} siswa`)).join('')
          : `<div class="t-sm muted center" style="padding:14px">Belum ada data.</div>` })}
    </div>
  </div>`;
};

/* ==========================================================================
   MODUL 15C — KUNJUNGAN DINAS (Puskesmas / Dinas Kesehatan / instansi)
   ========================================================================== */
const Dinas = {
  _dok: null,
  form(id) {
    if (!Uks.bisa()) return Uks.tolak();
    const d = id ? T('UksKunjunganDinas').find(x => x.id === id) || {} : { tanggal: hariIni() };
    this._dok = null;
    Form.crud({
      judul: id ? 'Ubah Kunjungan Dinas' : 'Catat Kunjungan Dinas', sub: 'Kunjungan Puskesmas, Dinas Kesehatan, Dinas Pendidikan, atau instansi lain ke UKS.',
      entitas: 'UksKunjunganDinas', data: d, lebar: 'wide', views: ['dinas'],
      fields: [
        { k: 'tanggal', t: 'Tanggal', tipe: 'date', wajib: true },
        { k: 'jamMulai', t: 'Jam Mulai', tipe: 'time' }, { k: 'jamSelesai', t: 'Jam Selesai', tipe: 'time' },
        { k: 'instansi', t: 'Instansi', wajib: true, saran: ['Puskesmas Kelurahan', 'Puskesmas Kecamatan', 'Dinas Kesehatan', 'Dinas Pendidikan', 'Sudin Kesehatan', 'BPOM', 'PMI', 'Klinik Mitra'] },
        { k: 'namaPetugas', t: 'Nama Petugas Dinas', wajib: true }, { k: 'jabatanPetugas', t: 'Jabatan / Profesi', saran: ['Dokter', 'Bidan', 'Perawat', 'Ahli Gizi', 'Sanitarian', 'Dokter Gigi', 'Pengawas'] },
        { k: 'tujuan', t: 'Tujuan Kunjungan', wajib: true, saran: ['Imunisasi (BIAS)', 'Penjaringan Kesehatan', 'Pemeriksaan Kesehatan Berkala', 'Penyuluhan Kesehatan', 'Pemberian Obat Cacing', 'Pemberian Vitamin / TTD', 'Pemeriksaan Gigi', 'Monitoring & Evaluasi UKS', 'Pemberantasan Sarang Nyamuk'] },
        { k: 'sasaran', t: 'Sasaran', ph: 'mis. Kelas 1 & 2, seluruh siswa, guru' },
        { k: 'jumlahSasaran', t: 'Jumlah Sasaran (orang)', tipe: 'number', min: 0 },
        { k: 'kegiatan', t: 'Uraian Kegiatan', tipe: 'textarea', span2: true, wajib: true },
        { k: 'hasil', t: 'Hasil / Temuan', tipe: 'textarea', span2: true },
        { k: 'tindakLanjut', t: 'Tindak Lanjut', tipe: 'textarea', span2: true }
      ],
      ekstra: `<button class="drop mt3" style="width:100%" type="button" onclick="Dinas.pilihDok()">
          ${ico('camera')}<b id="dinasDok">${d.dokumentasiNama ? esc(d.dokumentasiNama) + ' (klik untuk mengganti)' : 'Dokumentasi / berita acara (opsional)'}</b>
          <small>Foto, PDF, atau Word • maks. ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB</small></button>`,
      ambilEkstra: () => this._dok ? { dokumentasiFileId: this._dok.fileId, dokumentasiNama: this._dok.fileName } : {},
      sebelum: (isi, rec) => { if (!rec.pencatat) rec.pencatat = App.user.nama; }
    });
  },
  pilihDok() {
    Berkas.pilih('Berkas UKS', d => {
      Dinas._dok = d;
      const el = document.getElementById('dinasDok'); if (el) el.textContent = d.fileName + ' • ' + ukuran(d.ukuran) + ' (terunggah)';
    }, 'image/*,.pdf,.doc,.docx');
  },
  KOLOM: [
    { t: 'Tanggal', k: 'tanggal' }, { t: 'Jam', v: r => [r.jamMulai, r.jamSelesai].filter(Boolean).join('–') }, { t: 'Instansi', k: 'instansi' },
    { t: 'Petugas Dinas', k: 'namaPetugas' }, { t: 'Jabatan', k: 'jabatanPetugas' }, { t: 'Tujuan', k: 'tujuan' }, { t: 'Kegiatan', k: 'kegiatan' },
    { t: 'Sasaran', k: 'sasaran' }, { t: 'Jumlah Sasaran', k: 'jumlahSasaran' }, { t: 'Hasil', k: 'hasil' }, { t: 'Tindak Lanjut', k: 'tindakLanjut' }, { t: 'Pencatat', k: 'pencatat' }
  ]
};

Views.dinas = function () {
  const data = T('UksKunjunganDinas'), bisa = Uks.bisa();
  const thn = hariIni().slice(0, 4), bln = hariIni().slice(0, 7);
  const perInstansi = kelompok(data, 'instansi');
  const top = Object.keys(perInstansi).sort((a, b) => perInstansi[b].length - perInstansi[a].length);

  V('dinas').innerHTML = Blok.hdr({
    ikon: 'building', warna: 'primary',
    tag: [{ t: 'Buku Tamu Dinas UKS', w: 'primary' }, ...(bisa ? [] : [{ t: 'Mode lihat', w: 'amber', i: 'lock' }])],
    judul: 'Kunjungan Dinas',
    sub: 'Pencatatan kunjungan Puskesmas, Dinas Kesehatan, dan instansi lain: imunisasi, penjaringan, penyuluhan, monitoring UKS, beserta hasil dan dokumentasinya.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.pilih('Kunjungan_Dinas_UKS', Tbl._saring('tDinas'), Dinas.KOLOM, 'Buku Kunjungan Dinas UKS')">${ico('download')} Unduh</button>
           ${bisa ? `<button class="btn btn-primary" onclick="Dinas.form()">${ico('plus-circle')} Catat Kunjungan</button>` : ''}`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: `Kunjungan ${thn}`, ikon: 'building', warna: 'primary', nilai: fmt(data.filter(d => String(d.tanggal).slice(0, 4) === thn).length) })}
    ${Blok.stat({ label: 'Bulan Ini', ikon: 'calendar', warna: 'violet', nilai: fmt(data.filter(d => String(d.tanggal).slice(0, 7) === bln).length) })}
    ${Blok.stat({ label: 'Total Sasaran Terlayani', ikon: 'users', warna: 'emerald', nilai: fmt(data.reduce((s, d) => s + num(d.jumlahSasaran), 0)), satuan: 'orang' })}
    ${Blok.stat({ label: 'Instansi Tersering', ikon: 'award', warna: 'amber', nilai: top.length ? fmt(perInstansi[top[0]].length) : '0', kaki: esc(top[0] || '-') })}
  </div>` +
  Blok.kartu({
    judul: 'Riwayat Kunjungan Dinas',
    isi: Tbl.html({
      id: 'tDinas', data: sortBy(data, 'tanggal', true), perHal: 10,
      cari: ['instansi', 'namaPetugas', 'tujuan', 'kegiatan'], cariLabel: 'Cari instansi, petugas, atau kegiatan…',
      filter: [{ k: 'instansi', label: 'Semua Instansi', opsi: Tbl.opsiUnik(data, 'instansi') },
               { k: 'tujuan', label: 'Semua Tujuan', opsi: Tbl.opsiUnik(data, 'tujuan') }],
      kolom: [
        { k: 'tanggal', t: 'Waktu', w: '130px', r: r => `<b>${tgl(r.tanggal)}</b><br><small class="muted num">${esc([r.jamMulai, r.jamSelesai].filter(Boolean).join('–') || '-')}</small>` },
        { k: 'instansi', t: 'Instansi & Petugas', r: r => `<b>${esc(r.instansi)}</b><br><small class="muted">${esc(r.namaPetugas)}${r.jabatanPetugas ? ' • ' + esc(r.jabatanPetugas) : ''}</small>` },
        { k: 'tujuan', t: 'Tujuan & Kegiatan', r: r => `${pil(r.tujuan)}<br><span class="t-sm">${esc(r.kegiatan || '')}</span>` },
        { k: 'jumlahSasaran', t: 'Sasaran', r: r => `<span class="t-sm">${esc(r.sasaran || '-')}</span>${r.jumlahSasaran ? `<br><b class="num">${fmt(r.jumlahSasaran)} orang</b>` : ''}` },
        { k: 'hasil', t: 'Hasil & Tindak Lanjut', r: r => `<span class="t-sm">${esc(r.hasil || '-')}</span>${r.tindakLanjut ? `<br><small class="muted">TL: ${esc(r.tindakLanjut)}</small>` : ''}` },
        { t: 'Dokumentasi', w: '100px', r: r => r.dokumentasiFileId
            ? `<button class="btn btn-soft btn-xs" onclick="Berkas.pratinjau('${jsq(r.dokumentasiFileId)}','${jsq(r.dokumentasiNama || 'Dokumentasi')}')">${ico('image')} Lihat</button>` : '<span class="t-sm muted">—</span>' }
      ],
      aksiBaris: bisa ? r => Blok.aksiBaris([
        { i: 'edit', t: 'Ubah', on: `Dinas.form('${r.id}')` },
        { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'UksKunjunganDinas',ids:['${r.id}'],label:'kunjungan dinas',views:['dinas']})` }
      ]) : null,
      kosong: { judul: 'Belum ada kunjungan dinas', pesan: 'Catat kunjungan Puskesmas atau dinas yang datang ke sekolah.' }
    })
  });
};

window.__ealjBerkas = (window.__ealjBerkas || []).concat('JS2b-UKS');
