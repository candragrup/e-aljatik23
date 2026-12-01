/* Blok JS2d-Unduhan-Logo-Media — bagian dari JavaScript2.html */
/* ==========================================================================
   v1.1 — MODUL TAMBAHAN: unduhan Word/Excel, logo, media pembelajaran, impor
   ========================================================================== */

/* ==========================================================================
   v1.1 — PEMBARUAN FITUR
   20. Unduhan Word (.docx) & Excel (.xlsx) asli, dibuat di peramban
   ========================================================================== */
const Zip = {
  _t: null,
  crc(b) {
    if (!this._t) {
      this._t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; this._t[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = this._t[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  },
  /** files = [{ nama, isi }] — metode STORE (tanpa kompresi), cukup untuk dokumen kantor. */
  buat(files, mime) {
    const enc = new TextEncoder(), u16 = v => [v & 255, (v >>> 8) & 255],
          u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    const d = new Date();
    const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const bag = [], pusat = []; let off = 0;
    files.forEach(f => {
      const nm = enc.encode(f.nama), data = enc.encode(f.isi), crc = this.crc(data);
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(tm), ...u16(dt),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0)]);
      bag.push(lh, nm, data);
      pusat.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(tm), ...u16(dt),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(0), ...u32(off)]), nm);
      off += lh.length + nm.length + data.length;
    });
    const uk = pusat.reduce((a, b) => a + b.length, 0);
    const akhir = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(uk), ...u32(off), ...u16(0)]);
    return new Blob([...bag, ...pusat, akhir], { type: mime || 'application/zip' });
  }
};

/* Ditulis terpisah: urutan karakter '<' + '?' tidak boleh muncul utuh di berkas HtmlService. */
const XML_HEAD = '<' + '?xml version="1.0" encoding="UTF-8" standalone="yes"?' + '>';
const xmlEsc = v => String(v === null || v === undefined ? '' : v)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

