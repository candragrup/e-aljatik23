/* ==========================================================================
   E-ALJATIK — Mesin SPA sisi klien
   4 Prinsip Instant UX:
   1) SPA murni  : navigasi 0 ms (tampil/sembunyikan section, tanpa RTT)
   2) Optimistic : DOM & localStorage diperbarui seketika, server menyusul
   3) Cache      : snapshot localStorage -> warm boot instan; cache server
   4) Batch      : satu panggilan komposit memuat seluruh data peran
   ========================================================================== */

'use strict';

/* --------------------------------------------------------------------------
   1. STATE GLOBAL
   -------------------------------------------------------------------------- */
const App = {
  token   : null,
  user    : null,
  konfig  : {},
  sekolah : {},
  db      : {},          // seluruh tabel hasil bootstrap
  view    : 'dashboard',
  siap    : {},          // penanda view yang sudah dirender (render sekali)
  sinkron : false,
  offline : false,
  tampil  : false        // true setelah kerangka aplikasi dirender
};

const KEY = { token: 'ealj_token', snap: 'ealj_snapshot', tema: 'ealj_tema', view: 'ealj_view', gcid: 'ealj_gcid' };

const Simpan = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k)    { try { localStorage.removeItem(k); } catch (e) {} if (k === KEY.snap && typeof Gudang !== 'undefined') Gudang.hapus(); }
};

/* v2.1 — Gudang snapshot di IndexedDB: kapasitas besar & penulisan asinkron
   sehingga menyimpan data ribuan baris tidak membuat layar tersendat. */
const Gudang = {
  _db: null,
  buka() {
    if (this._db) return this._db;
    this._db = new Promise((ok, gagal) => {
      try {
        const r = indexedDB.open('ealjatik', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => gagal(r.error);
      } catch (e) { gagal(e); }
    });
    return this._db;
  },
  async _op(mode, fn) {
    const db = await this.buka();
    return new Promise((ok, gagal) => {
      const tx = db.transaction('kv', mode), st = tx.objectStore('kv'), q = fn(st);
      tx.oncomplete = () => ok(q && q.result);
      tx.onerror = () => gagal(tx.error);
    });
  },
  async ambil() {
    try { return (await this._op('readonly', s => s.get('snap'))) || null; }
    catch (e) { return Simpan.get(KEY.snap, null); }
  },
  simpan(v) {
    return this._op('readwrite', s => s.put(v, 'snap'))
      .then(() => { try { localStorage.removeItem(KEY.snap); } catch (e) {} })
      .catch(() => Simpan.set(KEY.snap, v));
  },
  hapus() { return this._op('readwrite', s => s.delete('snap')).catch(() => {}); }
};

/* v2.1 — penjadwal saat peramban senggang (fallback setTimeout). */
const senggang = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 40));

/* v2.1 — membuka tabel format ringkas {k:[kolom], b:[[nilai]]} menjadi array objek. */
function bukaTabel(t) {
  if (!t || Array.isArray(t)) return t || [];
  const k = t.k || [], n = k.length;
  return (t.b || []).map(row => { const o = {}; for (let i = 0; i < n; i++) if (row[i] !== null) o[k[i]] = row[i]; return o; });
}
function bukaData(d) {
  if (d && d.ringkas) { const t = {}; Object.keys(d.tabel || {}).forEach(n => { t[n] = bukaTabel(d.tabel[n]); }); d.tabel = t; d.ringkas = false; }
  return d;
}

/* --------------------------------------------------------------------------
   2. JEMBATAN SERVER — v2.0: fetch() ke REST API Google Apps Script
      Menggantikan jembatan lama HtmlService. Bentuk panggilan tetap rpc('apiNama', ...args)
      sehingga seluruh modul lain tidak perlu diubah.
      Content-Type text/plain WAJIB: mencegah preflight CORS yang ditolak GAS.
   -------------------------------------------------------------------------- */
const API_URL = String((window.EALJ_CONFIG && window.EALJ_CONFIG.API_URL) || '').trim();

async function rpc(fn, ...args) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(API_URL) || /GANTI_/.test(API_URL)) {
    throw new Error('Alamat API belum diatur. Isi API_URL di berkas js/config.js dengan URL /exec dari Apps Script.');
  }
  let res;
  try {
    res = await fetch(API_URL, {
      method : 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body   : JSON.stringify({ fn: fn, args: args }),
      redirect: 'follow'
    });
  } catch (e) {
    throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
  }
  if (!res.ok) throw new Error('Server membalas dengan status ' + res.status + '.');
  const teks = await res.text();
  let data;
  try { data = JSON.parse(teks); }
  catch (e) {
    throw new Error('Balasan server bukan JSON. Pastikan deployment Apps Script diatur "Siapa saja (Anyone)" dan URL berakhiran /exec.');
  }
  if (data && typeof data === 'object' && data.__galat !== undefined) throw new Error(String(data.__galat));
  return data;
}

/** Panggilan API standar: menangani sesi kedaluwarsa & kegagalan jaringan. */
async function api(fn, ...args) {
  try {
    const res = await rpc(fn, ...args);
    App.offline = false;
    if (res && res.code === 'SESSION_EXPIRED') {
      Toast.warn('Sesi berakhir', 'Silakan masuk kembali untuk melanjutkan.');
      Auth.keluarPaksa();
      throw new Error('SESSION_EXPIRED');
    }
    return res;
  } catch (e) {
    if (String(e.message) !== 'SESSION_EXPIRED') App.offline = true;
    throw e;
  }
}

/* Sinkronisasi latar (fire & forget) — UI tidak pernah menunggu. */
function syncBg(fn, ...args) {
  UI.sync(true);
  api(fn, ...args)
    .then(r => { if (r && !r.success) Toast.bad('Sinkronisasi gagal', r.message); })
    .catch(e => { if (String(e.message) !== 'SESSION_EXPIRED') Toast.warn('Tertunda', 'Perubahan akan dikirim ulang saat koneksi pulih.'); })
    .finally(() => UI.sync(false));
}


/* v2.0 — Pemuat Google Identity Services (dipakai hanya saat tombol Google ditekan). */
const GSI = {
  _janji: null,
  muat() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (this._janji) return this._janji;
    this._janji = new Promise((ok, gagal) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => { this._janji = null; gagal(new Error('Layanan Google tidak dapat dimuat.')); };
      document.head.appendChild(s);
    });
    return this._janji;
  },
  minta(clientId) {
    return new Promise((ok, gagal) => {
      const klien = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: r => (r && r.access_token) ? ok(r.access_token) : gagal(new Error((r && r.error) || 'Tidak ada token dari Google.')),
        error_callback: e => gagal(new Error(e && e.type === 'popup_closed' ? 'Jendela Google ditutup.' : 'Popup Google diblokir atau gagal.'))
      });
      klien.requestAccessToken();
    });
  }
};

/** Menampilkan tombol Google hanya bila Client ID sudah diatur admin. */
function aturTombolSSO() {
  const ada = !!Simpan.get(KEY.gcid, '');
  const murid = typeof Auth !== 'undefined' && Auth.jenis === 'murid';
  ['btnSSO', 'authDiv'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.toggle('hide', murid || !ada); });
}

/* --------------------------------------------------------------------------
   3. UTILITAS
   -------------------------------------------------------------------------- */
const esc = s => String(s === null || s === undefined ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Escape untuk string JavaScript yang berada di dalam atribut HTML (onclick). */
const jsq = v => esc(String(v === null || v === undefined ? '' : v)
  .replace(/\\/g, '\\\\').replace(/'/g, '\\u0027').replace(/"/g, '\\u0022'));

const ico = (n, cls = '', sz = '') =>
  `<svg class="${cls}" ${sz ? `width="${sz}" height="${sz}"` : ''} aria-hidden="true"><use href="#ic-${n}"/></svg>`;

const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const fmt = n => num(n).toLocaleString('id-ID');
const fmt1 = n => num(n).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (a, b) => b ? Math.round((a / b) * 1000) / 10 : 0;

const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const BULAN_P = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

function tgl(s, panjang) {
  if (!s) return '-';
  const d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s);
  if (isNaN(d)) return esc(s);
  return panjang
    ? `${d.getDate()} ${BULAN_P[d.getMonth()]} ${d.getFullYear()}`
    : `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}
function tglJam(s) {
  if (!s) return '-';
  const d = new Date(s); if (isNaN(d)) return esc(s);
  return `${d.getDate()} ${BULAN[d.getMonth()]}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
function hariIni() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function namaHariIni() { return HARI[new Date().getDay()]; }
function selisihHari(s) {
  if (!s) return null;
  const d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s);
  if (isNaN(d)) return null;
  const k = new Date(); k.setHours(0,0,0,0);
  return Math.round((d - k) / 86400000);
}
function ukuran(b) {
  b = num(b); if (!b) return '-';
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(0) + ' KB';
  if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB';
  return (b / 1073741824).toFixed(2) + ' GB';
}
function inisial(n) {
  const p = String(n || '?').replace(/^(Dra?|Drs|Hj|H|Ir|Prof)\.?\s+/i, '').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
}
function rupiah(v) { return 'Rp ' + num(v).toLocaleString('id-ID'); }
const uid = () => 'x' + Math.random().toString(36).slice(2, 10);
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function sortBy(arr, k, turun) {
  return arr.slice().sort((a, b) => {
    const x = a[k], y = b[k];
    const nx = parseFloat(x), ny = parseFloat(y);
    let r = (!isNaN(nx) && !isNaN(ny)) ? nx - ny : String(x).localeCompare(String(y), 'id');
    return turun ? -r : r;
  });
}
function kelompok(arr, k) {
  const o = {}; arr.forEach(r => { const v = r[k] || '-'; (o[v] = o[v] || []).push(r); }); return o;
}
const T = n => App.db[n] || [];

/** Warna semantik berdasarkan teks status — konsisten di seluruh modul. */
function warnaStatus(s) {
  const v = String(s || '').toLowerCase();
  if (/hadir|aktif|tuntas|selesai|sah|terverifikasi|disahkan|teratasi|sangat baik|normal|lengkap|terbit|siaga|aman|stok aman|surplus/.test(v)) return 'emerald';
  if (/sakit|izin|menunggu|peninjauan|proses|pengerjaan|draf|dijadwalkan|mendatang|perhatian|verifikasi|istirahat|antrean|berjalan/.test(v)) return 'amber';
  if (/alpa|remedial|kritis|darurat|nonaktif|gagal|kadaluarsa|tinggi|peringatan|belum|terlambat|rusak|butuh/.test(v)) return 'crimson';
  if (/asesmen|skrining|ujian|analitik|pindah|lulus|rahasia|dispensasi/.test(v)) return 'violet';
  return 'slate';
}
/** Huruf pertama dikapitalkan agar status dari basis data tampil rapi. */
const kapital = v => String(v === null || v === undefined ? '' : v).replace(/^[a-z\u00e0-\u00ff]/, c => c.toUpperCase());
const pil = (s, extra = '') => `<span class="pill p-${warnaStatus(s)} ${extra}">${esc(kapital(s) || '-')}</span>`;

/* --------------------------------------------------------------------------
   4. UI — toast, modal, rail, tema
   -------------------------------------------------------------------------- */
const Toast = {
  tampil(jenis, judul, pesan, ms = 4200) {
    const el = document.createElement('div');
    const map = { ok: 'check-circle', bad: 'x-circle', warn: 'alert', info: 'info' };
    el.className = 'toast ' + jenis;
    el.innerHTML = `${ico(map[jenis] || 'info')}<div style="min-width:0"><b>${esc(judul)}</b>${pesan ? `<small>${esc(pesan)}</small>` : ''}</div>`;
    el.onclick = () => Toast.tutup(el);
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => Toast.tutup(el), ms);
  },
  tutup(el) {
    if (!el || !el.parentNode) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 210);
  },
  ok  (j, p) { this.tampil('ok', j, p); },
  bad (j, p) { this.tampil('bad', j, p, 6000); },
  warn(j, p) { this.tampil('warn', j, p, 5000); },
  info(j, p) { this.tampil('info', j, p); }
};

const UI = {
  _fokusSebelum: null,

  modal({ judul, sub = '', isi, aksi = '', lebar = '' }) {
    this._fokusSebelum = document.activeElement;
    document.getElementById('modalTitle').textContent = judul;
    const s = document.getElementById('modalSub');
    s.textContent = sub; s.style.display = sub ? 'block' : 'none';
    document.getElementById('modalBody').innerHTML = isi;
    document.getElementById('modalFoot').innerHTML = aksi;
    document.getElementById('modalFoot').style.display = aksi ? 'flex' : 'none';
    document.getElementById('modal').className = 'modal ' + lebar;
    document.getElementById('scrim').classList.add('on');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      const f = document.querySelector('#modalBody input:not([type=hidden]),#modalBody select,#modalBody textarea');
      if (f) f.focus();
    }, 60);
  },

  tutup() {
    document.getElementById('scrim').classList.remove('on');
    document.body.style.overflow = '';
    if (this._fokusSebelum && this._fokusSebelum.focus) this._fokusSebelum.focus();
  },

  scrimClick(e) { if (e.target.id === 'scrim') UI.tutup(); },

  konfirmasi({ judul, pesan, tombol = 'Lanjutkan', bahaya = false, onYa }) {
    const id = uid();
    window['_k_' + id] = () => { UI.tutup(); delete window['_k_' + id]; onYa(); };
    UI.modal({
      judul, lebar: 'slim',
      isi: `<div class="alert ${bahaya ? 'a-bad' : 'a-warn'}">${ico(bahaya ? 'alert' : 'info')}<div>${pesan}</div></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn ${bahaya ? 'btn-danger' : 'btn-primary'}" onclick="_k_${id}()">${esc(tombol)}</button>`
    });
  },

  rail(buka) {
    document.getElementById('rail').classList.toggle('open', buka);
    document.getElementById('railScrim').classList.toggle('on', buka);
  },

  tema(paksa) {
    const kini = document.documentElement.getAttribute('data-theme');
    const baru = paksa || (kini === 'dark' ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', baru);
    document.getElementById('temaIcon').setAttribute('href', baru === 'dark' ? '#ic-sun' : '#ic-moon');
    Simpan.set(KEY.tema, baru);
    if (!paksa) Grafik.gambarUlang();
  },

  sync(on) {
    App.sinkron = on;
    document.getElementById('syncBar').classList.toggle('on', on);
  },

  /** Kerangka pemuatan agar tidak pernah tampil layar kosong. */
  skeleton(n = 4) {
    return `<div class="grid g4 mb5">${Array(n).fill('<div class="sk sk-card"></div>').join('')}</div>
            <div class="card card-pad"><div class="sk sk-line" style="width:40%;height:18px"></div>
            ${Array(6).fill('<div class="sk sk-line"></div>').join('')}</div>`;
  },

  kosong(judul, pesan, aksi = '') {
    return `<div class="empty">${ico('box')}<b>${esc(judul)}</b><p>${esc(pesan)}</p>${aksi ? `<div class="mt4">${aksi}</div>` : ''}</div>`;
  }
};

/* Tutup modal / laci dengan tombol Escape (aksesibilitas keyboard) */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (document.getElementById('scrim').classList.contains('on')) UI.tutup();
    else UI.rail(false);
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const s = document.getElementById('globalSearch');
    if (s) s.focus();
  }
});

/* --------------------------------------------------------------------------
   5. GRAFIK SVG — digambar sendiri, tanpa pustaka eksternal
   -------------------------------------------------------------------------- */
const PALET = ['#1E40AF', '#10B981', '#8B5CF6', '#F59E0B', '#DC2626', '#0EA5E9', '#64748B', '#EC4899'];

const Grafik = {
  daftar: {},

  /** Grafik garis + area, mendukung banyak seri. */
  garis(id, labels, seri, opt = {}) {
    this.daftar[id] = { tipe: 'garis', labels, seri, opt };
    return this._garis(id, labels, seri, opt);
  },
  _garis(id, labels, seri, opt) {
    const W = 760, H = opt.tinggi || 240, P = { t: 18, r: 14, b: 30, l: 38 };
    const semua = seri.flatMap(s => s.data.map(num));
    let max = Math.max(...semua, 1), min = opt.mulaiNol ? 0 : Math.min(...semua, max);
    const pad = (max - min) * 0.18 || 5;
    max = Math.ceil((max + pad) / 5) * 5; min = Math.max(0, Math.floor((min - pad) / 5) * 5);
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const X = i => P.l + (labels.length > 1 ? (i / (labels.length - 1)) * iw : iw / 2);
    const Y = v => P.t + ih - ((num(v) - min) / (max - min || 1)) * ih;

    let g = '';
    for (let i = 0; i <= 4; i++) {
      const y = P.t + (ih / 4) * i, v = Math.round(max - ((max - min) / 4) * i);
      g += `<line class="grid-line" x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke-dasharray="3 5"/>
            <text class="axis-lbl" x="${P.l - 8}" y="${y + 3.5}" text-anchor="end">${v}</text>`;
    }

    let body = '';
    seri.forEach((s, si) => {
      const c = s.warna || PALET[si % PALET.length];
      const pts = s.data.map((v, i) => `${X(i)},${Y(v)}`);
      const d = 'M' + pts.join(' L');
      if (opt.area !== false && s.area !== false) {
        body += `<path class="area" d="${d} L${X(s.data.length - 1)},${P.t + ih} L${X(0)},${P.t + ih} Z" fill="${c}"/>`;
      }
      body += `<path class="ln" d="${d}" stroke="${c}"/>`;
      s.data.forEach((v, i) => {
        body += `<circle class="pt" cx="${X(i)}" cy="${Y(v)}" r="${i === s.data.length - 1 ? 4.5 : 3.2}" fill="${c}">
                   <title>${esc(labels[i])} — ${esc(s.nama)}: ${fmt1(v)}</title></circle>`;
      });
    });

    const step = Math.max(1, Math.ceil(labels.length / 7));
    const sumbu = labels.map((l, i) => i % step === 0 || i === labels.length - 1
      ? `<text class="axis-lbl" x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>` : '').join('');

    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img"
              aria-label="Grafik garis ${esc(opt.judul || '')}">${g}${body}${sumbu}</svg>`;
  },

  /** Grafik donat + legenda angka (tidak bergantung warna saja). */
  donat(id, data, opt = {}) {
    this.daftar[id] = { tipe: 'donat', data, opt };
    return this._donat(id, data, opt);
  },
  _donat(id, data, opt) {
    const total = data.reduce((a, b) => a + num(b.nilai), 0) || 1;
    const R = 62, SR = 44, C = 80;
    let sudut = -Math.PI / 2, path = '';
    data.forEach((d, i) => {
      const bagian = (num(d.nilai) / total) * Math.PI * 2;
      if (bagian <= 0) return;
      const a2 = sudut + bagian, besar = bagian > Math.PI ? 1 : 0;
      const p = (r, a) => `${(C + r * Math.cos(a)).toFixed(2)},${(C + r * Math.sin(a)).toFixed(2)}`;
      path += `<path d="M${p(R, sudut)} A${R},${R} 0 ${besar},1 ${p(R, a2)} L${p(SR, a2)} A${SR},${SR} 0 ${besar},0 ${p(SR, sudut)} Z"
                 fill="${d.warna || PALET[i % PALET.length]}" opacity=".94">
                 <title>${esc(d.nama)}: ${fmt1(d.nilai)} (${pct(d.nilai, total)}%)</title></path>`;
      sudut = a2;
    });
    const legend = data.map((d, i) => `
      <div class="legend-i">
        <span class="sw" style="background:${d.warna || PALET[i % PALET.length]}"></span>
        <span class="nm">${esc(d.nama)}</span>
        <span class="vl num">${d.teks !== undefined ? esc(d.teks) : fmt1(d.nilai)}</span>
      </div>`).join('');

    return `<div class="donut-wrap">
        <svg class="chart" viewBox="0 0 160 160" style="max-width:190px" role="img"
             aria-label="Grafik donat ${esc(opt.judul || '')}">${path}</svg>
        <div class="donut-mid"><b>${esc(opt.tengah || fmt(total))}</b><small>${esc(opt.label || 'Total')}</small></div>
      </div>
      <div class="legend">${legend}</div>`;
  },

  /** Grafik batang vertikal dengan garis ambang batas. */
  batang(id, data, opt = {}) {
    this.daftar[id] = { tipe: 'batang', data, opt };
    return this._batang(id, data, opt);
  },
  _batang(id, data, opt) {
    const W = opt.lebar || 360, H = opt.tinggi || 210, P = { t: 32, r: 10, b: 32, l: 10 };
    const max = Math.max(...data.map(d => num(d.nilai)), num(opt.ambang) || 0, 1) * 1.12;
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const lebar = Math.min(44, (iw / data.length) * 0.56);

    let body = '';
    data.forEach((d, i) => {
      const x = P.l + (iw / data.length) * (i + 0.5) - lebar / 2;
      const h = Math.max(2, (num(d.nilai) / max) * ih), y = P.t + ih - h;
      body += `<rect class="bar-r" x="${x}" y="${y}" width="${lebar}" height="${h}" rx="5"
                 fill="${d.warna || (d.aktif ? '#10B981' : '#1E40AF')}" opacity="${d.redup ? .28 : 1}">
                 <title>${esc(d.nama)}: ${fmt1(d.nilai)}</title></rect>
               <text class="axis-lbl" x="${x + lebar / 2}" y="${y - 7}" text-anchor="middle"
                 style="font-size:9.5px;font-weight:700;fill:${d.aktif ? '#10B981' : 'var(--on-surface-variant)'}">${fmt1(d.nilai)}${opt.satuan || ''}</text>
               <text class="axis-lbl" x="${x + lebar / 2}" y="${H - 10}" text-anchor="middle"
                 style="${d.aktif ? 'font-weight:700;fill:var(--primary)' : ''}">${esc(d.nama)}</text>`;
    });

    if (opt.ambang) {
      const y = P.t + ih - (num(opt.ambang) / max) * ih;
      body += `<line x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke="#DC2626" stroke-width="1.4" stroke-dasharray="5 4"/>
               <text class="axis-lbl" x="${P.l}" y="${Math.max(11, y - 7)}" text-anchor="start" style="fill:#DC2626;font-weight:700">
                 ${esc(opt.ambangLabel || ('Ambang ' + opt.ambang))}</text>`;
    }
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img"
              aria-label="Grafik batang ${esc(opt.judul || '')}">${body}</svg>`;
  },

  /** Menggambar ulang seluruh grafik saat tema berganti. */
  gambarUlang() {
    Object.keys(this.daftar).forEach(id => {
      const el = document.getElementById(id), c = this.daftar[id];
      if (!el || !c) return;
      el.innerHTML = c.tipe === 'garis' ? this._garis(id, c.labels, c.seri, c.opt)
                   : c.tipe === 'donat' ? this._donat(id, c.data, c.opt)
                   : this._batang(id, c.data, c.opt);
    });
  }
};

/* --------------------------------------------------------------------------
   6. KOMPONEN TABEL UNIVERSAL
   Pencarian, penyaringan, pengurutan, paginasi, dan pilih-banyak dikerjakan
   100% di sisi klien -> seluruh interaksi terasa seketika (0 RTT).
   -------------------------------------------------------------------------- */
