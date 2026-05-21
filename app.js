/* ============================================================
   WebGIS PPKH — app.js
   Leaflet + GeoJSON + Google Sheets (REHAB DAS & LAKOM)
   Popup: 3 accordion sections (Informasi Utama / REHAB DAS / LAKOM)
   ============================================================ */
'use strict';

// ── Config ───────────────────────────────────────────────────
const CONFIG = {
    geojsonPath:    'Seluruh_SHP.geojson',
    pertekGeoJSON:  'SHP_Pertek.geojson',
    pertekXlsx:     'SHP Pertek_232425_Database.xlsx',
    xlsxUrl:        'https://docs.google.com/spreadsheets/d/e/2PACX-1vRld5moOmBQVLNLATgdfD_OKAUJTsUaOttz4x72MJl_uBOOcUzMa27y1E6h1gg28QR1LPltvH3d4_8W/pub?output=xlsx',
    sheetRehab:     'REHAB DAS',
    sheetLakom:     'LAKOM',
    joinKeyGeoJSON: 'NO_PPKH',
    joinKeyRehab:   'NOMOR PPKH',
    joinKeyLakom:   'NOMOR IPPKH',
    pertekJoinKey:  'N_PEMOHON',
    pertekSheetName:'Sheet3',
    adminBoundaryUrl: 'https://raw.githubusercontent.com/superpikar/indonesia-geojson/master/indonesia-province-simple.json',
    adminBoundaryUrlKab: 'https://raw.githubusercontent.com/superpikar/indonesia-geojson/master/jawa-barat.geojson',
    mapCenter:      [-6.9, 107.6],
    mapZoom:        8,
    basemaps: {
        'CartoDB Dark':      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        'OpenStreetMap':     'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'Esri Satellite':   'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        'Esri Topographic': 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        'Esri Terrain':     'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',
        'Stadia Outdoors':  'https://tiles.stadiamaps.com/tiles/outdoors/{z}/{x}/{y}{r}.png',
    },
    attribution: {
        'CartoDB Dark':      '© <a href="https://carto.com/">CartoDB</a>',
        'OpenStreetMap':     '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        'Esri Satellite':   '© <a href="https://www.esri.com">Esri</a>',
        'Esri Topographic': '© <a href="https://www.esri.com">Esri</a>',
        'Esri Terrain':     '© <a href="https://www.esri.com">Esri</a>',
        'Stadia Outdoors':  '© <a href="https://stadiamaps.com/">Stadia Maps</a> © <a href="https://www.openstreetmap.org/copyright">OSM</a>',
    }
};

// ── Data Category ─────────────────────────────────────────────
const CAT = { BOTH:'BOTH', REHAB_ONLY:'REHAB_ONLY', LAKOM_ONLY:'LAKOM_ONLY', NONE:'NONE' };

const CAT_STYLE = {
    BOTH:       { fill:'#f59e0b', stroke:'#d97706', label:'REHAB DAS & LAKOM'  },  // amber/gold
    REHAB_ONLY: { fill:'#10b981', stroke:'#059669', label:'Hanya REHAB DAS'    },  // emerald
    LAKOM_ONLY: { fill:'#38bdf8', stroke:'#0284c7', label:'Hanya LAKOM'        },  // sky blue
    NONE:       { fill:'#f43f5e', stroke:'#e11d48', label:'Tanpa Data'         },  // rose/merah
    PERTEK:     { fill:'#a855f7', stroke:'#7c3aed', label:'Polygon Pertek'     },  // purple/violet
};

// ── State ─────────────────────────────────────────────────────
const state = {
    map: null, geojsonLayer: null, pertekLayer: null, adminLayer: null, layerControl: null,
    allFeatures: [], filteredFeatures: [],
    filterStatus:'ALL', filterJenis:'ALL', filterKabupaten:'ALL', filterDataCat:'ALL',
    searchQuery:'',
    dynamicLayers: [],
    geocodeMarker: null, geocodeTimeout: null,
    chart: null,
};

// Fields shown in primary "Informasi Utama" accordion (rest goes to "Detail Teknis")
const PRIMARY_FIELDS = new Set([
    'NO_PPKH','NAMA_PPKH','STATUS','JENIS_PPKH','KAB_KOTA',
    'TGL_PPKH','TGL_AKHIR','LUAS_PPKH','FUNGSI_HUT','GUNA',
]);

// Dynamic layer color palette
const DYN_COLORS = [
    { fill:'#c084fc', stroke:'#a855f7' }, { fill:'#67e8f9', stroke:'#22d3ee' },
    { fill:'#fda4af', stroke:'#fb7185' }, { fill:'#a3e635', stroke:'#84cc16' },
    { fill:'#fdba74', stroke:'#f97316' }, { fill:'#d8b4fe', stroke:'#c084fc' },
];

// ── Visibility State (per-category toggle, persisted) ─────────
const VISIBILITY_KEY = 'ppkh_legend_visibility';
const visibilityState = (() => {
    const defaults = { BOTH:true, REHAB_ONLY:true, LAKOM_ONLY:true, NONE:true, PERTEK:true };
    try {
        const saved = localStorage.getItem(VISIBILITY_KEY);
        if (saved) return { ...defaults, ...JSON.parse(saved) };
    } catch(_) {}
    return defaults;
})();

function saveVisibility() {
    try { localStorage.setItem(VISIBILITY_KEY, JSON.stringify(visibilityState)); } catch(_) {}
}

// ── Legend Rendering ──────────────────────────────────────────
function renderLegend() {
    const container = document.getElementById('legendContainer');
    if (!container) return;

    // PPKH categories
    const ppkhCats = ['BOTH','REHAB_ONLY','LAKOM_ONLY','NONE'];
    let html = '';

    ppkhCats.forEach(cat => {
        const s = CAT_STYLE[cat];
        const vis = visibilityState[cat];
        html += `<div class="legend-item ${vis ? '' : 'legend-hidden'}" data-cat="${cat}">
            <span class="legend-swatch" style="background:${s.fill}; border-color:${s.stroke};"></span>
            <span class="legend-label">${s.label}</span>
            <button class="legend-toggle ${vis ? '' : 'legend-off'}" data-cat="${cat}" title="${vis ? 'Sembunyikan' : 'Tampilkan'} ${s.label}">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    ${vis
                        ? '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
                        : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
                    }
                </svg>
            </button>
        </div>`;
    });

    // Separator + Pertek
    const pertekS = CAT_STYLE.PERTEK;
    const pertekVis = visibilityState.PERTEK;
    html += `<div class="legend-separator"></div>`;
    html += `<div class="legend-item ${pertekVis ? '' : 'legend-hidden'}" data-cat="PERTEK">
        <span class="legend-swatch" style="background:${pertekS.fill}; border-color:${pertekS.stroke};"></span>
        <span class="legend-label">${pertekS.label}</span>
        <button class="legend-toggle ${pertekVis ? '' : 'legend-off'}" data-cat="PERTEK" title="${pertekVis ? 'Sembunyikan' : 'Tampilkan'} ${pertekS.label}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                ${pertekVis
                    ? '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
                    : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
                }
            </svg>
        </button>
    </div>`;

    // Highlight indicator
    html += `<div class="legend-item" style="margin-top:4px;">
        <span class="legend-swatch highlighted"></span>
        <span class="legend-label" style="color:var(--clr-muted); font-size:11px;">Hover / Dipilih</span>
    </div>`;

    // Dynamic layers
    if (state.dynamicLayers.length > 0) {
        html += `<div class="legend-separator"></div>`;
        state.dynamicLayers.forEach((dl, idx) => {
            html += `<div class="legend-item">
                <span class="legend-swatch" style="background:${dl.color.fill}; border-color:${dl.color.stroke};"></span>
                <span class="legend-label">${dl.name}</span>
                <button class="legend-toggle legend-remove" data-dyn-idx="${idx}" title="Hapus layer ${dl.name}" style="color:#f43f5e;">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>`;
        });
    }

    container.innerHTML = html;

    // Bind toggle events
    container.querySelectorAll('.legend-toggle[data-cat]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const cat = btn.dataset.cat;
            toggleVisibility(cat);
        });
    });

    // Bind remove dynamic layer events
    container.querySelectorAll('.legend-remove[data-dyn-idx]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            removeDynamicLayer(parseInt(btn.dataset.dynIdx));
        });
    });
}

