/* Blok JS2e-Impor — bagian dari JavaScript2.html */
/* ==========================================================================
   23. IMPOR OTOMATIS DARI WORD / EXCEL / CSV / GAMBAR
   Alur: pilih berkas -> server membaca isi (konversi Google Drive) ->
   kolom dipetakan otomatis -> pratinjau dapat disunting -> simpan massal.
   ========================================================================== */
const normKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const Tanggal = {
  BLN: { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 },
  pad: n => String(n).padStart(2, '0'),
  iso(y, m, d) {
    y = num(y); m = num(m); d = num(d);
    if (y < 100) y += 2000;
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return '';
    const t = new Date(y, m - 1, d);
    return t.getMonth() === m - 1 ? `${y}-${this.pad(m)}-${this.pad(d)}` : '';
  },
  tahunDefault() {
    const ta = String(App.konfig.TAHUN_AJARAN || '').match(/(\d{4})\s*\/\s*(\d{4})/);
    return ta ? [num(ta[1]), num(ta[2])] : [new Date().getFullYear(), new Date().getFullYear()];
  },
  /** Mengurai teks tanggal tunggal atau rentang. Hasil: { mulai, selesai } dalam YYYY-MM-DD. */
  urai(teks) {
    const s = String(teks || '').toLowerCase()
      .replace(/s\.?\s?d\.?|s\/d|sampai( dengan)?|hingga|until|–|—/g, ' - ').replace(/\s+/g, ' ').trim();
    if (!s) return { mulai: '', selesai: '' };
    const hasil = [];
    /* ISO & numerik: 2025-07-14 | 14/07/2025 | 14-07-25 | 14.07.2025 */
    const reNum = /(\d{4})-(\d{1,2})-(\d{1,2})|(?<!\d)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?!\d)/g;
    let m;
    while ((m = reNum.exec(s))) {
      if (m[1]) hasil.push(this.iso(m[1], m[2], m[3]));
      else {
        let a = num(m[4]), b = num(m[5]);
        if (b > 12 && a <= 12) [a, b] = [b, a];          // format bulan/tanggal (AS)
        hasil.push(this.iso(m[6], b, a));
      }
    }
    if (hasil.filter(Boolean).length) {
      const h = hasil.filter(Boolean);
      return { mulai: h[0], selesai: h[1] || h[0] };
    }
    /* Teks: "14 Juli 2025", "14 - 18 Juli 2025", "28 Juli - 1 Agustus 2025", "Senin, 3 Maret 2025" */
    const re = /(?<!\d)(\d{1,2})(?!\d)\s*(?:([a-z]{3,})\.?)?\s*(\d{4})?/g, tok = [];
    while ((m = re.exec(s))) {
      const bl = m[2] ? this.BLN[m[2].slice(0, 3)] : 0;
      if (m[2] && !bl) continue;
      tok.push({ d: num(m[1]), b: bl, y: m[3] ? num(m[3]) : 0 });
    }
    if (!tok.length) return { mulai: '', selesai: '' };
    for (let i = tok.length - 2; i >= 0; i--) {           // isi bulan/tahun dari token berikutnya
      if (!tok[i].b) tok[i].b = tok[i + 1].b;
      if (!tok[i].y) tok[i].y = tok[i + 1].y;
    }
    const [y1, y2] = this.tahunDefault();
    const iso = t => t.b ? this.iso(t.y || (t.b >= 7 ? y1 : y2), t.b, t.d) : '';
    const a = iso(tok[0]), b = tok[1] ? iso(tok[1]) : '';
    return { mulai: a, selesai: b && b >= a ? b : a };
  },
  jam(teks) {
    const m = /(\d{1,2})[.:](\d{2})/.exec(String(teks || ''));
    return m ? `${this.pad(Math.min(23, num(m[1])))}:${m[2]}` : '';
  },
  rentangJam(teks) {
    const m = /(\d{1,2})[.:](\d{2})\s*(?:-|–|s\.?d\.?|sampai)?\s*(\d{1,2})[.:](\d{2})/.exec(String(teks || ''));
    return m ? [`${this.pad(m[1])}:${m[2]}`, `${this.pad(m[3])}:${m[4]}`] : ['', ''];
  }
};