Object.assign(Ekspor, {
  _antre: null,

  /** Pemilih format unduhan: Excel, Word, atau CSV. */
  pilih(namaFile, baris, kolom, judul) {
    this._antre = { namaFile, baris, kolom, judul };
    const opsi = [
      ['xlsx', 'grade', 'emerald', 'Microsoft Excel (.xlsx)', 'Tabel siap diolah, difilter, dan dicetak.'],
      ['docx', 'file', 'primary', 'Microsoft Word (.docx)', 'Laporan tabel siap cetak / ditandatangani.'],
      ['csv', 'list', 'slate', 'CSV (.csv)', 'Format sederhana untuk impor ke aplikasi lain.']
    ];
    UI.modal({
      judul: 'Unduh Data', lebar: 'slim',
      sub: `${String(namaFile).replace(/_/g, ' ')} • ${fmt(baris.length)} baris`,
      isi: `<div class="col" style="gap:10px">${opsi.map(([f, i, w, t, d]) => `
        <button class="list-row" style="width:100%;text-align:left;border:1px solid var(--border);border-radius:12px;padding:12px"
                onclick="Ekspor.jalan('${f}')">
          <div class="stat-ico bg-${w}" style="width:36px;height:36px">${ico(i)}</div>
          <div class="body"><b>${t}</b><small>${d}</small></div>${ico('download', 'muted')}
        </button>`).join('')}</div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>`
    });
  },

  jalan(format) {
    const a = this._antre; if (!a) return;
    UI.tutup();
    this.unduh(a.namaFile, a.baris, a.kolom, format, a.judul);
  },

  unduh(namaFile, baris, kolom, format, judul) {
    if (format === 'csv') return this.csv(namaFile, baris, kolom);
    try {
      const head = kolom.map(c => c.t);
      const data = baris.map(r => kolom.map(c => { const v = c.v ? c.v(r) : r[c.k]; return v === null || v === undefined ? '' : v; }));
      const blob = format === 'docx'
        ? this._docx(judul || String(namaFile).replace(/_/g, ' '), head, data)
        : this._xlsx(String(namaFile).replace(/_/g, ' ').slice(0, 31), head, data);
      const url = URL.createObjectURL(blob);
      const el = document.createElement('a');
      el.href = url; el.download = namaFile + '_' + hariIni() + '.' + format;
      document.body.appendChild(el); el.click();
      setTimeout(() => { URL.revokeObjectURL(url); el.remove(); }, 1500);
      Toast.ok('Unduhan dimulai', `${namaFile}.${format} (${baris.length} baris)`);
    } catch (e) {
      Toast.bad('Gagal mengunduh', 'Peramban memblokir unduhan. Gunakan tombol Cetak lalu simpan sebagai PDF.');
    }
  },

  _kol(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; },

  _xlsx(namaSheet, head, data) {
    const angka = v => typeof v === 'number' || (/^-?\d{1,12}(\.\d+)?$/.test(String(v)) && !/^-?0\d/.test(String(v)));
    const sel = (v, r, c, gaya) => {
      const ref = this._kol(c) + r;
      if (v !== '' && angka(v) && gaya !== 1) return `<c r="${ref}" s="${gaya}"><v>${Number(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr" s="${gaya}"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    };
    const rows = [`<row r="1">${head.map((h, c) => sel(h, 1, c, 1)).join('')}</row>`]
      .concat(data.map((r, i) => `<row r="${i + 2}">${r.map((v, c) => sel(v, i + 2, c, 2)).join('')}</row>`));
    const lebar = head.map((h, c) => Math.min(60, Math.max(8, String(h).length + 2,
      ...data.slice(0, 300).map(r => Math.min(60, String(r[c] === undefined ? '' : r[c]).split('\n')[0].length + 2)))));
    const akhir = this._kol(Math.max(0, head.length - 1)) + (data.length + 1);
    const sheet = `${XML_HEAD}
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
<autoFilter ref="A1:${akhir}"/>
</worksheet>`;
    const styles = `${XML_HEAD}
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1E40AF"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
    return Zip.buat([
      { nama: '[Content_Types].xml', isi: `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { nama: '_rels/.rels', isi: `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { nama: 'xl/workbook.xml', isi: `${XML_HEAD}
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEsc(String(namaSheet).replace(/[\\\/\?\*\[\]:]/g, ' ') || 'Data')}" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xmlEsc(String(namaSheet).replace(/[\\\/\?\*\[\]:']/g, ' ') || 'Data')}'!$A$1:$${this._kol(Math.max(0, head.length - 1))}$${data.length + 1}</definedName></definedNames></workbook>` },
      { nama: 'xl/_rels/workbook.xml.rels', isi: `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nama: 'xl/worksheets/sheet1.xml', isi: sheet },
      { nama: 'xl/styles.xml', isi: styles }
    ], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  },

  _docx(judul, head, data) {
    const lanskap = head.length > 6;
    const sz = head.length > 9 ? 16 : (head.length > 6 ? 18 : 20);
    const run = (t, extra = '') => String(t === null || t === undefined ? '' : t).split('\n')
      .map((x, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEsc(x)}</w:t>`).join('')
      .replace(/^/, `<w:r><w:rPr>${extra}<w:sz w:val="${sz}"/></w:rPr>`) + '</w:r>';
    const para = (t, opt = '') => `<w:p><w:pPr>${opt}<w:spacing w:after="60"/></w:pPr>${t}</w:p>`;
    const tc = (t, kepala) => `<w:tc><w:tcPr>${kepala ? '<w:shd w:val="clear" w:color="auto" w:fill="1E40AF"/>' : ''}</w:tcPr>
      ${para(run(t, kepala ? '<w:b/><w:color w:val="FFFFFF"/>' : ''))}</w:tc>`;
    const garis = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map(g => `<w:${g} w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>`).join('');
    const sekolah = (App.sekolah && App.sekolah.nama) || '';
    const body = `
      ${para(`<w:r><w:rPr><w:b/><w:sz w:val="30"/></w:rPr><w:t xml:space="preserve">${xmlEsc(judul)}</w:t></w:r>`, '<w:jc w:val="center"/>')}
      ${para(`<w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${xmlEsc([sekolah, 'Diunduh ' + tgl(hariIni(), true), (App.konfig.TAHUN_AJARAN ? 'T.A. ' + App.konfig.TAHUN_AJARAN + ' ' + (App.konfig.SEMESTER || '') : '')].filter(Boolean).join(' • '))}</w:t></w:r>`, '<w:jc w:val="center"/>')}
      <w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${garis}</w:tblBorders>
        <w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>
        <w:tr><w:trPr><w:tblHeader/></w:trPr>${head.map(h => tc(h, true)).join('')}</w:tr>
        ${data.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map(v => tc(v, false)).join('')}</w:tr>`).join('')}
      </w:tbl>
      ${para(`<w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">Total ${data.length} baris — dibuat otomatis oleh ${xmlEsc((App.konfig && App.konfig.APP_NAME) || 'E-Aljatik')}.</w:t></w:r>`)}
      <w:sectPr>${lanskap ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>'}
        <w:pgMar w:top="850" w:right="720" w:bottom="850" w:left="720" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
    return Zip.buat([
      { nama: '[Content_Types].xml', isi: `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
      { nama: '_rels/.rels', isi: `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
      { nama: 'word/document.xml', isi: `${XML_HEAD}
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>` }
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
});

/* ==========================================================================
   21. LOGO APLIKASI & LOGO SEKOLAH (hanya admin yang dapat mengganti)
   ========================================================================== */
const Logo = {
  KEY: 'ealj_logo',
  data() { return Simpan.get(this.KEY, {}) || {}; },
  kenal() { const d = this.data(); return { app: d.appId || '', sekolah: d.sekolahId || '' }; },

  /** Menerapkan logo ke layar masuk & sidebar. Tanpa logo khusus -> logo yayasan bawaan. */
  terapkan() {
    const d = this.data();
    ['authLogo', 'authLogoCard', 'railLogo'].forEach(id => {
      const el = document.getElementById(id); if (!el) return;
      el.classList.toggle('logo-bawaan', !d.app);
      el.style.backgroundImage = d.app ? `url("${d.app}")` : '';
    });
  },

  /** Hasil apiIdentitas: logo hanya dikirim server bila berbeda dari simpanan lokal. */
  terima(r) {
    if (!r) return;
    const d = this.data();
    if (!r.logoAppId) { d.appId = ''; d.app = ''; } else if (r.logoApp) { d.appId = r.logoAppId; d.app = r.logoApp; }
    if (!r.logoSekolahId) { d.sekolahId = ''; d.sekolah = ''; } else if (r.logoSekolah) { d.sekolahId = r.logoSekolahId; d.sekolah = r.logoSekolah; }
    this.simpan(d);
  },
  simpan(d) { Simpan.set(this.KEY, d); this.terapkan(); },

  async segarkan() {
    try {
      const r = await rpc('apiIdentitas', this.kenal());
      if (r && r.success) {
        const lama = JSON.stringify(this.kenal());
        this.terima(r.data);
        if (lama !== JSON.stringify(this.kenal())) ['profil', 'pengaturan'].forEach(v => Nav.invalidate(v));
      }
    } catch (e) {}
  },

  sekolahHtml() {
    const d = this.data();
    return d.sekolah
      ? `<span class="logo-chip lg" style="background-image:url('${d.sekolah}');width:96px;height:96px;border-radius:18px" role="img" aria-label="Logo sekolah"></span>`
      : `<div style="width:74px;height:74px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center;flex-shrink:0;border:1px solid rgba(255,255,255,.26)">${ico('school', '', '36')}</div>`;
  },

  /** Memilih gambar, memperkecilnya di peramban (maks. 600 px), lalu mengunggah. */
  ganti(jenis) {
    if (App.user.peran !== 'admin') return Toast.warn('Akses ditolak', 'Hanya administrator yang dapat mengganti logo.');
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.style.display = 'none';
    inp.onchange = () => {
      const f = inp.files[0]; inp.remove(); if (!f) return;
      if (!/^image\//.test(f.type)) return Toast.bad('Format tidak didukung', 'Pilih berkas gambar PNG, JPG, atau WebP.');
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = async () => {
          const skala = Math.min(1, 600 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * skala); c.height = Math.round(img.height * skala);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let url = c.toDataURL('image/png'), mime = 'image/png';
          if (url.length > 900000) { url = c.toDataURL('image/webp', 0.9); mime = 'image/webp'; }
          Toast.info('Mengunggah logo…', f.name);
          UI.sync(true);
          try {
            const r = await api('apiLogoSimpan', App.token, jenis, f.name.replace(/\.[^.]+$/, '') + (mime === 'image/png' ? '.png' : '.webp'), mime, url);
            UI.sync(false);
            if (!r.success) return Toast.bad('Gagal mengganti logo', r.message);
            const d = this.data();
            if (jenis === 'sekolah') { d.sekolahId = r.data.fileId; d.sekolah = r.data.dataUrl; App.sekolah.logoFileId = r.data.fileId; }
            else { d.appId = r.data.fileId; d.app = r.data.dataUrl; App.konfig.LOGO_APP_FILE_ID = r.data.fileId; }
            this.simpan(d); Boot.simpanSnapshot();
            Nav.invalidate('profil', 'pengaturan');
            Toast.ok('Logo diperbarui', r.message);
          } catch (e) { UI.sync(false); Toast.bad('Gagal mengunggah', e.message); }
        };
        img.onerror = () => Toast.bad('Gambar tidak terbaca', 'Coba pilih berkas gambar lain.');
        img.src = fr.result;
      };
      fr.readAsDataURL(f);
    };
    document.body.appendChild(inp); inp.click();
  },

  hapus(jenis) {
    UI.konfirmasi({
      judul: jenis === 'sekolah' ? 'Hapus Logo Sekolah' : 'Kembalikan Logo Bawaan',
      pesan: jenis === 'sekolah' ? 'Logo sekolah pada Profil Sekolah akan dihapus.'
                                 : 'Logo aplikasi akan kembali ke logo yayasan bawaan untuk seluruh pengguna.',
      tombol: 'Lanjutkan',
      onYa: async () => {
        const d = this.data();
        if (jenis === 'sekolah') { d.sekolahId = ''; d.sekolah = ''; } else { d.appId = ''; d.app = ''; }
        this.simpan(d); Nav.invalidate('profil', 'pengaturan');
        try {
          UI.sync(true);
          const r = await api('apiLogoHapus', App.token, jenis);
          UI.sync(false);
          r.success ? Toast.ok('Logo diperbarui', r.message) : Toast.bad('Gagal', r.message);
        } catch (e) { UI.sync(false); }
      }
    });
  }
};

/* ==========================================================================
   22. MEDIA PEMBELAJARAN — video, YouTube (series/playlist), gambar, PPTX,
       dokumen, dan link aplikasi. Disimpan sebagai JSON pada kolom `media`.
   ========================================================================== */
const MEDIA_TIPE = {
  youtube: { t: 'YouTube / Playlist', i: 'play',   w: 'crimson', unggah: false },
  video:   { t: 'Video',               i: 'video',  w: 'violet',  unggah: 'video/*' },
  gambar:  { t: 'Gambar',              i: 'image',  w: 'emerald', unggah: 'image/*' },
  pptx:    { t: 'PowerPoint (PPTX)',   i: 'slides', w: 'amber',   unggah: '.ppt,.pptx,.pps,.ppsx,.odp' },
  dokumen: { t: 'Dokumen',             i: 'file',   w: 'primary', unggah: '.pdf,.doc,.docx,.xls,.xlsx' },
  link:    { t: 'Link Aplikasi / Situs', i: 'app',  w: 'sky',     unggah: false }
};

const Media = {
  draft: [], _lihat: [],

  parse(v) {
    if (Array.isArray(v)) return v;
    try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  },

  /** Mengembalikan JSON media dari editor (item kosong dibuang). */
  ambil() {
    const a = this.draft.map(m => {
      const x = Object.assign({}, m);
      if (x.url) { x.url = String(x.url).trim(); if (!/^https?:\/\//i.test(x.url)) x.url = 'https://' + x.url; }
      return x;
    }).filter(m => m.url || m.fileId);
    return a.length ? JSON.stringify(a) : '';
  },

  editor(v, judul) {
    this.draft = this.parse(v).map(x => Object.assign({}, x));
    return `<div class="media-ed mt4">
      <div class="row between mb3"><b class="t-title">${ico('play')} ${esc(judul)}</b>
        <span class="t-sm muted">Opsional • dapat lebih dari satu</span></div>
      <div class="chip-row mb3">${Object.keys(MEDIA_TIPE).map(k => `
        <button type="button" class="btn btn-ghost btn-sm" onclick="Media.tambah('${k}')">${ico(MEDIA_TIPE[k].i)} ${esc(MEDIA_TIPE[k].t)}</button>`).join('')}
      </div>
      <div id="mediaList">${this._daftar()}</div>
      <p class="hint">YouTube: tempel tautan video atau tautan playlist (untuk video berseri). Berkas video, gambar, dan PPTX diunggah ke Google Drive sekolah
        (maks. ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB per berkas).</p>
    </div>`;
  },

  _daftar() {
    if (!this.draft.length) return `<div class="t-sm muted" style="padding:10px 0">Belum ada media. Pilih jenis media di atas untuk menambahkan.</div>`;
    return this.draft.map((m, i) => {
      const t = MEDIA_TIPE[m.tipe] || MEDIA_TIPE.link;
      return `<div class="media-row">
        <div class="stat-ico bg-${t.w}" style="width:34px;height:34px">${ico(t.i)}</div>
        <div class="media-in">
          <input class="inp" placeholder="Judul (mis. Episode ${i + 1})" value="${esc(m.judul || '')}" oninput="Media.set(${i},'judul',this.value)" aria-label="Judul media ${i + 1}">
          ${m.fileId ? `<div class="t-sm muted">${ico('cloud')} ${esc(m.nama || 'Berkas Drive')} • ${esc(t.t)}</div>`
            : `<input class="inp" id="mediaUrl${i}" placeholder="${m.tipe === 'youtube' ? 'https://youtu.be/… atau https://youtube.com/playlist?list=…' : 'https://…'}"
                 value="${esc(m.url || '')}" oninput="Media.set(${i},'url',this.value)" aria-label="Tautan media ${i + 1}">`}
        </div>
        <button type="button" class="row-act del" onclick="Media.hapus(${i})" title="Hapus media" aria-label="Hapus media">${ico('trash')}</button>
      </div>`;
    }).join('');
  },

  set(i, k, v) { if (this.draft[i]) this.draft[i][k] = v; },
  hapus(i) { this.draft.splice(i, 1); this._ulang(); },
  _ulang() { const el = document.getElementById('mediaList'); if (el) el.innerHTML = this._daftar(); },

  tambah(tipe) {
    const t = MEDIA_TIPE[tipe]; if (!t) return;
    if (!t.unggah) {
      this.draft.push({ tipe, judul: '', url: '' }); this._ulang();
      setTimeout(() => { const el = document.getElementById('mediaUrl' + (this.draft.length - 1)); if (el) el.focus(); }, 30);
      return;
    }
    Berkas.pilih('Media Pembelajaran', d => {
      this.draft.push({ tipe, judul: String(d.fileName).replace(/\.[^.]+$/, ''), fileId: d.fileId, nama: d.fileName, mime: d.mimeType });
      this._ulang();
    }, t.unggah);
  },

  ytId(u) {
    const m = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/i.exec(String(u || ''));
    return m ? m[1] : '';
  },
  ytList(u) { const m = /[?&]list=([\w-]+)/i.exec(String(u || '')); return m ? m[1] : ''; },

  embed(m) {
    const bingkai = src => `<div class="media-frame"><iframe src="${esc(src)}" title="${esc(m.judul || 'Media')}" loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
    if (m.tipe === 'youtube') {
      const id = this.ytId(m.url), list = this.ytList(m.url);
      if (id || list) return bingkai(`https://www.youtube-nocookie.com/embed/${id || 'videoseries'}?rel=0${list ? '&list=' + encodeURIComponent(list) : ''}`);
    }
    if (m.fileId) return bingkai(`https://drive.google.com/file/d/${encodeURIComponent(m.fileId)}/preview`);
    return `<div class="alert a-info">${ico(m.tipe === 'link' ? 'app' : 'link')}<div>
        <b>${esc(m.judul || 'Tautan')}</b><br><span class="t-sm wrap-anywhere">${esc(m.url || '')}</span>
        <div class="mt3"><a class="btn btn-primary btn-sm" href="${esc(m.url || '#')}" target="_blank" rel="noopener">
          ${ico('link')} ${m.tipe === 'link' ? 'Buka Aplikasi' : 'Buka Tautan'}</a></div></div></div>`;
  },

  tombol(v, entitas, id) {
    const n = this.parse(v).length;
    return n ? `<button class="btn btn-soft btn-sm" onclick="Media.lihat('${entitas}','${jsq(id)}')">${ico('play')} Media (${n})</button>` : '';
  },

  /** Penampil media dalam modal (tidak membuka tab baru, kecuali link aplikasi). */
  lihat(entitas, id) {
    const r = T(entitas).find(x => x.id === id); if (!r) return;
    const items = this.parse(r.media);
    this._lihat = items;
    const info = entitas === 'Tugas'
      ? `<div class="alert a-info mb4">${ico('book')}<div><b>${esc(r.mapel)} • ${esc(r.kelas)}</b> — tenggat ${tgl(r.tenggat, true)}<br>
           <span style="white-space:pre-line">${esc(r.deskripsi || '')}</span></div></div>`
      : (r.deskripsi ? `<p class="t-sm muted" style="margin:0 0 14px;line-height:1.6">${esc(r.deskripsi)}</p>` : '');
    UI.modal({
      judul: r.judul || 'Materi Pembelajaran', lebar: 'wide',
      sub: items.length ? `${items.length} media pembelajaran` : 'Belum ada media',
      isi: info + (items.length ? `<div id="mediaPlayer">${this.embed(items[0])}</div>
        <div class="col mt4" style="gap:8px">${items.map((m, i) => {
          const t = MEDIA_TIPE[m.tipe] || MEDIA_TIPE.link;
          return `<button class="list-row media-pick ${i === 0 ? 'on' : ''}" style="width:100%;text-align:left" onclick="Media.putar(${i})">
            <div class="stat-ico bg-${t.w}" style="width:32px;height:32px">${ico(t.i)}</div>
            <div class="body"><b>${i + 1}. ${esc(m.judul || t.t)}</b><small>${esc(t.t)}</small></div>${ico('play', 'muted')}</button>`;
        }).join('')}</div>` : ''),
      aksi: `${r.fileId ? `<button class="btn btn-ghost" onclick="Berkas.pratinjau('${jsq(r.fileId)}','${jsq(r.judul)}')">${ico('file')} Berkas Utama</button>` : ''}
             <button class="btn btn-primary" onclick="UI.tutup()">Tutup</button>`
    });
  },

  putar(i) {
    const m = this._lihat[i]; if (!m) return;
    const el = document.getElementById('mediaPlayer'); if (el) el.innerHTML = this.embed(m);
    document.querySelectorAll('.media-pick').forEach((b, j) => b.classList.toggle('on', j === i));
  }
};


window.__ealjBerkas = (window.__ealjBerkas || []).concat('JS2d-Unduhan-Logo-Media');