function toggleVisibility(cat) {
    visibilityState[cat] = !visibilityState[cat];
    saveVisibility();
    renderLegend();
    applyFilter();  // re-render layer excluding hidden categories
}

// ── Utilities ─────────────────────────────────────────────────
// Normalisasi nilai kunci untuk join:
// Hapus prefix umum (sk., nomor, ippkh, dll) + semua karakter non-alfanumerik
function normalizeKey(v) {
    if (v == null) return '';
    return String(v)
        .trim()
        .toLowerCase()
        .replace(/^(sk\.|nomor\s*|no\.?\s*)/i, '')   // hapus prefix SK., Nomor, No.
        .replace(/[^a-z0-9]/g, '');                    // hapus semua non-alphanumeric
}

// Normalisasi nama field untuk perbandingan lintas sumber
function normFieldKey(k) {
    return String(k).trim().toLowerCase().replace(/[\s_\-\.]+/g,'_');
}

const DATE_DUMMIES = new Set(['1899-12-30','1899-12-29','1899-12-31','0000-00-00']);

function isValidVal(v, key='') {
    if (v == null) return false;
    const s = String(v).trim();
    if (!s || s.toLowerCase()==='null' || s==='-' || s==='N/A') return false;
    if ((s==='0'||s==='0.0') && /^luas/i.test(key)) return false;
    if (s==='0'||s==='0.0') return false;
    if (DATE_DUMMIES.has(s)) return false;
    return true;
}

function formatVal(key, v) {
    const s = String(v).trim();
    if (!isNaN(s) && s!=='' && s.includes('.')) {
        const n = parseFloat(s);
        return isFinite(n) ? n.toLocaleString('id-ID',{maximumFractionDigits:4}) : s;
    }
    return s;
}

// ── Field Config ──────────────────────────────────────────────
const FIELD_LABELS = {
    OBJECTID:'Object ID', PULAU:'Pulau', PROVINSI:'Provinsi',
    KAB_KOTA:'Kabupaten / Kota', ID_IPPKH:'ID IPPKH', ID_DATA:'ID Data',
    NAMA_PPKH:'Nama PPKH', NO_PPKH:'Nomor SK PPKH', TGL_PPKH:'Tanggal SK',
    TAHUN:'Tahun', TGL_LAKU:'Tanggal Berlaku', TGL_AKHIR:'Tanggal Akhir',
    LUAS_PPKH:'Luas PPKH (Ha)', KET_LAKU:'Keterangan Berlaku', KATEGORI:'Kategori SK',
    TIPE_PPKH:'Tipe PPKH', STATUS:'Status', PERLU_PAK:'Perlu PAK',
    JENIS_PPKH:'Jenis PPKH', GUNA:'Penggunaan',
    LUAS_HL:'Luas HL (Ha)', LUAS_HPT:'Luas HPT (Ha)', LUAS_HP:'Luas HP (Ha)', LUAS_HPK:'Luas HPK (Ha)',
    LUAS_HL_SK:'Luas HL SK (Ha)', LUAS_HP_SK:'Luas HP SK (Ha)',
    LUAS_HPT_S:'Luas HPT SK (Ha)', LUAS_HPK_S:'Luas HPK SK (Ha)',
    SK_Awal:'SK Awal', REHABILITA:'Rehabilitasi', REKLAMASI:'Reklamasi (Ha)',
    FUNGSI_HUT:'Fungsi Hutan', WAJIB_BAYA:'Kewajiban Bayar', JNS_IUP:'Jenis IUP',
    STATUS_KEW:'Status Kewajiban', CATATAN:'Catatan', KETERANGAN:'Keterangan', KSP:'KSP',
};

// Field teknis yang tidak ditampilkan di popup
const FIELD_SKIP = new Set([
    '_rehab','_lakom','_pertek','_dataCategory',
    'IDP_IPPKH','JENIS_SURA','KODE_GUNA','ID_PPKH','ID_PP','SCAN','kode_prov','id',
    'Shape_Leng','Shape_Area','LINK_DATA',
]);

// Urutan prioritas Informasi Utama
const INFO_ORDER = [
    'NAMA_PPKH','NO_PPKH','ID_IPPKH','ID_DATA','STATUS','KET_LAKU',
    'JENIS_PPKH','GUNA','TIPE_PPKH','KATEGORI','PERLU_PAK',
    'PULAU','PROVINSI','KAB_KOTA','KABUPATEN_','FUNGSI_HUT',
    'TGL_PPKH','TAHUN','TGL_LAKU','TGL_AKHIR','TGL_BERAKH','TGL_KEWAJI','TGL_DATABA',
    'LUAS_PPKH','LUAS_HL','LUAS_HPT','LUAS_HP','LUAS_HPK',
    'LUAS_HL_SK','LUAS_HP_SK','LUAS_HPT_S','LUAS_HPK_S','REKLAMASI','Luas_Ha','Luas_SHP','luas',
    'SK_Awal','SK_REVISI_','SK_REVISI1','SK_REVIS_1','SK_REVIS_2','SK_REVIS_3',
    'SK_REVIS_4','SK_REVIS_5','SK_REVIS_6','SK_PPJGN_1','SK_PPJGN_2','SK_PPJGN_3','SK_PENGAKH',
    'JNS_IUP','REHABILITA','WAJIB_BAYA','STATUS_KEW','CATATAN','KETERANGAN','Ket_data','KSP',
];

// ── Data Fetching ─────────────────────────────────────────────
async function fetchGeoJSON() {
    const res = await fetch(CONFIG.geojsonPath);
    if (!res.ok) throw new Error(`GeoJSON HTTP ${res.status}`);
    return res.json();
}