const Impor = {
  cfg: null, baris: [], sumber: null,

  /**
   * cfg = { judul, sub, entitas, kolom:[{k,t,tipe,lebar,opsi}], wajib:[k], terima, info, opsiHtml,
   *         urai(tabel, sumber) -> rows, templat(format), simpan(rows), cekDuplikat(row) }
   */
  buka(cfg) {
    this.cfg = cfg; this.baris = []; this.sumber = null;
    UI.modal({
      judul: cfg.judul, sub: cfg.sub || '', lebar: 'wide',
      isi: `${cfg.info ? `<div class="alert a-info mb4">${ico('info')}<div>${cfg.info}</div></div>` : ''}
        ${cfg.opsiHtml || ''}
        <button class="drop" style="width:100%" type="button" onclick="Impor.pilih()">
          ${ico('upload')}<b>Klik untuk memilih berkas</b>
          <small>${esc(cfg.terimaLabel || 'Excel (.xlsx), Word (.docx), atau CSV')} • maks. ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB</small>
        </button>
        ${cfg.templat ? `<div class="row-tight mt3">
          <span class="t-sm muted">Belum punya format?</span>
          <button class="btn btn-ghost btn-sm" onclick="Impor.cfg.templat('xlsx')">${ico('download')} Templat Excel</button>
          <button class="btn btn-ghost btn-sm" onclick="Impor.cfg.templat('docx')">${ico('download')} Templat Word</button></div>` : ''}
        <div id="imporArea" class="mt4"></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
             <button class="btn btn-primary hide" id="imporSimpan" onclick="Impor.simpan()">${ico('save')} Simpan ke Aplikasi</button>`
    });
  },

  pilih() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = this.cfg.terima || '.xlsx,.xls,.docx,.doc,.csv,.ods,.odt'; inp.style.display = 'none';
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) this.baca(f); };
    document.body.appendChild(inp); inp.click();
  },

  baca(file) {
    const maxMb = num(App.konfig.MAX_UPLOAD_MB) || 10;
    if (file.size > maxMb * 1024 * 1024) return Toast.bad('Berkas terlalu besar', `Maksimal ${maxMb} MB.`);
    const area = document.getElementById('imporArea');
    const gambar = /^image\//.test(file.type) || /\.pdf$/i.test(file.name);
    area.innerHTML = `<div class="center" style="padding:30px 0"><span class="spin lg"></span>
      <div class="t-sm muted mt3">${gambar ? 'Membaca teks dari gambar (OCR Google Drive)…' : 'Membaca isi berkas…'} ${esc(file.name)}</div></div>`;
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        UI.sync(true);
        const r = await api('apiBacaBerkasTabel', App.token, file.name, file.type, fr.result);
        UI.sync(false);
        if (!r.success) { area.innerHTML = `<div class="alert a-bad">${ico('alert')}<div>${esc(r.message)}</div></div>`; return; }
        this.sumber = r.data;
        this.olah(0);
      } catch (e) {
        UI.sync(false);
        area.innerHTML = `<div class="alert a-bad">${ico('alert')}<div>${esc(e.message)}</div></div>`;
      }
    };
    fr.readAsDataURL(file);
  },

  /** Tabel dari teks OCR: kolom dipisah tab, ≥2 spasi, atau garis tegak. */
  tabelDariTeks(teks) {
    return String(teks || '').split(/\r?\n/).map(b => b.trim()).filter(Boolean)
      .map(b => b.split(/\t|\s{2,}|\s*\|\s*/).map(x => x.trim()).filter(x => x !== ''));
  },

  olah(idx) {
    const d = this.sumber || {}, area = document.getElementById('imporArea');
    let tabel = (d.tabel || []).slice();
    if (!tabel.length && d.teks) tabel = [{ nama: 'Teks hasil baca', data: this.tabelDariTeks(d.teks) }];
    if (!tabel.length) { area.innerHTML = `<div class="alert a-warn">${ico('alert')}<div>Tidak ditemukan tabel atau teks yang dapat dibaca pada berkas ini.</div></div>`; return; }
    if (idx === undefined || idx === null || !tabel[idx]) {
      idx = 0; tabel.forEach((t, i) => { if (t.data.length > tabel[idx].data.length) idx = i; });
    }
    this._tabel = tabel; this._idx = idx;
    let rows = [];
    try { rows = this.cfg.urai(tabel[idx].data, d) || []; } catch (e) { console.error(e); }
    this.baris = rows.map(r => Object.assign({ _ok: true }, r));
    if (this.cfg.cekDuplikat) this.baris.forEach(r => { r._dup = this.cfg.cekDuplikat(r); });
    this.pratinjau();
  },

  _valid(r) { return (this.cfg.wajib || []).every(k => String(r[k] || '').trim() !== ''); },

  pratinjau() {
    const area = document.getElementById('imporArea'), c = this.cfg, tabel = this._tabel || [];
    const ok = this.baris.filter(r => r._ok && this._valid(r)).length;
    const salah = this.baris.filter(r => !this._valid(r)).length;
    const btn = document.getElementById('imporSimpan');
    if (btn) { btn.classList.toggle('hide', !this.baris.length); btn.innerHTML = `${ico('save')} Simpan ${ok} Baris`; btn.disabled = !ok; }
    const inp = (r, i, k) => {
      const f = c.kolom.find(x => x.k === k) || {}, v = r[k] === undefined ? '' : r[k];
      const bad = (c.wajib || []).includes(k) && String(v).trim() === '' ? 'bad' : '';
      if (f.opsi) return `<select class="sel ${bad}" style="min-height:32px;padding:4px 26px 4px 8px;font-size:12.5px" onchange="Impor.set(${i},'${k}',this.value)">
          <option value=""></option>${f.opsi.map(o => `<option ${String(o) === String(v) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
      return `<input class="inp ${bad}" type="${f.tipe || 'text'}" value="${esc(v)}" style="min-height:32px;padding:4px 8px;font-size:12.5px;min-width:${f.lebar || '110px'}"
          oninput="Impor.set(${i},'${k}',this.value)">`;
    };
    area.innerHTML = `
      ${tabel.length > 1 ? `<div class="field"><label for="imporTabel">Tabel / sheet yang dibaca</label>
        <select class="sel" id="imporTabel" onchange="Impor.olah(+this.value)">${tabel.map((t, i) =>
          `<option value="${i}" ${i === this._idx ? 'selected' : ''}>${esc(t.nama)} (${t.data.length} baris)</option>`).join('')}</select></div>` : ''}
      ${this.sumber && this.sumber.ocr ? `<div class="alert a-warn mb3">${ico('alert')}<div><b>Hasil dari gambar dibaca dengan OCR.</b>
        Ketelitian bergantung pada kejelasan foto; periksa dan perbaiki setiap baris di bawah sebelum menyimpan.
        Untuk hasil paling akurat gunakan berkas Excel atau Word.</div></div>` : ''}
      <div class="row between mb3">
        <div class="row-tight"><span class="pill p-emerald no-dot">${ok} siap disimpan</span>
          ${salah ? `<span class="pill p-crimson no-dot">${salah} belum lengkap</span>` : ''}
          ${this.baris.some(r => r._dup) ? `<span class="pill p-amber no-dot">${this.baris.filter(r => r._dup).length} ${esc(c.labelDup || 'sudah ada (akan diperbarui)')}</span>` : ''}</div>
        <button class="btn btn-ghost btn-sm" onclick="Impor.tambahBaris()">${ico('plus')} Tambah Baris</button>
      </div>
      ${this.baris.length ? `<div class="tbl-wrap" style="max-height:52vh;overflow:auto"><table class="tbl imp-tbl"><thead><tr>
          <th style="width:36px"><input type="checkbox" class="cb" checked onchange="Impor.semua(this.checked)" aria-label="Pilih semua"></th>
          ${c.kolom.map(k => `<th>${esc(k.t)}${(c.wajib || []).includes(k.k) ? ' *' : ''}</th>`).join('')}<th></th></tr></thead><tbody>
          ${this.baris.map((r, i) => `<tr class="${r._dup ? 'dup-row' : ''}">
            <td><input type="checkbox" class="cb" ${r._ok ? 'checked' : ''} onchange="Impor.pilihBaris(${i},this.checked)" aria-label="Pilih baris ${i + 1}"></td>
            ${c.kolom.map(k => `<td>${inp(r, i, k.k)}</td>`).join('')}
            <td><button class="row-act del" onclick="Impor.hapusBaris(${i})" title="Buang baris" aria-label="Buang baris">${ico('x')}</button></td></tr>`).join('')}
        </tbody></table></div>`
        : `<div class="alert a-warn">${ico('alert')}<div>Tidak ada baris yang dikenali dari berkas. Pastikan baris pertama tabel berisi judul kolom
             seperti pada templat, atau tambahkan baris secara manual.</div></div>`}`;
  },

  set(i, k, v) {
    const r = this.baris[i]; if (!r) return;
    r[k] = v;
    if (this.cfg.saatUbah) this.cfg.saatUbah(r, k);
    clearTimeout(this._t); this._t = setTimeout(() => this._ringkas(), 250);
  },
  _ringkas() {
    const ok = this.baris.filter(r => r._ok && this._valid(r)).length;
    const btn = document.getElementById('imporSimpan');
    if (btn) { btn.innerHTML = `${ico('save')} Simpan ${ok} Baris`; btn.disabled = !ok; }
  },
  pilihBaris(i, on) { if (this.baris[i]) this.baris[i]._ok = on; this._ringkas(); },
  semua(on) { this.baris.forEach(r => r._ok = on); this.pratinjau(); },
  hapusBaris(i) { this.baris.splice(i, 1); this.pratinjau(); },
  tambahBaris() { this.baris.push(Object.assign({ _ok: true }, this.cfg.barisBaru ? this.cfg.barisBaru() : {})); this.pratinjau(); },

  async simpan() {
    const rows = this.baris.filter(r => r._ok);
    const kurang = rows.filter(r => !this._valid(r));
    if (kurang.length) return Toast.warn('Belum lengkap', `${kurang.length} baris terpilih masih kosong pada kolom bertanda *.`);
    if (!rows.length) return Toast.warn('Tidak ada data', 'Centang minimal satu baris.');
    const btn = document.getElementById('imporSimpan');
    const bersih = rows.map(r => { const o = {}; Object.keys(r).forEach(k => { if (k[0] !== '_') o[k] = r[k]; }); return o; });
    if (this.cfg.simpan) return this.cfg.simpan(bersih);          // pengolah khusus (mis. impor nilai ke draf)
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Menyimpan…'; }
    try {
      UI.sync(true);
      let total = 0;
      for (let i = 0; i < bersih.length; i += 150) {
        const r = await api('apiSimpan', App.token, this.cfg.entitas, bersih.slice(i, i + 150));
        if (!r.success) throw new Error(r.message);
        total += num(r.data.baru) + num(r.data.diperbarui);
      }
      UI.sync(false); UI.tutup();
      Toast.ok('Impor berhasil', `${total} data ${this.cfg.label || ''} tersimpan dan langsung tampil di aplikasi.`);
      await Boot.segarkan(false);
      if (this.cfg.setelah) this.cfg.setelah();
    } catch (e) {
      UI.sync(false);
      if (btn) { btn.disabled = false; btn.innerHTML = `${ico('save')} Coba Simpan Lagi`; }
      if (String(e.message) !== 'SESSION_EXPIRED') Toast.bad('Gagal menyimpan', e.message);
    }
  },

  /** Mencari baris judul kolom (10 baris teratas) lalu memetakan kolom memakai alias. */
  petakan(data, alias) {
    let terbaik = { idx: -1, skor: 0, peta: {} };
    data.slice(0, 10).forEach((row, ri) => {
      const peta = {}; let skor = 0;
      row.forEach((sel, ci) => {
        const n = normKey(sel); if (!n) return;
        Object.keys(alias).some(k => {
          if (peta[k] !== undefined) return false;
          if (alias[k].some(a => n === normKey(a) || (normKey(a).length > 3 && n.indexOf(normKey(a)) === 0))) { peta[k] = ci; skor++; return true; }
          return false;
        });
      });
      if (skor > terbaik.skor) terbaik = { idx: ri, skor, peta };
    });
    return terbaik;
  }
};

