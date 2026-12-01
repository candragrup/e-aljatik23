/* Blok JS2a-Profil-BK — bagian dari JavaScript2.html */
/* E-ALJATIK v1.1 — Bagian 2 mesin SPA (modul 9 dst. + modul tambahan v1.1). Dimuat setelah JavaScript.html. */
/* ==========================================================================
   MODUL 9 — PROFIL SEKOLAH
   ========================================================================== */
const Profil = {
  form() {
    const s = App.sekolah || {};
    Form.crud({
      judul: 'Perbarui Profil Sekolah', entitas: 'Sekolah', data: s, lebar: 'wide',
      views: ['profil', 'dashboard'],
      sebelum: isi => {                     // tampilkan nama baru seketika
        App.sekolah = Object.assign({}, App.sekolah, isi);
        Boot.simpanSnapshot();
        Identitas.terapkan();
      },
      setelah: () => Boot.segarkan(false),
      fields: [
        { k: 'nama', t: 'Nama Sekolah', wajib: true, span2: true },
        { k: 'npsn', t: 'NPSN', wajib: true }, { k: 'nss', t: 'NSS' },
        { k: 'jenjang', t: 'Bentuk Pendidikan / Jenjang' },
        { k: 'statusSekolah', t: 'Status Kepemilikan', tipe: 'select', opsi: ['Pemerintah Daerah (Negeri)', 'Yayasan (Swasta)', 'Kementerian'] },
        { k: 'kurikulum', t: 'Kurikulum Acuan' },
        { k: 'akreditasi', t: 'Peringkat Akreditasi', tipe: 'select', opsi: ['A', 'B', 'C', 'Belum Terakreditasi'] },
        { k: 'skorAkreditasi', t: 'Skor Akreditasi', tipe: 'number', min: 0, max: 100 },
        { k: 'berlakuAkreditasi', t: 'Berlaku Sampai', tipe: 'date' },
        { k: 'alamat', t: 'Alamat', span2: true },
        { k: 'kota', t: 'Kota / Kabupaten' }, { k: 'provinsi', t: 'Provinsi' }, { k: 'kodePos', t: 'Kode Pos' },
        { k: 'telepon', t: 'Telepon' }, { k: 'email', t: 'Email Resmi', tipe: 'email' }, { k: 'website', t: 'Situs Web' },
        { k: 'kepsekNama', t: 'Nama Kepala Sekolah' }, { k: 'kepsekNip', t: 'NIP Kepala Sekolah' },
        { k: 'kepsekPangkat', t: 'Pangkat / Golongan' }, { k: 'kepsekEmail', t: 'Email Kepala Sekolah', tipe: 'email' },
        { k: 'kepsekTelp', t: 'Telepon Kepala Sekolah' },
        { k: 'tahunAjaran', t: 'Tahun Ajaran Aktif' },
        { k: 'semester', t: 'Semester Aktif', tipe: 'select', opsi: ['Ganjil', 'Genap'] },
        { k: 'luasTanah', t: 'Luas Tanah (m²)' }, { k: 'skPendirian', t: 'SK Pendirian' },
        { k: 'tglSkOperasional', t: 'Tanggal SK Operasional', tipe: 'date' },
        { k: 'sumberListrik', t: 'Sumber Listrik & Daya' }, { k: 'bandwidth', t: 'Akses Internet & Bandwidth' },
        { k: 'visi', t: 'Visi Sekolah', tipe: 'textarea', span2: true },
        { k: 'misi', t: 'Misi Sekolah (pisahkan dengan tanda ;)', tipe: 'textarea', span2: true }
      ]
    });
  }
};

