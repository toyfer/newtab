'use strict';

/* =====================================================================
   リンク設定 — 編集はここだけ。
   グループごとに見出し（title）とリンク（name / url / desc）を並べる。
   desc は省略可。並び順がそのまま表示順になる。
   グループに lazy: true を付けると、そのグループは初回描画の後で
   遅れて描画される（よく使うが急がないもの用）。付けないグループが先に描画される。
   ===================================================================== */
const CONFIG = {
  groups: [
    {
      title: 'ツール',
      links: [
        { name: '全銀コード検索', url: 'https://toyfer.github.io/zengin-search/', desc: '金融機関・支店コード' },
        { name: '住所正規化', url: 'https://toyfer.github.io/abr-address-normalizer/', desc: 'ABR 正規表記に変換' },
        { name: '郵便番号検索', url: 'https://toyfer.github.io/postal-search/', desc: '郵便番号・住所の検索' },
      ],
    },
    {
      title: 'よく使う',
      lazy: true,
      links: [
        { name: 'GitHub', url: 'https://github.com/', desc: 'リポジトリ', mono: 'GH' },
        { name: 'Gmail', url: 'https://mail.google.com/', desc: 'メール', mono: 'GM' },
        { name: 'Google カレンダー', url: 'https://calendar.google.com/', desc: '予定', mono: 'GC' },
        { name: 'Google ドライブ', url: 'https://drive.google.com/', desc: 'ファイル', mono: 'GD' },
        { name: 'YouTube', url: 'https://www.youtube.com/', desc: '動画', mono: 'YT' },
      ],
    },
    {
      /* たまに使う自作ツール。捨てずに残すが、先描画には入れない。
         subtle: true で見た目も一段落とす。 */
      title: 'そのほかのツール',
      lazy: true,
      subtle: true,
      links: [
        { name: 'カスタムカレンダー', url: 'https://toyfer.github.io/custom-calendar/', desc: 'Google カレンダー UI' },
        { name: 'ブックマーク変換', url: 'https://toyfer.github.io/bookmarks-to-html/', desc: 'ブックマークを HTML へ' },
        { name: '子供向け時計', url: 'https://toyfer.github.io/child_clock/', desc: 'アナログ時計の学習' },
      ],
    },
  ],

  /* バング: 検索欄の先頭に !x と書くと検索先を切り替える。
     {q} が検索語に置き換わる。{q} が無いバングはそのページを開くだけ。 */
  bangs: {
    g: 'https://www.google.com/search?q={q}',
    y: 'https://www.youtube.com/results?search_query={q}',
    gh: 'https://github.com/search?q={q}',
    w: 'https://ja.wikipedia.org/w/index.php?search={q}',
    m: 'https://www.google.com/maps/search/{q}',
    z: 'https://toyfer.github.io/zengin-search/',
    p: 'https://toyfer.github.io/postal-search/',
    a: 'https://toyfer.github.io/abr-address-normalizer/',
  },

  /* 天気ウィジェット（遅延情報ゾーン用）。
     Open-Meteo（API キー不要）から、初回描画の後にだけ取得する。
     取得に失敗したらウィジェットは出ない（ページは壊れたように見せない）。
     場所を変えるときは label / latitude / longitude を書き換える。
     enabled: false で無効化できる。 */
  weather: {
    enabled: true,
    label: '東松島',
    latitude: 38.426,
    longitude: 141.207,
  },

  /* バングのヒント表示（検索欄の下に並ぶ）。bangs と対応させること。 */
  bangHints: [
    ['!g', 'Google'], ['!y', 'YouTube'], ['!gh', 'GitHub'], ['!w', 'Wikipedia'],
    ['!m', 'マップ'], ['!z', '全銀検索'], ['!p', '郵便番号検索'], ['!a', '住所正規化'],
  ],
};
/* ==================== リンク設定ここまで ==================== */