/* ---------- Kalender akademik: impor & unduh ---------- */
const KATEGORI_KAL = ['Asesmen', 'Rapat', 'Kegiatan', 'Libur', 'Administrasi', 'Ekstrakurikuler'];
const WARNA_KAL = { Asesmen: 'violet', Rapat: 'amber', Kegiatan: 'emerald', Libur: 'crimson', Administrasi: 'primary', Ekstrakurikuler: 'emerald' };
function tebakKategori(teks, judul) {
  const t = (String(teks || '') + ' ' + String(judul || '')).toLowerCase();
  const pas = KATEGORI_KAL.find(k => k.toLowerCase() === String(teks || '').trim().toLowerCase());
  if (pas) return pas;
  if (/libur|cuti|hari raya|idul|natal|nyepi|waisak|imlek|tahun baru|kemerdekaan|maulid|isra|wafat|kenaikan/.test(t)) return 'Libur';
  if (/asesmen|ujian|ulangan|asts|asas|pts|pas|sumatif|anbk|akm|tka|try ?out|penilaian/.test(t)) return 'Asesmen';
  if (/rapat|koordinasi|musyawarah|kkg|mgmp/.test(t)) return 'Rapat';
  if (/ekskul|ekstrakurikuler|pramuka|lomba/.test(t)) return 'Ekstrakurikuler';
  if (/rapor|raport|administrasi|pendaftaran|ppdb|spmb|batas|pembagian|daftar ulang/.test(t)) return 'Administrasi';
  return 'Kegiatan';
}