Views.profil = function () {
  const s = App.sekolah || {}, u = App.user, st = statistik();
  const tab = Tab.state.profil || 'identitas';
  const adm = u.peran === 'admin';
  const misi = String(s.misi || '').split(';').map(m => m.trim()).filter(Boolean);

  let konten;
  if (tab === 'visi') {
    konten = `<div class="grid g-main">
      ${Blok.kartu({
        judul: 'Visi & Misi Satuan Pendidikan',
        isi: `<div class="alert a-info mb5" style="padding:22px">${ico('target')}
            <div><b class="t-title" style="display:block;margin-bottom:7px">Visi</b>
              <span class="t-body-lg" style="font-style:italic;line-height:1.7">“${esc(s.visi || 'Belum ditetapkan')}”</span></div></div>
          <b class="t-title">Misi</b>
          <div class="col mt3" style="gap:11px">${misi.length ? misi.map((m, i) => `
            <div class="row" style="gap:12px;align-items:flex-start">
              <div class="stat-ico bg-primary" style="width:30px;height:30px;flex-shrink:0"><b class="num" style="font-size:13px">${i + 1}</b></div>
              <span class="t-body" style="line-height:1.65">${esc(m)}</span></div>`).join('')
            : `<span class="t-sm muted">Belum ada misi yang ditetapkan.</span>`}</div>`
      })}
      ${Blok.kartu({
        judul: 'Target Mutu Sekolah',
        isi: [['Kehadiran Murid', st.rataHadir, num(App.konfig.TARGET_HADIR) || 90, 'emerald', '%'],
              ['Ketuntasan KKTP', st.ketuntasan, 85, 'primary', '%'],
              ['Kelengkapan Dokumen', pct(st.dokVerif, st.dok), 100, 'violet', '%'],
              ['Penyelesaian Aduan', pct(T('AduanKerusakan').filter(a => /selesai/i.test(a.status)).length, T('AduanKerusakan').length), 90, 'amber', '%']]
          .map(([n, v, t, w, sat]) => `<div class="mb4">
            ${Blok.meter(n, v, 100, w, fmt1(v) + sat)}
            <div class="t-sm muted" style="margin-left:2px">Target ${t}${sat} — ${v >= t ? '<span style="color:var(--emerald-ink);font-weight:600">tercapai</span>' : '<span style="color:var(--crimson-ink);font-weight:600">belum tercapai</span>'}</div>
          </div>`).join('')
      })}
    </div>`;
  } else if (tab === 'sarpras') {
    const aduan = T('AduanKerusakan');
    konten = `<div class="grid g4 mb5">
        ${Blok.stat({ label: 'Luas Tanah', ikon: 'home', warna: 'primary', nilai: esc(s.luasTanah || '-'), satuan: 'm²', kaki: 'Sertifikat Hak Pakai' })}
        ${Blok.stat({ label: 'Rombel Aktif', ikon: 'school', warna: 'emerald', nilai: fmt(st.rombel), kaki: 'Fase A, B &amp; C' })}
        ${Blok.stat({ label: 'Tiket Sarpras', ikon: 'wrench', warna: aduan.filter(a => !/selesai/i.test(a.status)).length ? 'crimson' : 'emerald', nilai: fmt(aduan.length), kaki: `${aduan.filter(a => /selesai/i.test(a.status)).length} telah dituntaskan` })}
        ${Blok.stat({ label: 'Akreditasi BAN-S/M', ikon: 'award', warna: 'violet', nilai: esc(s.akreditasi || '-'), satuan: `(Skor ${esc(s.skorAkreditasi || '-')})`, kaki: `Berlaku s.d. ${tgl(s.berlakuAkreditasi)}` })}
      </div>
      ${Blok.kartu({
        judul: 'Infrastruktur & Daya Dukung',
        isi: `<dl style="margin:0">
            <div class="kv"><dt>Sumber Listrik & Daya</dt><dd>${esc(s.sumberListrik || '-')}</dd></div>
            <div class="kv"><dt>Akses Internet & Bandwidth</dt><dd>${esc(s.bandwidth || '-')}</dd></div>
            <div class="kv"><dt>Luas Tanah Kampus</dt><dd class="num">${esc(s.luasTanah || '-')} m²</dd></div>
            <div class="kv"><dt>SK Pendirian</dt><dd>${esc(s.skPendirian || '-')}</dd></div>
            <div class="kv"><dt>Tanggal SK Operasional</dt><dd>${tgl(s.tglSkOperasional, true)}</dd></div>
          </dl>`
      })}`;
  } else if (tab === 'audit') {
    const log = T('LogAktivitas');
    konten = Blok.kartu({
      judul: 'Audit Log Aktivitas Sistem',
      sub: 'Jejak perubahan data yang tercatat otomatis pada sheet LogAktivitas',
      isi: log.length ? Tbl.html({
        id: 'tLog', data: log, perHal: 12,
        cari: ['penggunaNama', 'aksi', 'entitas', 'detail'], cariLabel: 'Cari aktivitas…',
        filter: [{ k: 'aksi', label: 'Semua Aksi', opsi: Tbl.opsiUnik(log, 'aksi') }],
        kolom: [
          { k: 'waktu', t: 'Waktu', w: '150px', r: r => tglJam(r.waktu) },
          { k: 'penggunaNama', t: 'Pengguna', r: r => Blok.orang(r.penggunaNama, LABEL_PERAN[r.peran] || r.peran) },
          { k: 'aksi', t: 'Aksi', w: '130px', r: r => `<span class="pill p-slate no-dot">${esc(r.aksi)}</span>` },
          { k: 'entitas', t: 'Modul', w: '140px' },
          { k: 'detail', t: 'Detail', r: r => `<span class="t-sm muted">${esc(r.detail)}</span>` }
        ]
      }) : UI.kosong('Audit log kosong', 'Aktivitas perubahan data akan tercatat otomatis di sini.')
    });
  } else {
    konten = `<div class="grid g-main-wide">
      <div class="col" style="gap:20px">
        <div class="hero" style="padding:26px">
          <div class="row" style="gap:18px;align-items:center">
            ${Logo.sekolahHtml()}
            <div style="min-width:0;flex:1">
              <div class="row-tight mb2">
                <span class="hero-tag">${esc(s.kurikulum || 'Kurikulum Merdeka')}</span>
                <span class="pill p-emerald no-dot">Akreditasi ${esc(s.akreditasi || '-')}</span>
              </div>
              <h2 style="margin:0;font-size:25px;font-weight:700;letter-spacing:-.02em">${esc(s.nama || 'Nama Sekolah')}</h2>
              <p style="margin:7px 0 0;font-size:13.5px;font-style:italic;color:rgba(255,255,255,.9);line-height:1.6">“${esc(s.visi || '')}”</p>
            </div>
          </div>
          <div class="row between mt6" style="gap:14px;position:relative;z-index:1">
            <span class="row-tight t-sm" style="gap:7px">${ico('pin')} ${esc(s.alamat || '-')}, ${esc(s.kota || '')} ${esc(s.provinsi || '')} ${esc(s.kodePos || '')}</span>
            <span class="row-tight t-sm" style="gap:7px">${ico('link')} ${esc(s.website || '-')}</span>
          </div>
          ${adm ? `<div class="hero-actions" style="margin-top:16px">
              <button class="btn btn-pill btn-sm" onclick="Logo.ganti('sekolah')">${ico('camera')} ${Logo.data().sekolah ? 'Ganti' : 'Unggah'} Logo Sekolah</button>
              ${Logo.data().sekolah ? `<button class="btn btn-pill-ghost btn-sm" onclick="Logo.hapus('sekolah')">${ico('trash')} Hapus Logo</button>` : ''}
            </div>` : ''}
        </div>

        ${Blok.kartu({
          judul: 'Data Pokok Pendidikan',
          sub: 'Identitas sah berdasarkan SK Operasional Dinas Pendidikan',
          aksi: `<span class="pill p-emerald no-dot">${ico('check-circle')} Terverifikasi</span>`,
          isi: `<div class="form-grid" style="gap:0 24px">
            ${[['Nomor Pokok Sekolah Nasional (NPSN)', s.npsn], ['SK Pendirian Sekolah', s.skPendirian],
               ['Nomor Statistik Sekolah (NSS)', s.nss], ['Tanggal SK Operasional', tgl(s.tglSkOperasional, true)],
               ['Bentuk Pendidikan / Jenjang', s.jenjang], ['Luas Tanah Kampus', (s.luasTanah || '-') + ' m²'],
               ['Status Kepemilikan', s.statusSekolah], ['Akses Internet & Bandwidth', s.bandwidth],
               ['Kurikulum Acuan', s.kurikulum], ['Sumber Listrik & Daya', s.sumberListrik],
               ['Telepon', s.telepon], ['Email Resmi', s.email]]
              .map(([k, v]) => `<div class="kv"><dt>${esc(k)}</dt><dd style="text-align:left;max-width:52%">${esc(v || '-')}</dd></div>`).join('')}
          </div>`
        })}

        ${Blok.kartu({
          judul: 'Penanggung Jawab Lembaga',
          isi: `<div class="row" style="gap:18px;align-items:flex-start">
            ${Blok.avatar(s.kepsekNama || 'K', 'lg')}
            <div style="flex:1;min-width:0">
              <span class="pill p-primary no-dot mb2">Kepala Sekolah</span>
              <div class="t-head-md" style="margin:6px 0 2px">${esc(s.kepsekNama || '-')}</div>
              <div class="t-sm muted">NIP. ${esc(s.kepsekNip || '-')}</div>
              <div class="t-sm mt2">Pangkat / Golongan: <b>${esc(s.kepsekPangkat || '-')}</b></div>
              <div class="chip-row mt3">
                <span class="pill p-slate no-dot">${ico('mail')} ${esc(s.kepsekEmail || '-')}</span>
                <span class="pill p-slate no-dot">${ico('phone')} ${esc(s.kepsekTelp || '-')}</span>
              </div>
            </div></div>`
        })}
      </div>

      <div class="side-stack">
        ${Blok.kartu({
          judul: 'Ringkasan Civitas',
          isi: `<dl style="margin:0">
            <div class="kv"><dt>Peserta Didik Aktif</dt><dd class="num">${fmt(st.aktif)}</dd></div>
            <div class="kv"><dt>Pendidik & Tenaga Kependidikan</dt><dd class="num">${fmt(st.pegawai)}</dd></div>
            <div class="kv"><dt>Rombongan Belajar</dt><dd class="num">${fmt(st.rombel)}</dd></div>
            <div class="kv"><dt>Unit Ekstrakurikuler</dt><dd class="num">${fmt(st.ekskul)}</dd></div>
            <div class="kv"><dt>Total Civitas</dt><dd class="num strong">${fmt(st.aktif + st.pegawai)}</dd></div>
          </dl>`
        })}
        ${Blok.kartu({
          judul: 'Direktori Google Drive', aksi: `<span class="pill p-primary no-dot">${ico('cloud')} Terpusat</span>`,
          isi: `<p class="t-sm muted" style="margin:0 0 12px;line-height:1.6">Seluruh lampiran foto personel, sertifikat, dan pindaian dokumen legalitas disimpan terpusat pada folder E-Aljatik_Storage.</p>
            <div class="col" style="gap:7px">
              ${['Logo_Sekolah', 'Foto_Profil', 'Dokumen_Ajar', 'Surat_Tugas', 'Struktur_Organisasi', 'Bukti_Aduan', 'Berkas_UKS']
                .map(f => `<div class="row-tight t-sm" style="gap:8px">${ico('folder', 'muted')} ${esc(f)}</div>`).join('')}
            </div>`
        })}
        ${Blok.kartu({
          judul: 'Helpdesk & Tim Operasional',
          isi: T('Pengguna').filter(p => p.peran === 'admin').slice(0, 4).map(p => `
            <div class="list-row">${Blok.avatar(p.nama, 'xs')}
              <div class="body"><b>${esc(p.nama)}</b><small>${esc(p.jabatan || 'Administrator')}</small></div>
              ${p.email ? `<a class="row-act" href="mailto:${esc(p.email)}" title="Kirim email" aria-label="Email ${esc(p.nama)}">${ico('mail')}</a>` : ''}
            </div>`).join('') || `<div class="t-sm muted center" style="padding:18px">Belum ada admin terdaftar.</div>`
        })}
        ${adm ? Blok.kartu({
          judul: 'Aksi Cepat Administrator',
          isi: `<div class="col">
            <button class="btn btn-ghost btn-block" onclick="Boot.segarkan(true)">${ico('sync')} Sinkron Ulang Data</button>
            <button class="btn btn-ghost btn-block" onclick="Nav.go('struktur')">${ico('sitemap')} Kelola Struktur Organisasi</button>
            <button class="btn btn-ghost btn-block" onclick="Nav.go('akun')">${ico('shield')} Kelola Akun Pengguna</button>
            <button class="btn btn-ghost btn-block" onclick="Nav.go('pengaturan')">${ico('settings')} Pengaturan Aplikasi</button>
          </div>`
        }) : ''}
      </div>
    </div>`;
  }

  V('profil').innerHTML = Blok.hdr({
    ikon: 'school', warna: 'primary',
    tag: [{ t: 'Data Terverifikasi Dapodik', w: 'emerald', i: 'check-circle' },
          { t: `T.A. ${esc(s.tahunAjaran || App.konfig.TAHUN_AJARAN || '-')} ${esc(s.semester || '')}`, w: 'slate' },
          { t: 'GAS Script Ready', w: 'violet', i: 'cloud' }],
    judul: 'Profil Sekolah & Data Pokok Pendidikan',
    sub: `${esc(s.nama || 'Sekolah')} • Portal administrasi terintegrasi Google Apps Script dan basis data cloud Kemendikbudristek.`,
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Profil Sekolah')">${ico('print')} Cetak Buku Profil</button>
           ${adm ? `<button class="btn btn-primary" onclick="Profil.form()">${ico('edit')} Perbarui Data</button>` : ''}`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Akreditasi BAN-S/M', ikon: 'award', warna: 'emerald', nilai: esc(s.akreditasi || '-'), satuan: `(Skor ${esc(s.skorAkreditasi || '-')})`, kaki: `Berlaku s.d. ${tgl(s.berlakuAkreditasi)}` })}
    ${Blok.stat({ label: 'Total Civitas', ikon: 'users', warna: 'primary', nilai: fmt(st.aktif + st.pegawai), satuan: 'Personel', kaki: `${fmt(st.aktif)} siswa • ${fmt(st.pegawai)} GTK` })}
    ${Blok.stat({ label: 'Rombel & Fase', ikon: 'school', warna: 'amber', nilai: fmt(st.rombel), satuan: 'Rombel Aktif', kaki: 'Fase A, B &amp; C' })}
    ${Blok.stat({ label: 'Sinkronisasi Cloud', ikon: 'cloud', warna: 'violet', nilai: 'Aktif', kaki: 'Google Sheets + Apps Script' })}
  </div>` +
  Blok.tabs('profil', [
    { id: 'identitas', t: 'Identitas & Profil Resmi', i: 'id' },
    { id: 'visi', t: 'Visi, Misi & Target Mutu', i: 'target' },
    { id: 'sarpras', t: 'Sarpras & Akreditasi', i: 'home' },
    ...(['admin', 'pimpinan'].includes(u.peran) ? [{ id: 'audit', t: 'Audit Log', i: 'activity', n: T('LogAktivitas').length }] : [])
  ], tab) + konten;
};

/* ==========================================================================
   MODUL 10 — STRUKTUR ORGANISASI
   ========================================================================== */
Views.struktur = function () {
  const data = sortBy(T('StrukturOrganisasi'), 'urutan'), adm = App.user.peran === 'admin';
  const divisi = kelompok(data, 'divisi');
  const pimpinan = data.filter(d => !d.atasan);

  const form = id => {
    const d = id ? data.find(x => x.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Jabatan' : 'Tambah Jabatan Struktur', entitas: 'StrukturOrganisasi', data: d,
      lebar: 'wide', views: ['struktur', 'profil'],
      fields: [
        { k: 'nama', t: 'Nama Pejabat', wajib: true, span2: true },
        { k: 'jabatan', t: 'Jabatan', wajib: true },
        { k: 'divisi', t: 'Divisi / Bidang', wajib: true },
        { k: 'nip', t: 'NIP' }, { k: 'atasan', t: 'Atasan Langsung' },
        { k: 'urutan', t: 'Urutan Tampil', tipe: 'number', min: 1 },
        { k: 'periode', t: 'Periode Jabatan' }
      ]
    });
  };
  window._strukturForm = form;

  V('struktur').innerHTML = Blok.hdr({
    ikon: 'sitemap', warna: 'violet',
    tag: [{ t: `${Object.keys(divisi).length} Divisi`, w: 'violet' }, { t: `${data.length} Jabatan`, w: 'slate' }],
    judul: 'Struktur Organisasi Sekolah',
    sub: 'Bagan kepemimpinan, pembagian divisi, dan garis koordinasi antarunit kerja sesuai SK pembagian tugas yang berlaku.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Struktur Organisasi')">${ico('print')} Cetak Bagan</button>
           ${adm ? `<button class="btn btn-primary" onclick="_strukturForm()">${ico('plus')} Tambah Jabatan</button>` : ''}`
  }) +
  (pimpinan.length ? `<div class="card card-pad mb5 center">
      <div class="t-micro muted mb3">Pucuk Pimpinan</div>
      ${pimpinan.map(p => `<div style="display:inline-block;margin:0 10px">
        <div style="display:flex;flex-direction:column;align-items:center;gap:9px">
          ${Blok.avatar(p.nama, 'lg')}
          <div><b class="t-title" style="display:block">${esc(p.nama)}</b>
            <span class="t-sm muted">${esc(p.jabatan)}</span><br>
            <span class="t-sm muted num">NIP. ${esc(p.nip || '-')}</span></div>
        </div></div>`).join('')}
    </div>` : '') +
  `<div class="grid g2 mb5">
    ${Object.keys(divisi).map(d => `
      <section class="card card-pad">
        <div class="row between mb4">
          <div class="row-tight"><div class="stat-ico bg-primary" style="width:34px;height:34px">${ico('sitemap')}</div>
            <b class="t-title">${esc(d)}</b></div>
          <span class="pill p-slate no-dot">${divisi[d].length} personel</span>
        </div>
        ${divisi[d].map(p => `<div class="list-row">
          ${Blok.avatar(p.nama, 'sm')}
          <div class="body"><b>${esc(p.nama)}</b><small>${esc(p.jabatan)} • NIP ${esc(p.nip || '-')}</small></div>
          ${adm ? Blok.aksiBaris([
            { i: 'edit', t: 'Ubah', on: `_strukturForm('${p.id}')` },
            { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'StrukturOrganisasi',ids:['${p.id}'],label:'jabatan',views:['struktur','profil']})` }
          ]) : `<span class="t-sm muted">${esc(p.periode || '')}</span>`}
        </div>`).join('')}
      </section>`).join('')}
  </div>` +
  Blok.kartu({
    judul: 'Daftar Lengkap Pejabat Struktural',
    isi: Tbl.html({
      id: 'tStruktur', data, perHal: 10, urut: 'urutan',
      cari: ['nama', 'jabatan', 'divisi'], cariLabel: 'Cari nama atau jabatan…',
      filter: [{ k: 'divisi', label: 'Semua Divisi', opsi: Tbl.opsiUnik(data, 'divisi') }],
      kolom: [
        { k: 'urutan', t: 'No', w: '56px', cls: 'ctr num' },
        { k: 'nama', t: 'Nama Pejabat', r: r => Blok.orang(r.nama, 'NIP ' + (r.nip || '-')) },
        { k: 'jabatan', t: 'Jabatan', r: r => `<b>${esc(r.jabatan)}</b>` },
        { k: 'divisi', t: 'Divisi', r: r => `<span class="pill p-slate no-dot">${esc(r.divisi)}</span>` },
        { k: 'atasan', t: 'Atasan Langsung', r: r => `<span class="t-sm muted">${esc(r.atasan || '—')}</span>` },
        { k: 'periode', t: 'Periode', w: '120px' }
      ],
      aksiBaris: adm ? r => Blok.aksiBaris([
        { i: 'edit', t: 'Ubah', on: `_strukturForm('${r.id}')` },
        { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'StrukturOrganisasi',ids:['${r.id}'],label:'jabatan',views:['struktur','profil']})` }
      ]) : null,
      kosong: { judul: 'Struktur belum disusun', pesan: 'Tambahkan jabatan untuk membentuk bagan organisasi sekolah.' }
    })
  });
};

/* ==========================================================================
   MODUL 11 — SURAT TUGAS & DISPOSISI
   ========================================================================== */
const Surat = {
  async form(id) {
    const data = id ? T('SuratTugas').find(s => s.id === id) || {} : {};
    if (!id) {
      try { const r = await api('apiNomorSurat', App.token); if (r.success) data.nomor = r.data.nomor; } catch (e) {}
    }
    Form.crud({
      judul: id ? 'Ubah Surat Tugas' : 'Ajukan Surat Tugas Baru',
      sub: 'Penomoran otomatis mengikuti format resmi kedinasan.',
      entitas: 'SuratTugas', data, lebar: 'wide', views: ['surat', 'dashboard'],
      fields: [
        { k: 'nomor', t: 'Nomor Surat', span2: true, baca: !!id },
        { k: 'judul', t: 'Perihal / Judul Penugasan', wajib: true, span2: true },
        { k: 'kategori', t: 'Jenis Penugasan', tipe: 'select', wajib: true, opsi: ['Diklat', 'Bimtek', 'Lomba', 'Pengawasan Ujian', 'Kedinasan', 'Studi Banding'] },
        { k: 'tempat', t: 'Tempat Pelaksanaan', wajib: true },
        { k: 'tanggalMulai', t: 'Tanggal Mulai', tipe: 'date', wajib: true },
        { k: 'tanggalSelesai', t: 'Tanggal Selesai', tipe: 'date' },
        { k: 'dasar', t: 'Dasar Penugasan (nomor undangan)', span2: true },
        { k: 'personel', t: 'Personel Ditugaskan (pisahkan dengan ;)', span2: true, wajib: true, nilai: App.user.nama },
        { k: 'anggaran', t: 'Perkiraan SPPD (Rp)', tipe: 'number', min: 0 },
        { k: 'status', t: 'Status', tipe: 'select', opsi: ['Draf', 'Menunggu Disposisi', 'Terbit', 'Selesai'], nilai: 'Menunggu Disposisi' },
        { k: 'pengajuNama', t: 'Diajukan Oleh', nilai: App.user.nama, baca: true },
        { k: 'catatanPimpinan', t: 'Catatan / Arahan Pimpinan', tipe: 'textarea', span2: true,
          baca: !['admin', 'pimpinan'].includes(App.user.peran) }
      ]
    });
  },

  async setujui(id) {
    const s = T('SuratTugas').find(x => x.id === id); if (!s) return;
    UI.konfirmasi({
      judul: 'Setujui & Terbitkan Surat Tugas',
      pesan: `Surat <b>${esc(s.nomor || '')}</b> — ${esc(s.judul)} akan berstatus <b>Terbit</b> dan ditandatangani secara elektronik oleh kepala sekolah.`,
      tombol: 'Setujui & Terbitkan',
      onYa: async () => {
        const i = App.db.SuratTugas.findIndex(x => x.id === id);
        App.db.SuratTugas[i] = Object.assign({}, s, { status: 'Terbit', ttdKepsek: 'sah' });
        Boot.simpanSnapshot(); Nav.invalidate('surat', 'dashboard'); Nav.lencana();
        Toast.ok('Surat diterbitkan', 'Tanda tangan elektronik tersemat.');
        try { UI.sync(true); await api('apiSimpan', App.token, 'SuratTugas', [{ id, status: 'Terbit', ttdKepsek: 'sah' }]); UI.sync(false); }
        catch (e) { UI.sync(false); }
      }
    });
  },

  detail(id) {
    const s = T('SuratTugas').find(x => x.id === id); if (!s) return;
    const personel = String(s.personel || '').split(';').map(p => p.trim()).filter(Boolean);
    UI.modal({
      judul: s.judul, sub: s.nomor, lebar: 'wide',
      isi: `<div class="row-tight mb5">${pil(s.status)}<span class="pill p-slate no-dot">${esc(s.kategori)}</span>
              ${s.ttdKepsek === 'sah' ? `<span class="pill p-emerald no-dot">${ico('shield')} TTE Sah Terbit</span>` : ''}</div>
            <dl style="margin:0">
              <div class="kv"><dt>Dasar Penugasan</dt><dd style="max-width:60%">${esc(s.dasar || '-')}</dd></div>
              <div class="kv"><dt>Tempat</dt><dd style="max-width:60%">${esc(s.tempat || '-')}</dd></div>
              <div class="kv"><dt>Waktu Pelaksanaan</dt><dd>${tgl(s.tanggalMulai, true)}${s.tanggalSelesai && s.tanggalSelesai !== s.tanggalMulai ? ' – ' + tgl(s.tanggalSelesai, true) : ''}</dd></div>
              <div class="kv"><dt>Diajukan Oleh</dt><dd>${esc(s.pengajuNama || '-')}</dd></div>
              <div class="kv"><dt>Perkiraan SPPD</dt><dd class="num">${rupiah(s.anggaran)}</dd></div>
            </dl>
            <h4 class="t-title mt5 mb3">Personel Ditugaskan</h4>
            <div class="col" style="gap:8px">${personel.map(p => `<div class="list-row">
              ${Blok.avatar(p, 'xs')}<div class="body"><b>${esc(p)}</b></div></div>`).join('')}</div>
            ${s.catatanPimpinan ? `<div class="alert a-info mt5">${ico('info')}<div><b>Arahan Pimpinan</b><br>${esc(s.catatanPimpinan)}</div></div>` : ''}`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
             <button class="btn btn-ghost" onclick="Ekspor.cetak('Surat Tugas')">${ico('print')} Cetak PDF</button>
             ${['admin', 'pimpinan'].includes(App.user.peran) && !/terbit|selesai/i.test(s.status)
               ? `<button class="btn btn-primary" onclick="UI.tutup();Surat.setujui('${s.id}')">${ico('check')} Setujui & TTE</button>` : ''}`
    });
  }
};

Views.surat = function () {
  const u = App.user, data = T('SuratTugas');
  const tab = Tab.state.surat || 'semua';
  const peta = { semua: data, disposisi: data.filter(s => /menunggu|draf/i.test(s.status)),
                 berjalan: data.filter(s => /terbit/i.test(s.status)), arsip: data.filter(s => /selesai/i.test(s.status)) };
  const tampil = peta[tab] || data;
  const totalSppd = data.reduce((a, s) => a + num(s.anggaran), 0);
  const bisaSetuju = ['admin', 'pimpinan'].includes(u.peran);

  V('surat').innerHTML = `
    <div class="hero mb5">
      <span class="hero-tag">${ico('letter')} Penomoran Otomatis • Format Resmi Kedinasan</span>
      <h1>Manajemen Surat Tugas & Disposisi</h1>
      <p>Pengajuan tugas dinas luar, workshop, diklat, kepengawasan ujian, dan pembimbingan lomba — terintegrasi
         tanda tangan elektronik kepala sekolah serta arsip otomatis Google Drive.</p>
      <div class="hero-actions">
        <button class="btn btn-pill" onclick="Surat.form()">${ico('plus')} Ajukan Surat Tugas Baru</button>
        <button class="btn btn-pill-ghost" onclick="Ekspor.cetak('Surat Tugas')">${ico('print')} Cetak Rekap</button>
      </div>
    </div>
    <div class="grid g4 mb5">
      ${Blok.stat({ label: 'Total Surat Terbit', ikon: 'letter', warna: 'primary', nilai: fmt(data.length), satuan: 'Dokumen', kaki: 'Semester berjalan' })}
      ${Blok.stat({ label: 'Menunggu Disposisi', ikon: 'clock', warna: peta.disposisi.length ? 'amber' : 'emerald', nilai: fmt(peta.disposisi.length), kaki: 'SLA validasi kepala sekolah < 24 jam' })}
      ${Blok.stat({ label: 'Sedang Berjalan', ikon: 'send', warna: 'violet', nilai: fmt(peta.berjalan.length), satuan: 'Penugasan', kaki: 'KBM inval terjadwal' })}
      ${Blok.stat({ label: 'Realisasi SPPD', ikon: 'grade', warna: 'emerald', nilai: rupiah(totalSppd), kaki: `${peta.arsip.length} penugasan tuntas berikut LPJ` })}
    </div>` +
    Blok.tabs('surat', [
      { id: 'semua', t: 'Semua Surat Tugas', i: 'list', n: data.length },
      { id: 'disposisi', t: 'Menunggu TTE Kepsek', i: 'clock', n: peta.disposisi.length },
      { id: 'berjalan', t: 'Tugas Sedang Berjalan', i: 'send', n: peta.berjalan.length },
      { id: 'arsip', t: 'Arsip & LPJ Tuntas', i: 'folder', n: peta.arsip.length }
    ], tab) +
    Blok.kartu({
      judul: 'Daftar Surat Tugas & Penugasan Resmi',
      sub: `${esc(App.sekolah.nama || 'Sekolah')} • diurutkan dari pengajuan terkini`,
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Ekspor.pilih('Surat_Tugas', Tbl._saring('tSurat'), [
               {t:'Nomor',k:'nomor'},{t:'Judul',k:'judul'},{t:'Kategori',k:'kategori'},{t:'Tempat',k:'tempat'},
               {t:'Mulai',k:'tanggalMulai'},{t:'Selesai',k:'tanggalSelesai'},{t:'Personel',k:'personel'},
               {t:'Status',k:'status'},{t:'SPPD',k:'anggaran'}])">${ico('download')} Ekspor Excel</button>`,
      isi: Tbl.html({
        id: 'tSurat', data: sortBy(tampil, 'tanggalMulai', true), perHal: 6,
        cari: ['judul', 'nomor', 'personel', 'tempat'], cariLabel: 'Cari nomor, perihal, atau personel…',
        filter: [{ k: 'kategori', label: 'Semua Kategori', opsi: Tbl.opsiUnik(data, 'kategori') },
                 { k: 'status', label: 'Semua Status', opsi: Tbl.opsiUnik(data, 'status') }],
        kolom: [
          { k: 'nomor', t: 'Nomor & Perihal', r: r => `<div style="min-width:0">
              <span class="t-sm num" style="color:var(--primary);font-weight:600">${esc(r.nomor || '-')}</span>
              <b style="display:block;margin-top:3px;line-height:1.4">${esc(r.judul)}</b>
              <small class="muted">${ico('pin')} ${esc(r.tempat || '-')}</small></div>` },
          { k: 'kategori', t: 'Jenis', w: '120px', r: r => `<span class="pill p-slate no-dot">${esc(r.kategori)}</span>` },
          { k: 'tanggalMulai', t: 'Pelaksanaan', w: '150px', r: r => `${tgl(r.tanggalMulai)}${r.tanggalSelesai && r.tanggalSelesai !== r.tanggalMulai ? '<br><small class="muted">s.d. ' + tgl(r.tanggalSelesai) + '</small>' : ''}` },
          { k: 'personel', t: 'Personel', r: r => {
              const p = String(r.personel || '').split(';').filter(Boolean);
              return p.slice(0, 2).map(x => `<div class="t-sm">${esc(x.trim())}</div>`).join('') +
                (p.length > 2 ? `<small class="muted">+${p.length - 2} lainnya</small>` : ''); } },
          { k: 'anggaran', t: 'SPPD', cls: 'num', w: '120px', r: r => rupiah(r.anggaran) },
          { k: 'status', t: 'Status', w: '150px', r: r => pil(r.status) + (r.ttdKepsek === 'sah' ? `<br><span class="pill p-emerald no-dot mt1">${ico('shield')} TTE Sah</span>` : '') }
        ],
        aksiBaris: r => Blok.aksiBaris([
          { i: 'eye', t: 'Lihat detail', on: `Surat.detail('${r.id}')` },
          ...(bisaSetuju && !/terbit|selesai/i.test(r.status) ? [{ i: 'check-circle', t: 'Setujui & TTE', on: `Surat.setujui('${r.id}')` }] : []),
          ...(bisaSetuju || r.pengajuNama === u.nama ? [{ i: 'edit', t: 'Ubah', on: `Surat.form('${r.id}')` }] : [])
        ]),
        kosong: { judul: 'Belum ada surat tugas', pesan: 'Ajukan surat tugas baru untuk kegiatan dinas luar.' }
      })
    });
};

/* ==========================================================================
   MODUL 12 — ADUAN KERUSAKAN SARPRAS
   ========================================================================== */
const Aduan = {
  async form(id) {
    const data = id ? T('AduanKerusakan').find(a => a.id === id) || {} : {};
    if (!id) {
      data.tanggal = hariIni();
      try { const r = await api('apiNomorTiket', App.token); if (r.success) data.noTiket = r.data.nomor; } catch (e) {}
    }
    const teknisi = T('Pengguna').filter(p => p.peran === 'karyawan' || p.peran === 'admin').map(p => p.nama);
    Form.crud({
      judul: id ? 'Perbarui Tiket Aduan' : 'Buat Aduan Kerusakan Baru',
      sub: 'Tiket akan diteruskan otomatis ke tim teknisi dan admin sarana prasarana.',
      entitas: 'AduanKerusakan', data, lebar: 'wide', views: ['aduan', 'dashboard'],
      fields: [
        { k: 'noTiket', t: 'Nomor Tiket', baca: true },
        { k: 'tanggal', t: 'Tanggal Lapor', tipe: 'date', wajib: true },
        { k: 'lokasi', t: 'Ruang / Lokasi Fasilitas', wajib: true },
        { k: 'objek', t: 'Nama Fasilitas / Aset', wajib: true, ph: 'Contoh: AC Split 2PK, Proyektor LCD…' },
        { k: 'gedung', t: 'Gedung' }, { k: 'lantai', t: 'Lantai' },
        { k: 'kategori', t: 'Kategori Kerusakan', tipe: 'select', wajib: true,
          opsi: ['Elektronik & Jaringan IT', 'Kelistrikan & Pendingin', 'Meubeler & Pintu/Jendela', 'Sanitasi & Plumbing Air', 'Bangunan & Atap', 'Lainnya'] },
        { k: 'urgensi', t: 'Tingkat Urgensi', tipe: 'select', wajib: true, opsi: ['Rendah', 'Sedang', 'Tinggi', 'Darurat'], nilai: 'Sedang' },
        { k: 'deskripsi', t: 'Deskripsi Kendala & Gejala', tipe: 'textarea', wajib: true, span2: true },
        { k: 'pelaporNama', t: 'Pelapor', nilai: App.user.nama, baca: true },
        { k: 'status', t: 'Status Tiket', tipe: 'select', opsi: ['Perlu Verifikasi', 'Dalam Pengerjaan', 'Selesai', 'Ditolak'], nilai: 'Perlu Verifikasi',
          baca: !['admin', 'pimpinan'].includes(App.user.peran) },
        { k: 'teknisi', t: 'Teknisi Ditugaskan', tipe: 'select', opsi: teknisi, baca: !['admin', 'pimpinan'].includes(App.user.peran) },
        { k: 'estimasi', t: 'Estimasi Pengerjaan' },
        { k: 'catatanTeknisi', t: 'Catatan Teknisi', tipe: 'textarea', span2: true }
      ]
    });
  }
};

Views.aduan = function () {
  const u = App.user, data = T('AduanKerusakan');
  const tab = Tab.state.aduan || 'semua';
  const peta = {
    semua: data,
    verifikasi: data.filter(a => /verifikasi/i.test(a.status)),
    kerja: data.filter(a => /pengerjaan/i.test(a.status)),
    selesai: data.filter(a => /selesai/i.test(a.status))
  };
  const perKategori = kelompok(data, 'kategori');
  const bisaKelola = ['admin', 'pimpinan'].includes(u.peran);

  V('aduan').innerHTML = Blok.hdr({
    ikon: 'wrench', warna: 'amber',
    tag: [{ t: 'Sarana & Prasarana', w: 'amber', i: 'wrench' }, { t: esc(App.sekolah.nama || ''), w: 'slate' }],
    judul: 'Aduan & Pemeliharaan Fasilitas Sekolah',
    sub: 'Pusat kendali laporan kendala sarana prasarana, verifikasi bukti foto Google Drive, estimasi pengerjaan logistik, dan disposisi otomatis tim teknisi.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.pilih('Aduan_Sarpras', Tbl._saring('tAduan'), [
             {t:'No Tiket',k:'noTiket'},{t:'Tanggal',k:'tanggal'},{t:'Lokasi',k:'lokasi'},{t:'Objek',k:'objek'},
             {t:'Kategori',k:'kategori'},{t:'Urgensi',k:'urgensi'},{t:'Status',k:'status'},{t:'Pelapor',k:'pelaporNama'},
             {t:'Teknisi',k:'teknisi'}])">${ico('download')} Unduh Rekap</button>
           <button class="btn btn-primary" onclick="Aduan.form()">${ico('plus')} Buat Aduan Kerusakan</button>`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Total Aduan Tercatat', ikon: 'wrench', warna: 'primary', nilai: fmt(data.length), satuan: 'Laporan', kaki: 'Seluruh periode' })}
    ${Blok.stat({ label: 'Menunggu Verifikasi', ikon: 'clock', warna: peta.verifikasi.length ? 'amber' : 'emerald', nilai: fmt(peta.verifikasi.length),
      kaki: `${data.filter(a => /darurat/i.test(a.urgensi) && !/selesai/i.test(a.status)).length} prioritas darurat • SLA respon < 2 jam` })}
    ${Blok.stat({ label: 'Sedang Diperbaiki', ikon: 'activity', warna: 'violet', nilai: fmt(peta.kerja.length), kaki: `${new Set(data.map(a => a.teknisi).filter(Boolean)).size} teknisi lapangan bertugas` })}
    ${Blok.stat({ label: 'Selesai Dituntaskan', ikon: 'check-circle', warna: 'emerald', nilai: fmt(peta.selesai.length),
      bar: pct(peta.selesai.length, data.length), kaki: `Indeks penyelesaian ${fmt1(pct(peta.selesai.length, data.length))}%` })}
  </div>` +
  Blok.tabs('aduan', [
    { id: 'semua', t: 'Semua Tiket Aduan', i: 'list', n: data.length },
    { id: 'verifikasi', t: 'Perlu Verifikasi', i: 'clock', n: peta.verifikasi.length },
    { id: 'kerja', t: 'Dalam Pengerjaan', i: 'wrench', n: peta.kerja.length },
    { id: 'selesai', t: 'Riwayat Selesai', i: 'check-circle', n: peta.selesai.length }
  ], tab) +
  `<div class="grid g-main-wide">
    ${Blok.kartu({
      judul: 'Daftar Tiket Kerusakan',
      sub: 'Diurutkan berdasarkan laporan terkini dan tingkat urgensi',
      isi: Tbl.html({
        id: 'tAduan', data: sortBy(peta[tab] || data, 'tanggal', true), perHal: 6,
        cari: ['noTiket', 'objek', 'lokasi', 'pelaporNama', 'deskripsi'], cariLabel: 'Cari tiket, pelapor, atau fasilitas…',
        filter: [{ k: 'kategori', label: 'Semua Kategori', opsi: Tbl.opsiUnik(data, 'kategori') },
                 { k: 'urgensi', label: 'Semua Prioritas', opsi: ['Rendah', 'Sedang', 'Tinggi', 'Darurat'] }],
        barisCls: r => /darurat/i.test(r.urgensi) && !/selesai/i.test(r.status) ? 'danger-row' : '',
        kolom: [
          { k: 'noTiket', t: 'Tiket & Waktu', w: '140px', r: r => `<b class="num" style="color:var(--primary)">${esc(r.noTiket || '-')}</b>
              <br><small class="muted">${tgl(r.tanggal)}</small>` },
          { k: 'lokasi', t: 'Lokasi & Objek', r: r => `<b>${esc(r.lokasi)}</b>
              <br><small class="muted">${esc(r.gedung || '')}${r.lantai ? ' • ' + esc(r.lantai) : ''}</small>
              <br><span class="pill p-slate no-dot mt1">${ico('box')} ${esc(r.objek)}</span>` },
          { k: 'deskripsi', t: 'Deskripsi Kendala', r: r => `<span class="t-sm" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(r.deskripsi)}</span>` },
          { k: 'pelaporNama', t: 'Pelapor', w: '170px', r: r => Blok.orang(r.pelaporNama, r.teknisi ? 'Teknisi: ' + r.teknisi : '', 'xs') },
          { k: 'urgensi', t: 'Urgensi', w: '110px', r: r => pil(r.urgensi) },
          { k: 'status', t: 'Status', w: '150px', r: r => pil(r.status) }
        ],
        aksiBaris: r => Blok.aksiBaris([
          ...(r.fotoFileId ? [{ i: 'image', t: 'Lihat bukti foto', on: `Berkas.pratinjau('${jsq(r.fotoFileId)}','Bukti Kerusakan')` }] : []),
          ...(bisaKelola || r.pelaporNama === u.nama ? [{ i: 'edit', t: 'Ubah tiket', on: `Aduan.form('${r.id}')` }] : []),
          ...(bisaKelola ? [{ i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'AduanKerusakan',ids:['${r.id}'],label:'tiket aduan',views:['aduan','dashboard']})` }] : [])
        ]),
        kosong: { judul: 'Tidak ada tiket', pesan: 'Seluruh fasilitas dalam kondisi baik pada kategori ini.' }
      })
    })}
    <div class="side-stack">
      ${Blok.kartu({
        judul: 'Distribusi Kerusakan', sub: 'Sebaran tiket per kategori',
        isi: Object.keys(perKategori).length ? Object.keys(perKategori)
          .map((k, i) => Blok.meter(k, perKategori[k].length, data.length,
            ['primary', 'amber', 'violet', 'emerald', 'crimson', 'sky'][i % 6],
            `${fmt1(pct(perKategori[k].length, data.length))}% (${perKategori[k].length})`)).join('')
          : `<div class="t-sm muted center" style="padding:18px">Belum ada data.</div>`
      })}
      ${Blok.kartu({
        judul: 'Beban Teknisi Sarpras',
        isi: (() => {
          const tek = kelompok(data.filter(a => a.teknisi && !/selesai/i.test(a.status)), 'teknisi');
          const nama = Object.keys(tek);
          return nama.length ? nama.map(n => `<div class="list-row">
              ${Blok.avatar(n, 'xs')}
              <div class="body"><b>${esc(n)}</b><small>${tek[n].length} tiket aktif ditangani</small></div>
              ${pil(tek[n].length > 3 ? 'Beban Tinggi' : (tek[n].length > 1 ? 'Sedang' : 'Siaga'))}
            </div>`).join('') : `<div class="alert a-ok">${ico('check-circle')}<div>Tidak ada tiket aktif yang sedang ditangani teknisi.</div></div>`;
        })()
      })}
      <div class="alert a-info">${ico('mail')}<div><b>Notifikasi Otomatis</b><br>
        Setiap aduan baru dikirim otomatis via Gmail ke seluruh admin sarana prasarana.
        Tiket berurgensi <b>Darurat</b> diprioritaskan dengan SLA respon di bawah 2 jam.</div></div>
    </div>
  </div>`;
};

/* ==========================================================================
   MODUL 13 — CATATAN SISWA & BIMBINGAN KONSELING
   ========================================================================== */
const Catatan = {
  form(id) {
    const data = id ? T('CatatanAnak').find(c => c.id === id) || {} : { tanggal: hariIni() };
    const murid = T('Murid').filter(m => m.status === 'aktif');
    const konselor = T('Pengguna').filter(p => ['guru', 'pimpinan', 'admin'].includes(p.peran)).map(p => p.nama);
    const fields = [
      { k: 'muridId', t: 'Siswa', tipe: 'select', wajib: true, span2: true,
        opsi: murid.map(m => ({ v: m.id, t: `${m.namaLengkap} — ${m.kelas} (NISN ${m.nisn})` })) },
      { k: 'tanggal', t: 'Tanggal Kejadian', tipe: 'date', wajib: true },
      { k: 'kategori', t: 'Kategori Bimbingan', tipe: 'select', wajib: true,
        opsi: ['Pribadi & Sosial', 'Belajar & Studi', 'Ketertiban & Poin', 'Prestasi Unggul', 'Karier & Peminatan'] },
      { k: 'judul', t: 'Judul Catatan', wajib: true, span2: true },
      { k: 'uraian', t: 'Uraian Gejala / Kronologi', tipe: 'textarea', wajib: true, span2: true },
      { k: 'tindakLanjut', t: 'Rencana Tindak Lanjut', tipe: 'textarea', span2: true },
      { k: 'poin', t: 'Poin Karakter (+/−)', tipe: 'number', min: -100, max: 100, nilai: 0,
        hint: 'Gunakan nilai positif untuk apresiasi dan negatif untuk pelanggaran.' },
      { k: 'konselor', t: 'Konselor / Guru BK', tipe: 'select', opsi: konselor },
      { k: 'kerahasiaan', t: 'Tingkat Kerahasiaan', tipe: 'select', wajib: true,
        opsi: ['Umum', 'Terbatas', 'Sangat Rahasia'], nilai: 'Terbatas',
        hint: 'Sesuai asas kerahasiaan layanan BK — hanya tim BK dan kepala sekolah yang dapat membuka kategori Sangat Rahasia.' },
      { k: 'status', t: 'Status Penanganan', tipe: 'select', opsi: ['Butuh Tindak Lanjut', 'Dalam Proses', 'Selesai'], nilai: 'Butuh Tindak Lanjut' },
      { k: 'saranPimpinan', t: 'Saran Pimpinan', tipe: 'textarea', span2: true,
        baca: !['pimpinan', 'admin'].includes(App.user.peran) }
    ];
    const uf = uid();
    window['_c_' + uf] = async () => {
      const isi = Form.ambil(fields); if (!isi) return;
      const m = murid.find(x => x.id === isi.muridId) || {};
      UI.tutup();
      const rec = Object.assign({}, data, isi, {
        muridNama: m.namaLengkap || '', nisn: m.nisn || '', kelas: m.kelas || '',
        pelaporId: App.user.id, pelaporNama: data.pelaporNama || App.user.nama
      });
      const baru = !rec.id; if (baru) rec.id = 'tmp_' + uid();
      const arr = App.db.CatatanAnak = App.db.CatatanAnak || [];
      const i = arr.findIndex(x => x.id === rec.id);
      i >= 0 ? (arr[i] = rec) : arr.unshift(rec);
      Boot.simpanSnapshot(); Nav.invalidate('catatan', 'dashboard'); Nav.lencana();
      Toast.ok(baru ? 'Catatan tersimpan' : 'Catatan diperbarui', 'Menyinkronkan ke Google Sheets…');
      const kirim = Object.assign({}, rec); if (baru) delete kirim.id;
      try { UI.sync(true); const r = await api('apiSimpan', App.token, 'CatatanAnak', [kirim]); UI.sync(false);
        if (!r.success) Toast.bad('Gagal menyimpan', r.message); else Boot.segarkan(false);
      } catch (e) { UI.sync(false); }
      delete window['_c_' + uf];
    };
    UI.modal({
      judul: id ? 'Ubah Catatan Bimbingan' : 'Catat Bimbingan / Insiden',
      sub: 'Data tersimpan terenkripsi pada sheet CatatanAnak dengan kendali akses berbasis peran.',
      lebar: 'wide', isi: Form.bangun(fields, data),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="_c_${uf}()">${ico('save')} Simpan ke Master Sheets</button>`
    });
  }
};