const Tbl = {
  reg: {},

  /**
   * opt = { id, data, kolom:[{k,t,cls,w,r}], cari:[field], filter:[{k,label,opsi}],
   *         perHal, pilih:bool, aksiBaris:fn, aksiMassal:fn, kosong:{judul,pesan},
   *         urut:field, turun:bool, barisCls:fn, catatan:string }
   */
  html(opt) {
    const s = Object.assign({
      hal: 1, q: '', fval: {}, sel: new Set(), perHal: 8,
      urutK: opt.urut || null, turun: !!opt.turun
    }, opt);
    this.reg[opt.id] = s;
    return `<div id="${opt.id}" class="tbl-host">${this._isi(opt.id)}</div>`;
  },

  _saring(id) {
    const s = this.reg[id];
    let d = (s.data || []).slice();
    if (s.q && s.cari && s.cari.length) {
      const q = s.q.toLowerCase();
      d = d.filter(r => s.cari.some(k => String(r[k] || '').toLowerCase().includes(q)));
    }
    Object.keys(s.fval).forEach(k => {
      const v = s.fval[k];
      if (v) d = d.filter(r => String(r[k] || '') === v);
    });
    if (s.urutK) d = sortBy(d, s.urutK, s.turun);
    return d;
  },

  _isi(id) {
    const s = this.reg[id];
    const data = this._saring(id);
    const total = data.length;
    const maxHal = Math.max(1, Math.ceil(total / s.perHal));
    if (s.hal > maxHal) s.hal = maxHal;
    const mulai = (s.hal - 1) * s.perHal;
    const hal = data.slice(mulai, mulai + s.perHal);

    /* --- baris kendali: pencarian + penyaring --- */
    let kendali = '';
    if (s.cari || s.filter) {
      kendali = `<div class="row mb4" style="gap:10px">
        ${s.cari ? `<div class="search" style="max-width:300px;flex:1">
            ${ico('search')}<label class="sr" for="${id}-q">Cari data</label>
            <input id="${id}-q" type="search" placeholder="${esc(s.cariLabel || 'Cari data…')}"
              value="${esc(s.q)}" oninput="Tbl.cari('${id}',this.value)">
          </div>` : ''}
        ${(s.filter || []).map(f => `
          <select class="sel" style="max-width:190px;min-height:38px" aria-label="${esc(f.label)}"
                  onchange="Tbl.filter('${id}','${f.k}',this.value)">
            <option value="">${esc(f.label)}</option>
            ${f.opsi.map(o => `<option value="${esc(o)}" ${s.fval[f.k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
          </select>`).join('')}
        ${(s.q || Object.values(s.fval).some(Boolean)) ? `
          <button class="btn btn-ghost btn-sm" onclick="Tbl.reset('${id}')">${ico('x')} Reset</button>` : ''}
        <span class="right t-sm muted num">${fmt(total)} data</span>
      </div>`;
    }

    /* --- bilah aksi massal --- */
    let massal = '';
    if (s.pilih && s.sel.size) {
      massal = `<div class="bulk-bar">${ico('check-circle')}
        <b class="num">${s.sel.size}</b> data terpilih
        <span class="right row-tight">${s.aksiMassal ? s.aksiMassal(Array.from(s.sel)) : ''}
          <button class="btn btn-ghost btn-sm" onclick="Tbl.bersih('${id}')">Batalkan pilihan</button>
        </span></div>`;
    }

    if (!total) {
      return kendali + UI.kosong(
        (s.kosong && s.kosong.judul) || 'Belum ada data',
        (s.kosong && s.kosong.pesan) || 'Data akan tampil di sini setelah ditambahkan.');
    }

    const semuaTerpilih = hal.length > 0 && hal.every(r => s.sel.has(r.id));

    const thead = `<tr>
      ${s.pilih ? `<th style="width:38px"><input type="checkbox" class="cb" ${semuaTerpilih ? 'checked' : ''}
          onchange="Tbl.pilihHal('${id}',this.checked)" aria-label="Pilih semua baris di halaman ini"></th>` : ''}
      ${s.kolom.map(c => `<th class="${c.cls || ''}" style="${c.w ? `width:${c.w};` : ''}${c.k ? 'cursor:pointer' : ''}"
          ${c.k ? `onclick="Tbl.urut('${id}','${c.k}')" title="Urutkan menurut ${esc(c.t)}"` : ''}>
          ${esc(c.t)}${s.urutK === c.k ? (s.turun ? ' ↓' : ' ↑') : ''}</th>`).join('')}
      ${s.aksiBaris ? '<th style="width:96px;text-align:right">Aksi</th>' : ''}
    </tr>`;

    const tbody = hal.map(r => `
      <tr class="${s.barisCls ? s.barisCls(r) : ''}">
        ${s.pilih ? `<td><input type="checkbox" class="cb" ${s.sel.has(r.id) ? 'checked' : ''}
            onchange="Tbl.pilih('${id}','${esc(r.id)}',this.checked)" aria-label="Pilih baris"></td>` : ''}
        ${s.kolom.map(c => `<td class="${c.cls || ''}">${c.r ? c.r(r) : esc(r[c.k])}</td>`).join('')}
        ${s.aksiBaris ? `<td><div class="row-actions">${s.aksiBaris(r)}</div></td>` : ''}
      </tr>`).join('');

    const pager = maxHal > 1 ? `<div class="pager">
      <span class="t-sm muted">Menampilkan <b class="num">${mulai + 1}–${Math.min(mulai + s.perHal, total)}</b> dari <b class="num">${fmt(total)}</b></span>
      <div class="pager-nums">
        <button class="pg" onclick="Tbl.hal('${id}',${s.hal - 1})" ${s.hal === 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya">${ico('chev-left')}</button>
        ${this._nomor(id, s.hal, maxHal)}
        <button class="pg" onclick="Tbl.hal('${id}',${s.hal + 1})" ${s.hal === maxHal ? 'disabled' : ''} aria-label="Halaman berikutnya">${ico('chev-right')}</button>
      </div></div>` : `<div class="pager"><span class="t-sm muted">Total <b class="num">${fmt(total)}</b> data</span></div>`;

    return kendali + massal
      + `<div class="tbl-wrap"><table class="tbl"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`
      + pager + (s.catatan ? `<div class="t-sm muted mt3">${s.catatan}</div>` : '');
  },

  _nomor(id, kini, maks) {
    const out = [], tambah = n => out.push(
      `<button class="pg ${n === kini ? 'on' : ''}" onclick="Tbl.hal('${id}',${n})" ${n === kini ? 'aria-current="page"' : ''}>${n}</button>`);
    if (maks <= 7) { for (let i = 1; i <= maks; i++) tambah(i); }
    else {
      tambah(1);
      if (kini > 3) out.push('<span class="pg" style="pointer-events:none">…</span>');
      for (let i = Math.max(2, kini - 1); i <= Math.min(maks - 1, kini + 1); i++) tambah(i);
      if (kini < maks - 2) out.push('<span class="pg" style="pointer-events:none">…</span>');
      tambah(maks);
    }
    return out.join('');
  },

  ulang(id) { const el = document.getElementById(id); if (el) el.innerHTML = this._isi(id); },
  cari: debounce((id, v) => {
    const s = Tbl.reg[id]; if (!s) return;
    s.q = v; s.hal = 1; Tbl.ulang(id);
    const i = document.getElementById(id + '-q');
    if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }, 180),
  filter(id, k, v) { const s = this.reg[id]; s.fval[k] = v; s.hal = 1; this.ulang(id); },
  reset(id)  { const s = this.reg[id]; s.q = ''; s.fval = {}; s.hal = 1; this.ulang(id); },
  hal(id, n) { const s = this.reg[id]; s.hal = Math.max(1, n); this.ulang(id); },
  urut(id, k) { const s = this.reg[id]; if (!k) return; s.turun = s.urutK === k ? !s.turun : false; s.urutK = k; this.ulang(id); },
  pilih(id, rid, on) { const s = this.reg[id]; on ? s.sel.add(rid) : s.sel.delete(rid); this.ulang(id); },
  pilihHal(id, on) {
    const s = this.reg[id];
    const mulai = (s.hal - 1) * s.perHal;
    this._saring(id).slice(mulai, mulai + s.perHal).forEach(r => on ? s.sel.add(r.id) : s.sel.delete(r.id));
    this.ulang(id);
  },
  bersih(id) { this.reg[id].sel.clear(); this.ulang(id); },
  terpilih(id) { return Array.from(this.reg[id].sel); },
  perbarui(id, data) { const s = this.reg[id]; if (s) { s.data = data; this.ulang(id); } },
  opsiUnik(arr, k) { return Array.from(new Set(arr.map(r => String(r[k] || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id')); }
};

/* --------------------------------------------------------------------------
   7. PETA MENU & HAK AKSES NAVIGASI (sesuai matriks RBAC pada PRD)
   -------------------------------------------------------------------------- */
const MENU = [
  { grup: 'Utama', item: [
    { id: 'dashboard', t: 'Dashboard',          ico: 'dashboard', peran: '*' },
    { id: 'jadwal',    t: 'Jadwal & Tugas',     ico: 'schedule',  peran: '*' },
    { id: 'dokumen',   t: 'Dokumen Ajar',       ico: 'folder',    peran: ['admin','pimpinan','guru','murid'] }
  ]},
  { grup: 'Akademik', item: [
    { id: 'absensi',   t: 'Absensi',            ico: 'attend',    peran: ['admin','pimpinan','guru','murid'] },
    { id: 'nilai',     t: 'Nilai',              ico: 'grade',     peran: ['admin','pimpinan','guru','murid'] },
    { id: 'kalender',  t: 'Kalender Akademik',  ico: 'calendar',  peran: '*' },
    { id: 'ekskul',    t: 'Ekstrakurikuler',    ico: 'trophy',    peran: '*' }
  ]},
  { grup: 'Administrasi', item: [
    { id: 'profil',    t: 'Profil Sekolah',     ico: 'school',    peran: '*' },
    { id: 'murid',     t: 'Data Murid',         ico: 'users',     peran: ['admin','pimpinan','guru'] },
    { id: 'surat',     t: 'Surat Tugas',        ico: 'letter',    peran: ['admin','pimpinan','guru','karyawan'] },
    { id: 'catatan',   t: 'Catatan Siswa',      ico: 'note',      peran: ['admin','pimpinan','guru'] }
  ]},
  { grup: 'Kesehatan (UKS)', item: [
    /* v1.1 — 'uks' = Petugas / Karyawan UKS (kolom petugasUks pada akun) */
    { id: 'uks',       t: 'Layanan UKS',        ico: 'health',    peran: ['admin','pimpinan','uks'] },
    { id: 'obat',      t: 'Obat & Barang UKS',  ico: 'pill',      peran: ['admin','pimpinan','uks'] },
    { id: 'ddtk',      t: 'DDTK',               ico: 'ruler',     peran: ['admin','pimpinan','uks'] },
    { id: 'dinas',     t: 'Kunjungan Dinas',    ico: 'building',  peran: ['admin','pimpinan','uks'] }
  ]},
  { grup: 'Manajemen', item: [
    { id: 'aduan',     t: 'Aduan Kerusakan',    ico: 'wrench',    peran: ['admin','pimpinan','guru','karyawan'] },
    { id: 'evaluasi',  t: 'Evaluasi Kinerja',   ico: 'award',     peran: ['admin','pimpinan','guru','karyawan'] },
    { id: 'struktur',  t: 'Struktur Organisasi',ico: 'sitemap',   peran: ['admin','pimpinan','guru','karyawan'] },
    { id: 'akun',      t: 'Kelola Akun',        ico: 'shield',    peran: ['admin'] },
    { id: 'pengaturan',t: 'Pengaturan',         ico: 'settings',  peran: ['admin'] }
  ]}
];

const LABEL_PERAN = {
  admin: 'Administrator', pimpinan: 'Pimpinan Sekolah',
  guru: 'Guru Pengajar', karyawan: 'Karyawan / UKS', murid: 'Peserta Didik'
};

function boleh(peran, daftar) {
  if (daftar === '*' || daftar.indexOf(peran) >= 0) return true;
  return daftar.indexOf('uks') >= 0 && petugasUks(App.user);      // v1.1
}
/** v1.1 — Petugas / Karyawan UKS (ditetapkan admin di Kelola Akun). */
function petugasUks(u) {
  if (!u) return false;
  const f = String(u.petugasUks || '').toLowerCase();
  if (f === 'ya') return true;
  if (f === 'tidak') return false;
  return u.peran !== 'murid' && /uks|perawat/i.test(String(u.jabatan || ''));
}
/** v1.1 — Fase Kurikulum Merdeka SD: A (kelas 1–2), B (3–4), C (5–6). */
const FASE_OPSI = ['Fase A', 'Fase B', 'Fase C'];
function faseDariKelas(kelas) {
  const s = String(kelas || '').toUpperCase().replace(/KELAS/g, ' ').trim();
  if (/^X/.test(s) || /^(1[0-2]|[7-9])(?!\d)/.test(s)) return '';
  const m = /\b([1-6])/.exec(s);
  let n = m ? parseInt(m[1], 10) : 0;
  if (!n) {
    const r = /^(VI|V|IV|III|II|I)[A-F]?(?![A-Z])/.exec(s.replace(/^[^A-Z]+/, ''));
    n = r ? { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 }[r[1]] : 0;
  }
  return n ? (n <= 2 ? 'Fase A' : (n <= 4 ? 'Fase B' : 'Fase C')) : '';
}
function menuSaya() {
  const p = App.user ? App.user.peran : 'murid';
  return MENU.map(g => ({ grup: g.grup, item: g.item.filter(i => boleh(p, i.peran)) }))
             .filter(g => g.item.length);
}
function cariMenu(id) {
  for (const g of MENU) for (const i of g.item) if (i.id === id) return { ...i, grup: g.grup };
  return null;
}

/* --------------------------------------------------------------------------
   8. NAVIGASI SPA — 0 ms, tanpa reload, tanpa perubahan URL (aman di iframe)
   -------------------------------------------------------------------------- */
const Nav = {
  render() {
    document.getElementById('railNav').innerHTML = menuSaya().map(g => `
      <div class="nav-group"><span class="nav-group-label">${esc(g.grup)}</span></div>
      ${g.item.map(i => `
        <button class="nav-item" data-view="${i.id}" onclick="Nav.go('${i.id}')" type="button">
          ${ico(i.ico)}<span>${esc(i.t)}</span>
          <span class="nav-badge hide" id="badge-${i.id}"></span>
        </button>`).join('')}`).join('');
  },

  /** Satu-satunya cara berpindah halaman. Tidak pernah menyentuh window.location. */
  go(id) {
    const m = cariMenu(id);
    if (!m || !boleh(App.user.peran, m.peran)) {
      Toast.warn('Akses ditolak', 'Peran Anda tidak memiliki akses ke modul tersebut.');
      return;
    }

    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById('v-' + id);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === id));
    document.getElementById('crumbGroup').textContent = m.grup;
    document.getElementById('crumbNow').textContent   = m.t;
    document.title = m.t + ' — ' + ((App.konfig && App.konfig.APP_NAME) || 'E-Aljatik');

    App.view = id;
    Simpan.set(KEY.view, id);
    if (typeof Identitas !== 'undefined') Identitas.terapkan();
    UI.rail(false);
    document.querySelector('.canvas').scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

    /* Render sekali; kunjungan berikutnya sepenuhnya instan dari DOM. */
    if (!App.siap[id]) {
      if (target) target.innerHTML = UI.skeleton(4);
      requestAnimationFrame(() => {
        try {
          Views[id]();
          App.siap[id] = true;
        } catch (e) {
          if (target) target.innerHTML = UI.kosong('Gagal menampilkan modul', e.message);
          console.error('Render ' + id, e);
        }
      });
    }
  },

  /** Menandai view perlu dirender ulang setelah data berubah. */
  invalidate(...ids) {
    ids.forEach(id => {
      App.siap[id] = false;
      if (App.view === id) { Views[id](); App.siap[id] = true; }
    });
    this.pralatar();
  },

  /**
   * v2.1 — PRA-RENDER: saat peramban senggang, menu lain digambar satu per satu
   * di latar (tersembunyi). Saat menu diklik, tampilannya sudah siap -> 0 ms.
   */
  pralatar() {
    const gen = this._gen = (this._gen || 0) + 1;
    const antre = menuSaya().flatMap(g => g.item.map(i => i.id))
      .filter(id => Views[id] && id !== App.view && !App.siap[id]);
    const langkah = dl => {
      if (gen !== this._gen || !App.tampil) return;
      while (antre.length) {
        const id = antre.shift();
        if (App.siap[id] || id === App.view) continue;
        try { Views[id](); App.siap[id] = true; } catch (e) { console.warn('Pra-render ' + id, e); }
        if (!dl || !dl.timeRemaining || dl.timeRemaining() < 8) break;
      }
      if (antre.length) senggang(langkah);
    };
    senggang(langkah);
  },

  /** v2.1 — aman menggambar ulang view aktif? (tidak ada modal/isian yang sedang dipakai) */
  amanGambar() {
    if (document.getElementById('scrim').classList.contains('on')) return false;
    const a = document.activeElement, v = document.getElementById('v-' + App.view);
    if (a && v && v.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
    if (App.view === 'nilai' && typeof Nilai !== 'undefined' && Nilai._kotor) return false;
    return true;
  },

  /**
   * v2.1 — setelah data baru tiba: gambar ulang view aktif TANPA kerangka loading
   * dan tanpa melompat ke atas; menu lain disiapkan ulang di latar.
   */
  segarkanLembut() {
    App.siap = {};
    const id = App.view;
    if (Views[id] && this.amanGambar()) {
      const c = document.querySelector('.canvas'), st = c ? c.scrollTop : 0, wy = window.scrollY;
      try { Views[id](); App.siap[id] = true; } catch (e) { console.error('Render ' + id, e); }
      if (c) c.scrollTop = st;
      window.scrollTo(0, wy);
    }
    this.pralatar();
  },

  lencana() {
    const set = (id, n) => {
      const el = document.getElementById('badge-' + id);
      if (!el) return;
      el.textContent = n; el.classList.toggle('hide', !n);
    };
    set('aduan', T('AduanKerusakan').filter(a => /verifikasi|pengerjaan/i.test(a.status)).length);
    set('surat', T('SuratTugas').filter(s => /menunggu|draf/i.test(s.status)).length);
    set('akun',  T('Pengguna').filter(u => u.resetDiminta === 'ya').length);
    set('catatan', T('CatatanAnak').filter(c => /butuh/i.test(c.status)).length);
    set('uks', typeof Uks !== 'undefined' ? Uks.sedangDiUks().length : 0);   // v1.1: siswa yang sedang di UKS

    const notif = T('AduanKerusakan').filter(a => /darurat|tinggi/i.test(a.urgensi) && !/selesai/i.test(a.status)).length
                + T('CatatanAnak').filter(c => /butuh/i.test(c.status)).length;
    const mail  = T('SuratTugas').filter(s => /menunggu/i.test(s.status)).length;
    const nEl = document.getElementById('notifCount'), mEl = document.getElementById('mailCount');
    nEl.textContent = notif; nEl.style.display = notif ? 'grid' : 'none';
    mEl.textContent = mail;  mEl.style.display = mail ? 'grid' : 'none';
  }
};

/* --------------------------------------------------------------------------
   9. AUTENTIKASI
   -------------------------------------------------------------------------- */
const Auth = {
  jenis: 'staff',

  mode(m) {
    this.jenis = m;
    document.getElementById('tabStaff').classList.toggle('on', m === 'staff');
    document.getElementById('tabMurid').classList.toggle('on', m === 'murid');
    document.getElementById('tabStaff').setAttribute('aria-selected', m === 'staff');
    document.getElementById('tabMurid').setAttribute('aria-selected', m === 'murid');

    const murid = m === 'murid';
    document.getElementById('loginIdLabel').innerHTML =
      (murid ? 'NISN / Kode Murid' : 'Email Sekolah') + ' <span class="req" aria-hidden="true">*</span>';
    const inp = document.getElementById('loginId');
    inp.placeholder = murid ? 'Contoh: 0061298411' : 'nama@sekolah.sch.id';
    inp.inputMode = murid ? 'numeric' : 'email';
    inp.value = '';
    document.getElementById('ssoText').textContent = murid
      ? 'Murid masuk memakai NISN resmi Dapodik. Bagi yang belum memiliki NISN, admin akan menerbitkan kode khusus.'
      : 'Gunakan akun email resmi sekolah untuk hak akses otomatis & terpusat via Google Apps Script.';
    aturTombolSSO();
    this.bersihGalat();
  },

  bersihGalat() {
    ['loginId', 'loginPin'].forEach(f => {
      document.getElementById(f).classList.remove('bad');
      document.getElementById(f + 'Err').classList.add('hide');
    });
  },
  galat(f, pesan) {
    document.getElementById(f).classList.add('bad');
    const e = document.getElementById(f + 'Err');
    e.querySelector('span').textContent = pesan;
    e.classList.remove('hide');
    document.getElementById(f).focus();
  },

  async submit(ev) {
    ev.preventDefault();
    this.bersihGalat();
    const id  = document.getElementById('loginId').value.trim();
    const pin = document.getElementById('loginPin').value;

    if (!id)  return this.galat('loginId', this.jenis === 'murid' ? 'NISN wajib diisi.' : 'Email wajib diisi.');
    if (this.jenis === 'staff' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id))
      return this.galat('loginId', 'Format email tidak valid.');
    if (!pin) return this.galat('loginPin', 'PIN wajib diisi.');

    const btn = document.getElementById('btnLogin'), isi = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Memverifikasi…';
    try {
      const r = await api('apiMasuk', this.jenis, id, pin, { ringkas: true });   // v2.1: login + data, 1 round-trip
      if (!r.success) { btn.disabled = false; btn.innerHTML = isi; return this.galat('loginPin', r.message); }
      this.masuk(r.data);
    } catch (e) {
      btn.disabled = false; btn.innerHTML = isi;
      Toast.bad('Gagal terhubung', e.message);
    }
  },

  /** v2.0 — Login Google lewat Google Identity Services (popup OAuth). */
  async sso() {
    const b = document.getElementById('btnSSO'), isi = b.innerHTML;
    const pulih = () => { b.disabled = false; b.innerHTML = isi; };
    const clientId = Simpan.get(KEY.gcid, '');
    if (!clientId) {
      Toast.warn('SSO tidak tersedia', 'Login Google belum diaktifkan oleh admin. Silakan gunakan login manual di bawah.');
      document.getElementById('loginId').focus();
      return;
    }
    b.disabled = true; b.innerHTML = '<span class="spin"></span> Menghubungkan ke Google…';
    try {
      await GSI.muat();
      const aksesToken = await GSI.minta(clientId);
      const r = await api('apiMasukSSO', aksesToken, { ringkas: true });
      if (!r.success) {
        Toast.warn('SSO tidak tersedia', r.message + ' Silakan gunakan login manual di bawah.');
        pulih();
        document.getElementById('loginId').focus();
        return;
      }
      this.masuk(r.data);
    } catch (e) {
      pulih();
      Toast.bad('Login Google dibatalkan', e.message);
    }
  },

  /** Dipanggil setelah kredensial valid: muat data dulu, baru buka aplikasi. */
  async masuk(data) {
    App.token = data.token;
    App.user  = data.user;
    Simpan.set(KEY.token, data.token);

    const btn = document.getElementById('btnLogin');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Memuat data sekolah…'; }

    UI.sync(true);
    try {
      /* v2.1 — data biasanya sudah ikut di balasan login (apiMasuk); bila tidak, ambil terpisah. */
      const r = data.boot ? { success: true, data: bukaData(data.boot) } : await Boot.ambilData();
      UI.sync(false);
      if (r && r.success) {
        App.user    = r.data.user;
        App.konfig  = r.data.konfig;
        App.sekolah = r.data.sekolah;
        App.db      = r.data.tabel;
        App.sidik   = r.data.sidik || {};
        Boot.simpanSnapshot();
      } else {
        Toast.warn('Sebagian data belum termuat', (r && r.message) || 'Coba muat ulang dari menu Akun Saya.');
      }
    } catch (e) {
      UI.sync(false);
      if (String(e.message) !== 'SESSION_EXPIRED') Toast.warn('Gagal memuat data', e.message);
    }

    Toast.ok('Selamat datang, ' + String(App.user.nama).split(',')[0], LABEL_PERAN[App.user.peran]);
    Boot.masukAplikasi();
  },

  lupa() {
    const murid = this.jenis === 'murid';
    UI.modal({
      judul: 'Pengajuan Reset Kata Sandi', lebar: 'slim',
      sub: 'Permintaan akan diverifikasi manual oleh admin sekolah.',
      isi: `<div class="field">
              <label for="lupaId">${murid ? 'NISN / Kode Murid' : 'Email Sekolah'}</label>
              <input class="inp" id="lupaId" placeholder="${murid ? '0061298411' : 'nama@sekolah.sch.id'}">
            </div>
            <div class="alert a-info">${ico('info')}<div>Admin akan memverifikasi identitas Anda, lalu menerbitkan PIN sementara.
              Setelah masuk, segera ganti PIN melalui menu <b>Akun Saya</b>.</div></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="Auth.kirimLupa()">${ico('send')} Kirim Permintaan</button>`
    });
  },

  async kirimLupa() {
    const v = document.getElementById('lupaId').value.trim();
    if (!v) return Toast.warn('Belum lengkap', 'Isi email atau NISN Anda.');
    UI.tutup();
    try {
      const r = await api('apiAjukanReset', this.jenis, v);
      r.success ? Toast.ok('Permintaan terkirim', r.message) : Toast.bad('Gagal', r.message);
    } catch (e) { Toast.bad('Gagal terhubung', e.message); }
  },

  keluar() {
    UI.konfirmasi({
      judul: 'Keluar dari E-Aljatik',
      pesan: 'Sesi Anda akan diakhiri. Data yang sudah tersimpan tetap aman di Google Sheets.',
      tombol: 'Ya, keluar',
      onYa: () => { if (App.token) syncBg('apiLogout', App.token); Auth.keluarPaksa(); }
    });
  },

  keluarPaksa() {
    Simpan.del(KEY.token); Simpan.del(KEY.snap); Simpan.del(KEY.view);
    App.token = null; App.user = null; App.db = {}; App.siap = {}; App.tampil = false;
    document.getElementById('appShell').classList.add('hide');
    document.getElementById('authScreen').style.display = 'grid';
    document.getElementById('loginForm').reset();
    const b = document.getElementById('btnLogin');
    b.disabled = false; b.innerHTML = ico('logout') + ' Masuk ke E-Aljatik';
    const s = document.getElementById('btnSSO');
    s.disabled = false;
    s.innerHTML = '<svg width="19" height="19" aria-hidden="true"><use href="#ic-google"/></svg><span>Masuk dengan Google Workspace</span>';
    aturTombolSSO();
  }
};

/* --------------------------------------------------------------------------
   10. PANEL AKUN
   -------------------------------------------------------------------------- */
const Akun = {
  panel() {
    const u = App.user;
    UI.modal({
      judul: 'Akun Saya', lebar: 'slim',
      isi: `<div class="row mb5" style="gap:14px">
              <div class="avatar lg">${esc(inisial(u.nama))}</div>
              <div style="min-width:0">
                <div class="t-title-lg">${esc(u.nama)}</div>
                <div class="t-sm muted">${esc(u.jabatan || LABEL_PERAN[u.peran])}</div>
                <div class="mt2">${pil(LABEL_PERAN[u.peran], 'no-dot')}</div>
              </div>
            </div>
            <dl style="margin:0">
              ${u.email ? `<div class="kv"><dt>Email</dt><dd class="wrap-anywhere">${esc(u.email)}</dd></div>` : ''}
              ${u.nisn  ? `<div class="kv"><dt>NISN</dt><dd class="num">${esc(u.nisn)}</dd></div>` : ''}
              ${u.nip   ? `<div class="kv"><dt>NIP</dt><dd class="num">${esc(u.nip)}</dd></div>` : ''}
              ${u.mapel ? `<div class="kv"><dt>Mata Pelajaran</dt><dd>${esc(u.mapel)}</dd></div>` : ''}
              ${u.kelasWali ? `<div class="kv"><dt>Wali Kelas</dt><dd>${esc(u.kelasWali)}</dd></div>` : ''}
              <div class="kv"><dt>Tahun Ajaran</dt><dd>${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}</dd></div>
            </dl>
            <div class="col mt5">
              <button class="btn btn-ghost btn-block" onclick="Akun.gantiPin()">${ico('key')} Ganti PIN / Kata Sandi</button>
              <button class="btn btn-ghost btn-block" onclick="Boot.segarkan(true)">${ico('refresh')} Muat Ulang Data Terbaru</button>
              <button class="btn btn-ghost btn-block" onclick="UI.tema();">${ico('moon')} Ganti Mode Terang / Gelap</button>
            </div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
             <button class="btn btn-danger" onclick="UI.tutup();Auth.keluar()">${ico('logout')} Keluar</button>`
    });
  },

  gantiPin() {
    UI.modal({
      judul: 'Ganti PIN / Kata Sandi', lebar: 'slim',
      sub: 'Gunakan kombinasi minimal 6 karakter yang tidak mudah ditebak.',
      isi: `<div class="field"><label for="pinLama">PIN Lama</label>
              <input class="inp" type="password" id="pinLama" autocomplete="current-password"></div>
            <div class="field"><label for="pinBaru">PIN Baru</label>
              <input class="inp" type="password" id="pinBaru" autocomplete="new-password"></div>
            <div class="field"><label for="pinUlang">Ulangi PIN Baru</label>
              <input class="inp" type="password" id="pinUlang" autocomplete="new-password"></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="Akun.simpanPin()">${ico('save')} Simpan PIN Baru</button>`
    });
  },

  async simpanPin() {
    const lama = document.getElementById('pinLama').value;
    const baru = document.getElementById('pinBaru').value;
    const ulang = document.getElementById('pinUlang').value;
    if (baru.length < 6)   return Toast.warn('PIN terlalu pendek', 'Gunakan minimal 6 karakter.');
    if (baru !== ulang)    return Toast.warn('Tidak cocok', 'Konfirmasi PIN baru tidak sama.');
    UI.tutup();
    try {
      const r = await api('apiGantiPin', App.token, lama, baru);
      r.success ? Toast.ok('Berhasil', r.message) : Toast.bad('Gagal', r.message);
    } catch (e) { Toast.bad('Gagal terhubung', e.message); }
  }
};

/* --------------------------------------------------------------------------
   11. BERKAS — unggah & pratinjau DALAM MODAL (tidak pernah membuka tab baru)
   -------------------------------------------------------------------------- */
const Berkas = {
  pilih(kategori, onSelesai, terima = '*/*') {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = terima; inp.style.display = 'none';
    inp.onchange = () => { if (inp.files[0]) Berkas.unggah(inp.files[0], kategori, onSelesai); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  },

  unggah(file, kategori, onSelesai) {
    const maxMb = num(App.konfig.MAX_UPLOAD_MB) || 10;
    if (file.size > maxMb * 1024 * 1024) {
      return Toast.bad('Berkas terlalu besar', `Maksimal ${maxMb} MB (berkas Anda ${ukuran(file.size)}).`);
    }
    Toast.info('Mengunggah…', file.name + ' (' + ukuran(file.size) + ')');
    UI.sync(true);
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        const r = await api('apiUnggahBerkas', App.token, kategori, file.name, file.type, fr.result);
        UI.sync(false);
        if (!r.success) return Toast.bad('Gagal mengunggah', r.message);
        Toast.ok('Berkas terunggah', r.data.fileName);
        if (onSelesai) onSelesai(r.data);
      } catch (e) { UI.sync(false); Toast.bad('Gagal mengunggah', e.message); }
    };
    fr.onerror = () => { UI.sync(false); Toast.bad('Gagal membaca berkas', 'Coba pilih berkas lain.'); };
    fr.readAsDataURL(file);
  },

  async pratinjau(fileId, judul) {
    if (!fileId) return Toast.warn('Berkas belum tersedia', 'Dokumen ini belum memiliki lampiran di Google Drive.');
    UI.modal({
      judul: judul || 'Pratinjau Dokumen', lebar: 'wide',
      isi: `<div class="center" style="padding:60px 0"><span class="spin lg"></span>
              <div class="t-sm muted mt4">Memuat berkas dari Google Drive…</div></div>`
    });
    try {
      const r = await api('apiPratinjauBerkas', App.token, fileId);
      if (!r.success) {
        document.getElementById('modalBody').innerHTML =
          `<div class="alert a-bad">${ico('alert')}<div>${esc(r.message)}</div></div>`;
        return;
      }
      const d = r.data;
      const gambar = (d.mimeType || '').indexOf('image/') === 0;
      document.getElementById('modalSub').textContent = `${d.nama} • ${ukuran(d.ukuran)}`;
      document.getElementById('modalSub').style.display = 'block';
      document.getElementById('modalBody').innerHTML = d.dataUrl
        ? (gambar ? `<img src="${d.dataUrl}" class="preview-img" alt="${esc(d.nama)}">`
                  : `<iframe src="${d.dataUrl}" class="preview-frame" title="${esc(d.nama)}"></iframe>`)
        : `<iframe src="${esc(d.previewUrl)}" class="preview-frame" title="${esc(d.nama)}" loading="lazy"></iframe>`;
      document.getElementById('modalFoot').style.display = 'flex';
      document.getElementById('modalFoot').innerHTML =
        `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
         <a class="btn btn-primary" href="${esc(d.unduhUrl)}" target="_blank" rel="noopener">${ico('download')} Unduh Berkas</a>`;
    } catch (e) {
      document.getElementById('modalBody').innerHTML =
        `<div class="alert a-bad">${ico('alert')}<div>${esc(e.message)}</div></div>`;
    }
  }
};

/* --------------------------------------------------------------------------
   12. PEMBANGUN FORMULIR — satu definisi dipakai seluruh modul
   -------------------------------------------------------------------------- */
const Form = {
  /** f = {k,t,tipe,opsi,span2,wajib,hint,baca,nilai,min,max,langkah} */
  bangun(fields, data = {}) {
    return `<div class="form-grid">${fields.map(f => {
      const id  = 'f_' + f.k;
      const val = data[f.k] !== undefined && data[f.k] !== '' ? data[f.k] : (f.nilai !== undefined ? f.nilai : '');
      const req = f.wajib ? ' <span class="req" aria-hidden="true">*</span>' : '';
      const ro  = f.baca ? 'disabled' : '';
      let kendali;
      if (f.tipe === 'select') {
        kendali = `<select class="sel" id="${id}" ${ro} ${f.wajib ? 'required' : ''}>
            <option value="">— pilih —</option>
            ${(f.opsi || []).map(o => {
              const v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.t : o;
              return `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
            }).join('')}</select>`;
      } else if (f.tipe === 'textarea') {
        kendali = `<textarea class="txa" id="${id}" ${ro} placeholder="${esc(f.ph || '')}"
                     ${f.wajib ? 'required' : ''}>${esc(val)}</textarea>`;
      } else {
        kendali = `<input class="inp" id="${id}" type="${f.tipe || 'text'}" value="${esc(val)}" ${ro}
                     placeholder="${esc(f.ph || '')}" ${f.wajib ? 'required' : ''}
                     ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''}
                     ${f.langkah ? `step="${f.langkah}"` : ''} ${f.saran ? `list="${id}_dl" autocomplete="off"` : ''}>`
                  + (f.saran ? `<datalist id="${id}_dl">${f.saran.map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : '');
      }
      return `<div class="field ${f.span2 ? 'span2' : ''}">
                <label for="${id}">${esc(f.t)}${req}</label>${kendali}
                ${f.hint ? `<p class="hint">${f.hint}</p>` : ''}
                <div class="err-msg hide" id="${id}_err">${ico('alert')}<span></span></div>
              </div>`;
    }).join('')}</div>`;
  },

  /** Membaca + memvalidasi isian. Mengembalikan null bila ada yang tidak valid. */
  ambil(fields) {
    const out = {}; let valid = true, pertama = null;
    fields.forEach(f => {
      const el = document.getElementById('f_' + f.k);
      if (!el) return;
      let v = el.value;
      if (f.tipe === 'number') v = v === '' ? '' : num(v);
      const errEl = document.getElementById('f_' + f.k + '_err');
      el.classList.remove('bad'); if (errEl) errEl.classList.add('hide');

      let pesan = '';
      if (f.wajib && (v === '' || v === null)) pesan = f.t + ' wajib diisi.';
      else if (v !== '' && f.tipe === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) pesan = 'Format email tidak valid.';
      else if (v !== '' && f.tipe === 'number' && f.min !== undefined && num(v) < f.min) pesan = 'Nilai minimal ' + f.min + '.';
      else if (v !== '' && f.tipe === 'number' && f.max !== undefined && num(v) > f.max) pesan = 'Nilai maksimal ' + f.max + '.';
      else if (v !== '' && f.pola && !f.pola.test(v)) pesan = f.pesanPola || 'Format tidak sesuai.';

      if (pesan) {
        valid = false; el.classList.add('bad');
        if (errEl) { errEl.querySelector('span').textContent = pesan; errEl.classList.remove('hide'); }
        if (!pertama) pertama = el;
      }
      out[f.k] = v;
    });
    if (!valid) { if (pertama) pertama.focus(); Toast.warn('Periksa isian', 'Beberapa kolom belum terisi dengan benar.'); return null; }
    return out;
  },

  /**
   * Modal CRUD generik: simpan optimistik -> UI langsung berubah,
   * sinkronisasi ke Google Sheets berjalan di latar belakang.
   */
  crud({ judul, sub, entitas, fields, data = {}, lebar = '', views = [], sebelum, setelah, ekstra = '', ambilEkstra }) {
    const id = uid();
    window['_s_' + id] = async () => {
      const isi = Form.ambil(fields);
      if (!isi) return;
      if (ambilEkstra) { const ex = ambilEkstra(); if (ex === null) return; Object.assign(isi, ex); }   // v1.1
      UI.tutup();
      const rec = Object.assign({}, data, isi);
      const baru = !rec.id;
      if (baru) rec.id = 'tmp_' + uid();

      /* --- Optimistic UI: perbarui state klien seketika --- */
      if (sebelum) sebelum(isi, rec);
      /* Entitas baris-tunggal seperti Sekolah tidak berada di App.db — ditangani kait `sebelum`. */
      if (Array.isArray(App.db[entitas])) {
        const arr = App.db[entitas];
        const i = arr.findIndex(r => r.id === rec.id);
        i >= 0 ? (arr[i] = Object.assign({}, arr[i], rec)) : arr.unshift(rec);
      }
      Boot.simpanSnapshot();
      Nav.invalidate(...views);
      Nav.lencana();
      Toast.ok(baru ? 'Data ditambahkan' : 'Perubahan tersimpan', 'Menyinkronkan ke Google Sheets…');

      /* --- Sinkronisasi server --- */
      try {
        UI.sync(true);
        const kirim = Object.assign({}, rec);
        if (baru) delete kirim.id;
        const r = await api('apiSimpan', App.token, entitas, [kirim]);
        UI.sync(false);
        if (!r.success) { Toast.bad('Gagal menyimpan', r.message); return; }
        if (baru && r.data.records && r.data.records[0]) {
          const arr = App.db[entitas] || [];           // v1.1: perbaikan cakupan variabel
          const j = arr.findIndex(x => x.id === rec.id);
          if (j >= 0) arr[j] = Object.assign({}, arr[j], r.data.records[0]);
          Boot.simpanSnapshot();
          Nav.invalidate(...views);
        }
        if (setelah) setelah(r);
      } catch (e) {
        UI.sync(false);
        if (String(e.message) !== 'SESSION_EXPIRED') Toast.warn('Belum tersinkron', 'Perubahan tersimpan lokal; coba "Muat Ulang Data" nanti.');
      }
      delete window['_s_' + id];
    };

    UI.modal({
      judul, sub, lebar,
      isi: Form.bangun(fields, data) + ekstra,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="_s_${id}()">${ico('save')} Simpan</button>`
    });
  },

  /** Hapus dengan konfirmasi + optimistic UI. */
  hapus({ entitas, ids, label, views = [] }) {
    UI.konfirmasi({
      judul: 'Hapus ' + label, bahaya: true,
      pesan: `<b>${ids.length} data</b> akan dihapus permanen dari Google Sheets dan tidak dapat dikembalikan.
              Pastikan Anda sudah mengunduh arsip bila diperlukan.`,
      tombol: 'Hapus Permanen',
      onYa: async () => {
        const set = new Set(ids);
        App.db[entitas] = (App.db[entitas] || []).filter(r => !set.has(r.id));
        Boot.simpanSnapshot(); Nav.invalidate(...views); Nav.lencana();
        Toast.ok(ids.length + ' data dihapus', 'Menyinkronkan ke Google Sheets…');
        try {
          UI.sync(true);
          const r = await api('apiHapus', App.token, entitas, ids);
          UI.sync(false);
          if (!r.success) Toast.bad('Gagal menghapus di server', r.message);
        } catch (e) { UI.sync(false); }
      }
    });
  }
};

/* --------------------------------------------------------------------------
   13. EKSPOR — CSV (Excel) & cetak PDF melalui dialog cetak peramban
   -------------------------------------------------------------------------- */
