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

renderCritical();
if (lazySections.length > 0) {
  // load とアイドルの早い方で一度だけ描画する
  if ('requestIdleCallback' in window) {
    requestIdleCallback(renderLazy, { timeout: 2000 });
  }
  window.addEventListener('load', renderLazy);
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
