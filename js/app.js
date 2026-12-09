// Service Worker を登録してPWA機能を有効にします。
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      console.log('Service Worker registered.');
    } catch (error) {
      console.error('Service Worker registration failed:', error);
    }
  });
}

// ------------------------------------------------
// サーチ画面:外カメラを起動して背景に表示
// ------------------------------------------------
(function initCamera() {
  const video = document.getElementById('camera');
  if (!video) return; // search.html 以外では何もしない

  const errorBox = document.getElementById('camera_error');
  let stream = null;

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('このブラウザではカメラを利用できません。HTTPSで開いているか確認してください。');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' }, // 外カメラ
          width: { ideal: 1280 },
          height: { ideal: 1920 }
        },
        audio: false
      });
      video.srcObject = stream;
      await video.play();
      if (errorBox) errorBox.hidden = true;
    } catch (error) {
      console.error('Camera error:', error);
      if (error.name === 'NotAllowedError') {
        showError('カメラの使用が許可されていません。ブラウザの設定で許可してください。');
      } else {
        showError('カメラを起動できませんでした。');
      }
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
      video.srcObject = null;
    }
  }

  startCamera();

  // 画面を離れる/バックグラウンドではカメラを停止、戻ったら再開
  window.addEventListener('pagehide', stopCamera);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
    else if (!stream) startCamera();
  });
})();

// ------------------------------------------------
// サーチ画面:3ページ構成の操作ガイドオーバーレイ
// ------------------------------------------------
(function initSearchTutorial() {
  const overlay = document.getElementById('tutorial_overlay');
  if (!overlay) return; // search.html 以外では何もしない

  const stepNumEl = document.getElementById('tutorial_step_num');
  const imgEl = document.getElementById('tutorial_img');
  const textEl = document.getElementById('tutorial_text');
  const prevBtn = document.getElementById('tutorial_prev');
  const nextBtn = document.getElementById('tutorial_next');
  const nextBtnLabel = nextBtn ? nextBtn.querySelector('span') : null;

  const steps = [
    {
      step: 1,
      img: 'img/tutorial_step1.png',
      alt: '端末を持って会場内を見渡しているイラスト',
      html: '端末を持って<span class="tutorial_highlight">会場内を見渡して</span>みよう！',
      buttonText: '次へ'
    },
    {
      step: 2,
      img: 'img/tutorial_step2.png',
      alt: '怪しいカゲを照準に合わせるイラスト',
      html: '怪しいカゲを見つけたら<span class="tutorial_highlight">照準に合わせて</span>みよう！',
      buttonText: '次へ'
    },
    {
      step: 3,
      img: 'img/tutorial_step3.png',
      alt: 'シャッターボタンを押して撮影するイラスト',
      html: '画面下のボタンで<span class="tutorial_highlight">オバケを撮影</span>しよう！',
      buttonText: '始める'
    }
  ];

  let currentIndex = 0;

  function renderStep(index) {
    const item = steps[index];
    if (!item) return;
    if (stepNumEl) stepNumEl.textContent = String(item.step);
    if (imgEl) {
      imgEl.src = item.img;
      imgEl.alt = item.alt;
    }
    if (textEl) textEl.innerHTML = item.html;
    if (nextBtnLabel) nextBtnLabel.textContent = item.buttonText;
    if (prevBtn) prevBtn.hidden = index === 0;
  }

  function closeTutorial() {
    overlay.hidden = true;
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (currentIndex > 0) {
        currentIndex -= 1;
        renderStep(currentIndex);
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (currentIndex < steps.length - 1) {
        currentIndex += 1;
        renderStep(currentIndex);
      } else {
        closeTutorial();
      }
    });
  }

  renderStep(0);
})();