const Ekspor = {
  csv(namaFile, baris, kolom) {
    try {
      const esq = v => {
        const s = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return /[",\n;]/.test(s) ? `"${s}"` : s;
      };
      const isi = '﻿' + [kolom.map(c => esq(c.t)).join(';')]
        .concat(baris.map(r => kolom.map(c => esq(c.v ? c.v(r) : r[c.k])).join(';')))
        .join('\r\n');
      const url = URL.createObjectURL(new Blob([isi], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a');
      a.href = url; a.download = namaFile + '_' + hariIni() + '.csv';
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1200);
      Toast.ok('Unduhan dimulai', namaFile + '.csv (' + baris.length + ' baris)');
    } catch (e) {
      Toast.bad('Gagal mengunduh', 'Peramban memblokir unduhan. Gunakan tombol Cetak lalu simpan sebagai PDF.');
    }
  },

  /** Mencetak view yang sedang aktif (CSS @media print menyembunyikan navigasi). */
  cetak(judul) {
    const asli = document.title;
    document.title = (judul || 'Laporan') + ' — ' + ((App.konfig && App.konfig.APP_NAME) || 'E-Aljatik');
    Toast.info('Menyiapkan cetakan', 'Pilih "Simpan sebagai PDF" pada dialog cetak.');
    setTimeout(() => { window.print(); document.title = asli; }, 250);
  }
};

/* --------------------------------------------------------------------------
   14. PENCARIAN GLOBAL (lintas modul, seluruhnya sisi klien)
   -------------------------------------------------------------------------- */
const Search = {
  _hasil: [],
  run: debounce(function (q) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) { Search.tutup(); return; }
    const out = [];
    const tambah = (grup, judul, sub, view, aksi) => {
      if (out.length < 24) out.push({ grup, judul, sub, view, aksi });
    };

    menuSaya().forEach(g => g.item.forEach(i => {
      if (i.t.toLowerCase().includes(q)) tambah('Modul', i.t, g.grup, i.id);
    }));
    T('Murid').filter(m => String(m.namaLengkap).toLowerCase().includes(q) || String(m.nisn).includes(q))
      .slice(0, 6).forEach(m => tambah('Murid', m.namaLengkap, `${m.kelas} • NISN ${m.nisn}`, 'murid'));
    T('Dokumen').filter(d => String(d.judul).toLowerCase().includes(q))
      .slice(0, 5).forEach(d => tambah('Dokumen Ajar', d.judul, `${d.kategori} • ${d.mapel}`, 'dokumen'));
    T('SuratTugas').filter(s => String(s.judul).toLowerCase().includes(q) || String(s.nomor).toLowerCase().includes(q))
      .slice(0, 4).forEach(s => tambah('Surat Tugas', s.judul, s.nomor, 'surat'));
    T('AduanKerusakan').filter(a => String(a.objek).toLowerCase().includes(q) || String(a.noTiket).toLowerCase().includes(q))
      .slice(0, 4).forEach(a => tambah('Aduan', a.objek, `${a.noTiket} • ${a.lokasi}`, 'aduan'));
    T('Pengguna').filter(u => String(u.nama).toLowerCase().includes(q))
      .slice(0, 4).forEach(u => tambah('Pengguna', u.nama, u.jabatan || LABEL_PERAN[u.peran], 'akun'));

    Search._hasil = out;
    Search.tampil(q, out);
  }, 190),

  tampil(q, out) {
    let box = document.getElementById('searchPop');
    if (!box) {
      box = document.createElement('div');
      box.id = 'searchPop';
      box.className = 'card';
      box.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);width:min(520px,calc(100vw - 32px));max-height:62vh;overflow-y:auto;z-index:120;box-shadow:var(--elev-3);padding:8px';
      document.body.appendChild(box);
    }
    if (!out.length) {
      box.innerHTML = `<div class="t-sm muted" style="padding:16px;text-align:center">Tidak ada hasil untuk “${esc(q)}”.</div>`;
      return;
    }
    let grupKini = '', html = '';
    out.forEach((h, i) => {
      if (h.grup !== grupKini) {
        grupKini = h.grup;
        html += `<div class="t-micro muted" style="padding:9px 12px 5px">${esc(grupKini)}</div>`;
      }
      html += `<button class="nav-item" style="color:var(--on-surface);width:100%;margin:0" onclick="Search.buka(${i})">
                 ${ico('chev-right', 'muted')}
                 <span style="flex:1;min-width:0;text-align:left">
                   <b style="display:block;font-size:13.5px;font-weight:600">${esc(h.judul)}</b>
                   <small class="muted" style="font-size:11.5px">${esc(h.sub)}</small>
                 </span></button>`;
    });
    box.innerHTML = html;
  },

  buka(i) {
    const h = Search._hasil[i];
    if (!h) return;
    Search.tutup();
    document.getElementById('globalSearch').value = '';
    Nav.go(h.view);
  },

  key(e) {
    if (e.key === 'Escape') { Search.tutup(); e.target.value = ''; e.target.blur(); }
    if (e.key === 'Enter' && Search._hasil.length) { e.preventDefault(); Search.buka(0); }
  },

  tutup() { const b = document.getElementById('searchPop'); if (b) b.remove(); }
};
document.addEventListener('click', e => {
  if (!e.target.closest('#searchPop') && !e.target.closest('.search')) Search.tutup();
});

/* --------------------------------------------------------------------------
   15. PUSAT NOTIFIKASI
   -------------------------------------------------------------------------- */