Views.catatan = function () {
  const u = App.user, data = T('CatatanAnak');
  const tab = Tab.state.catatan || 'semua';
  const peta = {
    semua: data,
    bk: data.filter(c => /pribadi|belajar|karier/i.test(c.kategori)),
    prestasi: data.filter(c => /prestasi/i.test(c.kategori)),
    pelanggaran: data.filter(c => /ketertiban/i.test(c.kategori))
  };
  const poinPositif = data.filter(c => num(c.poin) > 0).reduce((a, c) => a + num(c.poin), 0);
  const butuh = data.filter(c => /butuh/i.test(c.status));
  const modalPoin = 100;

  /* Sebaran poin karakter per murid */
  const perMurid = {};
  data.forEach(c => {
    const k = c.muridId || c.nisn;
    perMurid[k] = perMurid[k] || { nama: c.muridNama, kelas: c.kelas, poin: modalPoin };
    perMurid[k].poin += num(c.poin);
  });
  const daftarPoin = Object.values(perMurid);
  const zona = [
    { nama: 'Zona Aman (80–100+ poin)', nilai: daftarPoin.filter(p => p.poin >= 80).length, warna: '#10B981' },
    { nama: 'Perhatian / Edukasi (60–79)', nilai: daftarPoin.filter(p => p.poin >= 60 && p.poin < 80).length, warna: '#F59E0B' },
    { nama: 'Peringatan Keras (< 60)', nilai: daftarPoin.filter(p => p.poin < 60).length, warna: '#DC2626' }
  ];

  V('catatan').innerHTML = Blok.hdr({
    ikon: 'note', warna: 'violet',
    tag: [{ t: 'Tersinkron DB_CATATAN_ANAK', w: 'emerald', i: 'cloud' },
          { t: 'Kerahasiaan Terjaga (Kode Etik BK)', w: 'violet', i: 'lock' },
          { t: `T.A. ${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}`, w: 'slate' }],
    judul: 'Catatan Siswa & Bimbingan Konseling (BK)',
    sub: 'Pencatatan perkembangan perilaku, bimbingan konseling individual, rekam jejak poin karakter Profil Pelajar Pancasila, dan apresiasi prestasi siswa.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Rekap Kasus BK')">${ico('print')} Cetak Rekap</button>
           <button class="btn btn-primary" onclick="Catatan.form()">${ico('plus-circle')} Catat Bimbingan / Insiden</button>`
  }) +
  `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Total Siswa Terbina', ikon: 'users', warna: 'primary', nilai: fmt(daftarPoin.length), satuan: 'Siswa',
      kaki: `${fmt1(pct(daftarPoin.length, statistik().aktif))}% dari total populasi` })}
    ${Blok.stat({ label: 'Apresiasi & Prestasi', ikon: 'trophy', warna: 'emerald', nilai: fmt(peta.prestasi.length), satuan: 'Rekam Positif',
      delta: Blok.delta(poinPositif ? Math.round(poinPositif / 10) : 0), kaki: `+${fmt(poinPositif)} poin karakter` })}
    ${Blok.stat({ label: 'Kasus Butuh Tindakan', ikon: 'alert', warna: butuh.length ? 'amber' : 'emerald', nilai: fmt(butuh.length), satuan: 'Kasus',
      kaki: 'Target respon konselor < 48 jam' })}
    ${Blok.stat({ label: 'Pelanggaran Tata Tertib', ikon: 'x-circle', warna: peta.pelanggaran.length ? 'crimson' : 'emerald', nilai: fmt(peta.pelanggaran.length),
      kaki: `${fmt(Math.abs(data.filter(c => num(c.poin) < 0).reduce((a, c) => a + num(c.poin), 0)))} poin terpotong` })}
  </div>` +
  Blok.tabs('catatan', [
    { id: 'semua', t: 'Semua Catatan', i: 'list', n: data.length },
    { id: 'bk', t: 'Bimbingan & Konseling', i: 'note', n: peta.bk.length },
    { id: 'prestasi', t: 'Apresiasi & Prestasi', i: 'trophy', n: peta.prestasi.length },
    { id: 'pelanggaran', t: 'Pelanggaran & Poin', i: 'alert', n: peta.pelanggaran.length }
  ], tab) +
  `<div class="grid g-main-wide">
    ${Blok.kartu({
      judul: 'Daftar Log Riwayat Siswa Terbina',
      sub: 'Hanya menampilkan catatan sesuai kewenangan peran Anda',
      isi: Tbl.html({
        id: 'tCatatan', data: sortBy(peta[tab] || data, 'tanggal', true), perHal: 6,
        cari: ['muridNama', 'judul', 'uraian', 'kelas'], cariLabel: 'Cari nama siswa atau isu…',
        filter: [{ k: 'kelas', label: 'Semua Tingkat/Kelas', opsi: Tbl.opsiUnik(data, 'kelas') },
                 { k: 'kategori', label: 'Kategori Masalah', opsi: Tbl.opsiUnik(data, 'kategori') },
                 { k: 'status', label: 'Semua Status', opsi: Tbl.opsiUnik(data, 'status') }],
        kolom: [
          { k: 'muridNama', t: 'Siswa & NISN', r: r => Blok.orang(r.muridNama, `${r.kelas} • NISN ${r.nisn}`) },
          { k: 'judul', t: 'Jenis Catatan / Isu Utama', r: r => `<b>${esc(r.judul)}</b>
              <br><small class="muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(r.uraian)}</small>
              <br><span class="pill p-slate no-dot mt1">${esc(r.kategori)}</span>` },
          { k: 'konselor', t: 'Pelapor & Konselor', w: '180px', r: r => `<div class="t-sm"><b>${esc(r.pelaporNama || '-')}</b>
              <br><span class="muted">BK: ${esc(r.konselor || '-')}</span></div>` },
          { k: 'poin', t: 'Poin', w: '90px', cls: 'num', r: r => {
              const p = num(r.poin);
              return `<b style="color:var(--${p > 0 ? 'emerald-ink' : (p < 0 ? 'crimson-ink' : 'muted')})">${p > 0 ? '+' : ''}${p} P</b>`; } },
          { k: 'kerahasiaan', t: 'Akses', w: '120px', r: r => `<span class="pill p-${/sangat/i.test(r.kerahasiaan) ? 'crimson' : (/terbatas/i.test(r.kerahasiaan) ? 'amber' : 'emerald')} no-dot">${ico('lock')} ${esc(r.kerahasiaan)}</span>` },
          { k: 'status', t: 'Status', w: '150px', r: r => pil(r.status) }
        ],
        aksiBaris: r => Blok.aksiBaris([
          { i: 'edit', t: 'Ubah catatan', on: `Catatan.form('${r.id}')` },
          ...(['admin', 'pimpinan'].includes(u.peran)
            ? [{ i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'CatatanAnak',ids:['${r.id}'],label:'catatan siswa',views:['catatan','dashboard']})` }] : [])
        ]),
        kosong: { judul: 'Belum ada catatan', pesan: 'Catatan bimbingan dan apresiasi akan tampil di sini.' }
      })
    })}
    <div class="side-stack">
      ${Blok.kartu({
        judul: 'Distribusi Poin Karakter', sub: `Modal awal ${modalPoin} poin per siswa`,
        isi: daftarPoin.length ? zona.map(z => Blok.meter(z.nama, z.nilai, daftarPoin.length,
            z.warna === '#10B981' ? 'emerald' : (z.warna === '#F59E0B' ? 'amber' : 'crimson'),
            `${fmt1(pct(z.nilai, daftarPoin.length))}% (${z.nilai})`)).join('')
          : `<div class="t-sm muted center" style="padding:18px">Belum ada data poin.</div>`
      })}
      ${butuh.length ? Blok.kartu({
        judul: 'Prioritas Tindak Lanjut', aksi: `<span class="pill p-crimson no-dot">${butuh.length} Kasus</span>`,
        isi: butuh.slice(0, 5).map(c => `<div class="list-row">
            ${Blok.avatar(c.muridNama, 'xs')}
            <div class="body"><b>${esc(c.muridNama)}</b><small>${esc(c.judul)} — ${esc(c.kelas)}</small></div>
            <button class="btn btn-ghost btn-xs" onclick="Catatan.form('${c.id}')">Tangani</button>
          </div>`).join('')
      }) : ''}
      <div class="alert a-info">${ico('shield')}<div><b>Kepatuhan Etika Profesi BK</b><br>
        Asas kerahasiaan layanan konseling dijamin melalui kendali akses berbasis peran. Catatan berlabel
        <b>Sangat Rahasia</b> hanya dapat dibuka tim BK dan kepala sekolah, dan seluruh perubahan terekam pada audit log.</div></div>
    </div>
  </div>`;
};

window.__ealjBerkas = (window.__ealjBerkas || []).concat('JS2a-Profil-BK');