async function fetchAndParseXLSX() {
    showLoading('Mengunduh data Google Sheets…');
    try {
        const res = await fetch(CONFIG.xlsxUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        showLoading('Memproses spreadsheet…');
        const buf = await res.arrayBuffer();
        const wb  = XLSX.read(buf, { type:'array', cellDates:false, raw:false });

        /**
         * Baca sheet dengan deteksi otomatis baris header.
         * Beberapa spreadsheet punya baris kosong/judul di atas header sebenarnya.
         * Fungsi ini scan 10 baris pertama untuk menemukan header yang valid.
         */
        const toRows = (sheetName, keyHint) => {
            if (!wb.SheetNames.includes(sheetName)) {
                console.warn(`⚠️ Sheet "${sheetName}" tidak ditemukan. Available:`, wb.SheetNames);
                return [];
            }
            const ws = wb.Sheets[sheetName];

            // Coba parse dengan header dari baris 1 dulu (default)
            const tryParse = (headerRow) => {
                return XLSX.utils.sheet_to_json(ws, {
                    defval: null, raw: false,
                    range: headerRow  // 0-based: 0 = baris ke-1
                });
            };

            // Scan baris 0..9: cari baris yang kolom-kolomnya mengandung kata kunci
            const keyLower = keyHint.toLowerCase().replace(/[^a-z0-9]/g,'');
            for (let rowIdx = 0; rowIdx <= 9; rowIdx++) {
                const rows = tryParse(rowIdx);
                if (!rows.length) continue;
                const firstRowCols = Object.keys(rows[0]);
                const found = firstRowCols.some(c =>
                    c.toLowerCase().replace(/[^a-z0-9]/g,'').includes(keyLower)
                );
                if (found) {
                    console.log(`📌 Sheet "${sheetName}" — header ditemukan di baris ${rowIdx+1}, kolom:`, firstRowCols.slice(0,6));
                    return rows;
                }
            }
            // Jika tidak ada yang cocok, pakai default (baris 1)
            console.warn(`⚠️ Header baris tidak terdeteksi untuk "${sheetName}", pakai default`);
            return tryParse(0);
        };

        const rehabRows = toRows(CONFIG.sheetRehab, 'ppkh');
        const lakomRows = toRows(CONFIG.sheetLakom, 'ippkh');
        console.log(`✅ Spreadsheet: REHAB DAS=${rehabRows.length} baris, LAKOM=${lakomRows.length} baris`);
        return { rehabRows, lakomRows };

    } catch(e) {
        console.warn('⚠️ Spreadsheet tidak tersedia:', e.message);
        return { rehabRows:[], lakomRows:[] };
    }
}

// ── Data Joining ──────────────────────────────────────────────
function buildLookupMap(rows, keyField, nameHints = ['nama', 'pemegang']) {
    const map = new Map();
    if (!rows.length) return { map, nameCol: null };

    // Bersihkan target field name hingga inti katanya saja
    // "NOMOR PPKH" → "nomor ppkh" → cari kolom yang mengandung kata kunci ini
    const targetClean = keyField.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim();

    // Ambil semua nama kolom dari row pertama
    const allCols = Object.keys(rows[0]);
    console.log(`📋 Kolom spreadsheet (${keyField}):`, allCols);

    // Cari kolom yang namanya paling mirip target
    // Strategi: normalisasi nama kolom, cari yang paling cocok
    const findCol = () => {
        // 1. Exact match setelah normalisasi ringan
        for (const c of allCols) {
            if (c.trim().toLowerCase() === keyField.toLowerCase()) return c;
        }
        // 2. Partial match: nama kolom (dinormalisasi) mengandung semua kata target
        const targetWords = targetClean.split(' ').filter(Boolean);
        for (const c of allCols) {
            const cClean = c.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
            if (targetWords.every(w => cClean.includes(w))) return c;
        }
        // 3. Fallback: cari kolom yang mengandung "ppkh" atau "ippkh"
        const fallbackWord = targetClean.includes('ippkh') ? 'ippkh' : 'ppkh';
        for (const c of allCols) {
            const cClean = c.toLowerCase().replace(/[^a-z0-9]/g,'');
            if (cClean.includes(fallbackWord)) return c;
        }
        return null;
    };

    const findNameCol = () => {
        for (const hint of nameHints) {
            for (const c of allCols) {
                const cClean = c.toLowerCase().replace(/[^a-z0-9]/g,'');
                if (cClean.includes(hint)) return c;
            }
        }
        return null;
    };

    const col = findCol();
    const nameCol = findNameCol();
    console.log(`🔑 Kolom join ditemukan untuk "${keyField}":`, col, '| Kolom Nama:', nameCol);
    if (!col) { console.warn(`⚠️ Kolom "${keyField}" tidak ditemukan di sheet!`); return { map, nameCol }; }

    rows.forEach(r => {
        const val = normalizeKey(r[col]);
        if (val) {
            if (!map.has(val)) map.set(val, []);
            map.get(val).push(r);
        }
    });
    console.log(`📦 Lookup map "${keyField}": ${map.size} unique keys`);
    return { map, nameCol };
}


function joinData(features, rehabInfo, lakomInfo) {
    let cB=0, cR=0, cL=0, cN=0;

    features.forEach(f => {
        const p = f.properties || {};
        const k = normalizeKey(p[CONFIG.joinKeyGeoJSON]);
        const geoName = normalizeKey(p['NAMA_PPKH']);

        const filterRows = (info) => {
            if (!k || !info.map.has(k)) return [];
            const rows = info.map.get(k);
            if (!geoName || !info.nameCol) return rows;

            const matched = rows.filter(r => {
                const sheetName = normalizeKey(r[info.nameCol]);
                return sheetName === geoName || sheetName.includes(geoName) || geoName.includes(sheetName);
            });
            return matched.length > 0 ? matched : [];
        };

        p._rehab = filterRows(rehabInfo);
        p._lakom = filterRows(lakomInfo);

        if (p._rehab.length > 0 && p._lakom.length > 0)  { p._dataCategory = CAT.BOTH;       cB++; }
        else if (p._rehab.length > 0)                    { p._dataCategory = CAT.REHAB_ONLY;  cR++; }
        else if (p._lakom.length > 0)                    { p._dataCategory = CAT.LAKOM_ONLY;  cL++; }
        else                                             { p._dataCategory = CAT.NONE;        cN++; }
    });
    console.log(`🔗 Join → BOTH:${cB} REHAB:${cR} LAKOM:${cL} NONE:${cN}`);
}

// ── Map Init ──────────────────────────────────────────────────
function initMap() {
    state.map = L.map('map', { center:CONFIG.mapCenter, zoom:CONFIG.mapZoom });
    const baseLayers = {};
    Object.entries(CONFIG.basemaps).forEach(([n,url]) => {
        baseLayers[n] = L.tileLayer(url, { attribution:CONFIG.attribution[n]||'', maxZoom:19 });
    });
    baseLayers['CartoDB Dark'].addTo(state.map);
    state.layerControl = L.control.layers(baseLayers, {}, { position:'topright', collapsed:true }).addTo(state.map);
    L.control.scale({ metric:true, imperial:false, position:'bottomright' }).addTo(state.map);

    // Map legend (mini, bottom-left) — auto-generated from CAT_STYLE
    const mapLegend = L.control({ position: 'bottomleft' });
    mapLegend.onAdd = function () {
        const div = L.DomUtil.create('div', 'map-legend leaflet-control');
        const cats = ['BOTH','REHAB_ONLY','LAKOM_ONLY','NONE','PERTEK'];
        const rows = cats.map(c => {
            const s = CAT_STYLE[c];
            return `<div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                <div style="width:14px; height:14px; background:${s.fill}; border:1px solid ${s.stroke}; border-radius:3px;"></div>
                <span>${s.label}</span>
            </div>`;
        }).join('');
        div.innerHTML = `
            <div style="background:var(--clr-surface); border:1px solid var(--clr-border); padding:10px 12px; border-radius:var(--radius-sm); box-shadow:var(--shadow-sm); color:var(--clr-text); font-family:'Inter',sans-serif; font-size:11px;">
                <div style="font-weight:600; margin-bottom:8px; font-size:12px;">Legenda Polygon</div>
                ${rows}
            </div>
        `;
        return div;
    };
    mapLegend.addTo(state.map);
}

function getStyle(f) {
    const s = CAT_STYLE[f.properties?._dataCategory] || CAT_STYLE.NONE;
    return { fillColor:s.fill, fillOpacity:0.45, color:s.stroke, weight:1.8, opacity:1 };
}
function highlightStyle() {
    return { fillOpacity:0.7, weight:3, color:'#facc15', opacity:1 };
}

// ── Popup Builder — Redesigned ───────────────────────────────
function buildPopup(props) {
    const nama     = props.NAMA_PPKH ? String(props.NAMA_PPKH).trim() : 'N/A';
    const noppkh   = props.NO_PPKH   ? String(props.NO_PPKH).trim()   : '—';
    const status   = isValidVal(props.STATUS,'STATUS') ? String(props.STATUS).trim() : 'Tidak Diketahui';
    const badgeCls = status==='Aktif' ? 'badge-aktif' : 'badge-nonaktif';
    const cs       = CAT_STYLE[props._dataCategory] || CAT_STYLE.NONE;
    const tglAkhir = isValidVal(props.TGL_AKHIR,'TGL_AKHIR') ? String(props.TGL_AKHIR).substring(0,10) : null;

    const geoRendered   = new Map();
    const rehabRendered = new Map();

    function makeRow(label, display) {
        return `<div class="popup-row"><span class="popup-key">${label}</span><span class="popup-val">${display}</span></div>`;
    }

    // ── [1] Primary Info (limited fields) ────────────────────
    const geoSkipped = new Set(FIELD_SKIP);
    let primaryHTML = '';
    let techHTML = '';

    function processGeo(key) {
        if (geoSkipped.has(key)) return;
        geoSkipped.add(key);
        if (!Object.prototype.hasOwnProperty.call(props, key)) return;
        const raw = props[key];
        const nk  = normFieldKey(key);
        if (!isValidVal(raw, key)) { geoRendered.set(nk, null); return; }
        const dv = formatVal(key, raw);
        geoRendered.set(nk, dv);
        const label = FIELD_LABELS[key] || key;
        if (PRIMARY_FIELDS.has(key)) {
            primaryHTML += makeRow(label, dv);
        } else {
            techHTML += makeRow(label, dv);
        }
    }

    INFO_ORDER.forEach(processGeo);
    Object.keys(props).forEach(processGeo);

    // ── [2] REHAB DAS ────────────────────────────────────────
    let rehabHTML = '';
    if (props._rehab && props._rehab.length > 0) {
        props._rehab.forEach((row, idx) => {
            if (idx > 0) rehabHTML += `<div style="margin:6px 0; border-top:1px dashed var(--clr-border); opacity:0.4;"></div>`;
            Object.entries(row).forEach(([key, raw]) => {
                if (key === CONFIG.joinKeyRehab) return;
                if (!isValidVal(raw, key)) return;
                const nk = normFieldKey(key);
                const dv = formatVal(key, raw);
                if (geoRendered.has(nk) && geoRendered.get(nk) !== null) return;
                rehabRendered.set(nk, dv);
                rehabHTML += makeRow(key, dv);
            });
        });
    }

    // ── [3] LAKOM ────────────────────────────────────────────
    let lakomHTML = '';
    if (props._lakom && props._lakom.length > 0) {
        props._lakom.forEach((row, idx) => {
            if (idx > 0) lakomHTML += `<div style="margin:6px 0; border-top:1px dashed var(--clr-border); opacity:0.4;"></div>`;
            Object.entries(row).forEach(([key, raw]) => {
                if (key === CONFIG.joinKeyLakom) return;
                if (!isValidVal(raw, key)) return;
                const nk = normFieldKey(key);
                const dv = formatVal(key, raw);
                if (geoRendered.has(nk) && geoRendered.get(nk) !== null) return;
                if (rehabRendered.has(nk) && rehabRendered.get(nk) === dv) return;
                lakomHTML += makeRow(key, dv);
            });
        });
    }

    // ── [4] Pertek ───────────────────────────────────────────
    let pertekHTML = '';
    if (props._pertek && props._pertek.length > 0) {
        props._pertek.forEach((row, idx) => {
            if (idx > 0) pertekHTML += `<div style="margin:6px 0; border-top:1px dashed var(--clr-border); opacity:0.4;"></div>`;
            Object.entries(row).forEach(([key, raw]) => {
                if (!isValidVal(raw, key)) return;
                const nk = normFieldKey(key);
                const dv = formatVal(key, raw);
                if (geoRendered.has(nk) && geoRendered.get(nk) !== null) return;
                pertekHTML += makeRow(key, dv);
            });
        });
    }

    const cnt = html => (html.match(/class="popup-row"/g)||[]).length;
    const cPrimary = cnt(primaryHTML);
    const cTech   = cnt(techHTML);
    const cRehab  = cnt(rehabHTML);
    const cLakom  = cnt(lakomHTML);
    const cPertek = cnt(pertekHTML);
    const cTotal  = cPrimary + cTech + cRehab + cLakom + cPertek;

    function accordion(icon, title, count, content, mod, openDefault) {
        if (!content) return '';
        const openAttr = openDefault ? ' open' : '';
        return `<details class="popup-acc popup-acc--${mod}"${openAttr}>
            <summary class="popup-acc-hd">
                <span class="acc-chevron">▶</span>
                <span class="acc-icon">${icon}</span>
                <span class="acc-title">${title}</span>
                <span class="acc-cnt">${count}</span>
            </summary>
            <div class="popup-acc-body">${count === 0 ? '<p class="acc-empty">Tidak ada data.</p>' : content}</div>
        </details>`;
    }

    const linkBtn = isValidVal(props.LINK_DATA,'LINK_DATA')
        ? `<a class="popup-btn" href="${props.LINK_DATA}" target="_blank" rel="noopener"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>SINERGY</a>`
        : '';

    return `<div class="popup-wrapper">
        <div class="popup-header" style="background:linear-gradient(135deg, ${cs.fill}15, ${cs.stroke}20, #0a1e38);">
            <div class="popup-meta">
                <span class="popup-badge ${badgeCls}">${status}</span>
                <span class="popup-cat-badge" style="background:${cs.fill}22;color:${cs.fill};border:1px solid ${cs.fill}55;">${cs.label}</span>
                ${tglAkhir ? `<span class="popup-exp">s.d. ${tglAkhir}</span>` : ''}
            </div>
            <div class="popup-title">${nama}</div>
            <div class="popup-noppkh-row">
                <span class="popup-noppkh">${noppkh}</span>
                <button class="popup-copy-btn" onclick="navigator.clipboard.writeText('${noppkh.replace(/'/g,"\\'")}')
                    .then(()=>{this.textContent='✓';setTimeout(()=>this.textContent='📋',1500)})" title="Copy No. PPKH">📋</button>
            </div>
        </div>

        <div class="popup-body">
            ${accordion('📋','Informasi Utama', cPrimary, primaryHTML, 'info',  true)}
            ${accordion('🔧','Detail Teknis',   cTech,   techHTML,   'tech',  false)}
            ${accordion('🌱','Data REHAB DAS',  cRehab,  rehabHTML,  'rehab', cRehab > 0)}
            ${accordion('📄','Data LAKOM',      cLakom,  lakomHTML,  'lakom', cLakom > 0)}
            ${accordion('📑','Data Pertek',     cPertek, pertekHTML, 'pertek', cPertek > 0)}
            ${cTotal === 0 ? '<p class="popup-empty">Tidak ada atribut yang dapat ditampilkan.</p>' : ''}
        </div>

        <div class="popup-actions">
            <button class="popup-btn" onclick="navigator.clipboard.writeText('${noppkh.replace(/'/g,"\\'")}')">📋 Copy PPKH</button>
            ${linkBtn}
        </div>

        <div class="popup-footer">
            <span class="popup-count">${cTotal} atribut</span>
        </div>
    </div>`;
}

// ── GeoJSON Layer ─────────────────────────────────────────────
function createLayer(features) {
    if (state.geojsonLayer) {
        state.map.removeLayer(state.geojsonLayer);
        state.layerControl.removeLayer(state.geojsonLayer);
    }
    // Filter by visibility state
    const visibleFeatures = features.filter(f => {
        const cat = f.properties?._dataCategory || 'NONE';
        return visibilityState[cat] !== false;
    });
    state.geojsonLayer = L.geoJSON({ type:'FeatureCollection', features: visibleFeatures }, {
        style: getStyle,
        onEachFeature(feature, layer) {
            const p  = feature.properties || {};
            const cs = CAT_STYLE[p._dataCategory] || CAT_STYLE.NONE;
            layer.bindPopup(() => buildPopup(p), { maxWidth:380, maxHeight:560 });
            layer.bindTooltip(
                `<strong>${p.NAMA_PPKH||'N/A'}</strong><br>
                 <span style="font-size:10px;opacity:.7">${p.NO_PPKH||''}</span><br>
                 <span style="font-size:10px;color:${cs.fill}">${cs.label}</span>`,
                { sticky:true, direction:'top', opacity:0.95 }
            );
            layer.on({
                mouseover(e) { e.target.setStyle(highlightStyle()); e.target.bringToFront(); },
                mouseout(e)  { state.geojsonLayer.resetStyle(e.target); },
                click(e)     { state.map.fitBounds(e.target.getBounds(),{padding:[40,40],maxZoom:15}); },
            });
        },
    }).addTo(state.map);
    state.layerControl.addOverlay(state.geojsonLayer, `Polygon PPKH (${visibleFeatures.length})`);
    return state.geojsonLayer;
}

// ── Stats ─────────────────────────────────────────────────────
function animateCounter(el, target) {
    const start = parseInt(el.textContent) || 0;
    if (start === target) { el.textContent = target; return; }
    const duration = 400;
    const startTime = performance.now();
    function tick(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        el.textContent = Math.round(start + (target - start) * progress);
        if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}

function updateStats(filtered) {
    const all = state.allFeatures;
    const c   = cat => all.filter(f => f.properties?._dataCategory===cat).length;
    animateCounter(document.getElementById('statTotal'), all.length);
    animateCounter(document.getElementById('statDitampilkan'), filtered.length);
    animateCounter(document.getElementById('statBoth'), c(CAT.BOTH));
    animateCounter(document.getElementById('statRehab'), c(CAT.REHAB_ONLY));
    animateCounter(document.getElementById('statLakom'), c(CAT.LAKOM_ONLY));
    animateCounter(document.getElementById('statNone'), c(CAT.NONE));
    updateChart(filtered);
}

// ── Chart.js Donut ────────────────────────────────────────────
function initChart() {
    const ctx = document.getElementById('statsChart');
    if (!ctx || typeof Chart === 'undefined') return;
    state.chart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['REHAB+LAKOM','REHAB DAS','LAKOM','Tanpa Data'],
            datasets: [{ data:[0,0,0,0], backgroundColor:[CAT_STYLE.BOTH.fill,CAT_STYLE.REHAB_ONLY.fill,CAT_STYLE.LAKOM_ONLY.fill,CAT_STYLE.NONE.fill], borderWidth:0, hoverBorderWidth:2, hoverBorderColor:'#facc15' }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
                legend: { position:'bottom', labels: { color:'#8899aa', font:{family:'Inter',size:10}, padding:8, boxWidth:12, boxHeight:12, borderRadius:3 } },
                tooltip: { backgroundColor:'#1e293b', titleColor:'#e2e8f0', bodyColor:'#e2e8f0', borderColor:'#334155', borderWidth:1, titleFont:{family:'Inter',weight:'600'}, bodyFont:{family:'Inter'} },
            },
            onClick(evt, elements) {
                if (!elements.length) return;
                const cats = [CAT.BOTH, CAT.REHAB_ONLY, CAT.LAKOM_ONLY, CAT.NONE];
                const cat = cats[elements[0].index];
                state.filterDataCat = cat; applyFilter();
            }
        }
    });
}