const Notif = {
  kumpul() {
    const n = [];
    T('AduanKerusakan').filter(a => /darurat|tinggi/i.test(a.urgensi) && !/selesai/i.test(a.status))
      .forEach(a => n.push({ w: 'crimson', i: 'wrench', j: 'Aduan ' + a.urgensi, s: `${a.objek} — ${a.lokasi}`, v: 'aduan' }));
    T('SuratTugas').filter(s => /menunggu/i.test(s.status))
      .forEach(s => n.push({ w: 'amber', i: 'letter', j: 'Surat tugas menunggu disposisi', s: s.judul, v: 'surat' }));
    T('CatatanAnak').filter(c => /butuh/i.test(c.status))
      .forEach(c => n.push({ w: 'violet', i: 'note', j: 'Kasus BK butuh tindak lanjut', s: `${c.muridNama} — ${c.judul}`, v: 'catatan' }));
    T('Pengguna').filter(u => u.resetDiminta === 'ya')
      .forEach(u => n.push({ w: 'sky', i: 'key', j: 'Permintaan reset kata sandi', s: u.nama, v: 'akun' }));
    T('UksInventaris').filter(o => num(o.stok) <= num(o.stokMin))
      .forEach(o => n.push({ w: 'crimson', i: 'pill', j: 'Stok obat kritis', s: `${o.nama} — sisa ${o.stok} ${o.satuan}`, v: 'obat' }));
    T('Kalender').filter(k => { const d = selisihHari(k.tanggalMulai); return d !== null && d >= 0 && d <= 7; })
      .forEach(k => n.push({ w: 'emerald', i: 'calendar', j: k.judul, s: tgl(k.tanggalMulai, true) + ' • ' + k.tempat, v: 'kalender' }));
    return n;
  },

  buka() {
    const n = this.kumpul();
    UI.modal({
      judul: 'Pusat Notifikasi', sub: n.length ? `${n.length} hal memerlukan perhatian Anda` : 'Semua terkendali',
      isi: n.length ? n.map(x => `
        <button class="list-row" style="width:100%;text-align:left" onclick="UI.tutup();Nav.go('${x.v}')">
          <div class="stat-ico bg-${x.w}" style="width:34px;height:34px">${ico(x.i)}</div>
          <div class="body"><b>${esc(x.j)}</b><small>${esc(x.s)}</small></div>
          ${ico('chev-right', 'muted')}
        </button>`).join('')
        : UI.kosong('Tidak ada notifikasi', 'Seluruh aduan, surat tugas, dan kasus bimbingan sudah tertangani.'),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>`
    });
  }
};

/* --------------------------------------------------------------------------
   16. BLOK UI YANG DIPAKAI BERULANG DI SELURUH MODUL
   -------------------------------------------------------------------------- */
const Blok = {
  /** Kepala halaman modul: breadcrumb kontekstual + judul + tombol aksi. */
  hdr({ tag = [], judul, sub, aksi = '', ikon = 'dashboard', warna = 'primary' }) {
    return `<div class="card card-pad mb5">
      <div class="row between" style="align-items:flex-start;gap:20px">
        <div style="min-width:0;flex:1">
          <div class="chip-row mb3">${tag.map(t => `<span class="pill p-${t.w || 'slate'} no-dot">${t.i ? ico(t.i) : ''} ${esc(t.t)}</span>`).join('')}</div>
          <div class="row" style="gap:14px;align-items:flex-start;flex-wrap:nowrap">
            <div class="stat-ico bg-${warna}" style="width:44px;height:44px;border-radius:12px">${ico(ikon)}</div>
            <div style="flex:1 1 auto;min-width:0">
              <h2 class="t-head-lg" style="margin:0">${esc(judul)}</h2>
              <p class="t-body muted" style="margin:6px 0 0;max-width:86ch;line-height:1.6">${sub}</p>
            </div>
          </div>
        </div>
        <div class="row-tight" style="justify-content:flex-end">${aksi}</div>
      </div></div>`;
  },

  /** Kartu statistik KPI. */
  stat({ label, nilai, satuan = '', ikon, warna = 'primary', delta = '', kaki = '', bar = null }) {
    return `<div class="stat">
      <div class="stat-top">
        <span class="stat-label">${esc(label)}</span>
        <div class="stat-ico bg-${warna}">${ico(ikon)}</div>
      </div>
      <div class="stat-val num">${nilai}${satuan ? `<small>${esc(satuan)}</small>` : ''}</div>
      ${bar !== null ? `<div class="stat-bar"><i class="fill-${warna}" style="width:${Math.min(100, Math.max(0, bar))}%"></i></div>` : ''}
      <div class="stat-foot">${delta}${kaki ? `<span>${kaki}</span>` : ''}</div>
    </div>`;
  },

  delta(v, naikBaik = true) {
    if (v === 0 || v === null || v === undefined || v === '') return '';
    const naik = num(v) > 0;
    const baik = naikBaik ? naik : !naik;
    return `<span class="delta ${baik ? 'd-up' : 'd-down'}">${ico(naik ? 'up' : 'down')}${naik ? '+' : ''}${fmt1(v)}</span>`;
  },

  /** Kartu aksi cepat berwarna. */
  aksi({ ikon, warna, judul, teks, tombol, onKlik }) {
    return `<button class="action" onclick="${onKlik}" type="button">
      <div class="action-ico bg-${warna}">${ico(ikon)}</div>
      <div><b>${esc(judul)}</b><span class="action-desc">${esc(teks)}</span></div>
      <span class="go bg-${warna}">${esc(tombol)} ${ico('chev-right')}</span>
    </button>`;
  },

  kartu({ judul, sub = '', aksi = '', isi, kelas = '' }) {
    return `<section class="card ${kelas}">
      ${judul ? `<div class="card-head"><div style="min-width:0">
        <h3>${judul}</h3>${sub ? `<p>${sub}</p>` : ''}</div>
        <div class="row-tight">${aksi}</div></div>` : ''}
      <div class="card-body">${isi}</div></section>`;
  },

  tabs(id, item, aktif) {
    return `<div class="tabs mb5" role="tablist">${item.map(t => `
      <button class="tab ${t.id === aktif ? 'on' : ''}" role="tab" aria-selected="${t.id === aktif}"
        onclick="${t.aksi || `Tab.ganti('${id}','${jsq(t.id)}')`}">
        ${t.i ? ico(t.i) : ''} ${esc(t.t)}
        ${t.n !== undefined ? `<span class="cnt num">${esc(t.n)}</span>` : ''}
      </button>`).join('')}</div>`;
  },

  meter(nama, nilai, maks, warna, teks) {
    return `<div class="meter">
      <span class="nm">${esc(nama)}</span>
      <span class="bar"><i class="fill-${warna}" style="width:${Math.min(100, pct(nilai, maks))}%"></i></span>
      <span class="vl">${teks !== undefined ? esc(teks) : fmt(nilai)}</span></div>`;
  },

  avatar(nama, kelas = '') { return `<div class="avatar ${kelas}">${esc(inisial(nama))}</div>`; },

  orang(nama, sub, kelas = 'sm') {
    return `<div class="cell-main">${this.avatar(nama, kelas)}
      <div style="min-width:0"><b>${esc(nama)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
  },

  aksiBaris(items) {
    return items.map(a => `<button class="row-act ${a.bahaya ? 'del' : ''}" onclick="${a.on}"
      title="${esc(a.t)}" aria-label="${esc(a.t)}">${ico(a.i)}</button>`).join('');
  },

  /** Panel wawasan otomatis (analisis tekstual dari data nyata). */
  wawasan(poin) {
    if (!poin.length) return '';
    return `<div class="card card-pad">
      <div class="row mb3" style="gap:10px">
        <div class="stat-ico bg-violet" style="width:32px;height:32px">${ico('sparkle')}</div>
        <div><b class="t-title">Wawasan Otomatis</b><div class="t-sm muted">Analisis dihitung langsung dari data terkini</div></div>
      </div>
      <div class="col" style="gap:9px">${poin.map(p => `
        <div class="alert a-${p.w}">${ico(p.i || 'info')}<div>${p.t}</div></div>`).join('')}</div></div>`;
  }
};

/** Pengelola tab lokal di dalam modul. */
const Tab = {
  state: {},
  ganti(modul, tab) { this.state[modul] = tab; Views[modul](); }
};

/* --------------------------------------------------------------------------
   16b. IDENTITAS APLIKASI — satu sumber kebenaran untuk nama aplikasi & sekolah
   Dipanggil setiap kali profil sekolah atau pengaturan berubah, sehingga nama
   baru langsung tampil di sidebar, judul tab, dan layar masuk.
   -------------------------------------------------------------------------- */
const Identitas = {
  set(id, teks) { const el = document.getElementById(id); if (el && teks) el.textContent = teks; },

  /** Menerapkan nama aplikasi & nama sekolah ke seluruh elemen merek. */
  terapkan() {
    const app  = (App.konfig && App.konfig.APP_NAME) || 'E-Aljatik';
    const ver  = 'v' + ((App.konfig && App.konfig.APP_VERSION) || '1.0.0');
    const sek  = (App.sekolah && App.sekolah.nama) || '';
    const ta   = [(App.konfig || {}).TAHUN_AJARAN, (App.konfig || {}).SEMESTER].filter(Boolean).join(' ');

    this.set('railBrand', app);
    this.set('railVersi', ver);
    this.set('railSchool', sek || 'Sekolah');
    this.set('railTa', ta || '-');
    this.set('authAppName', app);
    this.set('authVersi', ver);
    this.set('authSchool', sek || 'Satuan Pendidikan');
    this.set('authSchoolFoot', sek || 'Sekolah');
    this.set('authSchoolBadge', sek || 'Sekolah Kami');
    if (typeof Logo !== 'undefined') Logo.terapkan();

    const m = cariMenu(App.view);
    document.title = (m ? m.t + ' — ' : '') + app;
  },

  /** Identitas untuk layar masuk, diambil tanpa token sebelum pengguna masuk. */
  async muatPublik() {
    try {
      const r = await rpc('apiIdentitas', Logo.kenal());
      if (!r || !r.success) return;
      const d = r.data;
      Logo.terima(d);
      Simpan.set(KEY.gcid, d.googleClientId || '');   // v2.0
      aturTombolSSO();
      App.konfig = Object.assign({}, App.konfig, {
        APP_NAME: d.appName, APP_VERSION: d.versi,
        TAHUN_AJARAN: d.tahunAjaran, SEMESTER: d.semester
      });
      App.sekolah = Object.assign({}, App.sekolah, { nama: d.namaSekolah });
      this.terapkan();
    } catch (e) { /* layar masuk tetap dapat dipakai meski identitas gagal dimuat */ }
  }
};

/* --------------------------------------------------------------------------
   17. BOOT — warm start instan dari snapshot, lalu segarkan di latar
   -------------------------------------------------------------------------- */
const Boot = {
  async init() {
    /* Tema diterapkan sebelum apa pun digambar agar tidak ada kedipan. */
    UI.tema(Simpan.get(KEY.tema, 'light'));
    document.getElementById('authYear').textContent = new Date().getFullYear();
    Logo.terapkan();                     // v1.1: logo tersimpan tampil seketika

    const token = Simpan.get(KEY.token, null);
    if (!token) { Auth.mode('staff'); Identitas.muatPublik(); return; }

    App.token = token;
    const snap = (await Gudang.ambil()) || Simpan.get(KEY.snap, null);   // v2.1: IndexedDB
    if (snap && snap.user) {
      /* --- WARM BOOT: aplikasi tampil seketika dari cache lokal --- */
      App.user = snap.user; App.konfig = snap.konfig || {}; App.sekolah = snap.sekolah || {}; App.db = snap.db || {}; App.sidik = snap.sidik || {};
      this.masukAplikasi(true);
      this.segarkan(false);
    } else {
      /* Token ada tetapi cache lokal kosong -> ambil data dulu, baru buka aplikasi. */
      document.getElementById('authScreen').style.display = 'none';
      document.getElementById('appShell').classList.remove('hide');
      document.getElementById('v-dashboard').innerHTML = UI.skeleton(4);   // v2.1: jangan timpa seluruh kanvas
      const ok = await this.segarkan(false);
      if (ok && App.user) this.masukAplikasi();
      else Auth.keluarPaksa();
    }
  },

  masukAplikasi(dariCache) {
    App.tampil = true;
    document.getElementById('authScreen').style.display = 'none';
    document.getElementById('appShell').classList.remove('hide');

    const u = App.user;
    document.getElementById('meName').textContent = u.nama;
    document.getElementById('meRole').textContent = u.jabatan || LABEL_PERAN[u.peran];
    document.getElementById('meAvatar').textContent = inisial(u.nama);
    Identitas.terapkan();

    Nav.render();
    App.siap = {};
    const terakhir = Simpan.get(KEY.view, 'dashboard');
    const bolehBuka = cariMenu(terakhir) && boleh(u.peran, cariMenu(terakhir).peran);
    Nav.go(bolehBuka ? terakhir : 'dashboard');
    Nav.lencana();
    Logo.segarkan();                     // v1.1: logo terbaru tanpa memblokir tampilan
    Nav.pralatar();                      // v2.1: siapkan menu lain di latar -> pindah menu instan

    if (!dariCache) this.segarkanStatus();
  },

  /** v2.1 — ambil seluruh data dalam format ringkas, lalu buka menjadi array objek. */
  async ambilData() {
    const r = await api('apiBootstrap', App.token, { ringkas: true });
    if (r && r.success) bukaData(r.data);
    return r;
  },

  /**
   * Mengambil data terbaru dari server. Tidak memblokir tampilan.
   * v2.1 — beberapa permintaan berdekatan digabung menjadi satu panggilan,
   * dan layar hanya digambar ulang bila data di server memang berubah.
   */
  segarkan(tampilPesan) {
    if (this._jalan) {
      this._lagi = true; this._pesanLagi = this._pesanLagi || tampilPesan;
      return this._jalan;
    }
    this._jalan = this._segarkan(tampilPesan).finally(() => {
      this._jalan = null;
      if (this._lagi) { const p = this._pesanLagi; this._lagi = false; this._pesanLagi = false; this.segarkan(p); }
    });
    return this._jalan;
  },

  async _segarkan(tampilPesan) {
    UI.sync(true);
    try {
      const r = await this.ambilData();
      UI.sync(false);
      if (!r.success) {
        if (tampilPesan) Toast.bad('Gagal memuat', r.message);
        return false;
      }
      const d = r.data, lama = App.sidik || {}, baru = d.sidik || {};
      const berubah = Object.keys(d.tabel).filter(n => !d.sidik || lama[n] !== baru[n] || !App.db[n]);
      const metaBerubah = JSON.stringify([App.user, App.konfig, App.sekolah]) !== JSON.stringify([d.user, d.konfig, d.sekolah]);
      App.user = d.user; App.konfig = d.konfig; App.sekolah = d.sekolah;
      App.db = App.db || {};
      berubah.forEach(n => { App.db[n] = d.tabel[n]; });
      App.sidik = baru;

      if (!App.tampil) { this.simpanSnapshot(); return true; }   // dipanggil saat boot; render ditangani masukAplikasi()

      if (berubah.length || metaBerubah) {
        this.simpanSnapshot();
        Nav.segarkanLembut();
        Nav.lencana();
        Identitas.terapkan();
      }
      if (tampilPesan) Toast.ok('Data diperbarui', 'Seluruh modul telah disinkronkan dengan Google Sheets.');
      return true;
    } catch (e) {
      UI.sync(false);
      if (String(e.message) !== 'SESSION_EXPIRED') {
        document.getElementById('sysStatus').textContent = 'Mode Luring (data tersimpan lokal)';
        if (tampilPesan) Toast.warn('Gagal menyegarkan', 'Menampilkan data tersimpan terakhir.');
      }
      return false;
    }
  },

  async segarkanStatus() {
    try {
      const r = await api('apiStatusSistem', App.token);
      if (r && r.success) {
        document.getElementById('sysStatus').textContent =
          `Sistem Aktif • Latensi ${r.data.latensiMs} ms`;
      }
    } catch (e) {}
  },

  /** v2.1 — penyimpanan ditunda & digabung: klik beruntun tidak menyimpan berkali-kali. */
  simpanSnapshot() {
    clearTimeout(this._tSnap);
    this._tSnap = setTimeout(() => senggang(() => {
      if (!App.user) return;
      Gudang.simpan({
        user: App.user, konfig: App.konfig, sekolah: App.sekolah, db: App.db, sidik: App.sidik || {}, waktu: Date.now()
      });
    }), 250);
  }
};

window.addEventListener('DOMContentLoaded', () => Boot.init());
window.addEventListener('online',  () => { document.getElementById('sysStatus').textContent = 'Sistem Aktif (Sinkron Cloud)'; Boot.segarkan(false); });
window.addEventListener('offline', () => { document.getElementById('sysStatus').textContent = 'Mode Luring (data tersimpan lokal)'; });

/* ==========================================================================
   18. MODUL TAMPILAN (VIEWS)
   Setiap modul dirender sekali ke dalam section-nya; kunjungan berikutnya
   murni menampilkan kembali DOM yang sudah ada -> 0 ms.
   ========================================================================== */
const Views = {};
const V = id => document.getElementById('v-' + id);

/** Ringkasan statistik yang dipakai lintas modul. */
function statistik() {
  const murid  = T('Murid'),  aktif = murid.filter(m => String(m.status).toLowerCase() === 'aktif');
  const abs    = T('Absensi'), hadir = abs.filter(a => a.status === 'Hadir').length;
  const nilai  = T('Nilai'),  dok = T('Dokumen');
  const kktp   = num(App.konfig.KKTP) || 75;
  const rataNilai = nilai.length ? nilai.reduce((s, n) => s + num(n.nilaiAkhir), 0) / nilai.length : 0;
  const tuntas = nilai.filter(n => num(n.nilaiAkhir) >= kktp).length;
  const aduanAktif = T('AduanKerusakan').filter(a => !/selesai/i.test(a.status)).length;
  return {
    murid: murid.length, aktif: aktif.length,
    lk: aktif.filter(m => m.jenisKelamin === 'L').length,
    pr: aktif.filter(m => m.jenisKelamin === 'P').length,
    rombel: new Set(murid.map(m => m.kelas).filter(Boolean)).size,
    absTotal: abs.length, hadir, rataHadir: pct(hadir, abs.length),
    sakit: abs.filter(a => a.status === 'Sakit').length,
    izin:  abs.filter(a => a.status === 'Izin').length,
    alpa:  abs.filter(a => a.status === 'Alpa').length,
    nilaiTotal: nilai.length, rataNilai: Math.round(rataNilai * 10) / 10,
    tuntas, ketuntasan: pct(tuntas, nilai.length), kktp,
    dok: dok.length, dokVerif: dok.filter(d => /terverifikasi/i.test(d.statusVerifikasi)).length,
    aduanAktif, guru: T('Pengguna').filter(u => u.peran === 'guru').length,
    pegawai: T('Pengguna').filter(u => u.peran !== 'murid').length,
    ekskul: T('Ekstrakurikuler').filter(e => e.status === 'aktif').length
  };
}

/** Deret kehadiran harian untuk grafik tren. */
function trenKehadiran() {
  const per = {};
  T('Absensi').forEach(a => {
    if (!a.tanggal) return;
    per[a.tanggal] = per[a.tanggal] || { h: 0, t: 0 };
    per[a.tanggal].t++;
    if (a.status === 'Hadir') per[a.tanggal].h++;
  });
  const tanggal = Object.keys(per).sort().slice(-10);
  return {
    labels: tanggal.map(t => tgl(t)),
    data: tanggal.map(t => pct(per[t].h, per[t].t)),
    mentah: tanggal
  };
}

/* ==========================================================================
   MODUL 1 — DASHBOARD
   ========================================================================== */
Views.dashboard = function () {
  const u = App.user, s = statistik(), tren = trenKehadiran();
  const target = num(App.konfig.TARGET_HADIR) || 90;
  const murid = u.peran === 'murid';

  /* ---------- Banner sambutan ---------- */
  const hero = `<div class="hero mb5">
    <div class="hero-grid">
      <div class="hero-main">
        <span class="hero-tag">${ico('db')} Portal Akademik Digital • ${esc(App.sekolah.nama || 'Sekolah')}</span>
        <h1>Selamat Datang Kembali, ${esc(u.nama)} 👋</h1>
        <p>Tahun Ajaran ${esc(App.konfig.TAHUN_AJARAN || '-')} Semester ${esc(App.konfig.SEMESTER || '-')} •
           ${esc(u.jabatan || LABEL_PERAN[u.peran])}. Seluruh data tersinkronisasi otomatis dengan
           Google Sheets &amp; Google Drive sekolah.</p>
        <div class="hero-actions">
          <button class="btn btn-pill" onclick="Nav.go('${murid ? 'jadwal' : (u.peran === 'guru' ? 'absensi' : 'murid')}')">
            ${ico(murid ? 'book' : 'attend')} ${murid ? 'Lihat Tugas & Jadwal Saya' : (u.peran === 'guru' ? 'Mulai Isi Presensi' : 'Kelola Data Induk')} ${ico('chev-right')}
          </button>
          <span class="btn btn-pill-ghost">${ico('shield')} Hak Akses: ${esc(LABEL_PERAN[u.peran])}</span>
        </div>
      </div>
      <div class="hero-stats">
        <div class="hero-stat">
          <div class="lbl">${ico('cloud')} Sinkronisasi Cloud</div>
          <div class="val num">${s.dokVerif ? pct(s.dokVerif, s.dok) : 100}<small style="font-size:15px">%</small></div>
          <div class="sub">${fmt(s.dokVerif)} dari ${fmt(s.dok)} dokumen terverifikasi</div>
        </div>
        <div class="hero-stat">
          <div class="lbl">${ico('target')} Ketuntasan KKTP ${s.kktp}</div>
          <div class="val num">${fmt1(s.ketuntasan)}<small style="font-size:15px">%</small></div>
          <div class="sub">${fmt(s.tuntas)} dari ${fmt(s.nilaiTotal)} capaian asesmen</div>
        </div>
      </div>
    </div></div>`;

  /* ---------- Kartu aksi cepat (menyesuaikan peran) ---------- */
  const aksiPeran = {
    admin: [
      { ikon: 'users',  warna: 'primary', judul: 'Data Induk Murid',  teks: `${fmt(s.aktif)} murid aktif tersebar di ${s.rombel} rombel.`, tombol: 'Kelola Murid', onKlik: "Nav.go('murid')" },
      { ikon: 'folder', warna: 'violet',  judul: 'Bank Dokumen Ajar', teks: `${fmt(s.dok)} berkas kurikulum tersimpan di Google Drive.`, tombol: 'Buka Repositori', onKlik: "Nav.go('dokumen')" },
      { ikon: 'shield', warna: 'emerald', judul: 'Kelola Akun & RBAC', teks: `${fmt(s.pegawai)} akun pendidik & tenaga kependidikan.`, tombol: 'Atur Hak Akses', onKlik: "Nav.go('akun')" },
      { ikon: 'wrench', warna: 'amber',   judul: 'Aduan Sarpras',     teks: `${s.aduanAktif} tiket kerusakan menunggu penanganan.`, tombol: 'Periksa Tiket', onKlik: "Nav.go('aduan')" }
    ],
    pimpinan: [
      { ikon: 'grade',  warna: 'primary', judul: 'Monitoring Nilai',  teks: `Rata-rata capaian sekolah ${fmt1(s.rataNilai)} poin.`, tombol: 'Lihat Leger', onKlik: "Nav.go('nilai')" },
      { ikon: 'award',  warna: 'violet',  judul: 'Evaluasi Kinerja',  teks: `${fmt(s.pegawai)} pegawai dalam siklus penilaian aktif.`, tombol: 'Mulai Menilai', onKlik: "Nav.go('evaluasi')" },
      { ikon: 'letter', warna: 'amber',   judul: 'Disposisi Surat',   teks: `${T('SuratTugas').filter(x => /menunggu/i.test(x.status)).length} surat menunggu tanda tangan Anda.`, tombol: 'Periksa Disposisi', onKlik: "Nav.go('surat')" },
      { ikon: 'note',   warna: 'emerald', judul: 'Catatan Siswa & BK', teks: `${T('CatatanAnak').filter(c => /butuh/i.test(c.status)).length} kasus memerlukan tindak lanjut.`, tombol: 'Beri Saran', onKlik: "Nav.go('catatan')" }
    ],
    guru: [
      { ikon: 'attend', warna: 'emerald', judul: 'Isi Presensi Harian', teks: `Catat kehadiran kelas ${esc(u.kelasWali || 'ampuan')} hari ini.`, tombol: 'Buka Presensi', onKlik: "Nav.go('absensi')" },
      { ikon: 'upload', warna: 'primary', judul: 'Unggah Dokumen Ajar', teks: 'Modul Ajar, ATP, CP & materi langsung ke Google Drive.', tombol: 'Upload Modul', onKlik: "Nav.go('dokumen')" },
      { ikon: 'grade',  warna: 'violet',  judul: 'Input & Rekap Nilai',  teks: `Asesmen ${esc(u.mapel || 'mata pelajaran')} — bobot rapor otomatis.`, tombol: 'Kelola Nilai', onKlik: "Nav.go('nilai')" },
      { ikon: 'letter', warna: 'amber',   judul: 'Ajukan Surat Tugas',   teks: 'Diklat, lomba, bimtek & pengawasan ujian.', tombol: 'Buat Pengajuan', onKlik: "Nav.go('surat')" }
    ],
    karyawan: petugasUks(u) ? [
      { ikon: 'health', warna: 'crimson', judul: 'Catat Pasien UKS',   teks: `${T('UksLayanan').filter(x => x.tanggal === hariIni()).length} kunjungan tercatat hari ini.`, tombol: 'Input Pasien', onKlik: "Nav.go('uks')" },
      { ikon: 'pill',   warna: 'emerald', judul: 'Inventaris Obat',    teks: `${T('UksInventaris').filter(o => num(o.stok) <= num(o.stokMin)).length} item berstatus stok kritis.`, tombol: 'Cek Stok', onKlik: "Nav.go('obat')" },
      { ikon: 'wrench', warna: 'amber',   judul: 'Laporkan Kerusakan', teks: 'Sarana prasarana rusak, listrik, atau sanitasi.', tombol: 'Buat Aduan', onKlik: "Nav.go('aduan')" },
      { ikon: 'letter', warna: 'primary', judul: 'Surat Tugas Saya',   teks: 'Pengajuan dinas luar dan rekap SPPD.', tombol: 'Lihat Surat', onKlik: "Nav.go('surat')" }
    ] : [
      { ikon: 'wrench',  warna: 'amber',   judul: 'Laporkan Kerusakan', teks: 'Sarana prasarana rusak, listrik, atau sanitasi.', tombol: 'Buat Aduan', onKlik: "Nav.go('aduan')" },
      { ikon: 'letter',  warna: 'primary', judul: 'Surat Tugas Saya',   teks: 'Pengajuan dinas luar dan rekap SPPD.', tombol: 'Lihat Surat', onKlik: "Nav.go('surat')" },
      { ikon: 'calendar', warna: 'emerald', judul: 'Kalender Akademik', teks: 'Agenda kegiatan dan hari libur sekolah.', tombol: 'Buka Kalender', onKlik: "Nav.go('kalender')" },
      { ikon: 'award',   warna: 'violet',  judul: 'Evaluasi Kinerja',   teks: 'Hasil penilaian kinerja Anda.', tombol: 'Lihat Evaluasi', onKlik: "Nav.go('evaluasi')" }
    ],
    murid: [
      { ikon: 'schedule', warna: 'primary', judul: 'Jadwal & Tugas',   teks: `${T('Tugas').filter(t => !/arsip/i.test(t.status)).length} tugas aktif menunggu dikerjakan.`, tombol: 'Lihat Jadwal', onKlik: "Nav.go('jadwal')" },
      { ikon: 'grade',    warna: 'violet',  judul: 'Nilai Rapor Saya',  teks: `Rata-rata capaian Anda ${fmt1(s.rataNilai)} poin.`, tombol: 'Lihat Nilai', onKlik: "Nav.go('nilai')" },
      { ikon: 'attend',   warna: 'emerald', judul: 'Rekap Kehadiran',   teks: `Persentase hadir Anda ${fmt1(s.rataHadir)}%.`, tombol: 'Lihat Presensi', onKlik: "Nav.go('absensi')" },
      { ikon: 'folder',   warna: 'amber',   judul: 'Materi Pembelajaran', teks: `${fmt(s.dok)} materi dibagikan guru untuk kelas Anda.`, tombol: 'Buka Materi', onKlik: "Nav.go('dokumen')" }
    ]
  };
  const aksi = `<div class="grid g4 mb5">${(aksiPeran[u.peran] || aksiPeran.murid).map(Blok.aksi.bind(Blok)).join('')}</div>`;

  /* ---------- Kartu KPI ---------- */
  const kpi = `<div class="grid g4 mb5">
    ${Blok.stat({ label: murid ? 'Mata Pelajaran Dinilai' : 'Total Murid Aktif', ikon: murid ? 'book' : 'users', warna: 'primary',
        nilai: murid ? new Set(T('Nilai').map(n => n.mapel)).size : fmt(s.aktif),
        kaki: murid ? 'Kurikulum Merdeka' : `Tersebar di ${s.rombel} rombel (L ${s.lk} / P ${s.pr})`,
        delta: murid ? '' : Blok.delta(s.aktif - s.murid === 0 ? 0 : 0) })}
    ${Blok.stat({ label: 'Rata-rata Kehadiran', ikon: 'check-circle', warna: 'emerald', nilai: fmt1(s.rataHadir), satuan: '%',
        bar: s.rataHadir, kaki: `${fmt(s.hadir)} hadir dari ${fmt(s.absTotal)} rekaman presensi`,
        delta: Blok.delta(Math.round((s.rataHadir - target) * 10) / 10) })}
    ${Blok.stat({ label: 'Rata-rata Nilai Akhir', ikon: 'grade', warna: 'violet', nilai: fmt1(s.rataNilai),
        bar: s.rataNilai, kaki: `Ketuntasan KKTP ${s.kktp}: ${fmt1(s.ketuntasan)}%`,
        delta: Blok.delta(Math.round((s.rataNilai - s.kktp) * 10) / 10) })}
    ${Blok.stat({ label: murid ? 'Materi Tersedia' : 'Aduan Sarpras Aktif', ikon: murid ? 'folder' : 'wrench',
        warna: murid ? 'amber' : (s.aduanAktif ? 'crimson' : 'emerald'),
        nilai: murid ? fmt(s.dok) : fmt(s.aduanAktif),
        kaki: murid ? 'Dokumen dibagikan guru' : `${T('AduanKerusakan').filter(a => /selesai/i.test(a.status)).length} tiket telah dituntaskan` })}
  </div>`;

  /* ---------- Grafik tren kehadiran ---------- */
  const grafikTren = tren.labels.length
    ? Grafik.garis('chTren', tren.labels, [
        { nama: 'Kehadiran (%)', data: tren.data, warna: '#1E40AF' },
        { nama: 'Target Minimal', data: tren.labels.map(() => target), warna: '#8B5CF6', area: false }
      ], { tinggi: 250, judul: 'Tren kehadiran harian' })
    : UI.kosong('Belum ada rekaman presensi', 'Grafik tren akan muncul setelah presensi pertama tercatat.');

  /* ---------- Distribusi nilai per mapel (donat) ---------- */
  const perMapel = kelompok(T('Nilai'), 'mapel');
  const dataDonat = Object.keys(perMapel).slice(0, 6).map(m => {
    const r = perMapel[m].reduce((a, n) => a + num(n.nilaiAkhir), 0) / perMapel[m].length;
    return { nama: m, nilai: Math.round(r * 10) / 10, teks: fmt1(r) + ' pt' };
  });
  const donat = dataDonat.length
    ? Grafik.donat('chMapel', dataDonat, { tengah: fmt1(s.rataNilai), label: 'Rata-rata' })
    : UI.kosong('Belum ada nilai', 'Distribusi mata pelajaran akan tampil setelah nilai diisi.');

  /* ---------- Agenda terdekat ---------- */
  const agenda = sortBy(T('Kalender').filter(k => { const d = selisihHari(k.tanggalMulai); return d !== null && d >= -1; }), 'tanggalMulai')
    .slice(0, 4);
  const agendaHtml = agenda.length ? agenda.map(k => {
    const d = new Date(k.tanggalMulai + 'T00:00:00'), sisa = selisihHari(k.tanggalMulai);
    return `<div class="list-row">
      <div class="date-box"><b class="num">${d.getDate()}</b><small>${BULAN[d.getMonth()]}</small></div>
      <div class="body"><b>${esc(k.judul)}</b>
        <small>${k.jamMulai ? esc(k.jamMulai) + ' WIB • ' : ''}${esc(k.tempat || '-')}</small></div>
      ${pil(sisa === 0 ? 'Hari Ini' : (sisa === 1 ? 'Besok' : (sisa > 0 ? 'H-' + sisa : 'Berlangsung')))}
    </div>`;
  }).join('') : `<div class="t-sm muted center" style="padding:20px">Belum ada agenda terdekat.</div>`;

  /* ---------- Tugas / dokumen terbaru ---------- */
  const terbaru = sortBy(T('Tugas'), 'tanggalTerbit', true).slice(0, 4);
  const terbaruHtml = terbaru.length ? terbaru.map(t => {
    const sisa = selisihHari(t.tenggat);
    return `<div class="list-row">
      <div class="stat-ico bg-${sisa !== null && sisa <= 2 ? 'crimson' : 'primary'}" style="width:34px;height:34px">${ico('book')}</div>
      <div class="body"><b>${esc(t.judul)}</b><small>${esc(t.mapel)} • ${esc(t.kelas)} • Tenggat ${tgl(t.tenggat)}</small></div>
      ${pil(sisa === null ? t.status : (sisa < 0 ? 'Lewat Tenggat' : (sisa <= 2 ? 'Mendekati Tenggat' : t.status)))}
    </div>`;
  }).join('') : `<div class="t-sm muted center" style="padding:20px">Belum ada tugas yang diterbitkan.</div>`;

  /* ---------- Wawasan otomatis ---------- */
  const poin = [];
  if (s.absTotal) {
    poin.push(s.rataHadir >= target
      ? { w: 'ok', i: 'check-circle', t: `Kehadiran sekolah <b>${fmt1(s.rataHadir)}%</b> berada di atas target minimal ${target}%. Pertahankan pemantauan harian wali kelas.` }
      : { w: 'warn', i: 'alert', t: `Kehadiran <b>${fmt1(s.rataHadir)}%</b> masih di bawah target ${target}%. Terdapat <b>${s.alpa}</b> rekaman alpa dan <b>${s.sakit}</b> sakit yang perlu konfirmasi berkas.` });
  }
  if (s.nilaiTotal) {
    const lemah = Object.keys(perMapel).map(m => ({ m, r: perMapel[m].reduce((a, n) => a + num(n.nilaiAkhir), 0) / perMapel[m].length }))
      .sort((a, b) => a.r - b.r)[0];
    poin.push({ w: s.ketuntasan >= 85 ? 'ok' : 'info', i: 'target',
      t: `Ketuntasan KKTP mencapai <b>${fmt1(s.ketuntasan)}%</b>. Mata pelajaran dengan rata-rata terendah adalah <b>${esc(lemah.m)}</b> (${fmt1(lemah.r)} poin) — prioritaskan program remedial di sana.` });
  }
  if (s.aduanAktif) poin.push({ w: 'warn', i: 'wrench', t: `<b>${s.aduanAktif} tiket sarpras</b> belum tuntas. Tiket berstatus darurat sebaiknya diselesaikan dalam SLA 2×24 jam.` });
  const stokKritis = T('UksInventaris').filter(o => num(o.stok) <= num(o.stokMin));
  if (stokKritis.length) poin.push({ w: 'bad', i: 'pill', t: `<b>${stokKritis.length} item obat UKS</b> berada pada batas minimum: ${stokKritis.slice(0, 3).map(o => esc(o.nama)).join(', ')}. Ajukan restock ke Puskesmas mitra.` });
  if (!poin.length) poin.push({ w: 'ok', i: 'check-circle', t: 'Seluruh indikator berjalan normal. Belum ada anomali yang terdeteksi pada data terkini.' });

  /* ---------- Rakit ---------- */
  V('dashboard').innerHTML = hero + aksi + kpi + `
    <div class="grid g-main">
      <div class="side-stack">
        ${Blok.kartu({
          judul: 'Tren Kehadiran Harian',
          sub: `Persentase hadir seluruh rekaman presensi • target minimal ${target}%`,
          aksi: `<span class="pill p-primary no-dot">${ico('activity')} Kehadiran</span>
                 <span class="pill p-violet no-dot">${ico('target')} Target</span>`,
          isi: `<div id="chTren">${grafikTren}</div>`
        })}
        ${Blok.kartu({
          judul: 'Tugas & Asesmen Terbaru',
          sub: 'Penugasan yang paling baru diterbitkan guru pengampu',
          aksi: `<button class="btn btn-soft btn-xs" onclick="Nav.go('jadwal')">Lihat Semua ${ico('chev-right')}</button>`,
          isi: terbaruHtml
        })}
      </div>
      <div class="side-stack">
        ${Blok.kartu({ judul: 'Agenda Akademik', aksi: `<button class="btn btn-soft btn-xs" onclick="Nav.go('kalender')">Kalender Lengkap</button>`, isi: agendaHtml })}
        ${Blok.kartu({
          judul: 'Distribusi Capaian per Mapel',
          sub: 'Rata-rata nilai akhir tiap mata pelajaran',
          isi: `<div id="chMapel">${donat}</div>`
        })}
        ${Blok.wawasan(poin)}
      </div>
    </div>`;
};

/* ==========================================================================
   MODUL 2 — DATA MURID
   ========================================================================== */
const FIELD_MURID = () => {
  const kelas = Tbl.opsiUnik(T('Murid'), 'kelas');
  const wali  = Tbl.opsiUnik(T('Murid'), 'waliKelas');
  return [
    { k: 'nisn', t: 'NISN / Kode Murid', wajib: true, pola: /^[0-9A-Za-z\-]{4,20}$/, pesanPola: 'NISN 4–20 karakter (angka/huruf).', hint: 'Wajib unik. Gunakan kode terbitan admin bila murid belum memiliki NISN Dapodik.' },
    { k: 'nis', t: 'NIS Lokal' },
    { k: 'namaLengkap', t: 'Nama Lengkap', wajib: true },
    { k: 'namaPanggilan', t: 'Nama Panggilan' },
    { k: 'jenisKelamin', t: 'Jenis Kelamin', tipe: 'select', wajib: true, opsi: [{ v: 'L', t: 'Laki-laki' }, { v: 'P', t: 'Perempuan' }] },
    { k: 'noAbsen', t: 'Nomor Absen' },
    { k: 'tempatLahir', t: 'Tempat Lahir' },
    { k: 'tanggalLahir', t: 'Tanggal Lahir', tipe: 'date' },
    { k: 'kelas', t: 'Kelas / Rombel', wajib: true, tipe: kelas.length ? 'select' : 'text', opsi: kelas },
    { k: 'fase', t: 'Fase Kurikulum', tipe: 'select', opsi: FASE_OPSI,
      hint: 'Otomatis mengikuti kelas: Fase A (kelas 1–2), Fase B (3–4), Fase C (5–6).' },
    { k: 'waliKelas', t: 'Wali Kelas', tipe: wali.length ? 'select' : 'text', opsi: wali },
    { k: 'agama', t: 'Agama', tipe: 'select', opsi: ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'] },
    { k: 'namaOrtu', t: 'Nama Orang Tua / Wali' },
    { k: 'telpOrtu', t: 'Telepon Orang Tua' },
    { k: 'alamat', t: 'Alamat Domisili', tipe: 'textarea', span2: true },
    { k: 'status', t: 'Status Peserta Didik', tipe: 'select', wajib: true, nilai: 'aktif',
      opsi: [{ v: 'aktif', t: 'Aktif' }, { v: 'pindah', t: 'Pindah Sekolah' }, { v: 'lulus', t: 'Lulus / Alumni' }, { v: 'nonaktif', t: 'Nonaktif / Cuti' }] }
  ];
};

Views.murid = function () {
  const s = statistik(), data = T('Murid'), bisaEdit = ['admin', 'guru'].includes(App.user.peran);
  const adm = App.user.peran === 'admin';

  const tabel = Tbl.html({
    id: 'tMurid', data, perHal: 8, pilih: adm,
    cari: ['namaLengkap', 'nisn', 'nis', 'noAbsen', 'namaPanggilan'],
    cariLabel: 'Cari berdasarkan NISN, nama siswa, atau no absen…',
    filter: [
      { k: 'kelas',  label: 'Semua Kelas',  opsi: Tbl.opsiUnik(data, 'kelas') },
      { k: 'status', label: 'Semua Status', opsi: Tbl.opsiUnik(data, 'status') },
      { k: 'jenisKelamin', label: 'Jenis Kelamin (Semua)', opsi: ['L', 'P'] }
    ],
    urut: 'kelas',
    kolom: [
      { k: 'noAbsen', t: 'No Abs', w: '68px', cls: 'ctr', r: r => `<span class="num strong">${esc(r.noAbsen || '-')}</span>` },
      { k: 'nisn', t: 'NISN', w: '110px', r: r => `<span class="num" style="color:var(--primary);font-weight:600">${esc(r.nisn)}</span>` },
      { k: 'namaLengkap', t: 'Nama Lengkap & Panggilan', r: r => `<div class="cell-main">${Blok.avatar(r.namaLengkap, 'sm')}
          <div style="min-width:0"><b>${esc(r.namaLengkap)}</b>
          <small>Panggilan: ${esc(r.namaPanggilan || '-')} • ${esc(r.tempatLahir || '-')}, ${tgl(r.tanggalLahir)}</small></div></div>` },
      { k: 'jenisKelamin', t: 'L/P', w: '58px', cls: 'ctr', r: r => `<span class="pill ${r.jenisKelamin === 'L' ? 'p-sky' : 'p-violet'} no-dot">${esc(r.jenisKelamin || '-')}</span>` },
      { k: 'kelas', t: 'Kelas', w: '120px', r: r => `<b>${esc(r.kelas)}</b><br><small class="muted">${esc(r.fase || '-')}</small>` },
      { k: 'waliKelas', t: 'Wali Kelas', w: '170px', r: r => `<span class="t-sm">${esc(r.waliKelas || '-')}</span>` },
      { k: 'status', t: 'Status', w: '112px', r: r => pil(r.status) }
    ],
    aksiBaris: bisaEdit ? r => Blok.aksiBaris([
      { i: 'eye', t: 'Lihat detail', on: `Murid.detail('${r.id}')` },
      { i: 'edit', t: 'Ubah data', on: `Murid.form('${r.id}')` },
      ...(adm ? [{ i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'Murid',ids:['${r.id}'],label:'data murid',views:['murid','dashboard']})` }] : [])
    ]) : r => Blok.aksiBaris([{ i: 'eye', t: 'Lihat detail', on: `Murid.detail('${r.id}')` }]),
    aksiMassal: adm ? ids => `
      <button class="btn btn-ghost btn-sm" onclick="Murid.ubahMassal()">${ico('edit')} Ubah Status</button>
      <button class="btn btn-danger btn-sm" onclick="Murid.hapusMassal()">${ico('trash')} Hapus Terpilih</button>` : null,
    kosong: { judul: 'Belum ada data murid', pesan: 'Tambahkan murid satu per satu atau gunakan unggah massal dari Excel/CSV.' }
  });

  V('murid').innerHTML =
    Blok.hdr({
      ikon: 'users', warna: 'primary',
      tag: [{ t: `${fmt(s.aktif)} Murid Aktif`, w: 'emerald' }, { t: 'Sinkron Google Sheets', w: 'primary', i: 'cloud' }],
      judul: `Data Induk Murid ${esc(App.sekolah.nama || '')}`,
      sub: 'Basis data terpadu peserta didik dengan validasi NISN otomatis, penandaan massal, dan sinkronisasi dua arah ke Google Sheets &amp; Workspace ID.',
      aksi: `<button class="btn btn-ghost" onclick="Murid.ekspor()">${ico('download')} Ekspor Laporan</button>
             ${adm ? `<button class="btn btn-ghost" onclick="Murid.impor()">${ico('upload')} Unggah Massal</button>` : ''}
             ${bisaEdit ? `<button class="btn btn-primary" onclick="Murid.form()">${ico('plus')} Tambah Murid Baru</button>` : ''}`
    }) +
    `<div class="grid g4 mb5">
      ${Blok.stat({ label: 'Total Siswa Terdaftar', ikon: 'cap', warna: 'primary', nilai: fmt(s.murid), kaki: `Tahun Ajaran ${esc(App.konfig.TAHUN_AJARAN || '-')}` })}
      ${Blok.stat({ label: 'Laki-laki & Perempuan', ikon: 'users', warna: 'violet', nilai: `${fmt(s.lk)} <small>/ ${fmt(s.pr)}</small>`, kaki: `Rasio ${fmt1(pct(s.lk, s.aktif))}% : ${fmt1(pct(s.pr, s.aktif))}%` })}
      ${Blok.stat({ label: 'Kelas & Rombel', ikon: 'school', warna: 'amber', nilai: fmt(s.rombel), satuan: 'Rombel Aktif', kaki: 'Fase A, B &amp; C (Kurikulum Merdeka)' })}
      ${Blok.stat({ label: 'Status Keaktifan', ikon: 'check-circle', warna: 'emerald', nilai: fmt1(pct(s.aktif, s.murid)), satuan: '%', bar: pct(s.aktif, s.murid), kaki: `${fmt(s.murid - s.aktif)} murid pindah / lulus / nonaktif` })}
    </div>` +
    Blok.kartu({ isi: tabel }) +
    `<div class="grid g3 mt5">
      ${[['shield', 'emerald', 'Validasi NISN Otomatis', 'Setiap data murid baru dicek keunikannya terhadap standar NISN Dapodik Kemendikbudristek secara instan sebelum disimpan.'],
         ['db', 'primary', 'Batch Quota Safe (&lt; 6 Menit)', 'Impor massal diproses per 150 baris agar batas runtime eksekusi Google Apps Script selalu terjaga aman.'],
         ['camera', 'violet', 'Integrasi Foto Google Drive', 'Foto profil murid dialokasikan pada folder khusus di Drive tanpa membebani ukuran berkas spreadsheet.']]
        .map(([i, w, j, t]) => `<div class="card card-pad"><div class="row mb3" style="gap:10px">
            <div class="stat-ico bg-${w}" style="width:32px;height:32px">${ico(i)}</div><b class="t-title">${j}</b></div>
          <p class="t-sm muted" style="margin:0;line-height:1.6">${t}</p></div>`).join('')}
    </div>`;
};

const Murid = {
  form(id) {
    const data = id ? T('Murid').find(m => m.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Data Murid' : 'Tambah Murid Baru',
      sub: id ? esc(data.namaLengkap) : 'Lengkapi identitas peserta didik sesuai dokumen resmi.',
      entitas: 'Murid', fields: FIELD_MURID(), data, lebar: 'wide',
      views: ['murid', 'dashboard', 'absensi', 'nilai'],
      sebelum: (isi, rec) => { const f = faseDariKelas(rec.kelas); if (f) rec.fase = f; }   // v1.1
    });
  },

  detail(id) {
    const m = T('Murid').find(x => x.id === id); if (!m) return;
    const nilai = T('Nilai').filter(n => n.muridId === id || String(n.nisn) === String(m.nisn));
    const abs   = T('Absensi').filter(a => a.muridId === id || String(a.nisn) === String(m.nisn));
    const cat   = T('CatatanAnak').filter(c => c.muridId === id || String(c.nisn) === String(m.nisn));
    const hadir = abs.filter(a => a.status === 'Hadir').length;
    const rata  = nilai.length ? nilai.reduce((s, n) => s + num(n.nilaiAkhir), 0) / nilai.length : 0;

    UI.modal({
      judul: m.namaLengkap, sub: `${m.kelas} • NISN ${m.nisn}`, lebar: 'wide',
      isi: `<div class="row mb5" style="gap:16px">
              <div class="avatar lg">${esc(inisial(m.namaLengkap))}</div>
              <div style="flex:1;min-width:0">
                <div class="row-tight">${pil(m.status)}<span class="pill p-slate no-dot">${esc(m.fase || '-')}</span>
                  <span class="pill p-sky no-dot">${m.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}</span></div>
                <div class="t-sm muted mt2">Wali Kelas: ${esc(m.waliKelas || '-')}</div>
              </div>
            </div>
            <div class="grid g3 mb5">
              ${Blok.stat({ label: 'Rata-rata Nilai', ikon: 'grade', warna: 'violet', nilai: fmt1(rata), bar: rata, kaki: `${nilai.length} mata pelajaran` })}
              ${Blok.stat({ label: 'Kehadiran', ikon: 'check-circle', warna: 'emerald', nilai: fmt1(pct(hadir, abs.length)), satuan: '%', bar: pct(hadir, abs.length), kaki: `${hadir} dari ${abs.length} sesi` })}
              ${Blok.stat({ label: 'Catatan BK', ikon: 'note', warna: cat.length ? 'amber' : 'slate', nilai: fmt(cat.length), kaki: `Total poin ${cat.reduce((s, c) => s + num(c.poin), 0)}` })}
            </div>
            <dl style="margin:0">
              <div class="kv"><dt>NIS Lokal</dt><dd class="num">${esc(m.nis || '-')}</dd></div>
              <div class="kv"><dt>Tempat, Tanggal Lahir</dt><dd>${esc(m.tempatLahir || '-')}, ${tgl(m.tanggalLahir, true)}</dd></div>
              <div class="kv"><dt>Agama</dt><dd>${esc(m.agama || '-')}</dd></div>
              <div class="kv"><dt>Alamat</dt><dd style="max-width:60%">${esc(m.alamat || '-')}</dd></div>
              <div class="kv"><dt>Orang Tua / Wali</dt><dd>${esc(m.namaOrtu || '-')}</dd></div>
              <div class="kv"><dt>Telepon</dt><dd class="num">${esc(m.telpOrtu || '-')}</dd></div>
            </dl>
            ${nilai.length ? `<h4 class="t-title mt5 mb3">Capaian Nilai</h4>
              <div class="tbl-wrap"><table class="tbl" style="min-width:420px"><thead><tr>
                <th>Mata Pelajaran</th><th class="num">Formatif</th><th class="num">ASTS</th><th class="num">ASAS</th>
                <th class="num">Nilai Akhir</th><th>Status</th></tr></thead><tbody>
                ${nilai.map(n => `<tr><td><b>${esc(n.mapel)}</b></td><td class="num">${fmt1(n.formatif)}</td>
                  <td class="num">${fmt1(n.asts)}</td><td class="num">${fmt1(n.asas)}</td>
                  <td class="num strong" style="color:${num(n.nilaiAkhir) >= num(n.kktp) ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(n.nilaiAkhir)}</td>
                  <td>${pil(n.statusTuntas)}</td></tr>`).join('')}
              </tbody></table></div>` : ''}`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
             ${['admin', 'guru'].includes(App.user.peran) ? `<button class="btn btn-primary" onclick="UI.tutup();Murid.form('${m.id}')">${ico('edit')} Ubah Data</button>` : ''}`
    });
  },

  hapusMassal() {
    const ids = Tbl.terpilih('tMurid');
    if (!ids.length) return Toast.warn('Belum ada pilihan', 'Centang minimal satu baris murid.');
    Form.hapus({ entitas: 'Murid', ids, label: 'data murid', views: ['murid', 'dashboard'] });
  },

  ubahMassal() {
    const ids = Tbl.terpilih('tMurid');
    if (!ids.length) return Toast.warn('Belum ada pilihan', 'Centang minimal satu baris murid.');
    UI.modal({
      judul: `Ubah Status ${ids.length} Murid`, lebar: 'slim',
      sub: 'Perubahan diterapkan ke seluruh baris yang Anda centang.',
      isi: `<div class="field"><label for="msStatus">Status Baru</label>
              <select class="sel" id="msStatus">
                <option value="aktif">Aktif</option><option value="pindah">Pindah Sekolah</option>
                <option value="lulus">Lulus / Alumni</option><option value="nonaktif">Nonaktif / Cuti</option>
              </select></div>
            <div class="alert a-warn">${ico('alert')}<div>Status <b>lulus</b> dan <b>pindah</b> akan mengeluarkan murid dari perhitungan statistik aktif, namun arsip datanya tetap tersimpan.</div></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="Murid.simpanMassal()">${ico('save')} Terapkan</button>`
    });
  },

  async simpanMassal() {
    const ids = Tbl.terpilih('tMurid'), st = document.getElementById('msStatus').value;
    UI.tutup();
    const set = new Set(ids);
    App.db.Murid = T('Murid').map(m => set.has(m.id) ? Object.assign({}, m, { status: st }) : m);
    Boot.simpanSnapshot(); Nav.invalidate('murid', 'dashboard');
    Toast.ok(`${ids.length} murid diperbarui`, 'Menyinkronkan ke Google Sheets…');
    try {
      UI.sync(true);
      const r = await api('apiUbahStatusMassal', App.token, 'Murid', ids, { status: st });
      UI.sync(false);
      if (!r.success) Toast.bad('Gagal di server', r.message);
    } catch (e) { UI.sync(false); }
  },

  ekspor() {
    Ekspor.pilih('Data_Murid', Tbl._saring('tMurid'), [
      { t: 'No Absen', k: 'noAbsen' }, { t: 'NISN', k: 'nisn' }, { t: 'NIS', k: 'nis' },
      { t: 'Nama Lengkap', k: 'namaLengkap' }, { t: 'Panggilan', k: 'namaPanggilan' },
      { t: 'L/P', k: 'jenisKelamin' }, { t: 'Tempat Lahir', k: 'tempatLahir' }, { t: 'Tanggal Lahir', k: 'tanggalLahir' },
      { t: 'Kelas', k: 'kelas' }, { t: 'Fase', k: 'fase' }, { t: 'Wali Kelas', k: 'waliKelas' },
      { t: 'Agama', k: 'agama' }, { t: 'Alamat', k: 'alamat' }, { t: 'Orang Tua', k: 'namaOrtu' },
      { t: 'Telepon', k: 'telpOrtu' }, { t: 'Status', k: 'status' }
    ]);
  },

  impor() {
    UI.modal({
      judul: 'Unggah Massal Data Murid',
      sub: 'Format CSV dipisah titik koma (;) atau koma (,) dengan baris pertama sebagai nama kolom.',
      isi: `<div class="alert a-info mb4">${ico('info')}<div>
              Kolom yang dikenali: <b>nisn, nis, namaLengkap, namaPanggilan, jenisKelamin, noAbsen, tempatLahir,
              tanggalLahir, kelas, fase, waliKelas, agama, alamat, namaOrtu, telpOrtu, status</b>.<br>
              Format tanggal lahir wajib <b>YYYY-MM-DD</b>. NISN yang sudah ada akan <b>diperbarui</b>, bukan diduplikasi.</div></div>
            <button class="drop" style="width:100%" onclick="Murid.pilihCsv()" type="button">
              ${ico('upload')}<b>Klik untuk memilih berkas CSV</b>
              <small>Diproses bertahap 150 baris per batch agar aman terhadap batas runtime 6 menit Apps Script.</small>
            </button>
            <div class="mt4"><button class="btn btn-ghost btn-sm btn-block" onclick="Murid.templat()">${ico('download')} Unduh Templat CSV Kosong</button></div>
            <div id="imporLog" class="mt4"></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>`
    });
  },

  templat() {
    Ekspor.csv('Templat_Impor_Murid', [{
      nisn: '0061298411', nis: '20240001', namaLengkap: 'Nama Lengkap Murid', namaPanggilan: 'Nama',
      jenisKelamin: 'L', noAbsen: '01', tempatLahir: 'Kediri', tanggalLahir: '2008-01-15',
      kelas: '1A', fase: 'Fase A', waliKelas: 'Nama Wali Kelas', agama: 'Islam',
      alamat: 'Jl. Contoh No. 1', namaOrtu: 'Nama Orang Tua', telpOrtu: '081234567890', status: 'aktif'
    }], ['nisn','nis','namaLengkap','namaPanggilan','jenisKelamin','noAbsen','tempatLahir','tanggalLahir',
         'kelas','fase','waliKelas','agama','alamat','namaOrtu','telpOrtu','status'].map(k => ({ t: k, k })));
  },

  pilihCsv() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.csv,text/csv'; inp.style.display = 'none';
    inp.onchange = () => {
      const f = inp.files[0]; inp.remove();
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => Murid.prosesCsv(String(fr.result));
      fr.readAsText(f, 'UTF-8');
    };
    document.body.appendChild(inp); inp.click();
  },

  async prosesCsv(teks) {
    const log = document.getElementById('imporLog');
    const baris = teks.replace(/^﻿/, '').split(/\r?\n/).filter(b => b.trim());
    if (baris.length < 2) { log.innerHTML = `<div class="alert a-bad">${ico('alert')}<div>Berkas kosong atau hanya berisi header.</div></div>`; return; }

    const pisah = baris[0].includes(';') ? ';' : ',';
    const bagi = b => {
      const out = []; let kini = '', dalam = false;
      for (let i = 0; i < b.length; i++) {
        const c = b[i];
        if (c === '"') { if (dalam && b[i + 1] === '"') { kini += '"'; i++; } else dalam = !dalam; }
        else if (c === pisah && !dalam) { out.push(kini); kini = ''; }
        else kini += c;
      }
      out.push(kini); return out.map(x => x.trim());
    };

    const header = bagi(baris[0]);
    const rows = baris.slice(1).map(b => {
      const sel = bagi(b), o = {};
      header.forEach((h, i) => o[h] = sel[i] !== undefined ? sel[i] : '');
      return o;
    });

    log.innerHTML = `<div class="alert a-info">${ico('info')}<div><b>${rows.length} baris</b> terbaca. Memproses bertahap…</div></div>
                     <div class="stat-bar mt3"><i class="fill-primary" id="imporBar" style="width:0%"></i></div>`;

    let offset = 0, totalBaru = 0, totalUbah = 0, ditolak = [];
    try {
      while (true) {
        const r = await api('apiImporMurid', App.token, rows, offset);
        if (!r.success) { log.innerHTML = `<div class="alert a-bad">${ico('alert')}<div>${esc(r.message)}</div></div>`; return; }
        totalBaru += num(r.data.baru); totalUbah += num(r.data.diperbarui);
        ditolak = ditolak.concat(r.data.ditolak || []);
        offset = r.data.offset;
        const bar = document.getElementById('imporBar');
        if (bar) bar.style.width = Math.min(100, pct(offset, rows.length)) + '%';
        if (r.data.selesai) break;
      }
      log.innerHTML = `<div class="alert a-ok">${ico('check-circle')}<div>
          <b>Impor selesai.</b> ${totalBaru} murid baru ditambahkan, ${totalUbah} data diperbarui.
          ${ditolak.length ? `<br><b>${ditolak.length} baris ditolak:</b><br>${ditolak.slice(0, 8).map(esc).join('<br>')}${ditolak.length > 8 ? '<br>…' : ''}` : ''}
        </div></div>`;
      Toast.ok('Impor selesai', `${totalBaru} baru, ${totalUbah} diperbarui.`);
      Boot.segarkan(false);
    } catch (e) {
      log.innerHTML = `<div class="alert a-bad">${ico('alert')}<div>${esc(e.message)}</div></div>`;
    }
  }
};

/* ==========================================================================
   MODUL 3 — ABSENSI / PRESENSI
   ========================================================================== */
const STATUS_HADIR = [
  { k: 'Hadir', s: 'H', w: 'emerald' }, { k: 'Sakit', s: 'S', w: 'amber' },
  { k: 'Izin',  s: 'I', w: 'violet'  }, { k: 'Alpa',  s: 'A', w: 'crimson' }
];

const Absen = {
  draft: {},        // muridId -> {status, keterangan}
  kelas: '', mapel: '', tanggal: '', jamKe: '', sesi: 'Mapel',

  kelasTersedia() {
    const u = App.user, semua = Tbl.opsiUnik(T('Murid').filter(m => m.status === 'aktif'), 'kelas');
    if (u.peran !== 'guru') return semua;
    const diampu = Tbl.opsiUnik(T('Jadwal').filter(j => j.guruNama === u.nama), 'kelas');
    const gab = Array.from(new Set([...(u.kelasWali ? [u.kelasWali] : []), ...diampu]));
    return gab.length ? gab.filter(k => semua.includes(k)) : semua;
  },

  mapelTersedia() {
    const u = App.user;
    const dari = Tbl.opsiUnik(T('Jadwal').filter(j => !this.kelas || j.kelas === this.kelas), 'mapel');
    if (u.peran === 'guru' && u.mapel) return Array.from(new Set([u.mapel, ...dari]));
    return dari.length ? dari : ['Umum'];
  },

  muatDraft() {
    const sudah = T('Absensi').filter(a => a.tanggal === this.tanggal && a.kelas === this.kelas && a.mapel === this.mapel);
    const peta = {}; sudah.forEach(a => peta[a.muridId] = a);
    this.draft = {};
    T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif').forEach(m => {
      const a = peta[m.id];
      this.draft[m.id] = { status: a ? a.status : 'Hadir', keterangan: a ? a.keterangan : '' };
    });
  },

  set(muridId, status) {
    if (!this.draft[muridId]) this.draft[muridId] = { status: 'Hadir', keterangan: '' };
    this.draft[muridId].status = status;
    const baris = document.getElementById('ab-' + muridId);
    if (baris) baris.outerHTML = this.barisHtml(T('Murid').find(m => m.id === muridId));
    this.perbaruiRingkas();
  },

  catat(muridId, teks) { if (this.draft[muridId]) this.draft[muridId].keterangan = teks; },

  semuaHadir() {
    Object.keys(this.draft).forEach(id => this.draft[id].status = 'Hadir');
    Views.absensi();
    Toast.ok('Semua ditandai hadir', 'Ubah manual bila ada siswa yang berhalangan.');
  },

  setSemua(st) {
    Object.keys(this.draft).forEach(id => this.draft[id].status = st);
    Views.absensi();
  },

  hitung() {
    const h = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    Object.values(this.draft).forEach(d => h[d.status] = (h[d.status] || 0) + 1);
    h.total = Object.keys(this.draft).length;
    return h;
  },

  perbaruiRingkas() {
    const h = this.hitung();
    STATUS_HADIR.forEach(s => {
      const el = document.getElementById('cnt' + s.s);
      if (el) el.textContent = fmt(h[s.k] || 0);
      const pc = document.getElementById('pct' + s.s);
      if (pc) pc.textContent = fmt1(pct(h[s.k] || 0, h.total)) + '%';
    });
    const bar = document.getElementById('barHadir');
    if (bar) bar.style.width = pct(h.Hadir, h.total) + '%';
    const isi = document.getElementById('absIsi');
    if (isi) isi.textContent = `${h.total - (h.Alpa || 0)}/${h.total} Diisi`;
  },

  barisHtml(m) {
    if (!m) return '';
    const d = this.draft[m.id] || { status: 'Hadir', keterangan: '' };
    const w = STATUS_HADIR.find(s => s.k === d.status) || STATUS_HADIR[0];
    return `<tr id="ab-${m.id}" class="${d.status === 'Alpa' ? 'danger-row' : ''}">
      <td class="ctr num strong">${esc(m.noAbsen || '-')}</td>
      <td>${Blok.orang(m.namaLengkap, 'NISN ' + m.nisn)}</td>
      <td class="ctr"><span class="pill ${m.jenisKelamin === 'L' ? 'p-sky' : 'p-violet'} no-dot">${esc(m.jenisKelamin)}</span></td>
      <td><div class="row-tight" style="flex-wrap:nowrap" role="group" aria-label="Status kehadiran ${esc(m.namaLengkap)}">
        ${STATUS_HADIR.map(s => `<button type="button"
            class="btn btn-xs ${d.status === s.k ? '' : 'btn-ghost'}"
            style="${d.status === s.k ? `background:var(--${s.w}-strong);color:#fff;border-color:var(--${s.w}-strong);` : ''}min-width:32px;padding:0 7px"
            title="${s.k}" aria-pressed="${d.status === s.k}"
            onclick="Absen.set('${m.id}','${s.k}')">${s.s}</button>`).join('')}
      </div></td>
      <td><input class="inp" style="min-height:34px;font-size:12.5px" value="${esc(d.keterangan)}"
            placeholder="Tambah catatan…" aria-label="Catatan untuk ${esc(m.namaLengkap)}"
            oninput="Absen.catat('${m.id}',this.value)"></td>
    </tr>`;
  },

  async simpan() {
    const daftar = T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif').map(m => ({
      muridId: m.id, muridNama: m.namaLengkap, nisn: m.nisn,
      status: (this.draft[m.id] || {}).status || 'Hadir',
      keterangan: (this.draft[m.id] || {}).keterangan || ''
    }));
    if (!daftar.length) return Toast.warn('Tidak ada murid', 'Pilih kelas yang memiliki murid aktif.');

    const header = { tanggal: this.tanggal, kelas: this.kelas, mapel: this.mapel, jenisSesi: this.sesi, jamKe: this.jamKe };

    /* Optimistic: perbarui data lokal lebih dulu agar grafik & rekap langsung berubah. */
    const sisa = T('Absensi').filter(a => !(a.tanggal === this.tanggal && a.kelas === this.kelas && a.mapel === this.mapel));
    App.db.Absensi = sisa.concat(daftar.map(d => Object.assign({
      id: 'tmp_' + uid(), guruNama: App.user.nama, guruId: App.user.id
    }, header, d)));
    Boot.simpanSnapshot();
    Nav.invalidate('dashboard');
    Toast.ok('Presensi tersimpan', `${daftar.length} siswa kelas ${this.kelas} — menyinkronkan…`);

    try {
      UI.sync(true);
      const r = await api('apiSimpanAbsensi', App.token, header, daftar);
      UI.sync(false);
      if (!r.success) Toast.bad('Gagal menyimpan', r.message);
      else Boot.segarkan(false);
    } catch (e) { UI.sync(false); }
  },

  ekspor() {
    Ekspor.pilih('Rekap_Absensi', T('Absensi'), [
      { t: 'Tanggal', k: 'tanggal' }, { t: 'Kelas', k: 'kelas' }, { t: 'Mapel', k: 'mapel' },
      { t: 'Jam Ke', k: 'jamKe' }, { t: 'NISN', k: 'nisn' }, { t: 'Nama', k: 'muridNama' },
      { t: 'Status', k: 'status' }, { t: 'Keterangan', k: 'keterangan' }, { t: 'Guru', k: 'guruNama' }
    ]);
  }
};

