// ------------------------------------------------
// 図鑑画面:一覧表示と詳細シート
//  - 文言・危険度・テーマ色は GHOSTS を編集するだけで変更できます
//  - 発見済みの管理は localStorage('obakeFound') の配列(例: ['02','05'])
// ------------------------------------------------
(function initZukan() {
  const grid = document.getElementById('zk_grid');
  if (!grid) return; // zukan.html 以外では何もしない

  // ▼オバケ6体（※生前・死因・説明文は仮。差し替えてください）
  const GHOSTS = [
    { id: '01', code: 'G-FN01', name: '楽のオバケ', color: '#9BE82F', danger: 3,
      before: 'アヒル', cause: '充電切れ',
      desc: 'ゲームが大好きで、画面の向こうで\n今も遊び続けている。\n勝っても負けても楽しそう。' },
    { id: '02', code: 'G-JY01', name: '喜のオバケ', color: '#FF7A00', danger: 6,
      before: 'ブリアード', cause: '老衰',
      desc: '生前の大好きな飼い主を忘れられず、\n今も探し続けている。\n温厚で人懐っこい性格。' },
    { id: '03', code: 'G-LV01', name: '愛のオバケ', color: '#FF5C85', danger: 2,
      before: 'カンガルー', cause: '寝不足',
      desc: '我が子を抱いたまま、\n今も寝かしつけの時間を探している。\n世話焼きで面倒見がいい。' },
    { id: '04', code: 'G-AG01', name: '怒のオバケ', color: '#E0332B', danger: 13,
      before: 'ヤギ', cause: '過労',
      desc: '終わらない仕事への怒りが\n成仏を許さない。\n眼鏡の奥の目は、まったく笑っていない。' },
    { id: '05', code: 'G-SD01', name: '哀のオバケ', color: '#3B82F6', danger: 5,
      before: 'イルカ', cause: '溺死',
      desc: '泳げないのに海へ来てしまった。\nいつも涙目で、浮き輪を手放せない。' },
    { id: '06', code: 'G-HB01', name: '恋のオバケ', color: '#8A3FE0', danger: 9,
      before: 'ウサギ', cause: '失恋',
      desc: '届かなかった想いを抱えたまま、\n黒い花を握りしめている。\nさみしがり屋で、泣き虫。' },
  ];
  const MAX_DANGER = 15;

  // ▼デザイン確認用の初期状態。本番は [] にすると全て「未発見」から始まります
  const DEFAULT_FOUND = ['01', '02', '03', '05'];

  function loadFound() {
    try {
      const raw = localStorage.getItem('obakeFound');
      if (raw) return JSON.parse(raw);
    } catch (e) { /* 保存できない環境では初期状態を使う */ }
    return DEFAULT_FOUND.slice();
  }
  const found = new Set(loadFound());
  const isFound = (g) => found.has(g.id);

  // ---------------- 一覧 ----------------
  const pct = (lv) => (lv / MAX_DANGER * 100).toFixed(2) + '%';

  grid.innerHTML = GHOSTS.map((g, i) => {
    const f = isFound(g);
    return `
      <li>
        <button type="button" class="zk_card${f ? '' : ' is-locked'}" data-index="${i}"
                style="--gc:${g.color}; --d:${-(i * 0.9).toFixed(1)}s"
                aria-label="${f ? g.name : '未発見のオバケ'} No.${g.id}">
          <span class="zk_no">No.${g.id}</span>
          <span class="zk_stage"><img src="img/zukan_ghost${g.id}.png" alt="" loading="lazy" decoding="async"></span>
          <span class="zk_name">${f ? g.name : '？？？'}</span>
          ${f
            ? `<span class="zk_danger">危険度<span class="zk_mini" style="--lv:${pct(g.danger)}"></span></span>`
            : `<span class="zk_unknown">未発見</span>`}
        </button>
      </li>`;
  }).join('');

  // 発見数
  const foundCount = GHOSTS.filter(isFound).length;
  document.getElementById('zk_found').textContent = foundCount;
  document.getElementById('zk_total').textContent = GHOSTS.length;
  document.getElementById('zk_pips').innerHTML =
    GHOSTS.map((g) => `<i${isFound(g) ? ' class="is-on"' : ''}></i>`).join('');

  // ---------------- 詳細シート ----------------
  const sheet = document.getElementById('zk_sheet');
  const els = {
    img: document.getElementById('zk_d_img'),
    no: document.querySelector('#zk_d_no span'),
    name: document.getElementById('zk_d_name'),
    meter: document.getElementById('zk_d_meter'),
    id: document.getElementById('zk_d_id'),
    before: document.getElementById('zk_d_before'),
    cause: document.getElementById('zk_d_cause'),
    desc: document.getElementById('zk_d_desc'),
    go: document.getElementById('zk_go'),
    close: document.getElementById('zk_close'),
    stage: document.getElementById('zk_d_stage'),
  };
  const background = [document.querySelector('.zukan_header'), document.getElementById('zk_main')];

  let current = 0;
  let lastTrigger = null;

  function fill(index, dir) {
    const g = GHOSTS[index];
    const f = isFound(g);
    current = index;

    sheet.style.setProperty('--gc', f ? g.color : '#8E93C9');
    els.img.src = `img/zukan_ghost${g.id}.png`;
    els.img.alt = f ? g.name : '未発見のオバケのシルエット';
    els.img.classList.toggle('is-locked', !f);
    els.no.textContent = `No.${g.id}`;
    els.name.textContent = f ? g.name : '？？？';

    els.meter.setAttribute('aria-label', f ? `危険度レベル ${g.danger}/${MAX_DANGER}` : '危険度 不明');
    els.meter.innerHTML = Array.from({ length: MAX_DANGER }, (_, n) =>
      `<i${f && n < g.danger ? ' class="is-active"' : ''}></i>`).join('');

    els.id.textContent = f ? g.code : '？？？？';
    els.before.textContent = f ? g.before : '？？？';
    els.cause.textContent = f ? g.cause : '？？？';

    els.desc.replaceChildren();
    const lines = f ? g.desc.split('\n') : ['まだ姿を見たことがない。', '調査に出て、あやしいカゲを探そう。'];
    lines.forEach((line, n) => {
      if (n) els.desc.appendChild(document.createElement('br'));
      els.desc.appendChild(document.createTextNode(line));
    });
    els.go.hidden = f;

    // 切り替え時はオバケを横から入れ替える
    els.img.classList.remove('swap-next', 'swap-prev');
    if (dir) {
      void els.img.offsetWidth; // アニメーションを再始動
      els.img.classList.add(dir > 0 ? 'swap-next' : 'swap-prev');
    }
  }

  function open(index, trigger) {
    lastTrigger = trigger || null;
    fill(index, 0);
    sheet.hidden = false;
    void sheet.offsetWidth;
    sheet.classList.add('is-open');
    background.forEach((el) => { if (el) el.inert = true; });
    els.close.focus({ preventScroll: true });
  }

  function close() {
    sheet.classList.remove('is-open');
    background.forEach((el) => { if (el) el.inert = false; });
    setTimeout(() => { sheet.hidden = true; }, 300);
    if (lastTrigger) lastTrigger.focus({ preventScroll: true });
  }

  function step(dir) {
    fill((current + dir + GHOSTS.length) % GHOSTS.length, dir);
  }

  grid.addEventListener('click', (e) => {
    const card = e.target.closest('.zk_card');
    if (card) open(Number(card.dataset.index), card);
  });

  els.close.addEventListener('click', close);
  sheet.querySelector('[data-close]').addEventListener('click', close);
  document.getElementById('zk_prev').addEventListener('click', () => step(-1));
  document.getElementById('zk_next').addEventListener('click', () => step(1));

  document.addEventListener('keydown', (e) => {
    if (sheet.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  // 左右スワイプで前後のオバケへ
  let startX = null;
  els.stage.addEventListener('pointerdown', (e) => { startX = e.clientX; });
  els.stage.addEventListener('pointerup', (e) => {
    if (startX === null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  });
  els.stage.addEventListener('pointercancel', () => { startX = null; });
})();