function updateChart(filtered) {
    if (!state.chart) return;
    const c = cat => filtered.filter(f => f.properties?._dataCategory===cat).length;
    state.chart.data.datasets[0].data = [c(CAT.BOTH), c(CAT.REHAB_ONLY), c(CAT.LAKOM_ONLY), c(CAT.NONE)];
    state.chart.update('none');
}

// ── Filter Population ─────────────────────────────────────────
function populateDropdowns(features) {
    const jenis = new Set(), kabupaten = new Set();
    features.forEach(f => {
        const p = f.properties||{};
        if (isValidVal(p.JENIS_PPKH)) jenis.add(String(p.JENIS_PPKH).trim());
        if (isValidVal(p.KAB_KOTA))   kabupaten.add(String(p.KAB_KOTA).trim());
    });
    function fill(id, vals) {
        const sel = document.getElementById(id);
        if (!sel) return;
        const cur = sel.value;
        while (sel.options.length>1) sel.remove(1);
        [...vals].sort().forEach(v => {
            const o = document.createElement('option');
            o.value = o.textContent = v;
            sel.appendChild(o);
        });
        sel.value = cur;
    }
    fill('filterJenis', jenis);
    fill('filterKabupaten', kabupaten);
}

// ── Apply Filter ──────────────────────────────────────────────
function applyFilter() {
    const q = state.searchQuery.toLowerCase().trim();
    const filtered = state.allFeatures.filter(f => {
        const p = f.properties||{};
        if (state.filterStatus    !=='ALL' && String(p.STATUS    ||'').trim()!==state.filterStatus)    return false;
        if (state.filterKabupaten !=='ALL' && String(p.KAB_KOTA  ||'').trim()!==state.filterKabupaten) return false;
        if (state.filterJenis     !=='ALL' && String(p.JENIS_PPKH||'').trim()!==state.filterJenis)     return false;
        if (state.filterDataCat !=='ALL' && p._dataCategory!==state.filterDataCat)                 return false;
        if (q) {
            const hay = [p.NO_PPKH,p.NAMA_PPKH,p.KAB_KOTA,p.ID_IPPKH].map(v=>String(v||'').toLowerCase()).join(' ');
            if (!hay.includes(q)) return false;
        }
        return true;
    });
    state.filteredFeatures = filtered;
    createLayer(filtered);
    updateStats(filtered);

    // Toggle Pertek layer visibility via legend
    if (state.pertekLayer) {
        if (visibilityState.PERTEK) {
            if (!state.map.hasLayer(state.pertekLayer)) state.pertekLayer.addTo(state.map);
        } else {
            if (state.map.hasLayer(state.pertekLayer)) state.map.removeLayer(state.pertekLayer);
        }
    }

    // Auto action jika mencari sesuatu
    if (q && filtered.length > 0) {
        try {
            if (filtered.length === 1) {
                const layer = state.geojsonLayer.getLayers()[0];
                state.map.fitBounds(layer.getBounds(), { padding: [60,60], maxZoom: 15 });
                layer.setStyle(highlightStyle());
                layer.bringToFront();
                layer.openPopup();
            } else if (filtered.length < 10) {
                state.map.fitBounds(state.geojsonLayer.getBounds(), { padding: [60,60] });
            }
        } catch(e) {
            console.error("Gagal melakukan auto-zoom/popup", e);
        }
    }
}