/* ---- 時計・日付・あいさつ ---- */
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function greetingFor(hour) {
  if (hour >= 5 && hour < 11) return 'おはようございます';
  if (hour >= 11 && hour < 17) return 'こんにちは';
  return 'こんばんは';
}

function tick() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  document.getElementById('clock').textContent = `${hh}:${mm}`;
  document.getElementById('date').textContent =
    `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${WEEKDAYS[now.getDay()]}）`;
  document.getElementById('greeting').textContent = greetingFor(now.getHours());
}
tick();
setInterval(tick, 1000);

/* ---- リンクグリッド描画（2フェーズ） ----
   renderCritical: lazy でないグループを即座に描画する。
   renderLazy:     lazy: true のグループを、初回描画の後（load / アイドル時）に描画する。
   セクションの器は表示順どおり先に全部作るので、遅延描画で
   先に描画した内容が押し動かされることはない（lazy は常に後方に置くこと）。 */
const groupsEl = document.getElementById('groups');

function buildCard(link) {
  const a = document.createElement('a');
  a.className = 'card';
  a.href = link.url;

  const mono = document.createElement('span');
  mono.className = 'mono';
  mono.textContent = link.mono || link.name.charAt(0);
  if (mono.textContent.length >= 2) mono.style.fontSize = '.78rem';
  a.appendChild(mono);

  const texts = document.createElement('span');
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = link.name;
  texts.appendChild(name);
  if (link.desc) {
    const desc = document.createElement('span');
    desc.className = 'desc';
    desc.textContent = link.desc;
    texts.appendChild(desc);
  }
  a.appendChild(texts);
  return a;
}

function fillGroup(section, group) {
  const grid = document.createElement('div');
  grid.className = 'grid';
  for (const link of group.links) grid.appendChild(buildCard(link));
  section.appendChild(grid);
}

const lazySections = [];
function renderCritical() {
  for (const group of CONFIG.groups) {
    const section = document.createElement('section');
    section.className = group.subtle ? 'group subtle' : 'group';
    const h2 = document.createElement('h2');
    h2.textContent = group.title;
    section.appendChild(h2);
    groupsEl.appendChild(section);
    if (group.lazy) {
      lazySections.push([section, group]);
    } else {
      fillGroup(section, group);
    }
  }
}

let lazyRendered = false;
function renderLazy() {
  if (lazyRendered) return;
  lazyRendered = true;
  for (const [section, group] of lazySections) fillGroup(section, group);
}

/* 遅延フェーズ: リンクの遅延描画と情報ゾーンの初期化を、
   初回描画の後（load / アイドルの早い方）に一度だけ行う。 */
let lazyPhaseDone = false;
function runLazyPhase() {
  if (lazyPhaseDone) return;
  lazyPhaseDone = true;
  renderLazy();
  initInfoZone();
}

renderCritical();
if ('requestIdleCallback' in window) {
  requestIdleCallback(runLazyPhase, { timeout: 2000 });
}
window.addEventListener('load', runLazyPhase);

/* ---- 遅延情報ゾーン ----
   提案層で「毎タブ開くには重い」として見送った情報表示（天気など）の置き場。
   初回描画には一切関与せず、遅延フェーズで初めて外部取得を始める。
   失敗したら黙って何も出さない。ウィジェットを増やすときは
   initInfoZone に読み手を足す形で拡張する。 */
const WMO_WEATHER = {
  0: '快晴', 1: 'ほぼ晴れ', 2: '晴れ時々曇り', 3: '曇り',
  45: '霧', 48: '霧',
  51: '霧雨', 53: '霧雨', 55: '霧雨', 56: '霧雨', 57: '霧雨',
  61: '雨', 63: '雨', 65: '強い雨', 66: '雨', 67: '雨',
  71: '雪', 73: '雪', 75: '大雪', 77: '霧雪',
  80: 'にわか雨', 81: 'にわか雨', 82: '激しいにわか雨',
  85: 'にわか雪', 86: 'にわか雪',
  95: '雷雨', 96: '雷雨', 99: '雷雨',
};

