// ------------------------------------------------
// 図鑑画面:一覧表示と詳細シート
//  - オバケのデータは js/ghosts.js（全画面共通）を参照
//  - 発見済みは localStorage('obakeFound')。スキャン結果が出た時点で app.js が登録する
//  - ?new=02 で来ると、そのカードに NEW を付けて位置までスクロール
//  - ?demo=all を付けると全員を発見済み表示（確認用・保存はしない）
// ------------------------------------------------
(function initZukan() {
  const grid = document.getElementById('zk_grid');
  if (!grid) return; // zukan.html 以外では何もしない

  const { GHOSTS, MAX_DANGER } = window.OBAKE;
  const params = new URLSearchParams(location.search);
  const newId = params.get('new');
  const found = new Set(params.has('demo') ? GHOSTS.map((g) => g.id) : window.OBAKE.getFound());
  const isFound = (g) => found.has(g.id);

  // ---------------- 一覧 ----------------
  const pct = (lv) => (lv / MAX_DANGER * 100).toFixed(2) + '%';

  grid.innerHTML = GHOSTS.map((g, i) => {
    const f = isFound(g);
    return `
      <li>
        <button type="button" class="zk_card${f ? '' : ' is-locked'}" data-index="${i}"
                style="--gc:${g.color}; --d:${-(i * 0.9).toFixed(1)}s"
                aria-label="${f ? g.name : '未発見のオバケ'} No.${g.no}">
          <span class="zk_no">No.${g.no}</span>
          ${f && g.id === newId ? '<span class="zk_new">NEW</span>' : ''}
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

  // 1体も見つけていない時の案内
  document.getElementById('zk_empty').hidden = foundCount > 0;

  // 登録直後：NEWのカードを画面中央へ。再読み込みでは出さない
  if (newId) {
    const target = grid.querySelector(`.zk_card[data-index="${GHOSTS.findIndex((g) => g.id === newId)}"]`);
    if (target) setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
    history.replaceState(null, '', location.pathname);
  }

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
    els.no.textContent = `No.${g.no}`;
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

  // ---------------- リセット（はじめから探し直す） ----------------
  const dialog = document.getElementById('zk_dialog');
  const resetBtn = document.getElementById('zk_reset');
  const cancelBtn = document.getElementById('zk_dlg_cancel');

  function openDialog() {
    dialog.hidden = false;
    void dialog.offsetWidth;
    dialog.classList.add('is-open');
    background.forEach((el) => { if (el) el.inert = true; });
    cancelBtn.focus({ preventScroll: true }); // 誤タップ防止：最初のフォーカスは「キャンセル」
  }

  function closeDialog() {
    dialog.classList.remove('is-open');
    background.forEach((el) => { if (el) el.inert = false; });
    setTimeout(() => { dialog.hidden = true; }, 250);
    resetBtn.focus({ preventScroll: true });
  }

  resetBtn.addEventListener('click', openDialog);
  cancelBtn.addEventListener('click', closeDialog);
  dialog.querySelector('[data-dlg-close]').addEventListener('click', closeDialog);
  document.getElementById('zk_dlg_ok').addEventListener('click', () => {
    window.OBAKE.resetFound();
    location.replace('zukan.html'); // 読み直して「0/6・未発見」の状態に戻す
  });
  document.addEventListener('keydown', (e) => {
    if (!dialog.hidden && e.key === 'Escape') closeDialog();
  });
})();