Views.absensi = function () {
  const u = App.user, tab = Tab.state.absensi || (u.peran === 'murid' ? 'rekap' : 'input');

  /* ---------------- Tampilan khusus murid ---------------- */
  if (u.peran === 'murid') {
    const abs = T('Absensi'), h = abs.filter(a => a.status === 'Hadir').length;
    const perBulan = {};
    abs.forEach(a => { const b = String(a.tanggal).slice(0, 7); perBulan[b] = perBulan[b] || { h: 0, t: 0 }; perBulan[b].t++; if (a.status === 'Hadir') perBulan[b].h++; });
    const bln = Object.keys(perBulan).sort();

    V('absensi').innerHTML = Blok.hdr({
      ikon: 'attend', warna: 'emerald', tag: [{ t: esc(u.jabatan || 'Peserta Didik'), w: 'primary' }],
      judul: 'Rekap Kehadiran Saya',
      sub: 'Riwayat presensi harian Anda pada seluruh mata pelajaran, tersinkron otomatis dari input guru pengampu.',
      aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Rekap Kehadiran')">${ico('print')} Cetak</button>`
    }) +
    `<div class="grid g4 mb5">
      ${STATUS_HADIR.map(s => Blok.stat({
        label: s.k, ikon: s.k === 'Hadir' ? 'check-circle' : (s.k === 'Alpa' ? 'x-circle' : 'info'),
        warna: s.w, nilai: fmt(abs.filter(a => a.status === s.k).length),
        kaki: fmt1(pct(abs.filter(a => a.status === s.k).length, abs.length)) + '% dari total sesi'
      })).join('')}
    </div>
    <div class="grid g-main">
      ${Blok.kartu({
        judul: 'Riwayat Presensi', sub: `Persentase kehadiran keseluruhan ${fmt1(pct(h, abs.length))}%`,
        isi: Tbl.html({
          id: 'tAbsMurid', data: sortBy(abs, 'tanggal', true), perHal: 10,
          cari: ['mapel', 'tanggal'], cariLabel: 'Cari tanggal atau mapel…',
          filter: [{ k: 'status', label: 'Semua Status', opsi: ['Hadir', 'Sakit', 'Izin', 'Alpa'] }],
          kolom: [
            { k: 'tanggal', t: 'Tanggal', r: r => `<b>${tgl(r.tanggal)}</b><br><small class="muted">${HARI[new Date(r.tanggal + 'T00:00:00').getDay()] || ''}</small>` },
            { k: 'mapel', t: 'Mata Pelajaran', r: r => `${esc(r.mapel)}<br><small class="muted">Jam ke-${esc(r.jamKe || '-')}</small>` },
            { k: 'guruNama', t: 'Guru Pengampu' },
            { k: 'status', t: 'Status', w: '110px', r: r => pil(r.status) },
            { k: 'keterangan', t: 'Keterangan', r: r => `<span class="t-sm muted">${esc(r.keterangan || '-')}</span>` }
          ],
          kosong: { judul: 'Belum ada presensi', pesan: 'Rekap akan muncul setelah guru mengisi presensi kelas Anda.' }
        })
      })}
      ${Blok.kartu({
        judul: 'Kehadiran per Bulan',
        isi: bln.length ? Grafik.batang('chAbsBulan', bln.map(b => ({
          nama: BULAN[parseInt(b.slice(5), 10) - 1] || b, nilai: pct(perBulan[b].h, perBulan[b].t), aktif: b === hariIni().slice(0, 7)
        })), { ambang: num(App.konfig.TARGET_HADIR) || 90, ambangLabel: 'Target', satuan: '%' })
          : UI.kosong('Belum ada data', 'Grafik akan tampil setelah ada rekaman presensi.')
      })}
    </div>`;
    return;
  }

  /* ---------------- Tampilan admin / pimpinan / guru ---------------- */
  const kelasOpsi = Absen.kelasTersedia();
  if (!Absen.kelas || !kelasOpsi.includes(Absen.kelas)) Absen.kelas = kelasOpsi[0] || '';
  const mapelOpsi = Absen.mapelTersedia();
  if (!Absen.mapel || !mapelOpsi.includes(Absen.mapel)) Absen.mapel = mapelOpsi[0] || 'Umum';
  if (!Absen.tanggal) Absen.tanggal = hariIni();
  Absen.muatDraft();

  const siswa = T('Murid').filter(m => m.kelas === Absen.kelas && m.status === 'aktif');
  const h = Absen.hitung(), target = num(App.konfig.TARGET_HADIR) || 90;
  const bisaIsi = ['admin', 'guru'].includes(u.peran);

  /* --- tab rekap --- */
  let konten;
  if (tab === 'rekap') {
    const perKelas = kelompok(T('Absensi'), 'kelas');
    const rekap = Object.keys(perKelas).map(k => {
      const a = perKelas[k];
      return {
        id: k, kelas: k, total: a.length,
        hadir: a.filter(x => x.status === 'Hadir').length,
        sakit: a.filter(x => x.status === 'Sakit').length,
        izin:  a.filter(x => x.status === 'Izin').length,
        alpa:  a.filter(x => x.status === 'Alpa').length,
        persen: pct(a.filter(x => x.status === 'Hadir').length, a.length)
      };
    });
    konten = Blok.kartu({
      judul: 'Rekapitulasi Kehadiran per Rombel',
      sub: 'Akumulasi seluruh sesi presensi yang tercatat pada basis data',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Absen.ekspor()">${ico('download')} Ekspor Excel</button>`,
      isi: Tbl.html({
        id: 'tRekapAbs', data: rekap, perHal: 10, urut: 'kelas',
        kolom: [
          { k: 'kelas', t: 'Rombel', r: r => `<b>${esc(r.kelas)}</b>` },
          { k: 'total', t: 'Total Sesi', cls: 'num' },
          { k: 'hadir', t: 'Hadir', cls: 'num', r: r => `<span style="color:var(--emerald-ink);font-weight:600">${fmt(r.hadir)}</span>` },
          { k: 'sakit', t: 'Sakit', cls: 'num' }, { k: 'izin', t: 'Izin', cls: 'num' },
          { k: 'alpa', t: 'Alpa', cls: 'num', r: r => `<span style="color:var(--crimson-ink);font-weight:600">${fmt(r.alpa)}</span>` },
          { k: 'persen', t: 'Persentase Hadir', w: '210px', r: r => `
            <div class="row-tight" style="gap:9px">
              <span class="bar" style="flex:1;height:7px;border-radius:99px;background:var(--row-line);overflow:hidden">
                <i style="display:block;height:100%;width:${r.persen}%;background:var(--${r.persen >= target ? 'emerald' : 'crimson'})"></i></span>
              <b class="num" style="min-width:52px;text-align:right">${fmt1(r.persen)}%</b></div>` },
          { t: 'Capaian', w: '120px', r: r => pil(r.persen >= target ? 'Memenuhi Target' : 'Di Bawah Target') }
        ],
        kosong: { judul: 'Belum ada rekap', pesan: 'Isi presensi harian terlebih dahulu.' }
      })
    });
  } else if (tab === 'izin') {
    const izin = T('Absensi').filter(a => a.status === 'Sakit' || a.status === 'Izin');
    konten = Blok.kartu({
      judul: 'Riwayat Perizinan & Surat Dokter',
      sub: 'Seluruh rekaman sakit dan izin beserta keterangan pendukung',
      isi: Tbl.html({
        id: 'tIzin', data: sortBy(izin, 'tanggal', true), perHal: 10,
        cari: ['muridNama', 'keterangan', 'kelas'], cariLabel: 'Cari nama murid atau keterangan…',
        filter: [{ k: 'status', label: 'Sakit & Izin', opsi: ['Sakit', 'Izin'] }, { k: 'kelas', label: 'Semua Kelas', opsi: Tbl.opsiUnik(izin, 'kelas') }],
        kolom: [
          { k: 'tanggal', t: 'Tanggal', w: '120px', r: r => tgl(r.tanggal) },
          { k: 'muridNama', t: 'Murid', r: r => Blok.orang(r.muridNama, `${r.kelas} • NISN ${r.nisn}`) },
          { k: 'mapel', t: 'Sesi', r: r => `${esc(r.mapel)}<br><small class="muted">Jam ke-${esc(r.jamKe || '-')}</small>` },
          { k: 'status', t: 'Status', w: '100px', r: r => pil(r.status) },
          { k: 'keterangan', t: 'Keterangan', r: r => `<span class="t-sm">${esc(r.keterangan || '-')}</span>` },
          { t: 'Bukti', w: '92px', r: r => r.buktiFileId
              ? `<button class="btn btn-soft btn-xs" onclick="Berkas.pratinjau('${jsq(r.buktiFileId)}','Bukti Izin')">${ico('eye')} Lihat</button>`
              : '<span class="t-sm muted">—</span>' }
        ],
        kosong: { judul: 'Tidak ada perizinan', pesan: 'Seluruh siswa hadir pada rekaman presensi yang tercatat.' }
      })
    });
  } else {
    /* --- tab input presensi --- */
    const filterBar = `<div class="card card-pad mb5">
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px">
        <div class="field mb0"><label for="abKelas">Tingkat / Kelas</label>
          <select class="sel" id="abKelas" onchange="Absen.kelas=this.value;Views.absensi()">
            ${kelasOpsi.map(k => `<option ${k === Absen.kelas ? 'selected' : ''}>${esc(k)}</option>`).join('')}
          </select></div>
        <div class="field mb0"><label for="abMapel">Mata Pelajaran</label>
          <select class="sel" id="abMapel" onchange="Absen.mapel=this.value;Views.absensi()">
            ${mapelOpsi.map(m => `<option ${m === Absen.mapel ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select></div>
        <div class="field mb0"><label for="abTgl">Tanggal Presensi</label>
          <input class="inp" type="date" id="abTgl" value="${esc(Absen.tanggal)}" onchange="Absen.tanggal=this.value;Views.absensi()"></div>
        <div class="field mb0"><label for="abJam">Jam Ke</label>
          <input class="inp" id="abJam" value="${esc(Absen.jamKe)}" placeholder="mis. 3-4" oninput="Absen.jamKe=this.value"></div>
        <div class="field mb0"><label>Jenis Sesi</label>
          <div class="radio-grid">
            ${['Mapel', 'Apel Harian'].map(s => `<label class="radio-opt ${Absen.sesi === s ? 'on' : ''}">
              <input type="radio" name="abSesi" ${Absen.sesi === s ? 'checked' : ''} onchange="Absen.sesi='${s}';Views.absensi()"> ${s}</label>`).join('')}
          </div></div>
      </div></div>`;

    const kartuStat = `<div class="grid g4 mb5" style="grid-template-columns:repeat(auto-fit,minmax(168px,1fr))">
      ${Blok.stat({ label: 'Total Rombel', ikon: 'users', warna: 'primary', nilai: fmt(siswa.length), satuan: 'Siswa', kaki: '100% terdaftar aktif' })}
      ${STATUS_HADIR.map(s => `<div class="stat">
        <div class="stat-top"><span class="stat-label">${s.k} (${s.s})</span>
          <div class="stat-ico bg-${s.w}">${ico(s.k === 'Hadir' ? 'check-circle' : (s.k === 'Alpa' ? 'x-circle' : 'info'))}</div></div>
        <div class="stat-val num" id="cnt${s.s}">${fmt(h[s.k] || 0)}</div>
        ${s.k === 'Hadir' ? `<div class="stat-bar"><i class="fill-emerald" id="barHadir" style="width:${pct(h.Hadir, h.total)}%"></i></div>` : ''}
        <div class="stat-foot"><span class="delta ${s.k === 'Hadir' ? 'd-up' : 'd-flat'}" id="pct${s.s}">${fmt1(pct(h[s.k] || 0, h.total))}%</span></div>
      </div>`).join('')}
    </div>`;

    const tabelSiswa = Blok.kartu({
      judul: `Daftar Siswa Kelas ${esc(Absen.kelas)}`,
      sub: `${siswa.length} terdaftar • ${esc(Absen.mapel)} • ${tgl(Absen.tanggal, true)}`,
      aksi: bisaIsi ? `<span class="t-sm muted">Set semua ke:</span>
        ${STATUS_HADIR.slice(0, 3).map(s => `<button class="btn btn-xs btn-ghost" style="color:var(--${s.w}-ink);font-weight:600"
          onclick="Absen.setSemua('${s.k}')">${s.k} (${s.s})</button>`).join('')}` : '',
      isi: siswa.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>
            <th style="width:62px" class="ctr">No</th><th>Nama Siswa & NISN</th>
            <th style="width:58px" class="ctr">L/P</th><th style="width:206px">Status Kehadiran</th>
            <th>Catatan / Keterangan</th></tr></thead>
          <tbody>${siswa.map(m => Absen.barisHtml(m)).join('')}</tbody></table></div>
          ${bisaIsi ? `<div class="row between mt5" style="gap:12px">
            <div class="t-sm muted">${ico('cloud')} Tersimpan otomatis ke <b>Google Sheets</b> • Apps Script Execution Safe</div>
            <div class="row-tight">
              <button class="btn btn-ghost" onclick="Views.absensi()">Batal &amp; Reset</button>
              <button class="btn btn-primary" onclick="Absen.simpan()">${ico('save')} Simpan Presensi Kelas Ini</button>
            </div></div>` : ''}`
        : UI.kosong('Belum ada murid aktif', `Tidak ada murid berstatus aktif pada kelas ${Absen.kelas}.`)
    });

    /* Panel samping: tren mingguan + perhatian khusus BK */
    const tren = trenKehadiran();
    const dataBar = tren.mentah.slice(-5).map((t, i) => ({
      nama: (HARI[new Date(t + 'T00:00:00').getDay()] || '').slice(0, 3),
      nilai: tren.data[tren.data.length - Math.min(5, tren.mentah.length) + i],
      aktif: t === Absen.tanggal
    }));
    const kritis = (() => {
      const per = {};
      T('Absensi').forEach(a => {
        if (!a.muridId) return;
        per[a.muridId] = per[a.muridId] || { nama: a.muridNama, kelas: a.kelas, alpa: 0, izin: 0, total: 0, hadir: 0 };
        per[a.muridId].total++;
        if (a.status === 'Alpa') per[a.muridId].alpa++;
        if (a.status === 'Izin') per[a.muridId].izin++;
        if (a.status === 'Hadir') per[a.muridId].hadir++;
      });
      return Object.values(per).filter(p => p.alpa >= 1 || pct(p.hadir, p.total) < target)
        .sort((a, b) => b.alpa - a.alpa).slice(0, 4);
    })();

    const samping = `<div class="side-stack">
      ${Blok.kartu({
        judul: 'Tren Kehadiran Mingguan',
        sub: `Persentase per hari • rata-rata ${fmt1(statistik().rataHadir)}%`,
        isi: dataBar.length
          ? `<div id="chAbsHari">${Grafik.batang('chAbsHari', dataBar, { ambang: target, ambangLabel: 'KKM ' + target + '%', satuan: '%' })}</div>
             <div class="alert a-${statistik().rataHadir >= target ? 'ok' : 'warn'} mt4">${ico(statistik().rataHadir >= target ? 'check-circle' : 'alert')}
               <div>${statistik().rataHadir >= target
                 ? `Kehadiran berada di atas target ${target}%. Lanjutkan pemantauan rutin.`
                 : `Kehadiran di bawah target ${target}%. Perlu konfirmasi berkas izin dan tindak lanjut wali kelas.`}</div></div>`
          : UI.kosong('Belum ada data', 'Grafik muncul setelah presensi pertama.')
      })}
      ${Blok.kartu({
        judul: 'Perhatian Khusus (BK)',
        aksi: kritis.length ? `<span class="pill p-crimson no-dot">${kritis.length} Siswa</span>` : '',
        isi: kritis.length ? kritis.map(k => `<div class="list-row">
            ${Blok.avatar(k.nama, 'xs')}
            <div class="body"><b>${esc(k.nama)}</b>
              <small style="color:var(--crimson-ink)">${k.alpa ? `Alpa ${k.alpa}×` : ''}${k.alpa && k.izin ? ' • ' : ''}${k.izin ? `Izin ${k.izin}×` : ''} — kehadiran ${fmt1(pct(k.hadir, k.total))}%</small></div>
            <button class="btn btn-ghost btn-xs" onclick="Nav.go('catatan')">Tindak Lanjut</button>
          </div>`).join('')
          : `<div class="alert a-ok">${ico('check-circle')}<div>Tidak ada siswa yang memerlukan perhatian khusus saat ini.</div></div>`
      })}
    </div>`;

    konten = filterBar + kartuStat + `<div class="grid g-main-wide">${tabelSiswa}${samping}</div>`;
  }

  V('absensi').innerHTML = Blok.hdr({
    ikon: 'attend', warna: 'primary',
    tag: [{ t: 'Akademik / Presensi', w: 'primary' }, { t: `T.A. ${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}`, w: 'slate' }],
    judul: 'Presensi & Absensi Murid',
    sub: 'Pencatatan kehadiran harian per kelas dan mata pelajaran, terintegrasi penuh dengan basis data Google Sheets serta rekap otomatis untuk wali kelas dan BK.',
    aksi: `<button class="btn btn-ghost" onclick="Absen.ekspor()">${ico('download')} Ekspor Rekap</button>
           ${bisaIsi && tab === 'input' ? `<button class="btn btn-ghost" onclick="Absen.semuaHadir()">${ico('check')} Tandai Semua Hadir</button>
           <button class="btn btn-primary" onclick="Absen.simpan()">${ico('cloud')} Simpan & Sinkronkan</button>` : ''}`
  }) +
  Blok.tabs('absensi', [
    { id: 'input', t: 'Input Presensi Harian', i: 'edit', n: `${h.total - (h.Alpa || 0)}/${h.total}` },
    { id: 'rekap', t: 'Rekap & Persentase Kehadiran', i: 'grade' },
    { id: 'izin',  t: 'Riwayat Perizinan & Surat Dokter', i: 'letter', n: T('Absensi').filter(a => /sakit|izin/i.test(a.status)).length }
  ], tab) + konten;
};

/* ==========================================================================
   MODUL 4 — NILAI & ASESMEN KURIKULUM MERDEKA
   ========================================================================== */
const JENIS_NILAI = ['Tertulis', 'Lisan', 'Praktek', 'Proyek', 'Produk', 'Portofolio', 'Penugasan', 'Observasi'];