Object.assign(Kalender, {
  KOLOM_UNDUH: [
    { t: 'Tanggal Mulai', k: 'tanggalMulai' }, { t: 'Tanggal Selesai', k: 'tanggalSelesai' },
    { t: 'Nama Kegiatan', k: 'judul' }, { t: 'Kategori', k: 'kategori' },
    { t: 'Jam Mulai', k: 'jamMulai' }, { t: 'Jam Selesai', k: 'jamSelesai' },
    { t: 'Tempat', k: 'tempat' }, { t: 'Penanggung Jawab', k: 'pembuat' }, { t: 'Keterangan', k: 'deskripsi' }
  ],

  unduh() { Ekspor.pilih('Kalender_Akademik', sortBy(T('Kalender'), 'tanggalMulai'), this.KOLOM_UNDUH, 'Kalender Akademik'); },

  impor() {
    if (!['admin', 'pimpinan'].includes(App.user.peran)) return Toast.warn('Akses ditolak', 'Hanya admin dan pimpinan yang dapat mengimpor kalender.');
    const ada = {};
    T('Kalender').forEach(k => { ada[normKey(k.judul) + '|' + k.tanggalMulai] = k.id; });
    Impor.buka({
      judul: 'Impor Kalender Akademik', entitas: 'Kalender', label: 'agenda',
      sub: 'Unggah kalender dari Word atau Excel — agenda langsung terisi ke aplikasi.',
      info: `Berkas cukup berisi tabel dengan kolom <b>Tanggal</b> dan <b>Nama Kegiatan</b> (kolom lain opsional:
             Tanggal Selesai, Kategori, Jam, Tempat, Keterangan). Tanggal boleh ditulis <b>14/07/2025</b>, <b>14 Juli 2025</b>,
             atau rentang <b>14 – 18 Juli 2025</b>. Kategori & warna ditebak otomatis bila kosong.`,
      terima: '.xlsx,.xls,.ods,.docx,.doc,.odt,.csv',
      kolom: [
        { k: 'tanggalMulai', t: 'Tgl Mulai', tipe: 'date', lebar: '135px' },
        { k: 'tanggalSelesai', t: 'Tgl Selesai', tipe: 'date', lebar: '135px' },
        { k: 'judul', t: 'Nama Kegiatan', lebar: '220px' },
        { k: 'kategori', t: 'Kategori', opsi: KATEGORI_KAL },
        { k: 'jamMulai', t: 'Jam', tipe: 'time', lebar: '96px' },
        { k: 'tempat', t: 'Tempat', lebar: '130px' },
        { k: 'deskripsi', t: 'Keterangan', lebar: '180px' }
      ],
      wajib: ['tanggalMulai', 'judul'],
      barisBaru: () => ({ kategori: 'Kegiatan', status: 'mendatang', warna: 'emerald', pembuat: App.user.nama }),
      cekDuplikat: r => {
        const id = ada[normKey(r.judul) + '|' + r.tanggalMulai];
        if (id) r.id = id;
        return !!id;
      },
      saatUbah: (r, k) => { if (k === 'kategori') r.warna = WARNA_KAL[r.kategori] || 'primary'; },
      urai: data => {
        const p = Impor.petakan(data, {
          tanggalMulai: ['tanggal mulai', 'tgl mulai', 'mulai', 'tanggal', 'tgl', 'hari/tanggal', 'hari tanggal', 'waktu pelaksanaan', 'waktu', 'date', 'pelaksanaan'],
          tanggalSelesai: ['tanggal selesai', 'tgl selesai', 'selesai', 'sampai', 'akhir', 'sd'],
          judul: ['nama kegiatan', 'kegiatan', 'agenda', 'acara', 'uraian kegiatan', 'jenis kegiatan', 'nama agenda', 'event'],
          kategori: ['kategori', 'jenis'],
          jamMulai: ['jam mulai', 'jam', 'pukul'],
          jamSelesai: ['jam selesai'],
          tempat: ['tempat', 'lokasi'],
          pembuat: ['penanggung jawab', 'pj', 'pic', 'pelaksana'],
          deskripsi: ['keterangan', 'deskripsi', 'catatan', 'ket']
        });
        if (p.idx < 0 || p.peta.judul === undefined || p.peta.tanggalMulai === undefined) {
          /* Tanpa judul kolom: kolom berisi tanggal = tanggal, kolom teks terpanjang = kegiatan. */
          return data.map(row => {
            const iT = row.findIndex(c => Tanggal.urai(c).mulai);
            if (iT < 0) return null;
            const sisa = row.map((c, i) => i === iT || /^\d+\.?$/.test(c) ? '' : c);
            const judul = sisa.reduce((a, b) => String(b).length > String(a).length ? b : a, '');
            const t = Tanggal.urai(row[iT]);
            return judul ? Kalender._rek({ judul, tanggalMulai: t.mulai, tanggalSelesai: t.selesai }) : null;
          }).filter(Boolean);
        }
        const v = (row, k) => p.peta[k] !== undefined ? String(row[p.peta[k]] || '').trim() : '';
        let terakhir = null;
        return data.slice(p.idx + 1).map(row => {
          const judul = v(row, 'judul');
          const t = Tanggal.urai(v(row, 'tanggalMulai'));
          const s = v(row, 'tanggalSelesai') ? Tanggal.urai(v(row, 'tanggalSelesai')).mulai : '';
          if (!judul && !t.mulai) return null;
          /* Sel tanggal yang digabung (merge) di Word/Excel: pakai tanggal baris sebelumnya. */
          const mulai = t.mulai || (terakhir ? terakhir.tanggalMulai : '');
          const rek = Kalender._rek({
            judul, tanggalMulai: mulai, tanggalSelesai: s || t.selesai || mulai,
            kategori: tebakKategori(v(row, 'kategori'), judul),
            jamMulai: Tanggal.jam(v(row, 'jamMulai')), jamSelesai: Tanggal.jam(v(row, 'jamSelesai')) || Tanggal.rentangJam(v(row, 'jamMulai'))[1],
            tempat: v(row, 'tempat'), pembuat: v(row, 'pembuat') || App.user.nama, deskripsi: v(row, 'deskripsi')
          });
          terakhir = rek;
          return rek;
        }).filter(Boolean);
      },
      templat: f => Ekspor.unduh('Templat_Kalender_Akademik', [
        { tanggalMulai: '2025-07-14', tanggalSelesai: '2025-07-16', judul: 'Masa Pengenalan Lingkungan Sekolah (MPLS)', kategori: 'Kegiatan', jamMulai: '07:00', jamSelesai: '11:00', tempat: 'Lapangan Sekolah', pembuat: 'Waka Kesiswaan', deskripsi: '' },
        { tanggalMulai: '2025-08-17', tanggalSelesai: '2025-08-17', judul: 'Upacara HUT Kemerdekaan RI', kategori: 'Kegiatan', jamMulai: '07:00', jamSelesai: '09:00', tempat: 'Lapangan Sekolah', pembuat: 'Kepala Sekolah', deskripsi: '' },
        { tanggalMulai: '2025-09-22', tanggalSelesai: '2025-09-26', judul: 'Asesmen Sumatif Tengah Semester (ASTS)', kategori: 'Asesmen', jamMulai: '', jamSelesai: '', tempat: 'Ruang Kelas', pembuat: 'Waka Kurikulum', deskripsi: '' }
      ], this.KOLOM_UNDUH, f, 'Templat Kalender Akademik'),
      setelah: () => Nav.invalidate('kalender', 'dashboard')
    });
  },

  _rek(o) {
    const kat = o.kategori || tebakKategori('', o.judul);
    return Object.assign({
      kategori: kat, warna: WARNA_KAL[kat] || 'primary',
      status: (o.tanggalSelesai || o.tanggalMulai) && (o.tanggalSelesai || o.tanggalMulai) < hariIni() ? 'selesai' : 'mendatang',
      pembuat: App.user.nama, tempat: '', deskripsi: '', jamMulai: '', jamSelesai: ''
    }, o, { kategori: kat, warna: WARNA_KAL[kat] || 'primary' });
  }
});

