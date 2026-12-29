/* app.js — No build step. Edit data/*.yaml / data/*.json or design.md and push. */

const params = new URLSearchParams(location.search);
const lang = params.get('lang') ||
  (navigator.language && navigator.language.startsWith('ja') ? 'ja' : 'en');

// ── Page routing ─────────────────────────────────────────────────────────────
// ?page=X で表示するセクションを切り替える。デフォルトは 'bio'（About）
const requestedPage = params.get('page') || 'bio';

// ── ダークモード ──────────────────────────────────────────────────────────────
// design.md はテーマに関わらず --color-* を documentElement に直接（インライン
// スタイルとして）書き込むため、CSS 側で :root[data-theme="dark"] を用意しても
// 詳細度で必ず負けてしまう。そのため配色の切り替えも同じ方法（JS で直接
// setProperty）で行い、design.md 読み込み後に必ず再適用する。
const THEME_KEY = 'tatetsu-theme';

// design.md が読み込めない場合のフォールバック（:root の初期値と同じ）
const DEFAULT_LIGHT_COLORS = {
  bg: '#ffffff', surface: '#f0f9fc', primary: '#0B3C7D', accent: '#0047AB', 'on-accent': '#ffffff',
  shallow: '#00A3C4', text: '#000000', 'text-muted': '#596273', border: '#d9d9d4', link: '#0047AB',
};
// ダークモード用パレット：文字がはっきり見えるよう、背景は十分暗く、
// 文字・アクセントは十分明るいコントラストを確保する
const DARK_COLORS = {
  bg: '#0a1628', surface: '#10213a', primary: '#e7f1fa', accent: '#4FC3DC', 'on-accent': '#0a1628',
  shallow: '#00A3C4', text: '#e5e7eb', 'text-muted': '#9fb0c6', border: '#27405f', link: '#7fd3e6',
};
let DESIGN_LIGHT_COLORS = null; // design.md 読み込み後、ライト側の正しい配色を保持

function getTheme() {
  return localStorage.getItem(THEME_KEY)
    || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function applyTheme(theme) {
  const root = document.documentElement;
  const colors = theme === 'dark' ? DARK_COLORS : (DESIGN_LIGHT_COLORS || DEFAULT_LIGHT_COLORS);
  for (const [k, v] of Object.entries(colors)) root.style.setProperty(`--color-${k}`, v);
  root.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}
function bindThemeToggle() {
  applyTheme(getTheme());
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    redrawCharts();
  });
}

// ページ描画前にテーマを適用し、ライト→ダークのちらつきを防ぐ
applyTheme(getTheme());

// ページ名 → 表示するセクション ID のマッピング
const PAGE_SECTIONS = {
  bio:          ['bio', 'research-summary', 'highlights', 'news'],
  publications: ['publications'],
  talks:        ['talks'],
  experience:   ['experience'],
  projects:     ['projects'],
  activities:   ['activities'],
  materials:    ['materials', 'others'],  // materials が先、others が後
  contact:      ['contact'],
};
// 知らない page が指定されたら About を表示する
const currentPage = Object.hasOwn(PAGE_SECTIONS, requestedPage) ? requestedPage : 'bio';
const ALL_SECTION_IDS = ['bio', 'research-summary', 'publications', 'talks', 'experience',
                          'projects', 'activities', 'materials', 'others', 'news', 'highlights', 'contact'];

// URL を生成（lang と page を保持）
function makeUrl(page, langCode) {
  const l = langCode || lang;
  const p = new URLSearchParams({ lang: l });
  if (page !== 'bio') p.set('page', page);
  return `?${p.toString()}`;
}

// 表示中のページ以外のセクションを隠す（データを読み込む前に呼ぶ）
function applyPageRouting() {
  const toShow = PAGE_SECTIONS[currentPage];
  ALL_SECTION_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = toShow.includes(id) ? '' : 'none';
  });
}

function t(val, fallback = '') {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  return val[lang] || val['en'] || val['ja'] || fallback;
}
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
// 論文・発表の題名用。Researchmap の題名に含まれる <sub>2</sub> や <i>H</i> だけをタグとして残す
function escTitle(s) {
  return esc(s).replace(/&lt;(\/?)(sub|sup|i|b|em)&gt;/gi, '<$1$2>');
}
function dateYear(d) { return d ? String(d).slice(0, 4) : ''; }
function dateYM(d)   { return d ? String(d).slice(0, 7) : ''; }

async function getText(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.text();
}
async function getJSON(path) {
  try { const r = await fetch(path); return r.ok ? r.json() : { items: [] }; }
  catch { return { items: [] }; }
}

// 外部ライブラリは使うページでだけ読み込む（版と SRI を固定）
const _scripts = {};
function loadScript(src, integrity) {
  return _scripts[src] ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    Object.assign(s, { src, integrity, crossOrigin: 'anonymous', onload: resolve,
      onerror: () => reject(new Error(`failed to load ${src}`)) });
    document.head.appendChild(s);
  });
}
const loadChart = () => loadScript(
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.min.js',
  'sha256-vOFUCAlZxXS+C7axqST/MvCOvG/0YMFZFx9RxTgCyEQ=');