const Nilai = {
  kelas: '', mapel: '', draft: {}, _kunci: '', _kotor: false, _lamp: null,

  opsiKelas() {
    const u = App.user;
    const semua = Tbl.opsiUnik(T('Murid').filter(m => m.status === 'aktif'), 'kelas');
    if (u.peran !== 'guru') return semua;
    const diampu = Tbl.opsiUnik(T('Jadwal').filter(j => j.guruNama === u.nama), 'kelas');
    const gab = Array.from(new Set([...(u.kelasWali ? [u.kelasWali] : []), ...diampu])).filter(k => semua.includes(k));
    return gab.length ? gab : semua;
  },
  opsiMapel() {
    const u = App.user;
    const dari = Tbl.opsiUnik(T('Jadwal').filter(j => !this.kelas || j.kelas === this.kelas), 'mapel');
    const dariNilai = Tbl.opsiUnik(T('Nilai'), 'mapel');
    const dariTp = Tbl.opsiUnik(T('TujuanPembelajaran').filter(t => !this.kelas || t.kelas === this.kelas), 'mapel');
    const gab = Array.from(new Set([...(u.peran === 'guru' && u.mapel ? [u.mapel] : []), ...dari, ...dariNilai, ...dariTp]));
    return gab.length ? gab : ['Umum'];
  },

  /* ---------- Tujuan Pembelajaran (TP) — tanpa batas jumlah ---------- */
  urutTp(a) {
    return a.slice().sort((x, y) => (num(x.urutan) || 999) - (num(y.urutan) || 999)
      || String(x.kode || '').localeCompare(String(y.kode || ''), 'id', { numeric: true }));
  },
  tpDari(kelas, mapel) {
    const ta = App.konfig.TAHUN_AJARAN || '-', sm = App.konfig.SEMESTER || '-';
    return this.urutTp(T('TujuanPembelajaran').filter(t => t.kelas === kelas && t.mapel === mapel
      && (!t.tahunAjaran || t.tahunAjaran === ta) && (!t.semester || t.semester === sm)));
  },
  tpAktif() { return this.tpDari(this.kelas, this.mapel); },
  petaTp(n) {
    if (!n || !n.nilaiTp) return null;
    if (typeof n.nilaiTp === 'object') return n.nilaiTp;
    try { const o = JSON.parse(n.nilaiTp); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
  },
  bisaUbahTp(t) {
    const u = App.user;
    return u.peran === 'admin' || (u.peran === 'guru' && (!t.guruId || t.guruId === u.id || t.guruNama === u.nama));
  },

  formTp(id) {
    const tps = this.tpAktif();
    const d = id ? T('TujuanPembelajaran').find(t => t.id === id) || {}
                 : { kode: 'TP ' + (tps.length + 1), urutan: tps.length + 1, jenisPenilaian: 'Tertulis', bobot: 1 };
    this._lamp = null;
    Form.crud({
      judul: id ? 'Ubah Tujuan Pembelajaran' : 'Tambah Tujuan Pembelajaran (TP)',
      sub: `${this.mapel} • Kelas ${this.kelas} • ${App.konfig.TAHUN_AJARAN || ''} ${App.konfig.SEMESTER || ''}`,
      entitas: 'TujuanPembelajaran', data: d, lebar: 'wide', views: ['nilai'],
      fields: [
        { k: 'kode', t: 'Kode TP', wajib: true, ph: 'TP 1' },
        { k: 'urutan', t: 'Urutan', tipe: 'number', min: 1 },
        { k: 'tujuan', t: 'Rumusan Tujuan Pembelajaran', tipe: 'textarea', wajib: true, span2: true,
          ph: 'Contoh: Peserta didik mampu membaca dan menulis bilangan cacah sampai 100.' },
        { k: 'materi', t: 'Materi / Lingkup Materi yang Dinilai', tipe: 'textarea', wajib: true, span2: true,
          ph: 'Contoh: Bilangan cacah 1–100, nilai tempat puluhan dan satuan.' },
        { k: 'jenisPenilaian', t: 'Jenis Penilaian', wajib: true, saran: JENIS_NILAI,
          hint: 'Pilih dari daftar (Tertulis, Lisan, Praktek, Proyek, …) atau ketik sendiri sesuai kebutuhan.' },
        { k: 'bobot', t: 'Bobot dalam Nilai Formatif', tipe: 'number', min: 1, max: 10, nilai: 1,
          hint: 'Bobot 1 = setara. Naikkan (mis. 2) untuk TP praktek yang lebih menentukan.' }
      ],
      ekstra: `<button class="drop mt3" style="width:100%" type="button" onclick="Nilai.pilihLampiran()">
          ${ico('upload')}<b id="tpLampNama">${d.lampiranNama ? esc(d.lampiranNama) + ' (klik untuk mengganti)' : 'Lampiran TP (opsional): instrumen, rubrik praktek, atau soal'}</b>
          <small>PDF, Word, Excel, PPTX, atau gambar • maks. ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB</small></button>`,
      ambilEkstra: () => this._lamp ? { lampiranFileId: this._lamp.fileId, lampiranNama: this._lamp.fileName } : {},
      sebelum: (isi, rec) => {
        const fase = (T('Murid').find(m => m.kelas === this.kelas) || {}).fase || faseDariKelas(this.kelas);
        Object.assign(rec, {
          tahunAjaran: rec.tahunAjaran || App.konfig.TAHUN_AJARAN || '-', semester: rec.semester || App.konfig.SEMESTER || '-',
          kelas: rec.kelas || this.kelas, mapel: rec.mapel || this.mapel, fase: rec.fase || fase,
          bobot: num(rec.bobot) || 1, urutan: num(rec.urutan) || tps.length + 1
        });
        if (!rec.guruId) { rec.guruId = App.user.id; rec.guruNama = App.user.nama; }
      }
    });
  },

  pilihLampiran() {
    Berkas.pilih('Dokumen Ajar', d => {
      Nilai._lamp = d;
      const el = document.getElementById('tpLampNama');
      if (el) el.textContent = d.fileName + ' • ' + ukuran(d.ukuran) + ' (terunggah)';
    }, '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*');
  },

  hapusTp(id) {
    const ada = T('Nilai').some(n => { const p = this.petaTp(n); return p && p[id] !== undefined; });
    if (ada) Toast.warn('Perhatian', 'TP ini sudah memiliki nilai. Setelah dihapus, simpan ulang leger agar nilai formatif dihitung ulang.');
    Form.hapus({ entitas: 'TujuanPembelajaran', ids: [id], label: 'tujuan pembelajaran', views: ['nilai'] });
  },

  rincianTp(id) {
    const t = T('TujuanPembelajaran').find(x => x.id === id); if (!t) return;
    UI.modal({
      judul: `${t.kode} — ${t.mapel}`, sub: `Kelas ${t.kelas} • ${t.jenisPenilaian || '-'} • bobot ${num(t.bobot) || 1}`,
      isi: `<dl style="margin:0">
          <div class="kv"><dt>Tujuan Pembelajaran</dt><dd style="text-align:left">${esc(t.tujuan)}</dd></div>
          <div class="kv"><dt>Materi</dt><dd style="text-align:left">${esc(t.materi)}</dd></div>
          <div class="kv"><dt>Guru</dt><dd>${esc(t.guruNama || '-')}</dd></div></dl>
        ${t.lampiranFileId ? `<button class="btn btn-soft btn-sm mt4" onclick="Berkas.pratinjau('${jsq(t.lampiranFileId)}','${jsq(t.lampiranNama || t.kode)}')">${ico('file')} Buka Lampiran: ${esc(t.lampiranNama || 'berkas')}</button>` : ''}`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>`
    });
  },

  /** Salin daftar TP dari rombel lain (mis. kelas paralel 1A → 1B). */
  async salinTp(kelasAsal) {
    const sumber = this.tpDari(kelasAsal, this.mapel);
    if (!sumber.length) return Toast.warn('Tidak ada TP', `Kelas ${kelasAsal} belum memiliki TP ${this.mapel}.`);
    const fase = (T('Murid').find(m => m.kelas === this.kelas) || {}).fase || faseDariKelas(this.kelas);
    const rec = sumber.map(t => ({
      tahunAjaran: t.tahunAjaran, semester: t.semester, kelas: this.kelas, fase, mapel: this.mapel,
      kode: t.kode, tujuan: t.tujuan, materi: t.materi, jenisPenilaian: t.jenisPenilaian, bobot: t.bobot, urutan: t.urutan,
      lampiranFileId: t.lampiranFileId, lampiranNama: t.lampiranNama, guruId: App.user.id, guruNama: App.user.nama
    }));
    try {
      UI.sync(true);
      const r = await api('apiSimpan', App.token, 'TujuanPembelajaran', rec);
      UI.sync(false);
      if (!r.success) return Toast.bad('Gagal menyalin', r.message);
      Toast.ok('TP disalin', `${rec.length} TP dari kelas ${kelasAsal} ditambahkan ke kelas ${this.kelas}.`);
      await Boot.segarkan(false);
    } catch (e) { UI.sync(false); }
  },

  KOLOM_TP: [
    { t: 'Kode TP', k: 'kode' }, { t: 'Urutan', k: 'urutan' }, { t: 'Tujuan Pembelajaran', k: 'tujuan' },
    { t: 'Materi', k: 'materi' }, { t: 'Jenis Penilaian', k: 'jenisPenilaian' }, { t: 'Bobot', k: 'bobot' }
  ],
  unduhTp() {
    Ekspor.pilih(`TP_${this.mapel}_${this.kelas}`.replace(/\s+/g, '_'), this.tpAktif(),
      this.KOLOM_TP.concat([{ t: 'Kelas', k: 'kelas' }, { t: 'Fase', k: 'fase' }, { t: 'Guru', k: 'guruNama' }]),
      `Tujuan Pembelajaran ${this.mapel} — Kelas ${this.kelas}`);
  },

  imporTp() {
    const ada = {}; this.tpAktif().forEach(t => { ada[normKey(t.kode)] = t.id; });
    const fase = (T('Murid').find(m => m.kelas === this.kelas) || {}).fase || faseDariKelas(this.kelas);
    const konteks = () => ({
      tahunAjaran: App.konfig.TAHUN_AJARAN || '-', semester: App.konfig.SEMESTER || '-', kelas: this.kelas, fase,
      mapel: this.mapel, guruId: App.user.id, guruNama: App.user.nama
    });
    Impor.buka({
      judul: 'Impor Tujuan Pembelajaran & Materi', entitas: 'TujuanPembelajaran', label: 'TP',
      sub: `${this.mapel} • Kelas ${this.kelas} — dari Excel atau Word (mis. dokumen ATP)`,
      info: `Tabel cukup berisi kolom <b>Tujuan Pembelajaran</b> dan <b>Materi</b>. Kolom lain opsional: <b>Kode TP</b>,
             <b>Jenis Penilaian</b> (Tertulis/Lisan/Praktek/Proyek/…), dan <b>Bobot</b>. Jumlah TP tidak dibatasi.
             TP dengan kode yang sama akan diperbarui.`,
      terima: '.xlsx,.xls,.ods,.docx,.doc,.odt,.csv',
      kolom: [
        { k: 'kode', t: 'Kode', lebar: '80px' }, { k: 'tujuan', t: 'Tujuan Pembelajaran', lebar: '260px' },
        { k: 'materi', t: 'Materi', lebar: '200px' }, { k: 'jenisPenilaian', t: 'Jenis', lebar: '110px' },
        { k: 'bobot', t: 'Bobot', tipe: 'number', lebar: '64px' }
      ],
      wajib: ['tujuan', 'materi'],
      barisBaru: () => Object.assign(konteks(), { kode: 'TP ' + (Impor.baris.length + 1), jenisPenilaian: 'Tertulis', bobot: 1 }),
      cekDuplikat: r => { const id = ada[normKey(r.kode)]; if (id) r.id = id; return !!id; },
      urai: data => {
        const p = Impor.petakan(data, {
          kode: ['kode tp', 'kode', 'no tp', 'tp', 'nomor', 'no'],
          tujuan: ['tujuan pembelajaran', 'rumusan tujuan pembelajaran', 'rumusan tp', 'tujuan', 'deskripsi tp', 'capaian'],
          materi: ['materi', 'lingkup materi', 'materi pokok', 'materi pembelajaran', 'topik', 'konten'],
          jenisPenilaian: ['jenis penilaian', 'teknik penilaian', 'bentuk penilaian', 'jenis asesmen', 'teknik', 'jenis'],
          bobot: ['bobot']
        });
        if (p.idx < 0 || p.peta.tujuan === undefined) return [];
        const v = (row, k) => p.peta[k] !== undefined ? String(row[p.peta[k]] || '').trim() : '';
        let n = 0;
        return data.slice(p.idx + 1).map(row => {
          const tujuan = v(row, 'tujuan'); if (!tujuan) return null;
          n++;
          let kode = v(row, 'kode'); if (/^\d+\.?$/.test(kode)) kode = 'TP ' + parseInt(kode, 10);
          const jenis = v(row, 'jenisPenilaian');
          const pas = JENIS_NILAI.find(j => normKey(j) === normKey(jenis)) || (/praktik|praktek|unjuk/i.test(jenis) ? 'Praktek' : jenis);
          return Object.assign(konteks(), {
            kode: kode || 'TP ' + n, urutan: n, tujuan, materi: v(row, 'materi'),
            jenisPenilaian: pas || 'Tertulis', bobot: num(v(row, 'bobot')) || 1
          });
        }).filter(Boolean);
      },
      templat: f => Ekspor.unduh('Templat_TP', [
        { kode: 'TP 1', urutan: 1, tujuan: 'Peserta didik mampu membaca dan menulis bilangan cacah sampai 100.', materi: 'Bilangan cacah 1–100', jenisPenilaian: 'Tertulis', bobot: 1 },
        { kode: 'TP 2', urutan: 2, tujuan: 'Peserta didik mampu mengukur panjang benda menggunakan satuan tidak baku.', materi: 'Pengukuran panjang', jenisPenilaian: 'Praktek', bobot: 2 },
        { kode: 'TP 3', urutan: 3, tujuan: 'Peserta didik mampu menceritakan kembali isi teks sederhana.', materi: 'Teks narasi sederhana', jenisPenilaian: 'Lisan', bobot: 1 }
      ], this.KOLOM_TP, f, 'Templat Tujuan Pembelajaran'),
      setelah: () => Nav.invalidate('nilai')
    });
  },

  /* ---------- Draf input nilai ---------- */
  muatDraft(paksa) {
    const kunci = this.kelas + '|' + this.mapel;
    if (!paksa && this._kotor && this._kunci === kunci) return;
    this._kunci = kunci; this._kotor = false;
    const tps = this.tpAktif();
    const ada = T('Nilai').filter(n => n.kelas === this.kelas && n.mapel === this.mapel);
    const peta = {}; ada.forEach(n => peta[n.muridId || n.nisn] = n);
    this.draft = {};
    T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif').forEach(m => {
      const n = peta[m.id] || peta[m.nisn] || {}, p = this.petaTp(n), tp = {};
      tps.forEach((t, i) => {
        if (p && p[t.id] !== undefined) tp[t.id] = num(p[t.id]);
        else if (!p && i < 3 && n['tp' + (i + 1)] !== undefined && n['tp' + (i + 1)] !== '') tp[t.id] = num(n['tp' + (i + 1)]);   // data lama TP1–TP3
      });
      this.draft[m.id] = { tp, asts: n.asts === undefined || n.asts === '' ? '' : num(n.asts), asas: n.asas === undefined || n.asas === '' ? '' : num(n.asas) };
    });
  },

  hitung(d, tps) {
    d = d || { tp: {} };
    let jml = 0, bt = 0;
    tps.forEach(t => { const b = num(t.bobot) || 1; jml += num((d.tp || {})[t.id]) * b; bt += b; });
    const formatif = bt ? Math.round(jml / bt * 10) / 10 : 0;
    const akhir = Math.round((formatif * 0.4 + num(d.asts) * 0.3 + num(d.asas) * 0.3) * 10) / 10;
    return { formatif, akhir };
  },

  set(id, k, v) {
    if (!this.draft[id]) this.draft[id] = { tp: {}, asts: '', asas: '' };
    const nilai = v === '' ? '' : Math.max(0, Math.min(100, num(v)));
    if (k.indexOf('tp:') === 0) this.draft[id].tp[k.slice(3)] = nilai; else this.draft[id][k] = nilai;
    this._kotor = true;
    const h = this.hitung(this.draft[id], this.tpAktif());
    const kktp = num(App.konfig.KKTP) || 75;
    const f = document.getElementById('nf-' + id); if (f) f.textContent = fmt1(h.formatif);
    const sel = document.getElementById('na-' + id);
    if (sel) { sel.textContent = fmt1(h.akhir); sel.style.color = h.akhir >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'; }
    const st = document.getElementById('ns-' + id);
    if (st) st.outerHTML = `<span id="ns-${id}">${pil(h.akhir >= kktp ? 'Tuntas' : 'Perlu Remedial')}</span>`;
  },

  async simpan() {
    const tps = this.tpAktif();
    if (!tps.length) {
      Toast.warn('TP belum diisi', 'Isi minimal satu Tujuan Pembelajaran beserta materinya sebelum menyimpan nilai.');
      return Tab.ganti('nilai', 'tp');
    }
    if (tps.some(t => String(t.id).indexOf('tmp_') === 0)) return Toast.info('Tunggu sebentar', 'TP baru masih disinkronkan ke Google Sheets. Coba simpan lagi beberapa detik lagi.');
    if (tps.some(t => !String(t.materi || '').trim())) return Toast.warn('Materi TP belum lengkap', 'Setiap TP wajib memiliki materi. Lengkapi pada tab Tujuan Pembelajaran.');
    const siswa = T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif');
    if (!siswa.length) return Toast.warn('Tidak ada murid', 'Pilih rombel yang memiliki murid aktif.');
    const fase = (siswa[0] || {}).fase || faseDariKelas(this.kelas);
    const daftar = siswa.map(m => {
      const d = this.draft[m.id] || { tp: {} }, tp = {};
      tps.forEach(t => { tp[t.id] = num((d.tp || {})[t.id]); });
      return { muridId: m.id, muridNama: m.namaLengkap, nisn: m.nisn, nilaiTp: tp, asts: num(d.asts), asas: num(d.asas) };
    });
    const header = {
      tahunAjaran: App.konfig.TAHUN_AJARAN || '-', semester: App.konfig.SEMESTER || '-',
      kelas: this.kelas, mapel: this.mapel, fase,
      tp: tps.map(t => ({ id: t.id, kode: t.kode, bobot: num(t.bobot) || 1 }))
    };
    Toast.ok('Leger tersimpan', `${daftar.length} siswa • ${tps.length} TP — bobot rapor dihitung ulang…`);
    try {
      UI.sync(true);
      const r = await api('apiSimpanNilai', App.token, header, daftar);
      UI.sync(false);
      if (!r.success) return Toast.bad('Gagal menyimpan', r.message);
      this._kotor = false;
      await Boot.segarkan(false);
    } catch (e) { UI.sync(false); }
  },

  /* ---------- Impor nilai dari Excel/Word → mengisi draf input ---------- */
  kolomImpor() {
    return [{ k: 'nisn', t: 'NISN', lebar: '110px' }, { k: 'muridNama', t: 'Nama Siswa', lebar: '180px' }]
      .concat(this.tpAktif().map(t => ({ k: 'tp_' + t.id, t: t.kode, tipe: 'number', lebar: '64px' })))
      .concat([{ k: 'asts', t: 'ASTS', tipe: 'number', lebar: '64px' }, { k: 'asas', t: 'ASAS', tipe: 'number', lebar: '64px' }]);
  },
  templatNilai(f) {
    const siswa = sortBy(T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif'), 'namaLengkap');
    Ekspor.unduh(`Templat_Nilai_${this.mapel}_${this.kelas}`.replace(/\s+/g, '_'),
      siswa.map(m => ({ nisn: m.nisn, muridNama: m.namaLengkap })),
      this.kolomImpor().map(c => ({ t: c.t, k: c.k })), f, `Format Nilai ${this.mapel} — Kelas ${this.kelas}`);
  },
  imporNilai() {
    const tps = this.tpAktif();
    if (!tps.length) { Toast.warn('TP belum diisi', 'Tambahkan TP terlebih dahulu agar kolom nilai dapat dikenali.'); return Tab.ganti('nilai', 'tp'); }
    const siswa = T('Murid').filter(m => m.kelas === this.kelas && m.status === 'aktif');
    const cari = r => siswa.find(m => (r.nisn && String(m.nisn) === String(r.nisn).trim()))
                   || siswa.find(m => normKey(m.namaLengkap) === normKey(r.muridNama));
    Impor.buka({
      judul: 'Impor Nilai dari Excel / Word', label: 'nilai',
      sub: `${this.mapel} • Kelas ${this.kelas} • ${tps.length} TP`,
      info: `Unduh <b>Templat Excel</b> (sudah berisi nama siswa & kolom ${tps.map(t => esc(t.kode)).join(', ')}, ASTS, ASAS),
             isi nilainya, lalu unggah kembali. Nilai masuk ke lembar input untuk diperiksa sebelum disimpan.`,
      terima: '.xlsx,.xls,.ods,.docx,.doc,.odt,.csv',
      kolom: this.kolomImpor(), wajib: ['muridNama'],
      cekDuplikat: r => !cari(r), labelDup: 'tidak cocok dengan murid kelas ini',
      urai: data => {
        const alias = { nisn: ['nisn', 'nis', 'no induk'], muridNama: ['nama siswa', 'nama lengkap', 'nama murid', 'nama peserta didik', 'nama'],
          asts: ['asts', 'sts', 'pts', 'sumatif tengah semester'], asas: ['asas', 'sas', 'pas', 'sumatif akhir semester'] };
        tps.forEach((t, i) => { alias['tp_' + t.id] = [t.kode, 'tp' + (i + 1), 'tp ' + (i + 1)]; });
        const p = Impor.petakan(data, alias);
        if (p.idx < 0 || (p.peta.muridNama === undefined && p.peta.nisn === undefined)) return [];
        return data.slice(p.idx + 1).map(row => {
          const o = {};
          Object.keys(p.peta).forEach(k => { o[k] = String(row[p.peta[k]] || '').trim(); });
          if (!o.muridNama && !o.nisn) return null;
          if (!o.muridNama) { const m = cari(o); o.muridNama = m ? m.namaLengkap : ''; }
          return o;
        }).filter(Boolean);
      },
      templat: f => this.templatNilai(f),
      simpan: rows => {
        let isi = 0; const gagal = [];
        rows.forEach(r => {
          const m = cari(r); if (!m) { gagal.push(r.muridNama || r.nisn); return; }
          const d = this.draft[m.id] = this.draft[m.id] || { tp: {}, asts: '', asas: '' };
          tps.forEach(t => { const v = r['tp_' + t.id]; if (v !== undefined && String(v).trim() !== '') d.tp[t.id] = Math.max(0, Math.min(100, num(v))); });
          ['asts', 'asas'].forEach(k => { if (r[k] !== undefined && String(r[k]).trim() !== '') d[k] = Math.max(0, Math.min(100, num(r[k]))); });
          isi++;
        });
        this._kotor = true; this._kunci = this.kelas + '|' + this.mapel;
        UI.tutup();
        Tab.ganti('nilai', 'input');
        if (gagal.length) Toast.warn(`${isi} siswa terisi`, `${gagal.length} baris tidak cocok dengan murid kelas ini: ${gagal.slice(0, 4).join(', ')}${gagal.length > 4 ? '…' : ''}`);
        else Toast.ok(`${isi} siswa terisi`, 'Periksa nilai lalu tekan "Simpan & Hitung Ulang".');
      }
    });
  },

  rincianMurid(id) {
    const n = T('Nilai').find(x => x.id === id); if (!n) return;
    const p = this.petaTp(n) || {}, tpAll = T('TujuanPembelajaran');
    const kktp = num(App.konfig.KKTP) || 75;
    let baris = Object.keys(p).map(k => ({ t: tpAll.find(x => x.id === k) || { kode: 'TP', tujuan: '(TP sudah dihapus)', materi: '' }, v: num(p[k]) }));
    if (!baris.length) baris = [1, 2, 3].filter(i => n['tp' + i] !== '' && n['tp' + i] !== undefined)
      .map(i => ({ t: { kode: 'TP ' + i, tujuan: '-', materi: '' }, v: num(n['tp' + i]) }));
    baris = baris.sort((a, b) => (num(a.t.urutan) || 99) - (num(b.t.urutan) || 99));
    UI.modal({
      judul: `Rincian Nilai ${n.mapel}`, sub: `${n.muridNama} • Kelas ${n.kelas} • Nilai akhir ${fmt1(n.nilaiAkhir)}`, lebar: 'wide',
      isi: `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>TP</th><th>Tujuan & Materi</th><th>Jenis</th><th class="num">Nilai</th></tr></thead><tbody>
        ${baris.map(b => `<tr><td><b>${esc(b.t.kode)}</b></td>
          <td>${esc(b.t.tujuan)}${b.t.materi ? `<br><small class="muted">Materi: ${esc(b.t.materi)}</small>` : ''}</td>
          <td>${b.t.jenisPenilaian ? pil(b.t.jenisPenilaian) : '-'}</td>
          <td class="num"><b style="color:${b.v >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(b.v)}</b></td></tr>`).join('')}
        <tr><td colspan="3"><b>Formatif (rata-rata berbobot TP)</b></td><td class="num"><b>${fmt1(n.formatif)}</b></td></tr>
        <tr><td colspan="3">ASTS • ASAS</td><td class="num">${fmt1(n.asts)} • ${fmt1(n.asas)}</td></tr>
        </tbody></table></div>`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>`
    });
  },

  teksTp(r) {
    const p = this.petaTp(r), all = T('TujuanPembelajaran');
    if (!p) return [1, 2, 3].filter(i => r['tp' + i] !== '' && r['tp' + i] !== undefined).map(i => `TP ${i}: ${r['tp' + i]}`).join('; ');
    return Object.keys(p).map(k => `${(all.find(t => t.id === k) || {}).kode || 'TP'}: ${p[k]}`).join('; ');
  },

  ekspor() {
    Ekspor.pilih('Leger_Nilai', T('Nilai'), [
      { t: 'Kelas', k: 'kelas' }, { t: 'Fase', k: 'fase' }, { t: 'Mapel', k: 'mapel' }, { t: 'NISN', k: 'nisn' }, { t: 'Nama', k: 'muridNama' },
      { t: 'Jumlah TP', k: 'jumlahTp' }, { t: 'Nilai per TP', v: r => Nilai.teksTp(r) }, { t: 'Formatif', k: 'formatif' },
      { t: 'ASTS', k: 'asts' }, { t: 'ASAS', k: 'asas' }, { t: 'Nilai Akhir', k: 'nilaiAkhir' },
      { t: 'Predikat', k: 'predikat' }, { t: 'Status', k: 'statusTuntas' }, { t: 'Guru', k: 'guruNama' }
    ], 'Leger Nilai');
  },

  /** Leger satu rombel+mapel dengan kolom TP dinamis. */
  eksporRombel() {
    const tps = this.tpAktif();
    const data = sortBy(T('Nilai').filter(n => n.kelas === this.kelas && n.mapel === this.mapel), 'muridNama');
    const kol = [{ t: 'NISN', k: 'nisn' }, { t: 'Nama', k: 'muridNama' }]
      .concat(tps.map(t => ({ t: t.kode, v: r => { const p = Nilai.petaTp(r); return p && p[t.id] !== undefined ? p[t.id] : ''; } })))
      .concat([{ t: 'Formatif', k: 'formatif' }, { t: 'ASTS', k: 'asts' }, { t: 'ASAS', k: 'asas' },
               { t: 'Nilai Akhir', k: 'nilaiAkhir' }, { t: 'Predikat', k: 'predikat' }, { t: 'Status', k: 'statusTuntas' }]);
    Ekspor.pilih(`Leger_${this.mapel}_${this.kelas}`.replace(/\s+/g, '_'), data, kol, `Leger Nilai ${this.mapel} — Kelas ${this.kelas}`);
  }
};

Views.nilai = function () {
  const u = App.user, kktp = num(App.konfig.KKTP) || 75;
  const tab = Tab.state.nilai || (u.peran === 'murid' ? 'rekap' : 'rekap');

  /* ---------------- Tampilan murid ---------------- */
  if (u.peran === 'murid') {
    const n = T('Nilai'), rata = n.length ? n.reduce((s, x) => s + num(x.nilaiAkhir), 0) / n.length : 0;
    const tuntas = n.filter(x => num(x.nilaiAkhir) >= kktp).length;
    V('nilai').innerHTML = Blok.hdr({
      ikon: 'grade', warna: 'violet',
      tag: [{ t: 'Kurikulum Merdeka', w: 'violet' }, { t: `KKTP ${kktp}`, w: 'slate' }],
      judul: 'Nilai & Capaian Belajar Saya',
      sub: 'Rekapitulasi capaian tujuan pembelajaran, asesmen sumatif tengah semester (ASTS), dan akhir semester (ASAS) beserta deskripsi rapor.',
      aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Nilai Rapor')">${ico('print')} Cetak Rapor</button>`
    }) +
    `<div class="grid g4 mb5">
      ${Blok.stat({ label: 'Rata-rata Nilai Akhir', ikon: 'grade', warna: 'violet', nilai: fmt1(rata), bar: rata, kaki: `${n.length} mata pelajaran dinilai` })}
      ${Blok.stat({ label: 'Mapel Tuntas KKTP', ikon: 'check-circle', warna: 'emerald', nilai: fmt(tuntas), satuan: `/ ${n.length}`, bar: pct(tuntas, n.length), kaki: `Ketercapaian ${fmt1(pct(tuntas, n.length))}%` })}
      ${Blok.stat({ label: 'Perlu Remedial', ikon: 'alert', warna: n.length - tuntas ? 'crimson' : 'emerald', nilai: fmt(n.length - tuntas), kaki: n.length - tuntas ? 'Segera hubungi guru pengampu' : 'Seluruh mapel tuntas' })}
      ${Blok.stat({ label: 'Nilai Tertinggi', ikon: 'trophy', warna: 'amber', nilai: fmt1(Math.max(0, ...n.map(x => num(x.nilaiAkhir)))), kaki: esc((sortBy(n, 'nilaiAkhir', true)[0] || {}).mapel || '-') })}
    </div>` +
    Blok.kartu({
      judul: 'Leger Capaian Asesmen', sub: `Formula: (Formatif seluruh TP × 40%) + (ASTS × 30%) + (ASAS × 30%) • klik ikon mata untuk rincian per TP`,
      isi: Tbl.html({
        id: 'tNilaiMurid', data: n, perHal: 10, urut: 'mapel',
        kolom: [
          { k: 'mapel', t: 'Mata Pelajaran', r: r => `<b>${esc(r.mapel)}</b><br><small class="muted">${esc(r.guruNama || '-')}</small>` },
          { k: 'formatif', t: 'Formatif', cls: 'num', r: r => `${fmt1(r.formatif)}<br><small class="muted">${num(r.jumlahTp) || 3} TP</small>` },
          { k: 'asts', t: 'ASTS', cls: 'num' }, { k: 'asas', t: 'ASAS', cls: 'num' },
          { k: 'nilaiAkhir', t: 'Nilai Akhir', cls: 'num', r: r => `<b style="font-size:15px;color:${num(r.nilaiAkhir) >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(r.nilaiAkhir)}</b>` },
          { k: 'predikat', t: 'Predikat', r: r => pil(String(r.predikat || '').split('—')[1] || r.predikat) },
          { t: 'Deskripsi', r: r => `<span class="t-sm muted">${esc(r.deskripsi || '-')}</span>` }
        ],
        aksiBaris: r => Blok.aksiBaris([{ i: 'eye', t: 'Rincian nilai per TP', on: `Nilai.rincianMurid('${r.id}')` }]),
        kosong: { judul: 'Belum ada nilai', pesan: 'Nilai akan tampil setelah guru menyelesaikan input asesmen.' }
      })
    });
    return;
  }

  /* ---------------- Tampilan guru / admin / pimpinan ---------------- */
  const kelasOpsi = Nilai.opsiKelas();
  if (!Nilai.kelas || !kelasOpsi.includes(Nilai.kelas)) Nilai.kelas = kelasOpsi[0] || '';
  const mapelOpsi = Nilai.opsiMapel();
  if (!Nilai.mapel || !mapelOpsi.includes(Nilai.mapel)) Nilai.mapel = mapelOpsi[0] || 'Umum';
  Nilai.muatDraft();
  const tps = Nilai.tpAktif();
  const bisaTp = ['admin', 'guru'].includes(u.peran);

  const rombel = T('Nilai').filter(n => n.kelas === Nilai.kelas && n.mapel === Nilai.mapel);
  const siswa  = T('Murid').filter(m => m.kelas === Nilai.kelas && m.status === 'aktif');
  const rata   = rombel.length ? rombel.reduce((s, n) => s + num(n.nilaiAkhir), 0) / rombel.length : 0;
  const tuntas = rombel.filter(n => num(n.nilaiAkhir) >= kktp).length;
  const remedi = rombel.filter(n => num(n.nilaiAkhir) < kktp);
  const bisaIsi = ['admin', 'guru'].includes(u.peran);

  const filterBar = `<div class="card card-pad mb5">
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px">
      <div class="field mb0"><label for="nlKelas">Rombel / Fase</label>
        <select class="sel" id="nlKelas" onchange="Nilai.kelas=this.value;Views.nilai()">
          ${kelasOpsi.map(k => `<option ${k === Nilai.kelas ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
      <div class="field mb0"><label for="nlMapel">Mata Pelajaran</label>
        <select class="sel" id="nlMapel" onchange="Nilai.mapel=this.value;Views.nilai()">
          ${mapelOpsi.map(m => `<option ${m === Nilai.mapel ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
      <div class="field mb0"><label>Bobot Rapor</label>
        <div class="inp" style="display:flex;align-items:center;background:var(--surface-low)">Formatif (${tps.length} TP) 40% • ASTS 30% • ASAS 30%</div></div>
    </div>
    <div class="row-tight mt4">
      <span class="pill p-amber no-dot">${ico('target')} KKTP Satuan Pendidikan: ${kktp} (Optimal ≥85)</span>
      <span class="pill p-slate no-dot">Nilai Akhir = (Formatif × 40%) + (ASTS × 30%) + (ASAS × 30%)</span>
      <span class="pill p-violet no-dot">Formatif = rata-rata berbobot nilai seluruh TP</span>
      ${tps.length ? '' : `<span class="pill p-crimson no-dot">${ico('alert')} TP ${esc(Nilai.mapel)} kelas ${esc(Nilai.kelas)} belum diisi</span>`}
    </div></div>`;

  const kartuStat = `<div class="grid g4 mb5">
    ${Blok.stat({ label: 'Rata-rata Kelas', ikon: 'activity', warna: 'primary', nilai: fmt1(rata), satuan: '/ 100', bar: rata,
      delta: Blok.delta(Math.round((rata - kktp) * 10) / 10), kaki: `dibanding KKTP ${kktp}` })}
    ${Blok.stat({ label: `Tuntas KKTP (≥${kktp})`, ikon: 'check-circle', warna: 'emerald', nilai: fmt(tuntas), satuan: `/ ${rombel.length} Siswa`,
      bar: pct(tuntas, rombel.length), kaki: `Ketercapaian kompetensi ${fmt1(pct(tuntas, rombel.length))}%` })}
    ${Blok.stat({ label: 'Perlu Remedial', ikon: 'alert', warna: remedi.length ? 'crimson' : 'emerald', nilai: fmt(remedi.length),
      satuan: `Siswa (${fmt1(pct(remedi.length, rombel.length))}%)`, kaki: remedi.length ? 'Jadwalkan program remedial' : 'Seluruh siswa tuntas' })}
    ${Blok.stat({ label: 'Ketersediaan e-Rapor', ikon: 'cloud', warna: 'violet', nilai: fmt1(pct(rombel.length, siswa.length)), satuan: '%',
      bar: pct(rombel.length, siswa.length), kaki: `${rombel.length} dari ${siswa.length} siswa terisi` })}
  </div>`;

  let konten;
  if (tab === 'input' && bisaIsi) {
    const inputSel = (m, k, lbl) => {
      const d = Nilai.draft[m.id] || { tp: {} };
      const val = k.indexOf('tp:') === 0 ? (d.tp || {})[k.slice(3)] : d[k];
      return `<input class="inp num" type="number" min="0" max="100" style="min-height:34px;width:62px;text-align:center;padding:6px"
        value="${val === undefined || val === '' ? '' : val}" aria-label="${esc(lbl)} ${esc(m.namaLengkap)}"
        oninput="Nilai.set('${m.id}','${k}',this.value)">`;
    };
    konten = !tps.length ? Blok.kartu({
      judul: 'Isi Tujuan Pembelajaran terlebih dahulu',
      isi: `<div class="alert a-warn mb4">${ico('alert')}<div>Nilai <b>${esc(Nilai.mapel)}</b> kelas <b>${esc(Nilai.kelas)}</b> belum dapat diinput karena
              belum ada <b>Tujuan Pembelajaran (TP)</b>. Setiap penilaian wajib memiliki TP beserta materinya; jumlah TP tidak dibatasi.</div></div>
            <div class="row-tight"><button class="btn btn-primary" onclick="Nilai.formTp()">${ico('plus')} Tambah TP</button>
              <button class="btn btn-ghost" onclick="Nilai.imporTp()">${ico('upload')} Impor TP dari Excel/Word</button></div>`
    }) : Blok.kartu({
      judul: `Input Formatif & Sumatif — ${esc(Nilai.mapel)}`,
      sub: `Kelas ${esc(Nilai.kelas)} • ${tps.length} TP • nilai akhir dihitung otomatis saat Anda mengetik`,
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Nilai.imporNilai()">${ico('upload')} Impor Nilai</button>
             <button class="btn btn-primary btn-sm" onclick="Nilai.simpan()">${ico('save')} Simpan & Hitung Ulang</button>`,
      isi: siswa.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>
          <th style="width:52px" class="ctr">No</th><th style="min-width:190px">Siswa / NISN</th>
          ${tps.map(t => `<th class="ctr" title="${esc(t.tujuan)}&#10;Materi: ${esc(t.materi)}" style="cursor:help">${esc(t.kode)}
              <br><small class="muted" style="font-weight:500">${esc(t.jenisPenilaian || '')}${num(t.bobot) > 1 ? ' ×' + num(t.bobot) : ''}</small></th>`).join('')}
          <th class="num">Formatif</th><th class="ctr">ASTS</th><th class="ctr">ASAS</th>
          <th class="num">Nilai Akhir</th><th style="width:130px">Status</th></tr></thead><tbody>
          ${siswa.map((m, i) => {
            const h = Nilai.hitung(Nilai.draft[m.id], tps);
            return `<tr><td class="ctr num">${String(i + 1).padStart(2, '0')}</td>
              <td>${Blok.orang(m.namaLengkap, 'NISN ' + m.nisn)}</td>
              ${tps.map(t => `<td class="ctr">${inputSel(m, 'tp:' + t.id, t.kode)}</td>`).join('')}
              <td class="num"><span id="nf-${m.id}">${fmt1(h.formatif)}</span></td>
              <td class="ctr">${inputSel(m, 'asts', 'ASTS')}</td><td class="ctr">${inputSel(m, 'asas', 'ASAS')}</td>
              <td class="num"><b id="na-${m.id}" style="font-size:15px;color:${h.akhir >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(h.akhir)}</b></td>
              <td><span id="ns-${m.id}">${pil(h.akhir >= kktp ? 'Tuntas' : 'Perlu Remedial')}</span></td></tr>`;
          }).join('')}</tbody></table></div>
          <div class="row between mt5">
            <div class="t-sm muted">${ico('info')} Arahkan kursor ke judul kolom TP untuk melihat tujuan & materinya. Nilai 0–100; perubahan belum tersimpan hingga Anda menekan tombol simpan.</div>
            <button class="btn btn-primary" onclick="Nilai.simpan()">${ico('save')} Simpan Leger ${esc(Nilai.kelas)}</button>
          </div>`
        : UI.kosong('Belum ada murid', `Tidak ada murid aktif pada kelas ${Nilai.kelas}.`)
    });
  } else if (tab === 'tp') {
    const lain = Tbl.opsiUnik(T('TujuanPembelajaran').filter(t => t.mapel === Nilai.mapel && t.kelas !== Nilai.kelas), 'kelas');
    konten = `<div class="grid g-main-wide">${Blok.kartu({
      judul: `Tujuan Pembelajaran & Materi — ${esc(Nilai.mapel)}`,
      sub: `Kelas ${esc(Nilai.kelas)} • ${esc(App.konfig.TAHUN_AJARAN || '')} ${esc(App.konfig.SEMESTER || '')} • ${tps.length} TP (tidak dibatasi)`,
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Nilai.unduhTp()">${ico('download')} Unduh</button>
             ${bisaTp ? `<button class="btn btn-ghost btn-sm" onclick="Nilai.imporTp()">${ico('upload')} Impor</button>
             <button class="btn btn-primary btn-sm" onclick="Nilai.formTp()">${ico('plus')} Tambah TP</button>` : ''}`,
      isi: Tbl.html({
        id: 'tTp', data: tps, perHal: 12,
        kolom: [
          { k: 'kode', t: 'Kode', w: '80px', r: r => `<b>${esc(r.kode)}</b>` },
          { k: 'tujuan', t: 'Tujuan Pembelajaran', r: r => `<span class="t-sm">${esc(r.tujuan)}</span>` },
          { k: 'materi', t: 'Materi', r: r => `<span class="t-sm">${esc(r.materi)}</span>` },
          { k: 'jenisPenilaian', t: 'Jenis', w: '110px', r: r => pil(r.jenisPenilaian || '-') },
          { k: 'bobot', t: 'Bobot', cls: 'num', w: '64px', r: r => '×' + (num(r.bobot) || 1) },
          { t: 'Lampiran', w: '90px', r: r => r.lampiranFileId
              ? `<button class="btn btn-soft btn-xs" onclick="Berkas.pratinjau('${jsq(r.lampiranFileId)}','${jsq(r.lampiranNama || r.kode)}')">${ico('file')} Buka</button>` : '<span class="t-sm muted">—</span>' }
        ],
        aksiBaris: r => Blok.aksiBaris([
          { i: 'eye', t: 'Lihat detail', on: `Nilai.rincianTp('${r.id}')` },
          ...(Nilai.bisaUbahTp(r) ? [{ i: 'edit', t: 'Ubah TP', on: `Nilai.formTp('${r.id}')` },
                                     { i: 'trash', t: 'Hapus TP', bahaya: true, on: `Nilai.hapusTp('${r.id}')` }] : [])
        ]),
        kosong: { judul: 'Belum ada TP', pesan: `Tambahkan TP ${Nilai.mapel} untuk kelas ${Nilai.kelas} satu per satu atau impor dari Excel/Word.` }
      })
    })}
    <div class="side-stack">
      ${Blok.kartu({
        judul: 'Cara Kerja Nilai per TP',
        isi: `<div class="t-sm" style="line-height:1.7">
          1. Guru menuliskan <b>tujuan</b> dan <b>materi</b> untuk setiap TP — jumlahnya bebas.<br>
          2. Pilih <b>jenis penilaian</b>: Tertulis, Lisan, <b>Praktek</b>, Proyek, dll. (boleh diketik sendiri).<br>
          3. <b>Bobot</b> mengatur pengaruh TP pada nilai formatif (mis. praktek ×2).<br>
          4. Nilai formatif = rata-rata berbobot seluruh TP, lalu nilai rapor = Formatif 40% + ASTS 30% + ASAS 30%.</div>`
      })}
      ${bisaTp && lain.length ? Blok.kartu({
        judul: 'Salin TP dari Kelas Lain', sub: 'Praktis untuk kelas paralel',
        isi: `<div class="field mb3"><label for="tpSalin">Kelas asal (${esc(Nilai.mapel)})</label>
            <select class="sel" id="tpSalin">${lain.map(k => `<option>${esc(k)}</option>`).join('')}</select></div>
          <button class="btn btn-soft btn-sm" onclick="Nilai.salinTp(document.getElementById('tpSalin').value)">${ico('file')} Salin ke Kelas ${esc(Nilai.kelas)}</button>`
      }) : ''}
    </div></div>`;
  } else if (tab === 'remedial') {
    const semuaRemedi = T('Nilai').filter(n => num(n.nilaiAkhir) < kktp);
    konten = Blok.kartu({
      judul: 'Program Remedial & Pengayaan',
      sub: 'Seluruh capaian yang belum memenuhi KKTP pada semua rombel yang Anda akses',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Ekspor.cetak('Daftar Remedial')">${ico('print')} Cetak Paket Soal</button>`,
      isi: Tbl.html({
        id: 'tRemedi', data: semuaRemedi, perHal: 10, urut: 'nilaiAkhir',
        cari: ['muridNama', 'mapel', 'kelas'], cariLabel: 'Cari siswa atau mapel…',
        filter: [{ k: 'kelas', label: 'Semua Rombel', opsi: Tbl.opsiUnik(semuaRemedi, 'kelas') },
                 { k: 'mapel', label: 'Semua Mapel', opsi: Tbl.opsiUnik(semuaRemedi, 'mapel') }],
        kolom: [
          { k: 'muridNama', t: 'Siswa', r: r => Blok.orang(r.muridNama, `${r.kelas} • NISN ${r.nisn}`) },
          { k: 'mapel', t: 'Mata Pelajaran' },
          { k: 'nilaiAkhir', t: 'Nilai Akhir', cls: 'num', r: r => `<b style="color:var(--crimson-ink)">${fmt1(r.nilaiAkhir)}</b>` },
          { t: 'Selisih KKTP', cls: 'num', r: r => `<span style="color:var(--crimson-ink)">−${fmt1(kktp - num(r.nilaiAkhir))}</span>` },
          { t: 'TP Belum Tuntas', r: r => {
              const b = [], p = Nilai.petaTp(r), semuaTp = T('TujuanPembelajaran');
              if (p) Object.keys(p).forEach(k => { if (num(p[k]) < kktp) b.push((semuaTp.find(t => t.id === k) || {}).kode || 'TP'); });
              else { if (num(r.tp1) < kktp) b.push('TP-1'); if (r.tp2 !== '' && num(r.tp2) < kktp) b.push('TP-2'); if (r.tp3 !== '' && num(r.tp3) < kktp) b.push('TP-3'); }
              if (num(r.asts) < kktp) b.push('ASTS'); if (num(r.asas) < kktp) b.push('ASAS');
              return b.length ? b.map(x => `<span class="pill p-crimson no-dot">${x}</span>`).join(' ') : '<span class="t-sm muted">—</span>'; } },
          { k: 'guruNama', t: 'Guru Pengampu', r: r => `<span class="t-sm">${esc(r.guruNama || '-')}</span>` }
        ],
        kosong: { judul: 'Tidak ada remedial', pesan: 'Seluruh siswa telah mencapai KKTP. Pertimbangkan program pengayaan.' }
      })
    });
  } else if (tab === 'analisis') {
    const perMapel = kelompok(T('Nilai'), 'mapel');
    const baris = Object.keys(perMapel).map(m => {
      const a = perMapel[m], r = a.reduce((s, x) => s + num(x.nilaiAkhir), 0) / a.length;
      return {
        id: m, mapel: m, jumlah: a.length, rata: Math.round(r * 10) / 10,
        tuntas: a.filter(x => num(x.nilaiAkhir) >= kktp).length,
        tertinggi: Math.max(...a.map(x => num(x.nilaiAkhir))),
        terendah: Math.min(...a.map(x => num(x.nilaiAkhir)))
      };
    });
    konten = `<div class="grid g-main">
      ${Blok.kartu({
        judul: 'Analisis Butir & Distribusi Capaian per Mapel',
        isi: Tbl.html({
          id: 'tAnalisis', data: baris, perHal: 10, urut: 'rata',
          kolom: [
            { k: 'mapel', t: 'Mata Pelajaran', r: r => `<b>${esc(r.mapel)}</b>` },
            { k: 'jumlah', t: 'Jumlah Nilai', cls: 'num' },
            { k: 'rata', t: 'Rata-rata', cls: 'num', r: r => `<b style="color:${r.rata >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(r.rata)}</b>` },
            { k: 'tertinggi', t: 'Tertinggi', cls: 'num' }, { k: 'terendah', t: 'Terendah', cls: 'num' },
            { t: 'Ketuntasan', w: '200px', r: r => `<div class="row-tight" style="gap:9px">
                <span style="flex:1;height:7px;border-radius:99px;background:var(--row-line);overflow:hidden">
                  <i style="display:block;height:100%;width:${pct(r.tuntas, r.jumlah)}%;background:var(--${pct(r.tuntas, r.jumlah) >= 85 ? 'emerald' : 'amber'})"></i></span>
                <b class="num" style="min-width:48px;text-align:right">${fmt1(pct(r.tuntas, r.jumlah))}%</b></div>` }
          ]
        })
      })}
      ${Blok.kartu({
        judul: 'Sebaran Predikat Sekolah',
        isi: (() => {
          const all = T('Nilai');
          const kat = [
            { nama: 'Sangat Baik (A: 86–100)', nilai: all.filter(n => num(n.nilaiAkhir) >= 86).length, warna: '#8B5CF6' },
            { nama: 'Baik (B: 75–85)', nilai: all.filter(n => num(n.nilaiAkhir) >= 75 && num(n.nilaiAkhir) < 86).length, warna: '#10B981' },
            { nama: 'Cukup (C: 72–74)', nilai: all.filter(n => num(n.nilaiAkhir) >= 72 && num(n.nilaiAkhir) < 75).length, warna: '#F59E0B' },
            { nama: 'Perlu Bimbingan (<72)', nilai: all.filter(n => num(n.nilaiAkhir) < 72).length, warna: '#DC2626' }
          ];
          return all.length ? `<div id="chPredikat">${Grafik.donat('chPredikat', kat, { tengah: fmt(all.length), label: 'Capaian' })}</div>`
            : UI.kosong('Belum ada nilai', 'Sebaran predikat akan tampil setelah nilai terisi.');
        })()
      })}
    </div>`;
  } else {
    /* --- tab rekapitulasi (bawaan) --- */
    const narasiTinggi = sortBy(rombel, 'nilaiAkhir', true)[0];
    const narasiRendah = sortBy(rombel, 'nilaiAkhir')[0];
    const leger = Blok.kartu({
      judul: `Leger Capaian Asesmen ${esc(Nilai.kelas)}`,
      sub: `${rombel.length} dari ${siswa.length} murid aktif rombel • ${esc(Nilai.mapel)}`,
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Nilai.eksporRombel()">${ico('download')} Unduh Leger</button>
             ${bisaIsi ? `<button class="btn btn-primary btn-sm" onclick="Tab.ganti('nilai','input')">${ico('edit')} Input Nilai</button>` : ''}`,
      isi: Tbl.html({
        id: 'tLeger', data: rombel, perHal: 8, urut: 'muridNama',
        cari: ['muridNama', 'nisn'], cariLabel: 'Cari siswa atau NISN…',
        barisCls: r => num(r.nilaiAkhir) < kktp ? 'danger-row' : '',
        kolom: [
          { k: 'muridNama', t: 'Siswa / NISN', r: r => Blok.orang(r.muridNama, 'NISN ' + r.nisn) },
          ...(tps.length ? tps.map(t => ({ t: t.kode, cls: 'num', w: '58px', r: r => {
              const p = Nilai.petaTp(r); return p && p[t.id] !== undefined ? fmt1(p[t.id]) : '<span class="muted">—</span>'; } }))
            : [{ k: 'tp1', t: 'TP 1', cls: 'num', w: '58px' }, { k: 'tp2', t: 'TP 2', cls: 'num', w: '58px' }, { k: 'tp3', t: 'TP 3', cls: 'num', w: '58px' }]),
          { k: 'formatif', t: 'Form. 40%', cls: 'num', w: '78px', r: r => fmt1(r.formatif) },
          { k: 'asts', t: 'ASTS 30%', cls: 'num', w: '76px' }, { k: 'asas', t: 'ASAS 30%', cls: 'num', w: '76px' },
          { k: 'nilaiAkhir', t: 'Nilai Akhir', cls: 'num', r: r => `<b style="font-size:15px;color:${num(r.nilaiAkhir) >= kktp ? 'var(--emerald-ink)' : 'var(--crimson-ink)'}">${fmt1(r.nilaiAkhir)}</b>` },
          { k: 'statusTuntas', t: 'Status', w: '130px', r: r => pil(r.statusTuntas) }
        ],
        kosong: { judul: 'Leger masih kosong', pesan: `Belum ada nilai ${Nilai.mapel} untuk kelas ${Nilai.kelas}.` }
      })
    });

    const samping = `<div class="side-stack">
      ${Blok.kartu({
        judul: 'Distribusi Capaian Nilai', sub: `N = ${rombel.length} siswa`,
        isi: rombel.length ? [
          ['Sangat Baik (A: 86–100)', rombel.filter(n => num(n.nilaiAkhir) >= 86).length, 'violet'],
          ['Baik (B: 75–85)', rombel.filter(n => num(n.nilaiAkhir) >= 75 && num(n.nilaiAkhir) < 86).length, 'emerald'],
          ['Cukup (C: 72–74)', rombel.filter(n => num(n.nilaiAkhir) >= 72 && num(n.nilaiAkhir) < 75).length, 'amber'],
          ['Perlu Bimbingan (<72)', rombel.filter(n => num(n.nilaiAkhir) < 72).length, 'crimson']
        ].map(([n, v, w]) => Blok.meter(n, v, rombel.length, w, `${v} siswa (${fmt1(pct(v, rombel.length))}%)`)).join('')
          : `<div class="t-sm muted center" style="padding:18px">Belum ada data.</div>`
      })}
      ${rombel.length ? Blok.kartu({
        judul: 'Deskripsi Narasi Rapor', sub: 'Ringkasan otomatis berdasarkan TP tertinggi & terendah',
        isi: `<div class="alert a-ok mb3">${ico('up')}<div><b>Capaian Kompetensi Tertinggi</b><br>
                ${esc(narasiTinggi.muridNama)} — ${fmt1(narasiTinggi.nilaiAkhir)} poin. ${esc(narasiTinggi.deskripsi || '')}</div></div>
              <div class="alert a-warn">${ico('alert')}<div><b>Area Perlu Peningkatan</b><br>
                ${esc(narasiRendah.muridNama)} — ${fmt1(narasiRendah.nilaiAkhir)} poin. ${esc(narasiRendah.deskripsi || '')}</div></div>`
      }) : ''}
      ${remedi.length ? Blok.kartu({
        judul: `${remedi.length} Siswa Butuh Tindakan`,
        aksi: `<span class="pill p-crimson no-dot">Prioritas</span>`,
        isi: remedi.slice(0, 5).map(r => `<div class="list-row">
            ${Blok.avatar(r.muridNama, 'xs')}
            <div class="body"><b>${esc(r.muridNama)}</b>
              <small style="color:var(--crimson-ink)">Nilai akhir ${fmt1(r.nilaiAkhir)} • kurang ${fmt1(kktp - num(r.nilaiAkhir))} poin dari KKTP</small></div>
            <button class="btn btn-ghost btn-xs" onclick="Tab.ganti('nilai','remedial')">Detail</button>
          </div>`).join('')
      }) : ''}
      ${Blok.kartu({
        judul: 'Sinkronisasi Google Sheets',
        isi: `<dl style="margin:0">
            <div class="kv"><dt>Tahun Ajaran</dt><dd>${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}</dd></div>
            <div class="kv"><dt>Total Rekaman Nilai</dt><dd class="num">${fmt(T('Nilai').length)}</dd></div>
            <div class="kv"><dt>Mode Penyimpanan</dt><dd>Batch Safe (&lt; 6 menit)</dd></div>
          </dl>
          <div class="alert a-info mt3">${ico('cloud')}<div>Tersinkron otomatis via Google Apps Script. Cadangan berkala dibuat setiap ada perubahan sel.</div></div>`
      })}
    </div>`;
    konten = leger ? `<div class="grid g-main-wide">${leger}${samping}</div>` : '';
  }

  V('nilai').innerHTML = Blok.hdr({
    ikon: 'grade', warna: 'violet',
    tag: [{ t: `${esc((siswa[0] || {}).fase || faseDariKelas(Nilai.kelas) || 'Fase A–C')} • Kurikulum Merdeka`, w: 'violet' }, { t: 'Terintegrasi e-Rapor', w: 'slate', i: 'cloud' }],
    judul: 'Rekap Nilai & Asesmen Kurikulum Merdeka',
    sub: 'Pengelolaan asesmen formatif (TP), sumatif lingkup materi, ASTS, dan ASAS dengan perhitungan bobot rapor otomatis dan deskripsi capaian naratif.',
    aksi: `<button class="btn btn-ghost" onclick="Nilai.ekspor()">${ico('download')} Unduh Semua Leger</button>
           ${bisaIsi ? `<button class="btn btn-primary" onclick="Tab.ganti('nilai','input')">${ico('plus')} Input Nilai Asesmen</button>` : ''}`
  }) + filterBar +
  Blok.tabs('nilai', [
    { id: 'rekap', t: 'Rekapitulasi Nilai Rapor & TP', i: 'grade' },
    { id: 'tp', t: 'Tujuan Pembelajaran & Materi', i: 'target', n: tps.length },
    ...(bisaIsi ? [{ id: 'input', t: 'Input Formatif & Sumatif', i: 'edit' }] : []),
    { id: 'remedial', t: 'Remedial & Pengayaan', i: 'alert', n: T('Nilai').filter(n => num(n.nilaiAkhir) < kktp).length },
    { id: 'analisis', t: 'Analisis Butir & Distribusi', i: 'chart-pie' }
  ], tab) + kartuStat + konten;
};