// ── Bind Listeners ────────────────────────────────────────────
function bindFilterListeners() {
    const bind = (id, key) => document.getElementById(id)?.addEventListener('change', e=>{
        state[key] = e.target.value; applyFilter();
    });
    bind('filterStatus',    'filterStatus');
    bind('filterKabupaten', 'filterKabupaten');
    bind('filterJenis',     'filterJenis');

    document.getElementById('btnResetFilter')?.addEventListener('click', () => {
        ['filterStatus','filterKabupaten','filterJenis'].forEach(id => {
            state[id] = 'ALL';
            const el = document.getElementById(id);
            if (el) el.value = 'ALL';
        });
        state.searchQuery = '';
        state.filterDataCat = 'ALL';
        document.getElementById('searchInput').value = '';
        applyFilter();
        try { state.map.fitBounds(state.geojsonLayer.getBounds(),{padding:[40,40]}); } catch(_){}
    });

    let deb;
    document.getElementById('searchInput')?.addEventListener('input', e=>{
        clearTimeout(deb);
        state.searchQuery = e.target.value;
        deb = setTimeout(applyFilter, 350);
    });
}

function bindSidebarToggle() {
    const sb = document.getElementById('sidebar');
    const tg = document.getElementById('sidebarToggle');
    tg?.addEventListener('click', ()=>{
        const isCollapsed = sb.classList.toggle('collapsed');
        tg.classList.toggle('collapsed', isCollapsed);
        tg.textContent = isCollapsed ? '›' : '‹';
        setTimeout(()=>state.map.invalidateSize(), 300);
    });
}

