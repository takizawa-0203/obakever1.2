// ------------------------------------------------
// オバケのデータ(全画面で共通) ＋ ランダム選出 ＋ 図鑑への登録
//  - 読み込み順: ghosts.js → app.js（home / search / scan / zukan の各HTMLで読み込む）
//  - どのオバケを扱うかは URL の ?g=02 で決まる（search.html → scan.html へ引き継ぐ）
//  - 文言・危険度・テーマ色はここだけ編集すればOK（※生前は仮。危険度・死因・説明文・IDは確定）
// ------------------------------------------------
(function () {
  // 並び順＝図鑑の表示順（喜・怒・哀・楽・愛・憎）。id は画像ファイル番号なので変えない
  const GHOSTS = [
    { id: '02', code: 'G-JY01', name: '喜のオバケ', color: '#FF7A00', danger: 6,
      before: 'ブリアード', cause: '老衰',
      desc: '大好きな飼い主を忘れられず、\n今も探し続けている。\n温厚で人懐っこい性格。' },
    { id: '04', code: 'B-AN01', name: '怒のオバケ', color: '#E0332B', danger: 12,
      before: '会社員', cause: '過労死',
      desc: '生前は会社員で過労死した。\n人間不信のおばけ。' },
    { id: '05', code: 'B-SA01', name: '哀のオバケ', color: '#3B82F6', danger: 10,
      before: 'イルカ', cause: '海難事故',
      desc: '生きたい気持ちが強く、\n人間を道連れにしようとする。\n泳ぐことが好きだった。' },
    { id: '01', code: 'G-FA01', name: '楽のオバケ', color: '#9BE82F', danger: 4,
      before: 'アヒル', cause: '交通事故',
      desc: '人付き合いが好きで、\n死後もシェアハウス仲間を探している。' },
    { id: '03', code: 'G-LV01', name: '愛のオバケ', color: '#FF5C85', danger: 2,
      before: 'カンガルー', cause: '病死',
      desc: '子どもを見届けられなかった無念から、\n危機が迫ると助けに現れる。' },
    { id: '06', code: 'B-HA01', name: '憎のオバケ', color: '#8A3FE0', danger: 15,
      before: 'ウサギ', cause: '無理心中に失敗',
      desc: '想いが執着へと変わり、\n死後もその人を探しさまよっている。' },
  ];
  // 図鑑の No. は並び順から自動で振る（画像名やIDとは独立）
  GHOSTS.forEach((g, i) => { g.no = String(i + 1).padStart(2, '0'); });
  const MAX_DANGER = 15;
  const STORAGE_KEY = 'obakeFound';

  const get = (id) => GHOSTS.find((g) => g.id === id) || null;

  // ---------- 図鑑の登録状態 ----------
  function getFound() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((id) => get(id)) : [];
    } catch (e) {
      return []; // 保存できない環境では「未発見」として扱う
    }
  }

  function markFound(id) {
    if (!get(id)) return;
    const list = getFound();
    if (list.includes(id)) return;
    list.push(id);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) { /* 保存不可でも続行 */ }
  }

  // 図鑑の記録をすべて消して、はじめから探し直せるようにする
  function resetFound() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* 消せない環境では何もしない */ }
  }

  // ---------- ランダム選出（未発見を優先。全部見つけたら全員から） ----------
  function pickRandom() {
    const found = getFound();
    const unfound = GHOSTS.filter((g) => !found.includes(g.id));
    const pool = unfound.length ? unfound : GHOSTS;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  // ---------- 今の画面で扱うオバケ（?g=02）。無ければ抽選してURLに書き足す ----------
  let cached = null;
  function currentId() {
    if (cached) return cached;
    const q = new URLSearchParams(location.search).get('g');
    if (q && get(q)) {
      cached = q;
    } else {
      cached = pickRandom();
      try {
        const url = new URL(location.href);
        url.searchParams.set('g', cached);
        history.replaceState(null, '', url);
      } catch (e) { /* 書き換えられなくても動作に影響なし */ }
    }
    return cached;
  }

  window.OBAKE = { GHOSTS, MAX_DANGER, get, getFound, markFound, resetFound, pickRandom, currentId };

  // ---------- 調査ボタン（中央の魂）：押すたびにオバケを抽選して search.html へ ----------
  document.querySelectorAll('a.nav_soul').forEach((a) => {
    a.href = 'search.html?g=' + pickRandom();
    a.addEventListener('click', (e) => {
      e.preventDefault();
      location.href = 'search.html?g=' + pickRandom();
    });
  });

  // ---------- search / scan 画面：画像と結果カードを差し替え ----------
  const imgTargets = document.querySelectorAll('img[data-ghost]');
  const fieldTargets = document.querySelectorAll('[data-ghost-field]');
  if (!imgTargets.length && !fieldTargets.length) return;

  const g = get(currentId());

  // data-ghost="search" → img/search_ghostNN.png ／ data-ghost="scan" → img/scan_ghostNN.png
  imgTargets.forEach((img) => {
    img.src = `img/${img.dataset.ghost}_ghost${g.id}.png`;
  });

  // スキャン画面のマスク（オバケの形にビーム色を重ねる演出）も同じオバケに
  const stage = document.getElementById('scan_stage');
  if (stage) {
    const abs = (p) => new URL(p, location.href).href;
    stage.style.setProperty('--mask-shadow', `url("${abs(`img/search_ghost${g.id}.png`)}")`);
    stage.style.setProperty('--mask-real', `url("${abs(`img/scan_ghost${g.id}.png`)}")`);
  }

  // 結果カードの文言
  fieldTargets.forEach((el) => {
    const f = el.dataset.ghostField;
    if (f === 'meter') {
      el.setAttribute('aria-label', `危険度レベル ${g.danger}/${MAX_DANGER}`);
      el.innerHTML = Array.from({ length: MAX_DANGER }, (_, n) =>
        `<i${n < g.danger ? ' class="is-active"' : ''}></i>`).join('');
    } else if (f === 'desc') {
      el.replaceChildren();
      g.desc.split('\n').forEach((line, n) => {
        if (n) el.appendChild(document.createElement('br'));
        el.appendChild(document.createTextNode(line));
      });
    } else if (g[f] !== undefined) {
      el.textContent = g[f];
    }
  });

  // オバケごとのテーマ色をCSS変数へ反映（search / scan の光彩に使用）
  [
    document.body,
    document.getElementById('ar_ghost_layer'),
    document.getElementById('shutter_fx'),
    document.getElementById('scan_stage'),
  ].filter(Boolean).forEach((el) => el.style.setProperty('--ghost-color', g.color));
})();