/* ==========================================================================
   MODUL 5 — DOKUMEN AJAR & PERANGKAT KURIKULUM
   ========================================================================== */
const KATEGORI_DOK = ['CP', 'TP', 'ATP', 'Modul Ajar', 'Prosem', 'Prota', 'ASTS', 'ASAS', 'Materi'];

const Dok = {
  berkasBaru: null,

  form(id) {
    const data = id ? T('Dokumen').find(d => d.id === id) || {} : {};
    this.berkasBaru = null;
    const fields = [
      { k: 'kategori', t: 'Kategori Perangkat', tipe: 'select', wajib: true, opsi: KATEGORI_DOK },
      { k: 'mapel', t: 'Mata Pelajaran', wajib: true, nilai: App.user.mapel || '' },
      { k: 'judul', t: 'Judul Dokumen', wajib: true, span2: true },
      { k: 'fase', t: 'Fase Kurikulum', tipe: 'select', opsi: FASE_OPSI },
      { k: 'kelas', t: 'Kelas Sasaran' },
      { k: 'deskripsi', t: 'Deskripsi Singkat', tipe: 'textarea', span2: true },
      { k: 'tags', t: 'Tagar (pisahkan koma)', span2: true, ph: 'KurikulumMerdeka, FaseA, Matematika' }
    ];
    const uidForm = uid();
    window['_d_' + uidForm] = async () => {
      const isi = Form.ambil(fields); if (!isi) return;
      UI.tutup();
      const rec = Object.assign({}, data, isi, {
        pengunggahId: App.user.id, pengunggahNama: App.user.nama,
        tanggal: data.tanggal || hariIni(),
        statusVerifikasi: data.statusVerifikasi || 'Peninjauan Kurikulum'
      });
      rec.media = Media.ambil();                                   // v1.1
      if (!rec.fase && rec.kelas) rec.fase = faseDariKelas(rec.kelas);
      if (Dok.berkasBaru) {
        rec.fileId = Dok.berkasBaru.fileId; rec.fileName = Dok.berkasBaru.fileName;
        rec.mimeType = Dok.berkasBaru.mimeType; rec.ukuran = Dok.berkasBaru.ukuran;
      }
      const baru = !rec.id; if (baru) rec.id = 'tmp_' + uid();
      const arr = App.db.Dokumen = App.db.Dokumen || [];
      const i = arr.findIndex(x => x.id === rec.id);
      i >= 0 ? (arr[i] = rec) : arr.unshift(rec);
      Boot.simpanSnapshot(); Nav.invalidate('dokumen', 'dashboard');
      Toast.ok(baru ? 'Dokumen ditambahkan' : 'Dokumen diperbarui', 'Menyinkronkan ke Google Sheets…');
      const kirim = Object.assign({}, rec); if (baru) delete kirim.id;
      try {
        UI.sync(true);
        const r = await api('apiSimpan', App.token, 'Dokumen', [kirim]);
        UI.sync(false);
        if (!r.success) Toast.bad('Gagal menyimpan', r.message); else Boot.segarkan(false);
      } catch (e) { UI.sync(false); }
      delete window['_d_' + uidForm];
    };

    UI.modal({
      judul: id ? 'Ubah Dokumen Ajar' : 'Unggah Dokumen Ajar Baru',
      sub: 'Berkas disimpan pada folder Dokumen_Ajar di Google Drive sekolah.',
      lebar: 'wide',
      isi: Form.bangun(fields, data) + `
        <button class="drop" style="width:100%" type="button" onclick="Dok.pilihBerkas()">
          ${ico('upload')}<b id="dokNamaFile">${data.fileName ? esc(data.fileName) + ' (klik untuk mengganti)' : 'Klik untuk memilih berkas'}</b>
          <small>Didukung: PDF, DOCX, XLSX, PPTX, video, gambar. Maksimal ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB per berkas.</small>
        </button>` + Media.editor(data.media, 'Media Pembelajaran (video, YouTube, gambar, PPTX, link aplikasi)'),
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Batal</button>
             <button class="btn btn-primary" onclick="_d_${uidForm}()">${ico('save')} Simpan Dokumen</button>`
    });
  },

  pilihBerkas() {
    Berkas.pilih('Dokumen Ajar', d => {
      Dok.berkasBaru = d;
      const el = document.getElementById('dokNamaFile');
      if (el) el.textContent = d.fileName + ' • ' + ukuran(d.ukuran) + ' (terunggah)';
    }, '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,video/*');
  },

  ikonBerkas(mime) {
    const m = String(mime || '');
    if (m.includes('pdf')) return { i: 'file', w: 'crimson', t: 'PDF Document' };
    if (m.includes('word') || m.includes('document')) return { i: 'file', w: 'primary', t: 'DOCX Document' };
    if (m.includes('sheet') || m.includes('excel')) return { i: 'grade', w: 'emerald', t: 'XLSX Spreadsheet' };
    if (m.includes('presentation') || m.includes('powerpoint')) return { i: 'image', w: 'amber', t: 'PPTX Presentation' };
    if (m.includes('image')) return { i: 'image', w: 'violet', t: 'Gambar' };
    if (m.includes('video')) return { i: 'video', w: 'crimson', t: 'Video' };
    return { i: 'file', w: 'slate', t: 'Dokumen' };
  }
};

Views.dokumen = function () {
  const u = App.user, data = T('Dokumen');
  const kat = Tab.state.dokumen || 'Semua';
  const tampil = kat === 'Semua' ? data : data.filter(d => d.kategori === kat);
  const bisaUnggah = ['admin', 'guru'].includes(u.peran);
  const totalByte = data.reduce((s, d) => s + num(d.ukuran), 0);
  const kontributor = new Set(data.map(d => d.pengunggahNama).filter(Boolean)).size;

  const kartuDok = tampil.length ? `<div class="grid g2">${tampil.slice(0, 60).map(d => {
    const f = Dok.ikonBerkas(d.mimeType);
    return `<article class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
      <div class="row between" style="align-items:flex-start">
        <div class="row-tight">
          <div class="stat-ico bg-${f.w}" style="width:36px;height:36px">${ico(f.i)}</div>
          <div><div class="t-micro muted">${esc(f.t)}</div>
            <div class="t-sm muted">${esc(d.fase || '-')}${d.kelas ? ' • ' + esc(d.kelas) : ''}</div></div>
        </div>
        ${pil(d.statusVerifikasi)}
      </div>
      <div><b class="t-title" style="display:block;line-height:1.4">${esc(d.judul)}</b>
        <p class="t-sm muted" style="margin:6px 0 0;line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(d.deskripsi || '-')}</p></div>
      <div class="chip-row">${String(d.tags || '').split(',').filter(Boolean).slice(0, 3)
        .map(t => `<span class="pill p-slate no-dot">#${esc(t.trim())}</span>`).join('')}</div>
      <div class="row between t-sm muted" style="gap:8px">
        <span class="row-tight" style="gap:5px">${ico('user')} ${esc(d.pengunggahNama || '-')}</span>
        <span class="num">${ukuran(d.ukuran)}</span>
      </div>
      <div class="row between t-sm muted" style="gap:8px">
        <span class="row-tight" style="gap:5px">${ico('clock')} ${tgl(d.tanggal)}</span>
        <span class="pill p-emerald no-dot">${ico('cloud')} GAS Synced</span>
      </div>
      <div class="row-tight" style="margin-top:auto;gap:6px">
        ${d.fileId || !Media.parse(d.media).length ? `<button class="btn btn-ghost btn-sm" style="flex:1" onclick="Berkas.pratinjau('${jsq(d.fileId)}','${jsq(d.judul)}')">${ico('eye')} Pratinjau</button>` : ''}
        ${Media.tombol(d.media, 'Dokumen', d.id)}
        ${bisaUnggah && (d.pengunggahId === u.id || u.peran === 'admin')
          ? `<button class="btn btn-ghost btn-sm" onclick="Dok.form('${d.id}')" aria-label="Ubah">${ico('edit')}</button>
             <button class="btn btn-ghost btn-sm" onclick="Form.hapus({entitas:'Dokumen',ids:['${d.id}'],label:'dokumen',views:['dokumen','dashboard']})" aria-label="Hapus">${ico('trash')}</button>` : ''}
      </div></article>`;
  }).join('')}</div>` : UI.kosong('Belum ada dokumen', `Belum ada berkas pada kategori ${kat}.`,
      bisaUnggah ? `<button class="btn btn-primary" onclick="Dok.form()">${ico('plus')} Unggah Dokumen</button>` : '');

  const riwayat = sortBy(data, 'tanggal', true).slice(0, 5);

  V('dokumen').innerHTML = `
    <div class="hero mb5">
      <span class="hero-tag">${ico('cloud')} Google Workspace for Education — Live Sync</span>
      <h1>Bank Dokumen Ajar & Perangkat Kurikulum</h1>
      <p>${esc(App.sekolah.nama || 'Sekolah')} • Repositori terpusat berbasis Google Drive dan Google Apps Script.</p>
      <div class="hero-stats mt6">
        <div class="hero-stat"><div class="lbl">${ico('folder')} Total Berkas</div><div class="val num">${fmt(data.length)}</div><div class="sub">Perangkat kurikulum</div></div>
        <div class="hero-stat"><div class="lbl">${ico('check-circle')} Terverifikasi</div><div class="val num">${fmt1(pct(data.filter(d => /terverifikasi/i.test(d.statusVerifikasi)).length, data.length))}<small style="font-size:15px">%</small></div><div class="sub">Kelengkapan guru</div></div>
        <div class="hero-stat"><div class="lbl">${ico('db')} Penyimpanan</div><div class="val num">${ukuran(totalByte)}</div><div class="sub">Alokasi Google Drive</div></div>
        <div class="hero-stat"><div class="lbl">${ico('users')} Kontributor</div><div class="val num">${fmt(kontributor)}</div><div class="sub">Guru aktif mengunggah</div></div>
      </div>
      <div class="hero-actions">
        ${bisaUnggah ? `<button class="btn btn-pill" onclick="Dok.form()">${ico('plus')} Unggah Dokumen Baru</button>` : ''}
        <button class="btn btn-pill-ghost" onclick="Nav.go('jadwal')">${ico('schedule')} Lihat Jadwal Mengajar</button>
      </div>
    </div>` +
    Blok.tabs('dokumen', [{ id: 'Semua', t: 'Semua Perangkat', i: 'grid', n: data.length }]
      .concat(KATEGORI_DOK.map(k => ({ id: k, t: k, n: data.filter(d => d.kategori === k).length }))), kat) +
    `<div class="grid g-main">
      <div>${kartuDok}</div>
      <div class="side-stack">
        ${Blok.kartu({
          judul: 'Kapasitas Google Drive', aksi: `<span class="pill p-primary no-dot">Workspace EDU</span>`,
          isi: `<div class="t-display num">${ukuran(totalByte)}</div>
                <div class="t-sm muted mb3">terpakai dari kuota Drive sekolah</div>
                <div class="stat-bar" style="height:7px"><i class="fill-primary" style="width:${Math.min(100, pct(totalByte, 15 * 1073741824))}%"></i></div>
                <div class="mt4">${['pdf', 'word', 'sheet', 'presentation'].map((m, i) => {
                  const b = data.filter(d => String(d.mimeType).includes(m)).reduce((s, d) => s + num(d.ukuran), 0);
                  return Blok.meter(['PDF', 'DOCX', 'XLSX', 'PPTX'][i], b, totalByte || 1, ['crimson', 'primary', 'emerald', 'amber'][i], ukuran(b));
                }).join('')}</div>`
        })}
        ${Blok.kartu({
          judul: 'Struktur Folder Drive', sub: `Tahun Ajaran ${esc(App.konfig.TAHUN_AJARAN || '-')}`,
          isi: `<div class="t-sm" style="font-family:ui-monospace,monospace;line-height:2">
              ${ico('folder', 'muted')} <b>${esc(String(App.sekolah.nama || 'Sekolah').replace(/\s+/g, '_'))}_Drive</b><br>
              ${KATEGORI_DOK.map((k, i) => `<span style="padding-left:18px">${ico('folder', 'muted')} ${String(i + 1).padStart(2, '0')}_${esc(k.replace(/\s+/g, '_'))}
                <span class="muted">(${data.filter(d => d.kategori === k).length})</span></span>`).join('<br>')}
            </div>`
        })}
        ${Blok.kartu({
          judul: 'Riwayat Berkas Terkini',
          isi: riwayat.length ? riwayat.map(d => `<div class="list-row">
              <span class="pulse-dot" style="margin-top:6px;background:var(--${Dok.ikonBerkas(d.mimeType).w})"></span>
              <div class="body"><b>${esc(d.pengunggahNama || '-')}</b>
                <small>${esc(d.kategori)} — ${esc(d.judul)}</small></div>
              <span class="t-sm muted" style="white-space:nowrap">${tgl(d.tanggal)}</span>
            </div>`).join('') : `<div class="t-sm muted center" style="padding:18px">Belum ada riwayat.</div>`
        })}
        <div class="alert a-info">${ico('info')}<div><b>Panduan Format Berkas</b><br>
          Format didukung: PDF, DOCX, XLSX, PPTX, dan gambar. Batas unggahan ${num(App.konfig.MAX_UPLOAD_MB) || 10} MB per berkas
          demi efisiensi kuota Apps Script dan kecepatan unduh murid.</div></div>
      </div>
    </div>`;
};

/* ==========================================================================
   MODUL 6 — JADWAL PELAJARAN & MANAJEMEN TUGAS
   ========================================================================== */
const Jadwal = {
  kelas: '',
  form(id) {
    const data = id ? T('Jadwal').find(j => j.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Jadwal KBM' : 'Tambah Jadwal KBM', entitas: 'Jadwal', data, lebar: 'wide',
      views: ['jadwal', 'dashboard'],
      fields: [
        { k: 'hari', t: 'Hari', tipe: 'select', wajib: true, opsi: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] },
        { k: 'jamKe', t: 'Jam Ke', wajib: true },
        { k: 'jamMulai', t: 'Jam Mulai', tipe: 'time', wajib: true },
        { k: 'jamSelesai', t: 'Jam Selesai', tipe: 'time', wajib: true },
        { k: 'kelas', t: 'Kelas / Rombel', tipe: 'select', wajib: true, opsi: Tbl.opsiUnik(T('Murid'), 'kelas') },
        { k: 'mapel', t: 'Mata Pelajaran', wajib: true },
        { k: 'guruNama', t: 'Guru Pengampu', tipe: 'select', opsi: T('Pengguna').filter(p => p.peran === 'guru' || p.peran === 'admin').map(p => p.nama) },
        { k: 'ruang', t: 'Ruang' },
        { k: 'tahunAjaran', t: 'Tahun Ajaran', nilai: App.konfig.TAHUN_AJARAN },
        { k: 'semester', t: 'Semester', tipe: 'select', opsi: ['Ganjil', 'Genap'], nilai: App.konfig.SEMESTER },
        { k: 'catatan', t: 'Catatan', tipe: 'textarea', span2: true }
      ]
    });
  },
  formTugas(id) {
    const data = id ? T('Tugas').find(t => t.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Tugas' : 'Buat Tugas Baru', entitas: 'Tugas', data, lebar: 'wide',
      views: ['jadwal', 'dashboard'],
      fields: [
        { k: 'judul', t: 'Judul Tugas', wajib: true, span2: true },
        { k: 'mapel', t: 'Mata Pelajaran', wajib: true, nilai: App.user.mapel || '' },
        { k: 'kelas', t: 'Kelas Sasaran', tipe: 'select', wajib: true, opsi: Tbl.opsiUnik(T('Murid'), 'kelas') },
        { k: 'jenis', t: 'Jenis Penugasan', tipe: 'select', opsi: ['Tugas Individu', 'Kelompok', 'Proyek', 'LKPD', 'Laporan', 'Presentasi'] },
        { k: 'tanggalTerbit', t: 'Tanggal Terbit', tipe: 'date', wajib: true, nilai: hariIni() },
        { k: 'tenggat', t: 'Tenggat Pengumpulan', tipe: 'date', wajib: true },
        { k: 'status', t: 'Status', tipe: 'select', opsi: ['Tugas Baru', 'Berjalan', 'Dijadwalkan', 'Arsip'], nilai: 'Tugas Baru' },
        { k: 'guruNama', t: 'Guru Pengampu', nilai: App.user.nama, baca: true },
        { k: 'deskripsi', t: 'Instruksi Pengerjaan', tipe: 'textarea', span2: true, wajib: true }
      ],
      /* v1.1 — materi pendukung: video, YouTube (series), gambar, PPTX, link aplikasi */
      ekstra: Media.editor(data.media, 'Materi & Media Tugas'),
      ambilEkstra: () => ({ media: Media.ambil() })
    });
  }
};

Views.jadwal = function () {
  const u = App.user, tab = Tab.state.jadwal || 'kbm';
  const semuaKelas = Tbl.opsiUnik(T('Jadwal'), 'kelas');
  if (!Jadwal.kelas || !semuaKelas.includes(Jadwal.kelas)) {
    Jadwal.kelas = (u.peran === 'murid' || u.peran === 'guru') && u.kelasWali && semuaKelas.includes(u.kelasWali)
      ? u.kelasWali : (semuaKelas[0] || '');
  }
  const bisaKelola = ['admin', 'pimpinan'].includes(u.peran);
  const bisaTugas  = ['admin', 'guru'].includes(u.peran);
  const jad = T('Jadwal').filter(j => j.kelas === Jadwal.kelas);
  const hariList = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'].concat(jad.some(j => j.hari === 'Sabtu') ? ['Sabtu'] : []);
  const jamList = Array.from(new Set(jad.map(j => j.jamKe))).sort((a, b) => num(a) - num(b));
  const hariNow = namaHariIni();

  const warnaMapel = m => {
    const h = String(m).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return ['primary', 'emerald', 'violet', 'amber', 'sky', 'crimson'][h % 6];
  };

  let konten;
  if (tab === 'tugas') {
    const tugas = T('Tugas');
    konten = Blok.kartu({
      judul: 'Daftar Tugas & Proyek Asesmen',
      sub: 'Monitoring penugasan terhubung langsung ke folder rombel di Google Drive',
      aksi: bisaTugas ? `<button class="btn btn-primary btn-sm" onclick="Jadwal.formTugas()">${ico('plus')} Buat Tugas Baru</button>` : '',
      isi: Tbl.html({
        id: 'tTugas', data: sortBy(tugas, 'tenggat'), perHal: 8,
        cari: ['judul', 'mapel', 'kelas'], cariLabel: 'Cari judul tugas atau mapel…',
        filter: [{ k: 'kelas', label: 'Semua Kelas', opsi: Tbl.opsiUnik(tugas, 'kelas') },
                 { k: 'status', label: 'Semua Status', opsi: Tbl.opsiUnik(tugas, 'status') }],
        kolom: [
          { k: 'judul', t: 'Tugas / Proyek', r: r => `<div class="cell-main">
              <div class="stat-ico bg-${warnaMapel(r.mapel)}" style="width:32px;height:32px">${ico('book')}</div>
              <div style="min-width:0"><b>${esc(r.judul)}</b><small>${esc(r.mapel)} • ${esc(r.jenis || 'Tugas')}</small></div></div>` },
          { k: 'kelas', t: 'Kelas', w: '110px' },
          { k: 'guruNama', t: 'Pengampu', r: r => `<span class="t-sm">${esc(r.guruNama || '-')}</span>` },
          { k: 'tenggat', t: 'Tenggat', w: '150px', r: r => {
              const s = selisihHari(r.tenggat);
              return `<b>${tgl(r.tenggat)}</b><br>${s === null ? '' : pil(s < 0 ? 'Lewat Tenggat' : (s === 0 ? 'Hari Ini' : (s <= 2 ? 'Mendekati Tenggat' : 'H-' + s)))}`; } },
          { t: 'Pengumpulan', w: '190px', r: r => {
              const total = T('Murid').filter(m => m.kelas === r.kelas && m.status === 'aktif').length;
              const masuk = T('Pengumpulan').filter(p => p.tugasId === r.id).length;
              return `<div class="row-tight" style="gap:9px">
                <span style="flex:1;height:7px;border-radius:99px;background:var(--row-line);overflow:hidden">
                  <i style="display:block;height:100%;width:${pct(masuk, total)}%;background:var(--${pct(masuk, total) >= 80 ? 'emerald' : 'amber'})"></i></span>
                <b class="num t-sm">${masuk}/${total}</b></div>`; } },
          { k: 'status', t: 'Status', w: '130px', r: r => pil(r.status) +
              (Media.parse(r.media).length ? `<br><span class="pill p-violet no-dot mt1">${ico('play')} ${Media.parse(r.media).length} media</span>` : '') }
        ],
        aksiBaris: r => Blok.aksiBaris([
          ...(Media.parse(r.media).length || r.deskripsi ? [{ i: 'eye', t: 'Lihat tugas & materi', on: `Media.lihat('Tugas','${r.id}')` }] : []),
          ...(bisaTugas ? [
            { i: 'edit', t: 'Ubah tugas', on: `Jadwal.formTugas('${r.id}')` },
            { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'Tugas',ids:['${r.id}'],label:'tugas',views:['jadwal','dashboard']})` }] : [])
        ]),
        kosong: { judul: 'Belum ada tugas', pesan: 'Tugas yang diterbitkan guru akan tampil di sini.' }
      })
    });
  } else {
    const grid = jamList.length ? `<div class="tbl-wrap"><table class="tbl" style="min-width:820px"><thead><tr>
        <th style="width:118px">Waktu</th>
        ${hariList.map(h => `<th class="ctr" style="${h === hariNow ? 'color:var(--primary)' : ''}">${h}
          ${h === hariNow ? '<span class="pill p-primary no-dot" style="margin-left:6px">Hari Ini</span>' : ''}</th>`).join('')}
      </tr></thead><tbody>
      ${jamList.map(jk => {
        const contoh = jad.find(j => j.jamKe === jk) || {};
        return `<tr><td><b class="num">${esc(contoh.jamMulai || '-')}</b><br>
            <small class="muted num">${esc(contoh.jamSelesai || '')}</small><br>
            <small class="muted">JP ${esc(jk)}</small></td>
          ${hariList.map(h => {
            const s = jad.find(j => j.hari === h && j.jamKe === jk);
            if (!s) return '<td class="ctr t-sm muted">—</td>';
            const w = warnaMapel(s.mapel), aktif = h === hariNow;
            return `<td style="padding:8px"><div class="card card-pad" style="padding:11px;border-left:3px solid var(--${w});box-shadow:none;${aktif ? 'background:var(--surface-low)' : ''}">
                <b class="t-sm" style="display:block">${esc(s.mapel)}</b>
                <small class="muted" style="display:block;margin-top:3px">${esc(s.guruNama || '-')}</small>
                <small class="muted" style="display:block">${ico('pin')} ${esc(s.ruang || '-')}</small>
                ${bisaKelola ? `<button class="btn btn-ghost btn-xs mt2" onclick="Jadwal.form('${s.id}')">${ico('edit')} Ubah</button>` : ''}
              </div></td>`;
          }).join('')}</tr>`;
      }).join('')}</tbody></table></div>`
      : UI.kosong('Jadwal belum disusun', `Belum ada jadwal KBM untuk kelas ${Jadwal.kelas || 'ini'}.`,
          bisaKelola ? `<button class="btn btn-ghost" onclick="Jadwal.impor()">${ico('upload')} Impor dari Berkas</button>
                        <button class="btn btn-primary" onclick="Jadwal.form()">${ico('plus')} Tambah Jadwal</button>` : '');

    const sesiHariIni = jad.filter(j => j.hari === hariNow).sort((a, b) => num(a.jamKe) - num(b.jamKe));
    const samping = `<div class="side-stack">
      ${Blok.kartu({
        judul: 'Sesi Hari Ini', sub: `${hariNow}, ${tgl(hariIni(), true)}`,
        isi: sesiHariIni.length ? sesiHariIni.map((s, i) => `
          <div class="agenda ${i === 0 ? 'live' : ''} mb3">
            ${i === 0 ? `<div class="row-tight mb2"><span class="pill p-emerald no-dot" style="background:rgba(255,255,255,.2);color:#fff">● Sesi Pertama</span>
              <span class="right t-sm">${esc(s.jamMulai)}–${esc(s.jamSelesai)} WIB</span></div>` : ''}
            <b class="t-title" style="display:block">JP ${esc(s.jamKe)}: ${esc(s.mapel)}</b>
            <small class="muted" style="display:block;margin-top:3px">${esc(s.guruNama || '-')}</small>
            <small class="muted" style="display:block">${ico('pin')} ${esc(s.ruang || '-')} ${i !== 0 ? '• ' + esc(s.jamMulai) + ' WIB' : ''}</small>
            ${i === 0 && ['admin', 'guru'].includes(u.peran)
              ? `<button class="btn btn-pill btn-sm mt3" onclick="Nav.go('absensi')">${ico('attend')} Buka Presensi</button>` : ''}
          </div>`).join('') : `<div class="t-sm muted center" style="padding:18px">Tidak ada sesi KBM terjadwal hari ini.</div>`
      })}
      ${Blok.kartu({
        judul: 'Ketersediaan Ruang Praktik',
        isi: Tbl.opsiUnik(jad, 'ruang').slice(0, 6).map(r => {
          const dipakai = jad.filter(j => j.ruang === r && j.hari === hariNow).length;
          return `<div class="list-row">
            <span class="pulse-dot" style="margin-top:6px;background:var(--${dipakai > 3 ? 'crimson' : (dipakai ? 'amber' : 'emerald')})"></span>
            <div class="body"><b>${esc(r)}</b><small>${dipakai} sesi terjadwal hari ini</small></div>
            ${pil(dipakai > 3 ? 'Padat' : (dipakai ? 'Terisi' : 'Kosong'))}</div>`;
        }).join('') || `<div class="t-sm muted center" style="padding:18px">Belum ada data ruang.</div>`
      })}
      ${Blok.kartu({
        judul: 'Ringkasan Beban Mengajar',
        isi: `<dl style="margin:0">
            <div class="kv"><dt>Total Sesi Kelas Ini</dt><dd class="num">${fmt(jad.length)} JP / pekan</dd></div>
            <div class="kv"><dt>Mata Pelajaran</dt><dd class="num">${new Set(jad.map(j => j.mapel)).size}</dd></div>
            <div class="kv"><dt>Guru Pengampu</dt><dd class="num">${new Set(jad.map(j => j.guruNama)).size}</dd></div>
            <div class="kv"><dt>Tahun Ajaran</dt><dd>${esc(App.konfig.TAHUN_AJARAN || '-')} ${esc(App.konfig.SEMESTER || '')}</dd></div>
          </dl>`
      })}
    </div>`;

    konten = `<div class="card card-pad mb5">
        <div class="row" style="gap:16px">
          <div class="field mb0" style="min-width:200px"><label for="jdKelas">Rombel / Kelas</label>
            <select class="sel" id="jdKelas" onchange="Jadwal.kelas=this.value;Views.jadwal()">
              ${semuaKelas.map(k => `<option ${k === Jadwal.kelas ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
          <div class="right row-tight">
            <span class="pill p-slate no-dot">${ico('clock')} 1 JP = 45 menit</span>
            <span class="pill p-emerald no-dot">${ico('cloud')} Tersinkron</span>
          </div>
        </div></div>
      <div class="grid g-main-wide">
        ${Blok.kartu({ judul: `Jadwal Mingguan KBM ${esc(Jadwal.kelas)}`, sub: 'Pekan aktif reguler — Kurikulum Merdeka',
          aksi: `<button class="btn btn-ghost btn-sm" onclick="Jadwal.unduh()">${ico('download')} Unduh</button>
                 ${bisaKelola ? `<button class="btn btn-ghost btn-sm" onclick="Jadwal.impor()">${ico('upload')} Impor Word / Excel / Gambar</button>
                 <button class="btn btn-primary btn-sm" onclick="Jadwal.form()">${ico('plus')} Tambah Jadwal</button>` : ''}`,
          isi: grid })}
        ${samping}
      </div>`;
  }

  V('jadwal').innerHTML = Blok.hdr({
    ikon: 'schedule', warna: 'primary',
    tag: [{ t: 'Kurikulum Merdeka', w: 'primary' }, { t: `${hariNow}, ${tgl(hariIni())}`, w: 'slate', i: 'clock' }],
    judul: 'Jadwal Pelajaran & Manajemen Tugas',
    sub: 'Pengaturan jadwal kegiatan belajar mengajar mingguan, penugasan murid, serta pemantauan penyerahan tugas yang terhubung dengan folder rombel Google Drive.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Jadwal Pelajaran')">${ico('print')} Cetak Jadwal</button>
           ${bisaTugas ? `<button class="btn btn-primary" onclick="Jadwal.formTugas()">${ico('plus')} Buat Tugas Baru</button>` : ''}`
  }) + Blok.tabs('jadwal', [
    { id: 'kbm', t: 'Jadwal KBM Mingguan', i: 'schedule' },
    { id: 'tugas', t: 'Daftar Tugas & Asesmen', i: 'book', n: T('Tugas').length }
  ], tab) + konten;
};

/* ==========================================================================
   MODUL 7 — KALENDER AKADEMIK
   ========================================================================== */
const Kalender = {
  bulan: new Date().getMonth(), tahun: new Date().getFullYear(),
  geser(n) {
    let b = this.bulan + n, t = this.tahun;
    if (b < 0) { b = 11; t--; } if (b > 11) { b = 0; t++; }
    this.bulan = b; this.tahun = t; Views.kalender();
  },
  form(id) {
    const data = id ? T('Kalender').find(k => k.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Agenda Akademik' : 'Tambah Agenda Akademik', entitas: 'Kalender', data, lebar: 'wide',
      views: ['kalender', 'dashboard'],
      fields: [
        { k: 'judul', t: 'Nama Kegiatan', wajib: true, span2: true },
        { k: 'kategori', t: 'Kategori', tipe: 'select', wajib: true, opsi: ['Asesmen', 'Rapat', 'Kegiatan', 'Libur', 'Administrasi', 'Ekstrakurikuler'] },
        { k: 'warna', t: 'Penanda Warna', tipe: 'select', opsi: [{ v: 'primary', t: 'Biru' }, { v: 'emerald', t: 'Hijau' }, { v: 'violet', t: 'Ungu' }, { v: 'amber', t: 'Oranye' }, { v: 'crimson', t: 'Merah' }], nilai: 'primary' },
        { k: 'tanggalMulai', t: 'Tanggal Mulai', tipe: 'date', wajib: true },
        { k: 'tanggalSelesai', t: 'Tanggal Selesai', tipe: 'date' },
        { k: 'jamMulai', t: 'Jam Mulai', tipe: 'time' },
        { k: 'jamSelesai', t: 'Jam Selesai', tipe: 'time' },
        { k: 'tempat', t: 'Tempat / Lokasi', span2: true },
        { k: 'status', t: 'Status', tipe: 'select', opsi: ['mendatang', 'aktif', 'penting', 'selesai'], nilai: 'mendatang' },
        { k: 'pembuat', t: 'Penanggung Jawab', nilai: App.user.nama },
        { k: 'deskripsi', t: 'Deskripsi Kegiatan', tipe: 'textarea', span2: true }
      ]
    });
  }
};

Views.kalender = function () {
  const u = App.user, data = T('Kalender'), bisaKelola = ['admin', 'pimpinan'].includes(u.peran);
  const b = Kalender.bulan, th = Kalender.tahun;
  const pertama = new Date(th, b, 1), jumlahHari = new Date(th, b + 1, 0).getDate();
  const geser = pertama.getDay();

  const diTanggal = d => {
    const t = `${th}-${String(b + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return data.filter(k => {
      const m = String(k.tanggalMulai), s = String(k.tanggalSelesai || k.tanggalMulai);
      return t >= m && t <= s;
    });
  };

  let sel = '';
  for (let i = 0; i < geser; i++) sel += '<td></td>';
  for (let d = 1; d <= jumlahHari; d++) {
    const ev = diTanggal(d);
    const ini = d === new Date().getDate() && b === new Date().getMonth() && th === new Date().getFullYear();
    sel += `<td style="vertical-align:top;padding:7px;min-width:110px;height:94px;${ini ? 'background:var(--surface-low)' : ''}">
      <div class="num ${ini ? 'strong' : 'muted'}" style="font-size:13px;${ini ? 'color:var(--primary)' : ''}">${d}</div>
      ${ev.slice(0, 2).map(k => `<button class="pill p-${k.warna || 'primary'} no-dot" style="display:block;width:100%;text-align:left;margin-top:4px;white-space:normal;line-height:1.35"
          onclick="Kalender.form('${k.id}')" title="${esc(k.judul)}">${esc(String(k.judul).slice(0, 26))}${String(k.judul).length > 26 ? '…' : ''}</button>`).join('')}
      ${ev.length > 2 ? `<div class="t-sm muted mt1">+${ev.length - 2} lagi</div>` : ''}
    </td>`;
    if ((geser + d) % 7 === 0) sel += '</tr><tr>';
  }

  const mendatang = sortBy(data.filter(k => { const s = selisihHari(k.tanggalMulai); return s !== null && s >= 0; }), 'tanggalMulai').slice(0, 6);

  V('kalender').innerHTML = Blok.hdr({
    ikon: 'calendar', warna: 'amber',
    tag: [{ t: `T.A. ${esc(App.konfig.TAHUN_AJARAN || '-')}`, w: 'primary' }, { t: `${data.length} Agenda`, w: 'slate' }],
    judul: 'Kalender Akademik Sekolah',
    sub: 'Agenda asesmen, rapat dinas, kegiatan kesiswaan, dan hari libur resmi dalam satu linimasa terpadu yang dapat diakses seluruh warga sekolah.',
    aksi: `<button class="btn btn-ghost" onclick="Ekspor.cetak('Kalender Akademik')">${ico('print')} Cetak Kalender</button>
           <button class="btn btn-ghost" onclick="Kalender.unduh()">${ico('download')} Unduh Word / Excel</button>
           ${bisaKelola ? `<button class="btn btn-ghost" onclick="Kalender.impor()">${ico('upload')} Impor Word / Excel</button>
           <button class="btn btn-primary" onclick="Kalender.form()">${ico('plus')} Tambah Agenda</button>` : ''}`
  }) +
  `<div class="grid g4 mb5">
    ${['Asesmen', 'Rapat', 'Kegiatan', 'Libur'].map((k, i) => Blok.stat({
      label: 'Agenda ' + k, ikon: ['grade', 'users', 'trophy', 'home'][i],
      warna: ['violet', 'primary', 'emerald', 'amber'][i],
      nilai: fmt(data.filter(x => x.kategori === k).length),
      kaki: `Tahun ajaran berjalan`
    })).join('')}
  </div>
  <div class="grid g-main">
    ${Blok.kartu({
      judul: `${BULAN_P[b]} ${th}`, sub: 'Klik agenda untuk melihat atau mengubah detail',
      aksi: `<button class="btn btn-ghost btn-sm" onclick="Kalender.geser(-1)" aria-label="Bulan sebelumnya">${ico('chev-left')}</button>
             <button class="btn btn-ghost btn-sm" onclick="Kalender.bulan=new Date().getMonth();Kalender.tahun=new Date().getFullYear();Views.kalender()">Hari Ini</button>
             <button class="btn btn-ghost btn-sm" onclick="Kalender.geser(1)" aria-label="Bulan berikutnya">${ico('chev-right')}</button>`,
      isi: `<div class="tbl-wrap"><table class="tbl" style="min-width:760px"><thead><tr>
          ${HARI.map(h => `<th class="ctr">${h.slice(0, 3)}</th>`).join('')}</tr></thead>
        <tbody><tr>${sel}</tr></tbody></table></div>`
    })}
    <div class="side-stack">
      ${Blok.kartu({
        judul: 'Agenda Mendatang',
        isi: mendatang.length ? mendatang.map(k => {
          const d = new Date(k.tanggalMulai + 'T00:00:00'), s = selisihHari(k.tanggalMulai);
          return `<div class="list-row">
            <div class="date-box"><b class="num">${d.getDate()}</b><small>${BULAN[d.getMonth()]}</small></div>
            <div class="body"><b>${esc(k.judul)}</b>
              <small>${esc(k.kategori)} • ${esc(k.tempat || '-')}${k.jamMulai ? ' • ' + esc(k.jamMulai) + ' WIB' : ''}</small></div>
            ${pil(s === 0 ? 'Hari Ini' : (s === 1 ? 'Besok' : 'H-' + s))}
          </div>`;
        }).join('') : `<div class="t-sm muted center" style="padding:18px">Tidak ada agenda mendatang.</div>`
      })}
      ${Blok.kartu({
        judul: 'Seluruh Agenda', sub: 'Daftar lengkap kalender akademik',
        isi: Tbl.html({
          id: 'tKalender', data: sortBy(data, 'tanggalMulai'), perHal: 6,
          cari: ['judul', 'kategori', 'tempat'], cariLabel: 'Cari agenda…',
          kolom: [
            { k: 'judul', t: 'Kegiatan', r: r => `<b>${esc(r.judul)}</b><br><small class="muted">${tgl(r.tanggalMulai)}${r.tanggalSelesai && r.tanggalSelesai !== r.tanggalMulai ? ' – ' + tgl(r.tanggalSelesai) : ''}</small>` },
            { k: 'kategori', t: 'Kategori', w: '120px', r: r => `<span class="pill p-${r.warna || 'slate'} no-dot">${esc(r.kategori)}</span>` }
          ],
          aksiBaris: bisaKelola ? r => Blok.aksiBaris([
            { i: 'edit', t: 'Ubah', on: `Kalender.form('${r.id}')` },
            { i: 'trash', t: 'Hapus', bahaya: true, on: `Form.hapus({entitas:'Kalender',ids:['${r.id}'],label:'agenda',views:['kalender','dashboard']})` }
          ]) : null
        })
      })}
    </div>
  </div>`;
};

/* ==========================================================================
   MODUL 8 — EKSTRAKURIKULER
   ========================================================================== */
const Ekskul = {
  form(id) {
    const data = id ? T('Ekstrakurikuler').find(e => e.id === id) || {} : {};
    Form.crud({
      judul: id ? 'Ubah Unit Ekstrakurikuler' : 'Tambah Unit Ekstrakurikuler Baru',
      entitas: 'Ekstrakurikuler', data, lebar: 'wide', views: ['ekskul', 'dashboard'],
      fields: [
        { k: 'nama', t: 'Nama Ekstrakurikuler', wajib: true, span2: true },
        { k: 'kategori', t: 'Kategori', tipe: 'select', wajib: true, opsi: ['Olahraga & Bela Diri', 'Seni & Musik', 'Sains & Teknologi', 'Kepemimpinan & Kemanusiaan'] },
        { k: 'pembinaNama', t: 'Pembina', tipe: 'select', opsi: T('Pengguna').filter(p => p.peran !== 'murid').map(p => p.nama) },
        { k: 'hari', t: 'Hari Latihan', wajib: true },
        { k: 'tempat', t: 'Tempat Latihan' },
        { k: 'jamMulai', t: 'Jam Mulai', tipe: 'time' },
        { k: 'jamSelesai', t: 'Jam Selesai', tipe: 'time' },
        { k: 'kuota', t: 'Kuota Anggota', tipe: 'number', min: 0 },
        { k: 'status', t: 'Status Unit', tipe: 'select', opsi: ['aktif', 'nonaktif'], nilai: 'aktif' },
        { k: 'deskripsi', t: 'Deskripsi Kegiatan', tipe: 'textarea', span2: true },
        { k: 'prestasi', t: 'Prestasi Terakhir', span2: true }
      ]
    });
  },

  daftarAnggota(id) {
    const e = T('Ekstrakurikuler').find(x => x.id === id); if (!e) return;
    const anggota = T('EkskulAnggota').filter(a => a.ekskulId === id);
    UI.modal({
      judul: e.nama, sub: `${esc(e.kategori)} • Pembina ${esc(e.pembinaNama || '-')}`, lebar: 'wide',
      isi: `<div class="grid g3 mb5">
          ${Blok.stat({ label: 'Anggota Terdaftar', ikon: 'users', warna: 'primary', nilai: fmt(anggota.length), satuan: `/ ${esc(e.kuota || '-')}`, bar: pct(anggota.length, num(e.kuota) || 1) })}
          ${Blok.stat({ label: 'Jadwal Latihan', ikon: 'clock', warna: 'emerald', nilai: esc(e.hari || '-'), kaki: `${esc(e.jamMulai || '')}–${esc(e.jamSelesai || '')} WIB` })}
          ${Blok.stat({ label: 'Lokasi', ikon: 'pin', warna: 'amber', nilai: `<span style="font-size:17px">${esc(e.tempat || '-')}</span>` })}
        </div>
        <p class="t-body" style="line-height:1.7">${esc(e.deskripsi || '-')}</p>
        ${e.prestasi ? `<div class="alert a-ok mt4">${ico('trophy')}<div><b>Prestasi Terakhir</b><br>${esc(e.prestasi)}</div></div>` : ''}
        ${anggota.length ? `<h4 class="t-title mt5 mb3">Daftar Anggota</h4>
          <div class="tbl-wrap"><table class="tbl" style="min-width:420px"><thead><tr>
            <th>Nama Anggota</th><th>Kelas</th><th>Jabatan</th><th>Status</th></tr></thead><tbody>
            ${anggota.map(a => `<tr><td>${Blok.orang(a.muridNama, 'NISN ' + a.nisn)}</td>
              <td>${esc(a.kelas)}</td><td>${esc(a.jabatan || 'Anggota')}</td><td>${pil(a.status || 'aktif')}</td></tr>`).join('')}
          </tbody></table></div>`
          : `<div class="alert a-info mt4">${ico('info')}<div>Belum ada anggota terdaftar pada unit ini.</div></div>`}`,
      aksi: `<button class="btn btn-ghost" onclick="UI.tutup()">Tutup</button>
             ${['admin', 'pimpinan', 'guru'].includes(App.user.peran) ? `<button class="btn btn-primary" onclick="UI.tutup();Ekskul.form('${e.id}')">${ico('edit')} Ubah Unit</button>` : ''}`
    });
  }
};

Views.ekskul = function () {
  const u = App.user, data = T('Ekstrakurikuler'), anggota = T('EkskulAnggota');
  const aktif = data.filter(e => e.status === 'aktif');
  const kat = Tab.state.ekskul || 'Semua';
  const tampil = kat === 'Semua' ? data : data.filter(e => e.kategori === kat);
  const bisaKelola = ['admin', 'pimpinan', 'guru'].includes(u.peran);
  const muridAktif = T('Murid').filter(m => m.status === 'aktif').length;
  const kategoriList = Tbl.opsiUnik(data, 'kategori');
  const warnaKat = k => /olahraga/i.test(k) ? 'crimson' : (/seni/i.test(k) ? 'violet' : (/sains/i.test(k) ? 'primary' : 'amber'));

  const kartu = tampil.length ? `<div class="grid g2">${tampil.map(e => {
    const n = anggota.filter(a => a.ekskulId === e.id).length;
    const milikSaya = e.pembinaNama === u.nama;
    return `<article class="card card-pad" style="display:flex;flex-direction:column;gap:12px;${milikSaya ? 'border-color:var(--primary)' : ''}">
      <div class="row between" style="align-items:flex-start">
        <div class="row-tight">
          <div class="stat-ico bg-${warnaKat(e.kategori)}" style="width:40px;height:40px">${ico('trophy')}</div>
          <div style="min-width:0"><b class="t-title" style="display:block">${esc(e.nama)}</b>
            <small class="t-sm muted">${esc(e.kategori)}</small></div>
        </div>
        ${milikSaya ? `<span class="pill p-primary no-dot">Binaan Saya</span>` : pil(e.status)}
      </div>
      <p class="t-sm muted" style="margin:0;line-height:1.6">${esc(e.deskripsi || '-')}</p>
      <div class="col" style="gap:5px">
        <div class="t-sm row-tight" style="gap:7px">${ico('user', 'muted')} Pembina: <b>${esc(e.pembinaNama || '-')}</b></div>
        <div class="t-sm row-tight" style="gap:7px">${ico('clock', 'muted')} ${esc(e.hari || '-')}, ${esc(e.jamMulai || '')}–${esc(e.jamSelesai || '')} WIB</div>
        <div class="t-sm row-tight" style="gap:7px">${ico('pin', 'muted')} ${esc(e.tempat || '-')}</div>
      </div>
      <div class="row between" style="padding-top:11px;border-top:1px solid var(--row-line)">
        <div><div class="t-micro muted">Anggota</div><b class="num">${fmt(n)}${e.kuota ? ` / ${esc(e.kuota)}` : ''}</b></div>
        <div><div class="t-micro muted">Kuota Terisi</div><b class="num">${fmt1(pct(n, num(e.kuota) || 1))}%</b></div>
        <div style="max-width:46%"><div class="t-micro muted">Prestasi</div>
          <b class="t-sm" style="display:block;line-height:1.35">${esc(String(e.prestasi || '-').slice(0, 30))}</b></div>
      </div>
      <div class="row-tight" style="margin-top:auto;gap:6px">
        <button class="btn btn-ghost btn-sm" style="flex:1" onclick="Ekskul.daftarAnggota('${e.id}')">${ico('users')} Roster &amp; Detail</button>
        ${bisaKelola ? `<button class="btn btn-ghost btn-sm" onclick="Ekskul.form('${e.id}')" aria-label="Ubah unit">${ico('edit')}</button>` : ''}
      </div></article>`;
  }).join('')}</div>` : UI.kosong('Belum ada unit ekskul', `Tidak ada unit pada kategori ${kat}.`);

  const latihanHariIni = aktif.filter(e => String(e.hari).toLowerCase().includes(namaHariIni().toLowerCase()));
  const sebaran = kategoriList.map(k => ({
    nama: k, nilai: anggota.filter(a => {
      const e = data.find(x => x.id === a.ekskulId); return e && e.kategori === k;
    }).length || data.filter(e => e.kategori === k).length
  }));

  V('ekskul').innerHTML = `
    <div class="hero mb5">
      <span class="hero-tag">${ico('trophy')} Akademik — Ekstrakurikuler Murid</span>
      <h1>Manajemen & Aktivitas Ekstrakurikuler</h1>
      <p>Pengelolaan ${aktif.length} unit ekstrakurikuler, registrasi anggota murid, presensi latihan mingguan,
         dan dokumentasi prestasi terintegrasi Google Drive ${esc(App.sekolah.nama || '')}.</p>
      <div class="hero-actions">
        ${bisaKelola ? `<button class="btn btn-pill" onclick="Ekskul.form()">${ico('plus')} Tambah Ekskul Baru</button>` : ''}
        <button class="btn btn-pill-ghost" onclick="Ekspor.cetak('Ekstrakurikuler')">${ico('print')} Cetak Rekap</button>
      </div>
    </div>
    <div class="grid g4 mb5">
      ${Blok.stat({ label: 'Total Ekskul Aktif', ikon: 'trophy', warna: 'primary', nilai: fmt(aktif.length), satuan: 'Unit', kaki: `${kategoriList.length} kategori pembinaan` })}
      ${Blok.stat({ label: 'Partisipasi Murid', ikon: 'users', warna: 'emerald', nilai: fmt1(pct(anggota.length, muridAktif)), satuan: '%', bar: pct(anggota.length, muridAktif), kaki: `${fmt(anggota.length)} dari ${fmt(muridAktif)} murid aktif` })}
      ${Blok.stat({ label: 'Latihan Hari Ini', ikon: 'calendar', warna: 'amber', nilai: fmt(latihanHariIni.length), satuan: 'Sesi', kaki: `Jadwal ${namaHariIni()}` })}
      ${Blok.stat({ label: 'Total Kuota', ikon: 'target', warna: 'violet', nilai: fmt(data.reduce((s, e) => s + num(e.kuota), 0)), satuan: 'Kursi', kaki: 'Akumulasi seluruh unit' })}
    </div>` +
    Blok.tabs('ekskul', [{ id: 'Semua', t: 'Semua Kategori', i: 'grid', n: data.length }]
      .concat(kategoriList.map(k => ({ id: k, t: k, n: data.filter(e => e.kategori === k).length }))), kat) +
    `<div class="grid g-main">
      <div>${kartu}</div>
      <div class="side-stack">
        ${Blok.kartu({
          judul: 'Sesi Latihan Hari Ini', sub: `${namaHariIni()}, ${tgl(hariIni(), true)}`,
          isi: latihanHariIni.length ? latihanHariIni.map(e => `<div class="agenda mb3">
              <b class="t-title" style="display:block">${esc(e.nama)}</b>
              <small class="muted" style="display:block;margin-top:3px">${esc(e.jamMulai || '')}–${esc(e.jamSelesai || '')} WIB • ${esc(e.tempat || '-')}</small>
              <small class="muted" style="display:block">Pembina: ${esc(e.pembinaNama || '-')}</small>
            </div>`).join('') : `<div class="t-sm muted center" style="padding:18px">Tidak ada sesi latihan terjadwal hari ini.</div>`
        })}
        ${Blok.kartu({
          judul: 'Distribusi Minat Siswa', sub: `Sebaran per kategori pembinaan`,
          isi: sebaran.length ? sebaran.map(s => Blok.meter(s.nama, s.nilai,
            Math.max(1, sebaran.reduce((a, x) => a + x.nilai, 0)), warnaKat(s.nama), fmt(s.nilai))).join('')
            : `<div class="t-sm muted center" style="padding:18px">Belum ada data.</div>`
        })}
        ${Blok.kartu({
          judul: 'Prestasi Terdokumentasi',
          isi: data.filter(e => e.prestasi).slice(0, 5).map(e => `<div class="list-row">
              <div class="stat-ico bg-amber" style="width:32px;height:32px">${ico('award')}</div>
              <div class="body"><b>${esc(e.prestasi)}</b><small>${esc(e.nama)}</small></div>
            </div>`).join('') || `<div class="t-sm muted center" style="padding:18px">Belum ada prestasi tercatat.</div>`
        })}
      </div>
    </div>`;
};


/* Penanda: berkas ini termuat utuh sampai akhir. Jangan dihapus. */
window.__ealjBerkas = (window.__ealjBerkas || []).concat('JavaScript');