/* ---------- Jadwal pelajaran: impor (Word / Excel / gambar) & unduh ---------- */
const HARI_SEKOLAH = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
function namaHari(t) {
  const s = normKey(t).replace('jumat', 'jumat');
  return HARI_SEKOLAH.find(h => s.indexOf(normKey(h)) === 0 || (normKey(h) === 'jumat' && /^jum/.test(s))) || '';
}

Object.assign(Jadwal, {
  KOLOM_UNDUH: [
    { t: 'Hari', k: 'hari' }, { t: 'Jam Ke', k: 'jamKe' }, { t: 'Jam Mulai', k: 'jamMulai' }, { t: 'Jam Selesai', k: 'jamSelesai' },
    { t: 'Kelas', k: 'kelas' }, { t: 'Mata Pelajaran', k: 'mapel' }, { t: 'Guru', k: 'guruNama' }, { t: 'Ruang', k: 'ruang' }
  ],

  unduh() {
    const urut = HARI_SEKOLAH.reduce((o, h, i) => (o[h] = i, o), {});
    const data = T('Jadwal').filter(j => !Jadwal.kelas || j.kelas === Jadwal.kelas)
      .slice().sort((a, b) => (urut[a.hari] - urut[b.hari]) || (num(a.jamKe) - num(b.jamKe)));
    Ekspor.pilih('Jadwal_Pelajaran_' + String(Jadwal.kelas || 'Semua').replace(/\s+/g, '_'), data, this.KOLOM_UNDUH,
      'Jadwal Pelajaran ' + (Jadwal.kelas || ''));
  },

  /** Mencocokkan nama guru di sel jadwal dengan akun guru terdaftar. */
  _guru(teks) {
    const t = String(teks || '').trim(); if (!t) return '';
    const n = normKey(t.replace(/^(bu|bpk|pak|ibu|ust|ustadz|ustadzah|ustazah|mr|mrs|ms)\.?\s+/i, ''));
    const g = T('Pengguna').filter(p => ['guru', 'admin', 'pimpinan'].includes(p.peran) && n.length >= 3 && normKey(p.nama).indexOf(n) >= 0);
    return g.length === 1 ? g[0].nama : t;
  },

  /** "Matematika / Bu Ani", "IPAS (Pak Budi)", atau dua baris -> { mapel, guru } */
  _sel(teks) {
    const s = String(teks || '').trim();
    let m = /^(.+?)\s*\((.+)\)\s*$/.exec(s);
    if (m) return { mapel: m[1].trim(), guru: this._guru(m[2]) };
    const bag = s.split(/\n|\s+\/\s+|\s+-\s+|\s+–\s+/).map(x => x.trim()).filter(Boolean);
    return { mapel: bag[0] || '', guru: bag[1] ? this._guru(bag.slice(1).join(' ')) : '' };
  },

  impor() {
    if (!['admin', 'pimpinan'].includes(App.user.peran)) return Toast.warn('Akses ditolak', 'Hanya admin dan pimpinan yang dapat mengimpor jadwal.');
    const kelasOpsi = Array.from(new Set(Tbl.opsiUnik(T('Murid'), 'kelas').concat(Tbl.opsiUnik(T('Jadwal'), 'kelas'))));
    const ada = {};
    T('Jadwal').forEach(j => { ada[[j.kelas, j.hari, String(j.jamKe)].join('|')] = j.id; });
    Impor.buka({
      judul: 'Impor Jadwal Pelajaran', entitas: 'Jadwal', label: 'jadwal',
      sub: 'Unggah jadwal dari Excel, Word, atau foto/gambar — isian jadwal langsung terisi.',
      info: `Dua bentuk tabel dikenali otomatis:<br>
        • <b>Daftar</b>: kolom Hari, Jam Ke, Jam Mulai, Jam Selesai, Kelas, Mata Pelajaran, Guru, Ruang.<br>
        • <b>Kisi mingguan</b> (seperti jadwal di papan kelas): baris = jam pelajaran, kolom = Senin–Jumat/Sabtu,
          isi sel = mapel (boleh ditambah nama guru di baris kedua atau dalam kurung). Pilih kelasnya di bawah.<br>
        Baris istirahat/sholat dilewati otomatis. Jadwal yang sudah ada pada kelas, hari, dan jam yang sama akan diperbarui.`,
      opsiHtml: `<div class="field"><label for="imporKelas">Kelas untuk jadwal berbentuk kisi mingguan</label>
          <input class="inp" id="imporKelas" list="imporKelasDl" value="${esc(Jadwal.kelas || '')}" placeholder="Contoh: 1A"
            oninput="Impor.sumber && Impor.olah(Impor._idx)">
          <datalist id="imporKelasDl">${kelasOpsi.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
          <p class="hint">Diabaikan bila berkas berbentuk daftar yang sudah memuat kolom Kelas.</p></div>`,
      terima: '.xlsx,.xls,.ods,.docx,.doc,.odt,.csv,image/*,.pdf',
      terimaLabel: 'Excel (.xlsx), Word (.docx), CSV, gambar (.jpg/.png), atau PDF',
      kolom: [
        { k: 'hari', t: 'Hari', opsi: HARI_SEKOLAH },
        { k: 'jamKe', t: 'Jam Ke', lebar: '60px' },
        { k: 'jamMulai', t: 'Mulai', tipe: 'time', lebar: '96px' },
        { k: 'jamSelesai', t: 'Selesai', tipe: 'time', lebar: '96px' },
        { k: 'kelas', t: 'Kelas', lebar: '80px' },
        { k: 'mapel', t: 'Mata Pelajaran', lebar: '170px' },
        { k: 'guruNama', t: 'Guru', lebar: '170px' },
        { k: 'ruang', t: 'Ruang', lebar: '90px' }
      ],
      wajib: ['hari', 'jamKe', 'kelas', 'mapel'],
      barisBaru: () => ({ kelas: (document.getElementById('imporKelas') || {}).value || Jadwal.kelas || '',
                          tahunAjaran: App.konfig.TAHUN_AJARAN || '', semester: App.konfig.SEMESTER || '' }),
      cekDuplikat: r => {
        const id = ada[[r.kelas, r.hari, String(r.jamKe)].join('|')];
        if (id) r.id = id; else delete r.id;
        return !!id;
      },
      saatUbah: (r, k) => { if (['kelas', 'hari', 'jamKe'].includes(k)) Impor.cfg.cekDuplikat(r); },
      urai: data => Jadwal._urai(data, (document.getElementById('imporKelas') || {}).value || ''),
      templat: f => Ekspor.unduh('Templat_Jadwal_Pelajaran', [
        { hari: 'Senin', jamKe: '1', jamMulai: '07:00', jamSelesai: '07:35', kelas: '1A', mapel: 'Upacara / Pembiasaan', guruNama: 'Wali Kelas', ruang: 'Lapangan' },
        { hari: 'Senin', jamKe: '2', jamMulai: '07:35', jamSelesai: '08:10', kelas: '1A', mapel: 'Pendidikan Agama Islam', guruNama: 'Nama Guru', ruang: 'Kelas 1A' },
        { hari: 'Senin', jamKe: '3', jamMulai: '08:10', jamSelesai: '08:45', kelas: '1A', mapel: 'Matematika', guruNama: 'Nama Guru', ruang: 'Kelas 1A' }
      ], this.KOLOM_UNDUH, f, 'Templat Jadwal Pelajaran'),
      setelah: () => Nav.invalidate('jadwal', 'dashboard')
    });
  },

  _urai(data, kelasPilih) {
    const TA = App.konfig.TAHUN_AJARAN || '', SMT = App.konfig.SEMESTER || '';
    const jeda = /^(istirahat|ishoma|isoma|sholat|shalat|break|rehat|makan)/i;
    /* --- Bentuk kisi: cari baris yang memuat ≥3 nama hari --- */
    let iKepala = -1, kolHari = {};
    data.slice(0, 12).forEach((row, ri) => {
      if (iKepala >= 0) return;
      const peta = {};
      row.forEach((c, ci) => { const h = namaHari(c); if (h && String(c).trim().length <= 12) peta[ci] = h; });
      if (Object.keys(peta).length >= 3) { iKepala = ri; kolHari = peta; }
    });
    if (iKepala >= 0) {
      const kolLain = data[iKepala].map((c, ci) => ci).filter(ci => kolHari[ci] === undefined);
      const out = []; let urut = 0;
      data.slice(iKepala + 1).forEach(row => {
        const info = kolLain.map(ci => String(row[ci] || '')).join(' ');
        const isi = Object.keys(kolHari).map(ci => String(row[ci] || '').trim());
        if (!isi.some(Boolean)) return;
        if (isi.filter(Boolean).every(x => jeda.test(x)) || jeda.test(info.trim())) return;
        urut++;
        const [mulai, selesai] = Tanggal.rentangJam(info);
        const jk = (/(?:^|\s)(\d{1,2})(?:\s|$|\.)/.exec(info.replace(/\d{1,2}[.:]\d{2}/g, ' ')) || [])[1] || String(urut);
        Object.keys(kolHari).forEach(ci => {
          const sel = String(row[ci] || '').trim();
          if (!sel || jeda.test(sel) || /^[-–—]+$/.test(sel)) return;
          const s = this._sel(sel);
          out.push({ hari: kolHari[ci], jamKe: jk, jamMulai: mulai, jamSelesai: selesai, kelas: kelasPilih,
                     mapel: s.mapel, guruNama: s.guru, ruang: '', tahunAjaran: TA, semester: SMT });
        });
      });
      return out;
    }
    /* --- Bentuk daftar --- */
    const p = Impor.petakan(data, {
      hari: ['hari', 'day'], jamKe: ['jam ke', 'jamke', 'jp', 'ke', 'jam pelajaran'],
      jamMulai: ['jam mulai', 'mulai'], jamSelesai: ['jam selesai', 'selesai'], waktu: ['waktu', 'pukul', 'jam'],
      kelas: ['kelas', 'rombel', 'rombongan belajar'], mapel: ['mata pelajaran', 'mapel', 'pelajaran', 'mata pelajaran/kegiatan'],
      guruNama: ['guru', 'nama guru', 'pengajar', 'guru pengampu', 'pengampu'], ruang: ['ruang', 'ruangan', 'tempat']
    });
    if (p.idx < 0 || p.peta.mapel === undefined) return [];
    const v = (row, k) => p.peta[k] !== undefined ? String(row[p.peta[k]] || '').trim() : '';
    let hariAkhir = '';
    return data.slice(p.idx + 1).map(row => {
      const hari = namaHari(v(row, 'hari')) || hariAkhir;      // sel hari yang digabung (merge)
      hariAkhir = hari;
      const mapel = v(row, 'mapel');
      if (!mapel || jeda.test(mapel)) return null;
      const rj = Tanggal.rentangJam(v(row, 'waktu'));
      const s = this._sel(mapel);
      return {
        hari, jamKe: v(row, 'jamKe').replace(/[^\d]/g, '') || v(row, 'jamKe'),
        jamMulai: Tanggal.jam(v(row, 'jamMulai')) || rj[0], jamSelesai: Tanggal.jam(v(row, 'jamSelesai')) || rj[1],
        kelas: v(row, 'kelas') || kelasPilih, mapel: s.mapel,
        guruNama: v(row, 'guruNama') ? this._guru(v(row, 'guruNama')) : s.guru,
        ruang: v(row, 'ruang'), tahunAjaran: TA, semester: SMT
      };
    }).filter(Boolean);
  }
});


window.__ealjBerkas = (window.__ealjBerkas || []).concat('JS2e-Impor');