// ── Geocoding (Nominatim) ─────────────────────────────────────
let _lastGeocode = 0;
async function geocodeAddress(query) {
    const now = Date.now();
    const wait = Math.max(0, 1000 - (now - _lastGeocode)); // rate limit 1s
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    _lastGeocode = Date.now();
    try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=id`;
        const res = await fetch(url, { headers: { 'Accept-Language': 'id' } });
        return await res.json();
    } catch(e) {
        console.warn('Geocoding error:', e);
        return [];
    }
}

function bindGeocoding() {
    const input = document.getElementById('searchInput');
    const results = document.getElementById('geocodeResults');
    if (!input || !results) return;

    let geoTimer;
    input.addEventListener('input', () => {
        clearTimeout(geoTimer);
        const q = input.value.trim();
        if (q.length < 3) { results.classList.remove('active'); return; }
        geoTimer = setTimeout(async () => {
            const items = await geocodeAddress(q);
            if (!items.length) { results.classList.remove('active'); return; }
            results.innerHTML = items.map(it => `
                <div class="geocode-item" data-lat="${it.lat}" data-lon="${it.lon}">
                    <div>📍 ${it.display_name.split(',').slice(0,3).join(', ')}</div>
                    <div class="geocode-item-sub">${it.display_name.split(',').slice(3).join(', ').trim()}</div>
                </div>
            `).join('');
            results.classList.add('active');

            results.querySelectorAll('.geocode-item').forEach(item => {
                item.addEventListener('click', () => {
                    const lat = parseFloat(item.dataset.lat);
                    const lon = parseFloat(item.dataset.lon);
                    state.map.flyTo([lat, lon], 15, { duration: 1.5 });

                    if (state.geocodeMarker) { state.map.removeLayer(state.geocodeMarker); }
                    state.geocodeMarker = L.marker([lat, lon]).addTo(state.map)
                        .bindPopup(`<b>${item.querySelector('div').textContent}</b>`).openPopup();
                    clearTimeout(state.geocodeTimeout);
                    state.geocodeTimeout = setTimeout(() => {
                        if (state.geocodeMarker) { state.map.removeLayer(state.geocodeMarker); state.geocodeMarker = null; }
                    }, 10000);

                    results.classList.remove('active');
                    input.value = '';
                    state.searchQuery = '';
                    applyFilter();
                });
            });
        }, 500);
    });

    // Close dropdown on map click
    state.map.on('click', () => {
        results.classList.remove('active');
        if (state.geocodeMarker) { state.map.removeLayer(state.geocodeMarker); state.geocodeMarker = null; }
    });

    // Close on Escape
    input.addEventListener('keydown', e => {
        if (e.key === 'Escape') { results.classList.remove('active'); input.blur(); }
    });

    // Close when clicking outside
    document.addEventListener('click', e => {
        if (!e.target.closest('.search-box')) results.classList.remove('active');
    });
}

// ── Pertek Layer ──────────────────────────────────────────────
async function loadPertekLayer() {
    try {
        // 1) Load GeoJSON
        const res = await fetch(CONFIG.pertekGeoJSON);
        if (!res.ok) { console.warn('Pertek GeoJSON not found'); return; }
        const geojson = await res.json();
        const features = geojson.features || [];
        if (!features.length) return;

        // 2) Load XLSX and join
        try {
            const xlsRes = await fetch(CONFIG.pertekXlsx);
            if (xlsRes.ok) {
                const buf = await xlsRes.arrayBuffer();
                const wb = XLSX.read(buf, { type:'array', cellDates:false, raw:false });
                // Try Sheet3 first (has structured data), then first sheet
                const sheetName = wb.SheetNames.includes(CONFIG.pertekSheetName)
                    ? CONFIG.pertekSheetName : wb.SheetNames[0];
                const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval:null, raw:false, range:1 });
                
                // Build lookup by N_PEMOHON (nama pemohon)
                const lookup = new Map();
                rows.forEach(r => {
                    const key = normalizeKey(r['Nama Pemohon'] || r['N_PEMOHON'] || '');
                    if (key) {
                        if (!lookup.has(key)) lookup.set(key, []);
                        lookup.get(key).push(r);
                    }
                });

                // Join to features
                features.forEach(f => {
                    const p = f.properties || {};
                    const k = normalizeKey(p.N_PEMOHON || '');
                    p._pertek = k && lookup.has(k) ? lookup.get(k) : [];
                    p._dataCategory = 'PERTEK';
                });
                console.log(`✅ Pertek XLSX joined: ${lookup.size} unique keys`);
            }
        } catch(e) {
            console.warn('Pertek XLSX load failed:', e.message);
            features.forEach(f => { f.properties._dataCategory = 'PERTEK'; f.properties._pertek = []; });
        }

        // 3) Create layer
        const ps = CAT_STYLE.PERTEK;
        state.pertekLayer = L.geoJSON(geojson, {
            style: () => ({ fillColor:ps.fill, fillOpacity:0.45, color:ps.stroke, weight:1.8, opacity:1 }),
            onEachFeature(feature, layer) {
                const p = feature.properties || {};
                layer.bindPopup(() => buildPopup(p), { maxWidth:420, maxHeight:560 });
                layer.bindTooltip(
                    `<strong>${p.N_PEMOHON||'N/A'}</strong><br>
                     <span style="font-size:10px;color:${ps.fill}">${ps.label}</span>`,
                    { sticky:true, direction:'top', opacity:0.95 }
                );
                layer.on({
                    mouseover(e) { e.target.setStyle(highlightStyle()); e.target.bringToFront(); },
                    mouseout(e)  { state.pertekLayer.resetStyle(e.target); },
                    click(e)     { state.map.fitBounds(e.target.getBounds(),{padding:[40,40],maxZoom:15}); },
                });
            },
        });

        if (visibilityState.PERTEK) state.pertekLayer.addTo(state.map);
        state.layerControl.addOverlay(state.pertekLayer, `Polygon Pertek (${features.length})`);
        console.log(`✅ Pertek layer: ${features.length} polygon`);
    } catch(e) {
        console.warn('⚠️ Pertek layer gagal dimuat:', e.message);
    }
}

// ── Dynamic Layer System ──────────────────────────────────────
function bindDynamicLayerUpload() {
    const btn = document.getElementById('btnAddLayer');
    if (!btn) return;
    btn.addEventListener('click', async () => {
        const name = document.getElementById('dynLayerName')?.value.trim() || `Layer ${state.dynamicLayers.length + 1}`;
        const geoFile = document.getElementById('dynGeoJSON')?.files?.[0];
        const sheetFile = document.getElementById('dynSpreadsheet')?.files?.[0];
        const sheetURL = document.getElementById('dynSheetURL')?.value.trim();
        const joinGeo = document.getElementById('dynJoinGeo')?.value.trim() || 'NO_PPKH';
        const joinSheet = document.getElementById('dynJoinSheet')?.value.trim() || 'NOMOR PPKH';
        const interval = parseInt(document.getElementById('dynRefreshInterval')?.value || '0');

        if (!geoFile) { alert('Pilih file GeoJSON terlebih dahulu.'); return; }

        try {
            // Parse GeoJSON
            const geoText = await geoFile.text();
            const geojson = JSON.parse(geoText);
            const features = geojson.features || [];
            if (!features.length) { alert('GeoJSON tidak memiliki fitur.'); return; }

            // Parse Spreadsheet if provided
            const parseSheet = async (source) => {
                let buf;
                if (source instanceof File) {
                    buf = await source.arrayBuffer();
                } else if (typeof source === 'string' && source.startsWith('http')) {
                    const url = source.includes('pub?output=xlsx') ? source : source.replace(/\/edit.*$/, '/pub?output=xlsx');
                    const res = await fetch(url);
                    buf = await res.arrayBuffer();
                } else return [];
                const wb = XLSX.read(buf, { type:'array', cellDates:false, raw:false });
                return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval:null, raw:false });
            };

            const sheetSource = sheetFile || (sheetURL || null);
            if (sheetSource) {
                const rows = await parseSheet(sheetSource);
                const lookup = buildLookupMap(rows, joinSheet);
                features.forEach(f => {
                    const p = f.properties || {};
                    const k = normalizeKey(p[joinGeo]);
                    if (k && lookup.map.has(k)) {
                        const matched = lookup.map.get(k);
                        Object.assign(p, matched[0]); // merge first match
                    }
                });
            }

            // Assign color
            const colorIdx = state.dynamicLayers.length % DYN_COLORS.length;
            const dc = DYN_COLORS[colorIdx];

            const layer = L.geoJSON(geojson, {
                style: () => ({ fillColor:dc.fill, fillOpacity:0.4, color:dc.stroke, weight:1.5, opacity:0.9 }),
                onEachFeature(feature, lyr) {
                    const p = feature.properties || {};
                    const rows = Object.entries(p).filter(([k,v]) => isValidVal(v,k))
                        .map(([k,v]) => `<div class="popup-row"><span class="popup-key">${k}</span><span class="popup-val">${formatVal(k,v)}</span></div>`).join('');
                    lyr.bindPopup(`<div class="popup-wrapper" style="width:320px;"><div class="popup-header" style="background:linear-gradient(135deg,${dc.fill}33,${dc.stroke}33);">
                        <div class="popup-title" style="color:${dc.fill};">${name}</div></div>
                        <div class="popup-body">${rows || '<p class="popup-empty">Tidak ada data.</p>'}</div></div>`, { maxWidth:360 });
                },
            }).addTo(state.map);

            state.layerControl.addOverlay(layer, `${name} (${features.length})`);

            // Auto-refresh if Google Sheets URL and interval > 0
            let intervalId = null;
            if (sheetURL && interval > 0) {
                intervalId = setInterval(async () => {
                    try {
                        const rows = await parseSheet(sheetURL);
                        const lookup = buildLookupMap(rows, joinSheet);
                        layer.eachLayer(lyr => {
                            const p = lyr.feature.properties || {};
                            const k = normalizeKey(p[joinGeo]);
                            if (k && lookup.map.has(k)) Object.assign(p, lookup.map.get(k)[0]);
                        });
                        console.log(`🔄 ${name} data refreshed`);
                    } catch(e) { console.warn(`Refresh ${name} gagal:`, e); }
                }, interval);
            }

            state.dynamicLayers.push({ name, layer, intervalId, color: dc });
            renderLegend();

            // Reset form
            document.getElementById('dynLayerName').value = '';
            document.getElementById('dynGeoJSON').value = '';
            document.getElementById('dynSpreadsheet').value = '';
            document.getElementById('dynSheetURL').value = '';

            console.log(`✅ Dynamic layer "${name}" added: ${features.length} features`);
        } catch(e) {
            alert(`Gagal menambahkan layer: ${e.message}`);
            console.error(e);
        }
    });
}

function removeDynamicLayer(index) {
    const dl = state.dynamicLayers[index];
    if (!dl) return;
    if (dl.intervalId) clearInterval(dl.intervalId);
    state.map.removeLayer(dl.layer);
    state.layerControl.removeLayer(dl.layer);
    state.dynamicLayers.splice(index, 1);
    renderLegend();
}

// ── Admin Boundaries ──────────────────────────────────────────
async function loadAdminBoundaries() {
    try {
        const res = await fetch(CONFIG.adminBoundaryUrlKab);
        if (!res.ok) { console.warn('Admin boundary not found'); return; }
        const geojson = await res.json();
        const features = geojson.features || [];
        if (!features.length) return;

        state.adminLayer = L.geoJSON(geojson, {
            style: () => ({
                color: '#fbbf24', weight: 1.5,
                fillColor: 'transparent', fillOpacity: 0,
                dashArray: '4,4', opacity: 0.7
            }),
            onEachFeature(feature, layer) {
                const name = feature.properties?.name
                    || feature.properties?.NAME_2
                    || feature.properties?.NAMOBJ || '';
                if (name) {
                    layer.bindTooltip(name, {
                        permanent: true, direction: 'center',
                        className: 'admin-label',
                        offset: [0, 0]
                    });
                }
            }
        });

        // Only show labels at zoom >= 9
        function toggleLabels() {
            const zoom = state.map.getZoom();
            if (state.adminLayer) {
                state.adminLayer.eachLayer(l => {
                    const tt = l.getTooltip();
                    if (tt) {
                        if (zoom >= 9) { l.openTooltip(); }
                        else { l.closeTooltip(); }
                    }
                });
            }
        }
        state.map.on('zoomend', toggleLabels);

        state.adminLayer.addTo(state.map);
        state.layerControl.addOverlay(state.adminLayer, 'Batas Kabupaten');
        toggleLabels();
        console.log(`✅ Admin boundaries: ${features.length} kabupaten`);
    } catch(e) {
        console.warn('⚠️ Admin boundaries gagal:', e.message);
    }
}

// ── Export Functions ──────────────────────────────────────────
function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

async function exportPDF() {
    const btn = document.getElementById('btnExportPDF');
    if (btn) { btn.disabled = true; btn.textContent = 'Memproses…'; }
    try {
        if (typeof html2canvas === 'undefined' || typeof jspdf === 'undefined') { alert('Library belum dimuat.'); return; }
        const canvas = await html2canvas(document.getElementById('map'), { useCORS: true, scale: 1.5 });
        const pdf = new jspdf.jsPDF('landscape');
        const w = pdf.internal.pageSize.getWidth() - 20;
        const h = (canvas.height / canvas.width) * w;
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, 10, w, Math.min(h, pdf.internal.pageSize.getHeight() - 30));
        pdf.setFontSize(10);
        pdf.text('Kewajiban Lahan Kompensasi PPKH', 10, pdf.internal.pageSize.getHeight() - 10);
        pdf.text(`Diekspor: ${new Date().toLocaleDateString('id-ID')}  |  ${state.filteredFeatures.length} polygon`, 10, pdf.internal.pageSize.getHeight() - 5);
        pdf.save('peta-ppkh.pdf');
    } catch(e) { alert('Gagal export PDF: ' + e.message); console.error(e); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>Export PDF'; } }
}

function downloadGeoJSON() {
    const geojson = { type:'FeatureCollection', features: state.filteredFeatures };
    const blob = new Blob([JSON.stringify(geojson, null, 2)], { type:'application/json' });
    downloadBlob(blob, 'ppkh-filtered.geojson');
}

function exportCSV() {
    const fields = ['NO_PPKH','NAMA_PPKH','STATUS','JENIS_PPKH','KAB_KOTA','LUAS_PPKH','TGL_AKHIR','_dataCategory'];
    const rows = state.filteredFeatures.map(f => fields.map(k => {
        const v = f.properties?.[k];
        return `"${String(v ?? '').replace(/"/g,'""')}"`;
    }).join(','));
    const csv = [fields.join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type:'text/csv;charset=utf-8;' });
    downloadBlob(blob, `ppkh-${new Date().toISOString().slice(0,10)}.csv`);
}