let infoZoneStarted = false;
function initInfoZone() {
  if (infoZoneStarted) return;
  infoZoneStarted = true;
  loadWeather();
}

async function loadWeather() {
  const cfg = CONFIG.weather;
  const zone = document.getElementById('info-zone');
  if (!cfg || !cfg.enabled || !zone || typeof fetch !== 'function') return;

  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${cfg.latitude}&longitude=${cfg.longitude}`
    + '&current=temperature_2m,weather_code'
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + '&timezone=Asia%2FTokyo&forecast_days=1';

  try {
    // ハングした取得が残り続けないようタイムアウトを付ける
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (timer) clearTimeout(timer);
    if (!res.ok) return;

    const data = await res.json();
    const cur = data.current;
    const daily = data.daily;
    if (!cur || !daily) return;

    const card = document.createElement('section');
    card.className = 'info-card';

    const title = document.createElement('p');
    title.className = 'info-title';
    const desc = WMO_WEATHER[cur.weather_code] || '';
    title.textContent = `${cfg.label}の天気${desc ? ` — ${desc}` : ''}`;
    card.appendChild(title);

    const body = document.createElement('p');
    body.className = 'info-body';
    const parts = [`現在の気温 ${Math.round(cur.temperature_2m)}℃`];
    if (daily.temperature_2m_max && daily.temperature_2m_min) {
      parts.push(`最高 ${Math.round(daily.temperature_2m_max[0])}℃ / 最低 ${Math.round(daily.temperature_2m_min[0])}℃`);
    }
    const pop = daily.precipitation_probability_max && daily.precipitation_probability_max[0];
    if (pop !== null && pop !== undefined) parts.push(`降水確率 ${pop}%`);
    body.textContent = parts.join('　');
    card.appendChild(body);

    const credit = document.createElement('p');
    credit.className = 'info-credit';
    credit.textContent = '出典: Open-Meteo';
    card.appendChild(credit);

    zone.appendChild(card);
  } catch (err) {
    // 失敗時は黙って出さない（新しいタブが壊れて見える方が悪い）
  }
}

/* ---- 検索（バング対応） ---- */
const form = document.getElementById('search-form');
const input = document.getElementById('search-input');
form.addEventListener('submit', (e) => {
  const q = input.value.trim();
  const m = q.match(/^!(\w+)\s*(.*)$/);
  const bang = m ? m[1].toLowerCase() : null;
  if (m && CONFIG.bangs[bang]) {
    e.preventDefault();
    const target = CONFIG.bangs[bang];
    location.href = target.includes('{q}')
      ? target.replace('{q}', encodeURIComponent(m[2]))
      : target;
  }
  // バングが無ければ form の既定動作（Google 検索）に任せる
});

/* ---- バングヒントの描画（CONFIG が唯一の出どころ） ---- */
const hintEl = document.getElementById('bang-hint');
if (hintEl) {
  hintEl.append('バング対応: ');
  CONFIG.bangHints.forEach(([bang, label], i) => {
    if (i > 0) hintEl.append(' / ');
    const code = document.createElement('code');
    code.textContent = bang;
    hintEl.append(code, ` ${label}`);
  });
}

/* `/` キーで検索欄にフォーカス（Homer と同じ流儀） */
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== input) {
    e.preventDefault();
    input.focus();
  }
});

/* ---- テーマ切替（スイート共通パターン） ---- */
const THEME_KEY = 'newtab-theme';
const root = document.documentElement;
const themeButtons = document.querySelectorAll('[data-theme-set]');
function applyTheme(theme) {
  const next = ['light', 'dark', 'system'].includes(theme) ? theme : 'system';
  root.setAttribute('data-theme', next);
  try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* 保存できなくても表示は切り替える */ }
  themeButtons.forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.themeSet === next ? 'true' : 'false');
  });
}
themeButtons.forEach((b) => {
  b.addEventListener('click', () => applyTheme(b.dataset.themeSet));
});
applyTheme(root.getAttribute('data-theme') || 'system');