function loadLeaflet() {
  const css = document.createElement('link');
  Object.assign(css, { rel: 'stylesheet', href: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=', crossOrigin: 'anonymous' });
  const cssReady = new Promise((resolve, reject) => { css.onload = resolve; css.onerror = () => reject(new Error('leaflet.css')); });
  document.head.appendChild(css);
  return Promise.all([cssReady, loadScript(
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=')]);
}

// ── Social icon SVGs ────────────────────────────────────────────────────────
// 各サービスの公式ブランドカラーで塗った、正規のアイコンらしい配色
const ICONS = {
  github: `<svg viewBox="0 0 24 24" fill="#181717" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>`,

  email: `<svg viewBox="0 0 24 24" fill="#ea4335" aria-hidden="true"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>`,

  orcid: `<svg viewBox="0 0 24 24" fill="#a6ce39" aria-hidden="true"><path d="M12 0C5.372 0 0 5.372 0 12s5.372 12 12 12 12-5.372 12-12S18.628 0 12 0zM7.369 4.378c.525 0 .947.431.947.947s-.422.947-.947.947a.95.95 0 01-.947-.947c0-.525.422-.947.947-.947zm-.722 3.038h1.444v10.041H6.647V7.416zm3.562 0h3.9c3.712 0 5.344 2.653 5.344 5.025 0 2.578-2.016 5.016-5.325 5.016h-3.919V7.416zm1.444 1.303v7.444h2.297c3.272 0 4.022-2.484 4.022-3.722 0-2.016-1.284-3.722-4.097-3.722h-2.222z"/></svg>`,

  linkedin: `<svg viewBox="0 0 24 24" fill="#0a66c2" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>`,

  youtube: `<svg viewBox="0 0 24 24" fill="#ff0000" aria-hidden="true"><path d="M23.498 6.186a2.997 2.997 0 00-2.112-2.12C19.505 3.5 12 3.5 12 3.5s-7.505 0-9.386.566A2.997 2.997 0 00.502 6.186C0 8.077 0 12 0 12s0 3.923.502 5.814a2.997 2.997 0 002.112 2.12C4.495 20.5 12 20.5 12 20.5s7.505 0 9.386-.566a2.997 2.997 0 002.112-2.12C24 15.923 24 12 24 12s0-3.923-.502-5.814zM9.6 15.568V8.432L15.818 12 9.6 15.568z"/></svg>`,

  'google-scholar': `<svg viewBox="0 0 24 24" fill="#4285f4" aria-hidden="true"><path d="M5.242 13.769L0 9.5 12 0l12 9.5-5.242 4.269C17.548 11.249 14.978 9.5 12 9.5c-2.977 0-5.548 1.748-6.758 4.269zM12 10a7 7 0 100 14 7 7 0 000-14z"/></svg>`,
};

// ── Design tokens → CSS ─────────────────────────────────────────────────────
async function applyDesign() {
  try {
    const text = await getText('design.md');
    const match = text.match(/^---\n([\s\S]*?)\n---/);
    if (!match) return;
    const tokens = jsyaml.load(match[1]);
    const root = document.documentElement;
    const flat = (obj, prefix) => {
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object') flat(v, `${prefix}-${k}`);
        else root.style.setProperty(`--${prefix}-${k}`, v);
      }
    };
    // 色はここで直接書き込まず、DESIGN_LIGHT_COLORS に保持して applyTheme() に任せる
    // （ダークモード中に design.md のライト配色で上書きされるのを防ぐため）
    if (tokens.colors) DESIGN_LIGHT_COLORS = tokens.colors;
    if (tokens.rounded)   flat(tokens.rounded, 'rounded');
    if (tokens.spacing)   flat(tokens.spacing, 'spacing');
    if (tokens.typography) {
      const ty = tokens.typography;
      if (ty['font-family'])    root.style.setProperty('--font-family', ty['font-family']);
      if (ty['font-size-base']) root.style.setProperty('--font-size-base', ty['font-size-base']);
      if (ty['line-height'])    root.style.setProperty('--line-height', ty['line-height']);
    }
    applyTheme(getTheme()); // ライト配色が確定したので、現在のテーマで再適用する
  } catch (e) { console.warn('design.md:', e.message); }
}

// ── Navigation ──────────────────────────────────────────────────────────────
// [page key, English label, Japanese label]
const NAV_PAGES = [
  ['bio',          'About',       'About'],
  ['publications', 'Papers',      '論文'],
  ['talks',        'Talks',       '発表'],
  ['experience',   'Experience',  '経歴'],
  ['projects',     'Projects',    'プロジェクト'],
  ['activities',   'Activities',  '社会貢献'],
  ['materials',    'Tools',       'ツール'],
  ['contact',      'Contact',     'Contact'],
];

function renderNav(profile) {
  const brand     = profile?.brand || 'Tatetsu Lab.';
  const otherLang = lang === 'en' ? 'ja' : 'en';
  const otherFlag = lang === 'en' ? '🇯🇵' : '🇬🇧';
  const switchLabel = otherLang === 'ja' ? '日本語に切り替え' : 'Switch to English';
  const themeLabel  = lang === 'ja' ? 'ダークモード切替' : 'Toggle dark mode';
  document.getElementById('nav').innerHTML = `
    <div class="nav-inner">
      <a href="${makeUrl('bio')}" class="nav-brand"><img src="assets/me_icon.webp" alt="" width="28" height="28" class="nav-brand-icon">${esc(brand)}</a>
      <div class="nav-links">
        ${NAV_PAGES.map(([page, enLabel, jaLabel]) => {
          const label  = lang === 'ja' ? jaLabel : enLabel;
          const active = currentPage === page ? ' class="nav-active" aria-current="page"' : '';
          return `<a href="${makeUrl(page)}"${active}>${label}</a>`;
        }).join('')}
      </div>
      <div class="nav-tools">
        <a href="${makeUrl(currentPage, otherLang)}" class="nav-lang" hreflang="${otherLang}"
           title="${switchLabel}" aria-label="${switchLabel}">${otherFlag}</a>
        <button type="button" id="theme-toggle" class="theme-toggle"
           title="${themeLabel}" aria-label="${themeLabel}"></button>
      </div>
    </div>`;
  // スマホでは横スクロールするので、現在のページが見える位置まで動かす
  const links = document.querySelector('.nav-links');
  const active = links.querySelector('.nav-active');
  if (active) links.scrollLeft = active.offsetLeft - (links.clientWidth - active.offsetWidth) / 2;
  bindThemeToggle();
}

// ── Bio / Hero ──────────────────────────────────────────────────────────────
function renderBio(profile) {
  if (!profile) return;
  const el = document.getElementById('bio');
  const bio = t(profile.bio, '')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');

  // ハイライト（資格・研究・関心など）
  const highlights = (profile.highlights || []).map(group => {
    const cat = t(group.category);
    const chips = (group.items || []).map(item => {
      const name = (lang === 'ja' && item.name_ja) ? item.name_ja : item.name;
      return item.url
        ? `<a href="${item.url}" class="hl-chip hl-chip--link" target="_blank" rel="noopener">${esc(name)}</a>`
        : `<span class="hl-chip">${esc(name)}</span>`;
    }).join('');
    return `<div class="hl-group"><span class="hl-cat">${esc(cat)}</span><div class="hl-chips">${chips}</div></div>`;
  }).join('');

  // ソーシャルリンク（アイコン or テキストボタン）
  const socials = Object.entries(profile.links || {}).map(([key, url]) => {
    const icon = ICONS[key];
    const isEmail = url.startsWith('mailto:');
    const label = key.replace(/-/g, ' ');
    const target = isEmail ? '' : 'target="_blank" rel="noopener"';
    if (icon) {
      return `<a href="${url}" class="icon-link" title="${esc(label)}" aria-label="${esc(label)}" ${target}>${icon}</a>`;
    }
    // アイコンなし → テキストボタン（Researchmap など）
    const displayName = key === 'researchmap' ? 'Researchmap' : esc(label);
    return `<a href="${url}" class="text-link-btn" ${target}>${displayName}</a>`;
  }).join('');

  el.innerHTML = `
    <div class="bio-inner">
      <div class="bio-photo">
        <img src="assets/me.webp" alt="${esc(t(profile.name))}" width="130" height="130">
      </div>
      <div class="bio-text">
        <h1 class="bio-name">${esc(t(profile.name))}</h1>
        <p class="bio-role">${esc(t(profile.role))}</p>
        <p class="bio-org">${esc(t(profile.organization))}</p>
        <div class="bio-desc">${bio}</div>
        <p class="bio-cta">
          <a href="${makeUrl('contact')}" class="btn-primary">${lang === 'ja' ? '共同研究・お問い合わせはこちら →' : 'Get in touch / Collaboration inquiries →'}</a>
        </p>
        ${highlights ? `<div class="bio-highlights">${highlights}</div>` : ''}
        <div class="bio-social">${socials}</div>
      </div>
    </div>`;
}

// ── Publications ─────────────────────────────────────────────────────────────
// ── Dashboard helpers ─────────────────────────────────────────────────────────
function mkKpi(kpis) {
  return kpis.map(k =>
    `<div class="db-kpi"><span class="db-kpi-label">${k.lbl}</span><span class="db-kpi-val">${k.val}</span></div>`
  ).join('');
}

const CHART_COLOR_PRIMARY  = '#00A3C4';
const CHART_COLOR_POSTER   = '#4BBFD8';
const CHART_COLOR_INVITED  = '#007EA3';
const CHART_COLOR_OTHER    = '#B0DFE8';

// makeConfig は設定を返す関数。軸や凡例の色は作成時に決まるので、
// テーマを切り替えたら redrawCharts() で作り直す。
const _charts = new Map(); // canvas id → { makeConfig, chart }

async function _mkChart(id, makeConfig) {
  _charts.set(id, { makeConfig });
  try { await loadChart(); } catch (e) { console.warn('chart.js:', e.message); return; }
  drawChart(id);
}
function drawChart(id) {
  const canvas = document.getElementById(id);
  const entry = _charts.get(id);
  if (!canvas || !window.Chart) return;
  const css = getComputedStyle(document.documentElement);
  Chart.defaults.color = css.getPropertyValue('--color-text-muted').trim();
  Chart.defaults.borderColor = css.getPropertyValue('--color-border').trim();
  entry.chart?.destroy();
  entry.chart = new Chart(canvas, entry.makeConfig());
}
function redrawCharts() { _charts.forEach((_, id) => drawChart(id)); }

// 年別件数の棒グラフ（論文・社会貢献で共用）。年の数を返す
function yearlyBarChart(id, items) {
  const ja = lang === 'ja';
  const counts = {};
  items.forEach(({ date }) => { const y = dateYear(date); if (y) counts[y] = (counts[y] || 0) + 1; });
  const years = Object.keys(counts).sort();
  _mkChart(id, () => ({
    type: 'bar',
    data: {
      labels: years,
      datasets: [{ data: years.map(y => counts[y]), backgroundColor: CHART_COLOR_PRIMARY, borderRadius: 3 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: c => c[0].label + (ja ? '年' : ''), label: c => c.raw + (ja ? '件' : '') } },
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  }));
  return years.length;
}

function pubsDashboard(items) {
  const label = lang === 'ja';
  const total = items.length;
  const curY = new Date().getFullYear();
  const recent = items.filter(p => parseInt(p.date) >= curY - 4).length;

  const yearCount = yearlyBarChart('chart-pubs', items);

  const kpis = [
    { val: total,        lbl: label ? '総論文数' : 'Total' },
    { val: recent,       lbl: label ? '直近5年' : 'Last 5y' },
    { val: yearCount,    lbl: label ? '発表年数' : 'Active years' },
  ];
  return `<div class="page-dashboard">
    <div class="db-kpis">${mkKpi(kpis)}</div>
    <div class="db-chart">
      <p class="db-chart-label">${label ? '年別発表数' : 'Publications per year'}</p>
      <div class="db-canvas-wrap"><canvas id="chart-pubs" role="img" aria-label="${label ? '年別発表数' : 'Publications per year'}"></canvas></div>
    </div>
  </div>`;
}

function talksDashboard(items) {
  const label = lang === 'ja';
  const total = items.length;
  const oralCount    = items.filter(p => p.type === 'oral_presentation' || p.type === 'nominated_symposium').length;
  const invitedCount = items.filter(p => p.type === 'invited_oral_presentation' || p.type === 'keynote_oral_presentation').length;
  const posterCount  = items.filter(p => p.type === 'poster_presentation').length;

  const TYPES = [
    { key: 'oral',    match: t => t === 'oral_presentation' || t === 'nominated_symposium',               color: CHART_COLOR_PRIMARY,  label: label ? '口頭' : 'Oral' },
    { key: 'poster',  match: t => t === 'poster_presentation',                                            color: CHART_COLOR_POSTER,   label: 'Poster' },
    { key: 'invited', match: t => t === 'invited_oral_presentation' || t === 'keynote_oral_presentation', color: CHART_COLOR_INVITED,  label: label ? '招待' : 'Invited' },
    { key: 'other',   match: () => true,                                                                  color: CHART_COLOR_OTHER,    label: label ? 'その他' : 'Other' },
  ];

  const yearData = {};
  items.forEach(p => {
    const y = String(p.date || '').slice(0, 4);
    if (!y) return;
    if (!yearData[y]) yearData[y] = { oral: 0, poster: 0, invited: 0, other: 0 };
    for (const tp of TYPES) {
      if (tp.match(p.type)) { yearData[y][tp.key]++; break; }
    }
  });
  const years = Object.keys(yearData).sort();

  _mkChart('chart-talks', () => ({
    type: 'bar',
    data: {
      labels: years,
      datasets: TYPES.map(tp => ({
        label: tp.label,
        data: years.map(y => yearData[y][tp.key] || 0),
        backgroundColor: tp.color,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: { mode: 'index', callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.raw}` } },
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  }));

  const kpis = [
    { val: total,        lbl: label ? '総件数' : 'Total' },
    { val: oralCount,    lbl: label ? '口頭発表' : 'Oral' },
    { val: invitedCount, lbl: label ? '招待講演' : 'Invited' },
    { val: posterCount,  lbl: 'Poster' },
  ];
  return `<div class="page-dashboard">
    <div class="db-kpis">${mkKpi(kpis)}</div>
    <div class="db-chart">
      <p class="db-chart-label">${label ? '年別発表数（種別）' : 'Presentations per year by type'}</p>
      <div class="db-canvas-wrap"><canvas id="chart-talks" role="img" aria-label="${label ? '年別発表数（種別）' : 'Presentations per year by type'}"></canvas></div>
    </div>
  </div>`;
}

function activitiesDashboard(items) {
  const label = lang === 'ja';
  const total = items.length;
  const locs = new Set(items.filter(a => a.location).map(a => a.location)).size;

  yearlyBarChart('chart-acts', items);

  const kpis = [
    { val: total, lbl: label ? '総件数' : 'Total' },
    { val: locs,  lbl: label ? '活動拠点' : 'Locations' },
  ];
  return `<div class="page-dashboard">
    <div class="db-kpis">${mkKpi(kpis)}</div>
    <div class="db-chart">
      <p class="db-chart-label">${label ? '年別活動件数' : 'Activities per year'}</p>
      <div class="db-canvas-wrap"><canvas id="chart-acts" role="img" aria-label="${label ? '年別活動件数' : 'Activities per year'}"></canvas></div>
    </div>
  </div>`;
}

function renderPublications(data) {
  const el = document.getElementById('publications');
  const items = (data.items || []).filter(p => !p.draft);
  const label = lang === 'ja';
  if (!items.length) {
    el.innerHTML = `<h1 class="section-title">${label ? '論文・業績' : 'Publications'}</h1><p class="empty-state">—</p>`;
    return;
  }
  el.innerHTML = `
    <h1 class="section-title">${label ? '論文・業績' : 'Publications'}</h1>
    ${pubsDashboard(items)}
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>
          <th scope="col" style="width:60px">${label ? '年' : 'Year'}</th>
          <th scope="col">${label ? '著者' : 'Authors'}</th>
          <th scope="col">${label ? 'タイトル' : 'Title'}</th>
          <th scope="col">${label ? '掲載誌' : 'Journal'}</th>
        </tr></thead>
        <tbody>
          ${items.map(p => {
            const title = (lang === 'ja' && p.title_ja) ? p.title_ja : p.title;
            const link = p.doi
              ? `<a href="https://doi.org/${p.doi}" target="_blank" rel="noopener">${escTitle(title)}</a>`
              : escTitle(title);
            return `<tr>
              <td class="col-year">${dateYear(p.date)}</td>
              <td class="col-authors">${esc(p.authors || '')}</td>
              <td class="col-title">${link}</td>
              <td class="col-journal"><em>${esc(p.journal || '')}</em></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <a class="more-link" href="https://researchmap.jp/yasutomi_tatetsu/published_papers"
       target="_blank" rel="noopener">
      ${label ? 'Researchmapで全件を見る →' : 'View all on Researchmap →'}
    </a>`;
}

// ── 地図（発表・社会貢献で共用）──────────────────────────────────────────────
// 座標は同期スクリプトが data/*.json に書き込んだ lat/lon を使う。
// 座標の無い場所はピンを出さない（閲覧者のブラウザから外部へ問い合わせない）。
const inJapan = (lat, lon) => lat >= 20 && lat <= 46 && lon >= 123 && lon <= 154;

async function renderLocationMap(elId, items, { countLabel, maxZoom = 8, isValid = () => true }) {
  const mapEl = document.getElementById(elId);
  if (!mapEl) return;
  try { await loadLeaflet(); }
  catch (e) { console.warn('leaflet:', e.message); mapEl.style.display = 'none'; return; }

  const places = {};
  items.forEach(({ location, lat, lon }) => {
    if (!location || location === 'オンライン' || lat == null || lon == null || !isValid(lat, lon)) return;
    (places[location] ||= { lat, lon, count: 0 }).count += 1;
  });

  const map = L.map(elId).setView([35.68, 139.69], 4);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18,
  }).addTo(map);

  const coords = Object.entries(places).map(([name, { lat, lon, count }]) => {
    L.circleMarker([lat, lon], {
      radius: 6 + Math.min(count, 10),
      fillColor: '#00A3C4', color: '#fff',
      weight: 2, opacity: 1, fillOpacity: 0.8,
    }).bindPopup(`<strong>${esc(name)}</strong><br>${count} ${countLabel}`).addTo(map);
    return [lat, lon];
  });
  if (coords.length) map.fitBounds(coords, { padding: [20, 20], maxZoom });
}

function renderTalks(presData, mediaData) {
  const el = document.getElementById('talks');
  const pres  = (presData.items  || []).filter(p => !p.draft);
  const media = (mediaData.items || []).filter(m => !m.draft);
  const label = lang === 'ja';
  // 学会発表の種別（Researchmap の値 → 表示名）
  const typeMap = {
    oral_presentation: 'Oral', poster_presentation: 'Poster',
    invited_oral_presentation: 'Invited', keynote_oral_presentation: 'Keynote',
    nominated_symposium: 'Symposium', public_discourse: 'Public', others: 'Other',
  };

  if (!pres.length && !media.length) {
    el.innerHTML = `<h1 class="section-title">${label ? '発表・メディア' : 'Talks & Media'}</h1><p class="empty-state">—</p>`;
    return;
  }

  // 地図コンテナ
  const mapSection = pres.some(p => p.location) ? `
    <div id="talks-map" class="talks-map"></div>
    <p class="map-note">${label ? '発表地点（ピンの大きさ = 件数）' : 'Presentation locations — circle size = number of talks'}</p>` : '';

  const presTable = pres.length ? `
    <h2 class="subsection-title">${label ? '学会発表' : 'Presentations'}</h2>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>
          <th scope="col" style="width:70px">${label ? '年月' : 'Date'}</th>
          <th scope="col">${label ? 'タイトル' : 'Title'}</th>
          <th scope="col">${label ? '学会・イベント' : 'Event'}</th>
          <th scope="col">${label ? '場所' : 'Location'}</th>
          <th scope="col" style="width:70px">${label ? '形式' : 'Type'}</th>
        </tr></thead>
        <tbody>
          ${pres.map(p => {
            const title = (lang === 'ja' && p.title_ja) ? p.title_ja : p.title;
            return `<tr>
              <td class="col-year">${dateYM(p.date)}</td>
              <td class="col-title">${escTitle(title)}</td>
              <td>${esc(p.event || '')}</td>
              <td>${esc(p.location || '')}</td>
              <td><span class="type-badge">${esc(typeMap[p.type] || p.type || '')}</span></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : '';

  const mediaTable = media.length ? `
    <h2 class="subsection-title" style="margin-top:var(--spacing-md)">${label ? 'メディア掲載' : 'Media Coverage'}</h2>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>
          <th scope="col" style="width:70px">${label ? '年月' : 'Date'}</th>
          <th scope="col">${label ? 'タイトル' : 'Title'}</th>
          <th scope="col">${label ? '媒体' : 'Publication'}</th>
        </tr></thead>
        <tbody>
          ${media.map(m => {
            const title = (lang === 'ja' && m.title_ja) ? m.title_ja : m.title;
            const titleCell = m.url
              ? `<a href="${m.url}" target="_blank" rel="noopener">${escTitle(title)}</a>`
              : escTitle(title);
            return `<tr>
              <td class="col-year">${dateYM(m.date)}</td>
              <td class="col-title">${titleCell}</td>
              <td>${esc(m.publication || '')}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : '';

  el.innerHTML = `
    <h1 class="section-title">${label ? '発表・メディア' : 'Talks & Media'}</h1>
    ${talksDashboard(pres)}
    ${mapSection}${presTable}${mediaTable}`;

  if (pres.some(p => p.location)) {
    renderLocationMap('talks-map', pres, { countLabel: label ? '件の発表' : 'presentation(s)' });
  }
}

// ── Experience ───────────────────────────────────────────────────────────────
function timelineItem(inst, instJa, dept, deptJa, role, roleJa, from, to) {
  const instShow = (lang === 'ja' && instJa) ? instJa : inst;
  const deptShow = (lang === 'ja' && deptJa) ? deptJa : dept;
  const roleShow = (lang === 'ja' && roleJa) ? roleJa : role;
  const dateRange = [dateYM(from), to ? dateYM(to) : (lang === 'ja' ? '現在' : 'Present')]
    .filter(Boolean).join(' – ');
  return `
    <div class="timeline-item">
      <div class="timeline-date">${esc(dateRange)}</div>
      <div class="timeline-body">
        <div class="timeline-inst">${esc(instShow || '')}</div>
        ${deptShow ? `<div class="timeline-dept">${esc(deptShow)}</div>` : ''}
        ${roleShow ? `<div class="timeline-role">${esc(roleShow)}</div>` : ''}
      </div>
    </div>`;
}

function renderExperience(expData, eduData, teachData, commData, assocData, awardsData) {
  const el = document.getElementById('experience');
  const exp    = expData.items    || [];
  const edu    = eduData.items    || [];
  const teach  = teachData.items  || [];
  const comm   = commData.items   || [];
  const assoc  = assocData.items  || [];
  const awards = awardsData.items || [];
  const label = lang === 'ja';

  const expBlock = exp.length ? `
    <h2 class="subsection-title">${label ? '職歴' : 'Career'}</h2>
    <div class="timeline">
      ${exp.map(e => timelineItem(e.institution,e.institution_ja,e.department,e.department_ja,e.position,e.position_ja,e.from_date,e.to_date)).join('')}
    </div>` : '';

  const eduBlock = edu.length ? `
    <h2 class="subsection-title">${label ? '学歴' : 'Education'}</h2>
    <div class="timeline">
      ${edu.map(e => timelineItem(e.institution,e.institution_ja,e.department,e.department_ja,e.degree,e.degree_ja,e.from_date,e.to_date)).join('')}
    </div>` : '';

  const teachBlock = teach.length ? `
    <h2 class="subsection-title">${label ? '担当授業' : 'Teaching'}</h2>
    <div class="card-grid">
      ${teach.map(t => {
        const subj = (lang === 'ja' && t.subject_ja) ? t.subject_ja : t.subject;
        const inst = (lang === 'ja' && t.institution_ja) ? t.institution_ja : (t.institution || '');
        const range = [dateYear(t.from_date), t.to_date ? dateYear(t.to_date) : (label ? '現在' : 'Present')].filter(Boolean).join(' – ');
        return `<div class="exp-card"><div class="exp-card-title">${esc(subj)}</div>${inst ? `<div class="exp-card-sub">${esc(inst)}</div>` : ''}<div class="exp-card-date">${esc(range)}</div></div>`;
      }).join('')}
    </div>` : '';

  const commBlock = comm.length ? `
    <h2 class="subsection-title">${label ? '委員会・役職' : 'Committee Memberships'}</h2>
    <div class="card-grid">
      ${comm.map(c => {
        const name = (lang === 'ja' && c.name_ja) ? c.name_ja : c.name;
        const range = [dateYM(c.from_date), c.to_date ? dateYM(c.to_date) : (label ? '現在' : 'Present')].filter(Boolean).join(' – ');
        return `<div class="exp-card"><div class="exp-card-title">${esc(name)}</div>${c.organization ? `<div class="exp-card-sub">${esc(c.organization)}</div>` : ''}<div class="exp-card-date">${esc(range)}</div></div>`;
      }).join('')}
    </div>` : '';

  const assocBlock = assoc.length ? `
    <h2 class="subsection-title">${label ? '学会・協会' : 'Academic Societies'}</h2>
    <div class="card-grid">
      ${assoc.map(a => {
        const name = (lang === 'ja' && a.name_ja) ? a.name_ja : a.name;
        const range = [dateYM(a.from_date), a.to_date ? dateYM(a.to_date) : (label ? '現在' : 'Present')].filter(Boolean).join(' – ');
        return `<div class="exp-card"><div class="exp-card-title">${esc(name)}</div><div class="exp-card-date">${esc(range)}</div></div>`;
      }).join('')}
    </div>` : '';

  const awardsBlock = awards.length ? `
    <h2 class="subsection-title">${label ? '受賞・奨学金' : 'Awards & Scholarships'}</h2>
    <div class="card-grid">
      ${awards.map(a => {
        const title = (lang === 'ja' && a.title_ja) ? a.title_ja : a.title;
        return `<div class="exp-card"><div class="exp-card-title">${esc(title)}</div>${a.organization ? `<div class="exp-card-sub">${esc(a.organization)}</div>` : ''}<div class="exp-card-date">${dateYM(a.date)}</div></div>`;
      }).join('')}
    </div>` : '';

  const body = expBlock + eduBlock + teachBlock + commBlock + assocBlock + awardsBlock;
  el.innerHTML = `<h1 class="section-title">${label ? '経歴' : 'Experience'}</h1>${body || '<p class="empty-state">—</p>'}`;
}

// ── Projects ─────────────────────────────────────────────────────────────────
function renderProjects(data) {
  const el = document.getElementById('projects');
  const items = (data.items || []).filter(p => !p.draft);
  const label = lang === 'ja';
  if (!items.length) {
    el.innerHTML = `<h1 class="section-title">${label ? '研究プロジェクト' : 'Research Projects'}</h1><p class="empty-state">—</p>`;
    return;
  }
  el.innerHTML = `
    <h1 class="section-title">${label ? '研究プロジェクト' : 'Research Projects'}</h1>
    <div class="card-grid">
      ${items.map(p => {
        const title = (lang === 'ja' && p.title_ja) ? p.title_ja : p.title;
        const range = [dateYear(p.from_date), p.to_date ? dateYear(p.to_date) : (label ? '現在' : 'Present')].filter(Boolean).join(' – ');
        const kakenLink = p.kaken_url ? `<a href="${p.kaken_url}" class="project-link" target="_blank" rel="noopener">KAKEN →</a>` : '';
        return `<div class="project-card">
          <div class="project-title">${escTitle(title)}</div>
          <div class="project-date">${esc(range)}</div>
          ${p.investigators ? `<div class="project-meta">${label ? '研究者:' : 'Investigators:'} ${esc(p.investigators)}</div>` : ''}
          ${p.system ? `<div class="project-meta">${label ? '制度:' : 'System:'} ${esc(p.system)}</div>` : ''}
          ${p.offer_org ? `<div class="project-meta">${label ? '提供機関:' : 'Funder:'} ${esc(p.offer_org)}</div>` : ''}
          ${p.grant_number ? `<div class="project-meta">${label ? '課題番号:' : 'Grant No:'} ${esc(p.grant_number)}</div>` : ''}
          ${kakenLink}
        </div>`;
      }).join('')}
    </div>`;
}

// ── Activities（地図 + テーブル）────────────────────────────────────────────
function renderActivities(data) {
  const el = document.getElementById('activities');
  const items = (data.items || []).filter(a => !a.draft);
  const label = lang === 'ja';
  if (!items.length) {
    el.innerHTML = `<h1 class="section-title">${label ? '社会貢献活動' : 'Activities'}</h1><p class="empty-state">—</p>`;
    return;
  }

  const hasLocation = items.some(a => a.location);
  const mapSection = hasLocation ? `
    <div id="activities-map" class="talks-map"></div>
    <p class="map-note">${label ? '活動場所（ピンの大きさ = 件数）' : 'Activity locations — circle size = count'}</p>` : '';

  el.innerHTML = `
    <h1 class="section-title">${label ? '社会貢献活動' : 'Activities'}</h1>
    ${activitiesDashboard(items)}
    ${mapSection}
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>
          <th scope="col" style="width:70px">${label ? '年月' : 'Date'}</th>
          <th scope="col">${label ? 'タイトル' : 'Title'}</th>
          <th scope="col">${label ? '組織' : 'Organization'}</th>
          <th scope="col" style="width:100px">${label ? '場所' : 'Location'}</th>
        </tr></thead>
        <tbody>
          ${items.map(a => {
            const title = (lang === 'ja' && a.title_ja) ? a.title_ja : a.title;
            return `<tr>
              <td class="col-year">${dateYM(a.date)}</td>
              <td class="col-title">${escTitle(title)}</td>
              <td>${esc(a.organization || '')}</td>
              <td>${esc(a.location || '')}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;

  if (hasLocation) {
    // 国内の活動だけなので、日本の範囲外の座標（場所名の誤変換）は除く
    renderLocationMap('activities-map', items, { countLabel: label ? '件' : 'activities', maxZoom: 10, isValid: inJapan });
  }
}

// ── Others ────────────────────────────────────────────────────────────────────
function renderOthers(data) {
  const el = document.getElementById('others');
  const items = (data.items || []).filter(o => !o.draft);
  if (!items.length) { el.classList.add('no-data'); el.style.display = 'none'; return; }
  const label = lang === 'ja';
  el.innerHTML = `
    <h2 class="section-title">${label ? 'その他' : 'Others'}</h2>
    <div class="card-grid">
      ${items.map(o => {
        const title = (lang === 'ja' && o.title_ja) ? o.title_ja : o.title;
        const desc  = (lang === 'ja' && o.description_ja) ? o.description_ja : (o.description || '');
        return `<div class="exp-card"><div class="exp-card-title">${esc(title)}</div>${desc ? `<div class="exp-card-sub">${esc(desc)}</div>` : ''}<div class="exp-card-date">${dateYM(o.date)}</div></div>`;
      }).join('')}
    </div>`;
}

// ── News ──────────────────────────────────────────────────────────────────────

// Researchmap の直近5件を自動ニュースとして生成
function buildAutoNews(pubs, pres, awards) {
  const label = lang === 'ja';
  const TYPE = {
    publication:  label ? '論文'   : 'Paper',
    presentation: label ? '発表'   : 'Talk',
    award:        label ? '受賞'   : 'Award',
  };
  const all = [];
  (pubs.items   || []).forEach(p => all.push({ date: p.date, type: 'publication',
    title: (label && p.title_ja) ? p.title_ja : p.title,
    sub: p.journal || '', url: p.doi ? `https://doi.org/${p.doi}` : null }));
  (pres.items   || []).forEach(p => all.push({ date: p.date, type: 'presentation',
    title: (label && p.title_ja) ? p.title_ja : p.title,
    sub: p.event || '', url: null }));
  (awards.items || []).forEach(a => all.push({ date: a.date, type: 'award',
    title: (label && a.title_ja) ? a.title_ja : a.title,
    sub: a.organization || '', url: null }));
  return all
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 5)
    .map(item => ({ ...item, typeLabel: TYPE[item.type], auto: true }));
}

// 手動ニュースの表示可否判定（pinned / expires / 2か月デフォルト）
function isNewsVisible(item) {
  if (item.draft) return false;
  if (item.pinned) return true;
  if (!item.date) return true;
  const today = new Date();
  const base = new Date(item.date);
  const expires = item.expires
    ? new Date(item.expires)
    : new Date(base.getFullYear(), base.getMonth() + 2, base.getDate());
  return today <= expires;
}

function renderNews(data, pubs, pres, awards) {
  const el = document.getElementById('news');
  const label = lang === 'ja';

  // 手動項目
  const manualVisible = (data.items || []).filter(isNewsVisible);
  const pinned    = manualVisible.filter(i => i.pinned);
  const nonPinned = manualVisible.filter(i => !i.pinned);

  // Researchmap 自動ニュース
  const autoNews = buildAutoNews(pubs, pres, awards);

  // 表示するものがなければ非表示
  if (!pinned.length && !autoNews.length && !nonPinned.length) {
    el.classList.add('no-data'); el.style.display = 'none'; return;
  }

  // 順序: ピン留め → 自動＋手動を日付順にマージ
  const merged = [...autoNews, ...nonPinned]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const allItems = [...pinned, ...merged];

  const renderItem = item => {
    if (item.auto) {
      return `<div class="news-item">
        <span class="news-date">${dateYM(item.date)}</span>
        <div>
          <span class="news-tag">${esc(item.typeLabel)}</span>
          <div class="news-title">${escTitle(item.title)}</div>
          ${item.sub ? `<div class="news-body">${esc(item.sub)}</div>` : ''}
          ${item.url ? `<a class="news-link" href="${item.url}" target="_blank" rel="noopener">${label ? '詳細 →' : 'View →'}</a>` : ''}
        </div>
      </div>`;
    }
    return `<div class="news-item">
      <span class="news-date">${item.date || ''}</span>
      <div>
        ${item.pinned ? '<span class="news-pin">📌</span> ' : ''}
        <div class="news-title">${esc(t(item.title))}</div>
        ${item.body ? `<div class="news-body">${esc(t(item.body))}</div>` : ''}
        ${item.url ? `<a class="news-link" href="${item.url}" target="_blank" rel="noopener">${label ? '詳細 →' : 'Read more →'}</a>` : ''}
      </div>
    </div>`;
  };

  el.innerHTML = `
    <h2 class="section-title">${label ? 'ニュース' : 'News'}</h2>
    <div class="news-list">${allItems.map(renderItem).join('')}</div>`;
}

// ── Research summary（ヒーロー直後・ニュースの上）────────────────────────────
function renderResearchSummary(story) {
  const el = document.getElementById('research-summary');
  const summary = t(story?.summary, '');
  if (!summary) { el.classList.add('no-data'); el.style.display = 'none'; return; }
  el.innerHTML = `
    <div class="summary-box">
      <p class="summary-text">${esc(summary).replace(/\n/g, '<br>')}</p>
    </div>`;
}

// ── Highlights（研究セクション＋動画＋プレイリスト・ニュースの下）──────────────
// 各 pillar は独立したセクション（見出し＋リード文）として表示し、その配下の
// topics を、高さの揃ったカードグリッドとして並べる。詳細はクリックでモーダル
// 表示するので、カード自体は画像＋タイトル＋2行スニペットの同じ高さに保てる。
let HIGHLIGHT_TOPICS = [];

// small = true のときはカード用の縮小版（image_small）を優先する
function topicMediaHtml(tp, small = false) {
  const src = (small && tp.image_small) || tp.image;
  if (src) return `<img src="${esc(src)}" alt="${esc(t(tp.image_alt, t(tp.title)))}" loading="lazy">`;
  return `<div class="hl-icon-media">${esc(tp.icon || '')}</div>`;
}

function renderPillars(pillars) {
  if (!pillars.length) return '';
  const label = lang === 'ja';

  HIGHLIGHT_TOPICS = [];
  pillars.forEach(p => (p.topics || []).forEach(tp => HIGHLIGHT_TOPICS.push(tp)));

  let cardIndex = -1;
  const sections = pillars.map(p => {
    const cards = (p.topics || []).map(tp => {
      cardIndex += 1;
      const snippet = esc(t(tp.body)).replace(/\n/g, ' ');
      return `
        <button type="button" class="hl-card" data-hl-index="${cardIndex}">
          <span class="hl-card-media">${topicMediaHtml(tp, true)}</span>
          <span class="hl-card-body">
            <span class="hl-card-title">${esc(t(tp.title))}</span>
            <span class="hl-card-snippet">${snippet}</span>
          </span>
        </button>`;
    }).join('');
    return `
      <h2 class="hl-heading">${esc(t(p.title))}</h2>
      <p class="hl-lead">${esc(t(p.body)).replace(/\n/g, '<br>')}</p>
      <div class="hl-grid">${cards}</div>`;
  }).join('');

  return `
    ${sections}
    <div class="hl-modal-overlay" id="hl-modal-overlay">
      <div class="hl-modal" role="dialog" aria-modal="true" aria-labelledby="hl-modal-title">
        <button type="button" class="hl-modal-close" id="hl-modal-close" aria-label="${label ? '閉じる' : 'Close'}">✕</button>
        <div class="hl-modal-media" id="hl-modal-media"></div>
        <div class="hl-modal-content">
          <h3 class="hl-modal-title" id="hl-modal-title"></h3>
          <p class="hl-modal-body" id="hl-modal-body"></p>
        </div>
      </div>
    </div>`;
}

function bindHighlightCards() {
  const overlay = document.getElementById('hl-modal-overlay');
  if (!overlay) return;
  const mediaEl = document.getElementById('hl-modal-media');
  const titleEl = document.getElementById('hl-modal-title');
  const bodyEl = document.getElementById('hl-modal-body');

  const closeBtn = document.getElementById('hl-modal-close');
  let opener = null; // 閉じたときにフォーカスを戻すカード

  function openModal(i) {
    opener = document.activeElement;
    const tp = HIGHLIGHT_TOPICS[i];
    mediaEl.innerHTML = topicMediaHtml(tp);
    titleEl.textContent = t(tp.title);
    bodyEl.textContent = t(tp.body);
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    closeBtn.focus();
  }
  function closeModal() {
    if (!overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
    opener?.focus();
  }

  document.querySelectorAll('.hl-card').forEach(card => {
    card.addEventListener('click', () => openModal(Number(card.dataset.hlIndex)));
  });
  closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
  document.addEventListener('keydown', e => {
    if (!overlay.classList.contains('is-open')) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus(); } // 操作できるのは閉じるボタンだけ
  });
}

// テーマ名 → 表示ラベル（videos.json の各項目に "theme" があればテーマ別タブを表示）
const VIDEO_THEME_LABELS = {
  materials:      { en: 'Materials Science', ja: '計算物質科学' },
  nanotechnology: { en: 'Nanotechnology (Kyoto Univ.)', ja: 'ナノテクノロジー（京大）' },
  physics:        { en: 'Physics', ja: '物理' },
  magnets:        { en: 'Magnets', ja: '磁石' },
  'thin films':   { en: 'Thin Films', ja: '薄膜' },
  education:      { en: 'AI x Education', ja: 'AI・教育' },
  ir:             { en: 'University IR', ja: '大学IR' },
};

function renderVideoCarousel(videos) {
  const items = videos?.items || []; // data/videos.json に書かれた順番のまま表示する
  if (!items.length) return '';
  const label = lang === 'ja';
  const themes = [...new Set(items.map(v => v.theme).filter(Boolean))];

  const cardHtml = v => `
    <div class="video-card" data-theme="${esc(v.theme || '')}">
      <button type="button" class="video-thumb-btn" data-yt="${esc(v.youtube_id)}" aria-label="${label ? '動画を再生' : 'Play video'}: ${esc(t(v.title))}">
        <img class="video-thumb" src="https://img.youtube.com/vi/${esc(v.youtube_id)}/hqdefault.jpg" alt="" loading="lazy">
        <span class="video-play">▶</span>
      </button>
      <p class="video-title">${esc(t(v.title))}</p>
    </div>`;

  // テーマが1種類以下ならタブなしのフラット表示のまま
  if (themes.length < 2) {
    return `<div class="video-carousel">${items.map(cardHtml).join('')}</div>`;
  }

  const tabsHtml = `
    <div class="video-tabs" role="group" aria-label="${label ? '動画のテーマ' : 'Video themes'}">
      <button type="button" class="video-tab is-active" aria-pressed="true" data-theme-tab="">${label ? 'すべて' : 'All'}</button>
      ${themes.map(th => `<button type="button" class="video-tab" aria-pressed="false" data-theme-tab="${esc(th)}">${esc(t(VIDEO_THEME_LABELS[th]) || th)}</button>`).join('')}
    </div>`;
  return `${tabsHtml}<div class="video-carousel">${items.map(cardHtml).join('')}</div>`;
}

function bindVideoTabs() {
  const tabs = document.querySelectorAll('.video-tab');
  if (!tabs.length) return;
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(x => {
        x.classList.toggle('is-active', x === tab);
        x.setAttribute('aria-pressed', String(x === tab));
      });
      const theme = tab.dataset.themeTab;
      document.querySelectorAll('.video-card').forEach(card => {
        card.style.display = (!theme || card.dataset.theme === theme) ? '' : 'none';
      });
    });
  });
}

// サムネイルクリックで同じ枠内に YouTube iframe を展開（ページ遷移なし）
function bindVideoCarousel() {
  document.querySelectorAll('.video-thumb-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.yt;
      const card = btn.closest('.video-card');
      const titleHtml = card.querySelector('.video-title')?.outerHTML || '';
      card.innerHTML = `
        <div class="video-embed-wrap">
          <iframe src="https://www.youtube.com/embed/${id}?autoplay=1"
                  title="${esc(card.querySelector('.video-title')?.textContent)}" frameborder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowfullscreen loading="lazy"></iframe>
        </div>${titleHtml}`;
    }, { once: true });
  });
}

// 動画の下に置く「プレイリスト」枠。動画カルーセルとは違い横スクロールにはせず、
// 折り返しグリッドでYouTube側のプレイリストへリンクする独立した一覧にする
// （1本ずつのカルーセルにこれ以上詰め込まず、まとまり単位で見せるため）。
function renderPlaylistGrid(playlists) {
  const items = playlists?.items || [];
  if (!items.length) return '';
  const label = lang === 'ja';
  const cards = items.map(p => `
    <a class="playlist-card" href="https://www.youtube.com/playlist?list=${esc(p.id)}" target="_blank" rel="noopener">
      <span class="playlist-thumb-stack" aria-hidden="true"></span>
      <img class="playlist-thumb" src="https://img.youtube.com/vi/${esc(p.thumb_video)}/hqdefault.jpg" alt="" loading="lazy">
      <span class="playlist-count">${esc(p.count)}${label ? '本' : ''}</span>
      <span class="playlist-title">${esc(p.title)}</span>
    </a>`).join('');
  const channelUrl = playlists.channel_url;
  return `
    <div class="playlist-grid">${cards}</div>
    ${channelUrl ? `<p class="playlist-more"><a href="${esc(channelUrl)}" target="_blank" rel="noopener">${label ? 'YouTubeですべてのプレイリストを見る →' : 'See all playlists on YouTube →'}</a></p>` : ''}`;
}

function renderHighlights(story, videos, playlists) {
  const el = document.getElementById('highlights');
  const pillars = story?.pillars || [];
  const videoHtml = renderVideoCarousel(videos);
  const playlistHtml = renderPlaylistGrid(playlists);
  if (!pillars.length && !videoHtml && !playlistHtml) { el.classList.add('no-data'); el.style.display = 'none'; return; }
  const label = lang === 'ja';
  el.innerHTML = `
    ${renderPillars(pillars)}
    ${videoHtml ? `<h2 class="hl-heading">${label ? '動画' : 'Videos'}</h2>${videoHtml}` : ''}
    ${playlistHtml ? `<h2 class="hl-heading">${label ? 'YouTubeプレイリスト' : 'YouTube Playlists'}</h2>${playlistHtml}` : ''}`;
  bindHighlightCards();
  if (videoHtml) { bindVideoCarousel(); bindVideoTabs(); }
}

// ── Materials ─────────────────────────────────────────────────────────────────
function renderMaterials(data) {
  const el = document.getElementById('materials');
  const items = (data.items || []).filter(m => !m.draft);
  if (!items.length) { el.classList.add('no-data'); el.style.display = 'none'; return; }
  const label = lang === 'ja';
  el.innerHTML = `
    <h1 class="section-title">${label ? '資料・ツール' : 'Materials & Tools'}</h1>
    <div class="materials-grid">
      ${items.map(m => `
        <div class="material-card">
          ${m.icon ? `<div class="material-icon">${m.icon}</div>` : ''}
          <h2 class="material-title">${esc(t(m.title))}</h2>
          <p class="material-desc">${esc(t(m.description))}</p>
          <div class="material-links">
            ${m.url ? `<a href="${m.url}" class="btn-primary">${label ? '開く →' : 'Open →'}</a>` : ''}
            ${m.github ? `<a href="${m.github}" class="btn-secondary" target="_blank" rel="noopener">GitHub</a>` : ''}
            ${m.download ? `<a href="${m.download}" class="btn-secondary" target="_blank" rel="noopener">${label ? 'ダウンロード ↓' : 'Download ↓'}</a>` : ''}
          </div>
        </div>`).join('')}
    </div>`;
}

// ── Contact ───────────────────────────────────────────────────────────────────
const CONTACT_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLScumams6cqV1iuSXMizzo6TML9iJKT5cXXX8FZKnuAz_EAQTw/viewform';

function renderContact() {
  const el = document.getElementById('contact');
  const label = lang === 'ja';
  el.innerHTML = `
    <h1 class="section-title">${label ? 'お問い合わせ' : 'Contact'}</h1>
    <div class="contact-form-wrap">
      <iframe src="${CONTACT_FORM_URL}?embedded=true"
              title="${label ? 'お問い合わせフォーム' : 'Contact form'}"
              class="contact-iframe"
              frameborder="0"
              marginheight="0"
              marginwidth="0"
              loading="lazy">
        ${label ? '読み込み中…' : 'Loading…'}
      </iframe>
    </div>`;
}

// ── Footer ────────────────────────────────────────────────────────────────────
async function renderFooter(profile) {
  const name = t(profile?.name, 'Yasutomi Tatetsu');
  const el = document.getElementById('footer');

  // GitHub API で最終コミット日を取得
  let updatedStr = '';
  try {
    const r = await fetch(
      'https://api.github.com/repos/OkinawaYT/yasutomi-tatetsu/commits/main?per_page=1',
      { headers: { 'Accept': 'application/vnd.github+json' } }
    );
    if (r.ok) {
      const data = await r.json();
      const d = new Date(data.commit.committer.date);
      updatedStr = lang === 'ja'
        ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
        : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    }
  } catch {}

  el.innerHTML = `
    <p>© ${new Date().getFullYear()} ${esc(name)}</p>
    ${updatedStr ? `<p style="margin-top:4px;font-size:12px">${lang === 'ja' ? `最終更新：${updatedStr}` : `Last updated: ${updatedStr}`}</p>` : ''}`;
  window.addSeaToggle?.(el, lang === 'ja');
}

// ── 検索エンジン向けの情報（title / description / canonical / 構造化データ）──────
const SITE_URL = 'https://okinawayt.github.io/yasutomi-tatetsu/';

function addHead(tag, attrs, text) {
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (text) el.textContent = text;
  document.head.appendChild(el);
}
function addJsonLd(data) {
  addHead('script', { type: 'application/ld+json' }, JSON.stringify({ '@context': 'https://schema.org', ...data }));
}

function applyMeta(profile) {
  addHead('link', { rel: 'canonical', href: SITE_URL + makeUrl(currentPage) });
  ['en', 'ja'].forEach(l => addHead('link', { rel: 'alternate', hreflang: l, href: SITE_URL + makeUrl(currentPage, l) }));
  if (!profile) return;

  const brand = profile.brand || t(profile.name);
  const [, enLabel, jaLabel] = NAV_PAGES.find(([page]) => page === currentPage);
  const pageLabel = lang === 'ja' ? jaLabel : enLabel;
  const who = `${t(profile.name)} — ${t(profile.role)}, ${t(profile.organization)}`;
  document.title = currentPage === 'bio' ? `${t(profile.name)} | ${brand}` : `${pageLabel} | ${brand}`;
  document.querySelector('meta[name="description"]')?.setAttribute('content',
    currentPage === 'bio' ? who : `${pageLabel} | ${who}`);

  if (currentPage !== 'bio') return;
  const links = Object.values(profile.links || {}).filter(u => u.startsWith('https://'));
  const orcid = profile.links?.orcid;
  addJsonLd({
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      '@id': `${SITE_URL}#person`,
      name: t(profile.name),
      alternateName: Object.values(profile.name).filter(n => n !== t(profile.name)),
      jobTitle: t(profile.role),
      affiliation: { '@type': 'CollegeOrUniversity', name: t(profile.organization) },
      url: SITE_URL,
      image: `${SITE_URL}assets/og.jpg`,
      ...(orcid && { identifier: { '@type': 'PropertyValue', propertyID: 'ORCID', value: orcid } }),
      sameAs: links,
    },
  });
}

// 論文一覧を ScholarlyArticle として出力する
function addPublicationsJsonLd(pubs) {
  const plain = s => String(s || '').replace(/<\/?(sub|sup|i|b|em)>/gi, '');
  addJsonLd({
    '@type': 'ItemList',
    itemListElement: (pubs.items || []).filter(p => !p.draft).map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'ScholarlyArticle',
        name: plain(p.title),
        author: String(p.authors || '').replace(/ et al\.$/, '').split(', ').filter(Boolean)
          .map(name => ({ '@type': 'Person', name })),
        datePublished: dateYear(p.date),
        ...(p.journal && { isPartOf: { '@type': 'Periodical', name: p.journal } }),
        ...(p.doi && { '@id': `https://doi.org/${p.doi}`, url: `https://doi.org/${p.doi}` }),
      },
    })),
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────
const getYAML = path => getText(path).then(x => jsyaml.load(x) || {}).catch(e => { console.warn(e.message); return {}; });
const rm = name => getJSON(`data/${name}.json`);

// 表示中のページに必要なデータだけを読み込んで描画する
const PAGE_RENDERERS = {
  bio: async profile => {
    renderBio(profile);
    const [story, news, pubs, pres, awards, videos, playlists] = await Promise.all([
      getYAML('data/story.yaml'), getYAML('data/news.yaml'),
      rm('publications'), rm('presentations'), rm('awards'), rm('videos'), rm('playlists'),
    ]);
    renderResearchSummary(story);
    renderHighlights(story, videos, playlists);
    renderNews(news, pubs, pres, awards);
  },
  publications: async () => {
    const pubs = await rm('publications');
    renderPublications(pubs);
    addPublicationsJsonLd(pubs);
  },
  talks:        async () => renderTalks(...await Promise.all([rm('presentations'), rm('media_coverage')])),
  experience:   async () => renderExperience(...await Promise.all([
    rm('research_experience'), rm('education'), rm('teaching_experience'),
    rm('committee_memberships'), rm('association_memberships'), rm('awards'),
  ])),
  projects:     async () => renderProjects(await rm('projects')),
  activities:   async () => renderActivities(await rm('social_contribution')),
  materials:    async () => {
    const [materials, others] = await Promise.all([getYAML('data/materials.yaml'), rm('others')]);
    renderMaterials(materials);
    renderOthers(others);
  },
  contact:      async () => renderContact(),
};

async function main() {
  document.documentElement.lang = lang;
  applyPageRouting();
  const first = document.getElementById(PAGE_SECTIONS[currentPage][0]);
  first.innerHTML = '<div class="loading">Loading…</div>';

  const [profile] = await Promise.all([
    getText('data/profile.yaml').then(x => jsyaml.load(x)).catch(() => null),
    applyDesign(),
  ]);

  applyMeta(profile);

  renderNav(profile);
  renderFooter(profile);
  await PAGE_RENDERERS[currentPage](profile);
}

main().catch(e => {
  document.getElementById(PAGE_SECTIONS[currentPage][0]).innerHTML = `<p class="error">Error: ${esc(e.message)}</p>`;
  console.error(e);
});