async function exportSHP() {
    const btn = document.getElementById('btnExportSHP');
    if (btn) { btn.disabled = true; btn.textContent = 'Memproses…'; }
    try {
        if (typeof shpwrite === 'undefined') { alert('Library shpwrite belum dimuat.'); return; }
        const geojson = { type:'FeatureCollection', features: state.filteredFeatures.map(f => {
            // Clean properties — remove internal keys starting with _
            const clean = {};
            Object.entries(f.properties || {}).forEach(([k,v]) => {
                if (!k.startsWith('_')) clean[k] = v != null ? String(v) : '';
            });
            return { ...f, properties: clean };
        })};
        const content = await shpwrite.zip(geojson);
        const blob = new Blob([content], { type:'application/zip' });
        downloadBlob(blob, `ppkh-${new Date().toISOString().slice(0,10)}.zip`);
    } catch(e) {
        alert('Gagal export SHP: ' + e.message);
        console.error(e);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>SHP'; }
    }
}

function bindExportButtons() {
    document.getElementById('btnExportPDF')?.addEventListener('click', exportPDF);
    document.getElementById('btnExportGeoJSON')?.addEventListener('click', downloadGeoJSON);
    document.getElementById('btnExportSHP')?.addEventListener('click', exportSHP);
    document.getElementById('btnExportCSV')?.addEventListener('click', exportCSV);
}

// ── Mobile Drawer & Search ────────────────────────────────────
function bindMobileDrawer() {
    const sidebar = document.getElementById('sidebar');
    const handle = document.getElementById('drawerHandle');
    if (handle && sidebar) {
        handle.addEventListener('click', () => {
            sidebar.classList.toggle('mobile-open');
        });
    }
    // Mobile search toggle
    const btnSearch = document.getElementById('btnMobileSearch');
    const searchBox = document.getElementById('searchBox');
    if (btnSearch && searchBox) {
        btnSearch.addEventListener('click', () => {
            searchBox.classList.toggle('mobile-open');
            if (searchBox.classList.contains('mobile-open')) {
                document.getElementById('searchInput')?.focus();
            }
        });
    }
}

// ── Loading / Error ────────────────────────────────────────────
function showLoading(text='Memuat data…') {
    document.getElementById('loadingOverlay').style.display = 'flex';
    document.getElementById('loadingText').textContent = text;
}
function hideLoading() { document.getElementById('loadingOverlay').style.display = 'none'; }
function showError(msg) {
    hideLoading();
    document.getElementById('errorOverlay').style.display = 'flex';
    document.getElementById('errorMsg').textContent = msg;
}

// ── Main ──────────────────────────────────────────────────────
async function init() {
    showLoading('Menginisialisasi peta…');
    initMap();
    initChart();
    bindFilterListeners();
    bindSidebarToggle();
    bindGeocoding();
    bindDynamicLayerUpload();
    bindExportButtons();
    bindMobileDrawer();

    try {
        showLoading('Memuat GeoJSON & Spreadsheet…');
        const [geojsonData, { rehabRows, lakomRows }] = await Promise.all([
            fetchGeoJSON(),
            fetchAndParseXLSX(),
        ]);

        const features = geojsonData.features || [];
        if (!features.length) throw new Error('GeoJSON tidak memiliki fitur/polygon.');

        showLoading('Menggabungkan data…');
        const rehabMap = buildLookupMap(rehabRows, CONFIG.joinKeyRehab);
        const lakomMap = buildLookupMap(lakomRows, CONFIG.joinKeyLakom);
        joinData(features, rehabMap, lakomMap);

        state.allFeatures      = features;
        state.filteredFeatures = features;

        populateDropdowns(features);
        renderLegend();
        createLayer(features);
        updateStats(features);

        try { state.map.fitBounds(state.geojsonLayer.getBounds(),{padding:[40,40]}); }
        catch(_) { state.map.setView(CONFIG.mapCenter, CONFIG.mapZoom); }

        // Load Pertek layer (non-blocking)
        showLoading('Memuat layer Pertek…');
        await loadPertekLayer();

        // Load admin boundaries (non-blocking)
        showLoading('Memuat batas administrasi…');
        await loadAdminBoundaries();

        hideLoading();
        console.log(`✅ ${features.length} polygon dimuat.`);

    } catch(err) {
        console.error('❌', err);
        showError(`Gagal memuat data.\n\nPastikan "Seluruh_SHP.geojson" ada di folder yang sama dan dibuka via server lokal (bukan file://).\n\nError: ${err.message}`);
    }
}

document.addEventListener('DOMContentLoaded', init);
