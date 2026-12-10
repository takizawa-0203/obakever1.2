// ------------------------------------------------
// フォント(sicprintempspetit)の読み込み完了を待つ
//  - 画面にある文字に必要な分だけを先に取得させる
//  - 4秒待っても届かなければ待たずに表示（フォントは届き次第あとから反映）
// ------------------------------------------------
const fontReady = (function waitForFont() {
  const root = document.documentElement;
  const done = () => root.classList.remove('font-loading');

  if (!document.fonts || !document.fonts.load) {
    done();
    return Promise.resolve();
  }

  const text = document.body ? document.body.textContent : '';
  const loading = Promise.all([
    document.fonts.load('400 1em sicprintempspetit', text),
    document.fonts.load('600 1em sicprintempspetit', text),
    document.fonts.load('800 1em sicprintempspetit', text)
  ]).catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(resolve, 4000));

  return Promise.race([loading, timeout]).then(done);
})();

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
// サーチ画面:ARオバケの不安定な左右揺れ＋ジャイロ連動（床リング連動）
// ------------------------------------------------
const arGhostController = (function initArGhost() {
  const layer = document.getElementById('ar_ghost_layer');
  if (!layer) {
    return {
      requestGyroPermission: async () => false,
      startSway: () => {},
      stopSway: () => {}
    };
  }

  const swayEl = layer.querySelector('.ar_ghost_sway') || layer.querySelector('.ar_ghost_img');
  const floorRingEl = layer.querySelector('.ar_floor_ring');
  if (!swayEl) {
    return {
      requestGyroPermission: async () => false,
      startSway: () => {},
      stopSway: () => {}
    };
  }

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let rafId = null;
  let startTime = null;
  let isListeningGyro = false;

  // 基準角度（最初に取得した傾きをゼロ基準にする）
  let baseBeta = null;
  let baseGamma = null;

  // 目標オフセットと現在のスムーズ追従オフセット（px）
  let targetGyroX = 0;
  let targetGyroY = 0;
  let currentGyroX = 0;
  let currentGyroY = 0;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function handleDeviceOrientation(event) {
    if (event.gamma === null || event.beta === null) return;

    if (baseGamma === null) baseGamma = event.gamma;
    if (baseBeta === null) baseBeta = event.beta;

    const deltaGamma = clamp(event.gamma - baseGamma, -35, 35);
    const deltaBeta = clamp(event.beta - baseBeta, -25, 25);

    // 端末を右に傾けたらオバケ・床リングは左へ流れ、空間の奥行き感を出す
    targetGyroX = -(deltaGamma / 35) * 48; // 最大 ±48px
    targetGyroY = -(deltaBeta / 25) * 28;  // 最大 ±28px
  }

  function bindOrientationListener() {
    if (isListeningGyro) return;
    window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
    isListeningGyro = true;
  }

  async function requestGyroPermission() {
    if (prefersReducedMotion || typeof window.DeviceOrientationEvent === 'undefined') {
      return false;
    }

    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const permissionState = await DeviceOrientationEvent.requestPermission();
        if (permissionState === 'granted') {
          baseBeta = null;
          baseGamma = null;
          bindOrientationListener();
          return true;
        }
        return false;
      } catch (error) {
        console.warn('DeviceOrientation permission error:', error);
        return false;
      }
    }

    baseBeta = null;
    baseGamma = null;
    bindOrientationListener();
    return true;
  }
function updateSway(timestamp) {
    if (!layer.classList.contains('is-active')) {
      rafId = null;
      return;
    }

    if (startTime === null) startTime = timestamp;
    const elapsed = (timestamp - startTime) / 1000;

    // オバケの不安定な左右揺れ＋わずかな上下浮遊・傾き
    const slowWave = Math.sin(elapsed * 1.45) * 14;
    const midFlutter = Math.sin(elapsed * 3.1 + 0.8) * 6.5;
    const jitter = Math.sin(elapsed * 7.7) * Math.max(0, Math.sin(elapsed * 0.9)) * 2.5;

    const swayX = slowWave + midFlutter + jitter;
    const swayY = Math.cos(elapsed * 2.2) * 5 + Math.sin(elapsed * 4.6) * 1.8;
    const rotate = (slowWave * 0.26) + (midFlutter * 0.35);

    // ジャイロ値をなめらかに追従
    currentGyroX += (targetGyroX - currentGyroX) * 0.1;
    currentGyroY += (targetGyroY - currentGyroY) * 0.1;

    const totalX = swayX + currentGyroX;
    const totalY = swayY + currentGyroY;

    // 中央基準の translate(-50%, -50%) を維持したまま揺れとジャイロを適用
    swayEl.style.transform = `translate(-50%, -50%) translate3d(${totalX.toFixed(2)}px, ${totalY.toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg)`;

    // 床リングも同様に中央基準を維持
    if (floorRingEl) {
      const floorX = (currentGyroX * 0.68) + (slowWave * 0.25);
      const floorY = (currentGyroY * 0.68);
      floorRingEl.style.transform = `translate(calc(-50% + ${floorX.toFixed(2)}px), calc(-50% + ${floorY.toFixed(2)}px)) scaleY(0.28)`;
    }

    rafId = requestAnimationFrame(updateSway);
  }

  function startSway() {
    if (prefersReducedMotion) {
      swayEl.style.transform = 'translate(-50%, -50%) rotate(0deg)';
      if (floorRingEl) {
        floorRingEl.style.transform = 'translate(-50%, -50%) scaleY(0.28)';
      }
      return;
    }
    if (rafId !== null) return;
    startTime = null;
    rafId = requestAnimationFrame(updateSway);
  }

  function stopSway() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    startTime = null;
    currentGyroX = 0;
    currentGyroY = 0;
    swayEl.style.transform = '';
    if (floorRingEl) {
      floorRingEl.style.transform = '';
    }
  }

  const observer = new MutationObserver(() => {
    if (layer.classList.contains('is-active')) {
      startSway();
    } else {
      stopSway();
    }
  });

  observer.observe(layer, { attributes: true, attributeFilter: ['class'] });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopSway();
    } else if (layer.classList.contains('is-active')) {
      startSway();
    }
  });

  return {
    requestGyroPermission,
    startSway,
    stopSway
  };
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

  // セリフ吹き出し関連の要素
  const voiceContent = document.querySelector('.voice_content');
  const searchTextEl = document.getElementById('search_text');
  const originalVoiceHtml = searchTextEl ? searchTextEl.innerHTML : '';

  // ARオバケ表示レイヤー
  const arGhostLayer = document.getElementById('ar_ghost_layer');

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
      html: '<span class="tutorial_highlight">あやしいカゲ</span>を発見したら撮影しよう！',
      buttonText: '次へ'
    },
    {
      step: 3,
      img: 'img/tutorial_step3.png',
      alt: 'シャッターボタンを押して撮影するイラスト',
      html: 'スキャンして<span class="tutorial_highlight">研究所に報告</span>しよう！',
      buttonText: '閉じる'
    }
  ];

  let currentIndex = 0;
  let showTimer = null;
  let typingTimer = null;
  let hideTimer = null;
  let arSpawnTimer = null;
  let rafId = null;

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

  function clearVoiceTimers() {
    if (showTimer) {
      clearTimeout(showTimer);
      showTimer = null;
    }
    if (typingTimer) {
      clearTimeout(typingTimer);
      typingTimer = null;
    }
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (arSpawnTimer) {
      clearTimeout(arSpawnTimer);
      arSpawnTimer = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function resetArGhost() {
    if (arSpawnTimer) {
      clearTimeout(arSpawnTimer);
      arSpawnTimer = null;
    }
    if (arGhostLayer) {
      arGhostLayer.classList.remove('is-active');
    }
  }

  // .voice_content が消えた15秒後にARオバケを表示
  function scheduleArGhostAfterVoiceHide() {
    if (arSpawnTimer) {
      clearTimeout(arSpawnTimer);
      arSpawnTimer = null;
    }
    arSpawnTimer = setTimeout(() => {
      if (arGhostLayer) {
        arGhostLayer.classList.add('is-active');
      }
    }, 8500);
  }

  // HTMLタグ（<span class="search_highlight">や<br>）を維持したまま1文字ずつspan化
  function prepareChars(sourceNode, targetParent) {
    sourceNode.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        Array.from(node.textContent).forEach((char) => {
          const span = document.createElement('span');
          span.className = 'char';
          span.textContent = char;
          targetParent.appendChild(span);
        });
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') {
          targetParent.appendChild(document.createElement('br'));
        } else {
          const clone = node.cloneNode(false);
          targetParent.appendChild(clone);
          prepareChars(node, clone);
        }
      }
    });
  }

  // 1秒後に0.8秒でふわっと表示 → 1文字ずつタイピング → 打ち終わりから6秒後に非表示 → その15秒後にオバケ表示
  function playVoiceMessage() {
    if (!voiceContent || !searchTextEl) return;

    clearVoiceTimers();
    resetArGhost();
    voiceContent.classList.remove('is-visible');

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = originalVoiceHtml;

    const fragment = document.createDocumentFragment();
    prepareChars(tempDiv, fragment);

    searchTextEl.innerHTML = '';
    searchTextEl.appendChild(fragment);

    const charEls = Array.from(searchTextEl.querySelectorAll('.char'));

    let index = 0;
    const typingSpeed = 95; // 1文字あたりのタイピング間隔（ms）

    function typeChar() {
      if (index < charEls.length) {
        charEls[index].classList.add('is-shown');
        index += 1;
        typingTimer = setTimeout(typeChar, typingSpeed);
      } else {
        // すべて打ち終わったら6秒後にふわっと消す
        hideTimer = setTimeout(() => {
          voiceContent.classList.remove('is-visible');
          scheduleArGhostAfterVoiceHide();
        }, 6000);
      }
    }

    // 1秒後にふわっと表示を開始し、0.8秒かけて表示しきったあとにタイピング開始
    showTimer = setTimeout(() => {
      voiceContent.classList.add('is-visible');
      typingTimer = setTimeout(() => {
        rafId = requestAnimationFrame(typeChar);
      }, 800);
    }, 1000);
  }

  async function closeTutorial() {
    await arGhostController.requestGyroPermission();
    overlay.hidden = true;
    playVoiceMessage();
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

// ------------------------------------------------
// ホーム画面:吹き出しのセリフを1文字ずつタイピング風に表示
// ------------------------------------------------
(function initHomeBubbleTyping() {
  const textEl = document.querySelector('.home_bubble_text');
  if (!textEl) return; // home.html 以外では何もしない

  const startDelay = 800;   // 表示開始までの待ち時間（ms）
  const typingSpeed = 95;   // 1文字あたりのタイピング間隔（ms）
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // HTMLタグ（<span>や<br>）を維持したまま1文字ずつspan化
  function prepareChars(sourceNode, targetParent) {
    sourceNode.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        Array.from(node.textContent).forEach((char) => {
          const span = document.createElement('span');
          span.className = 'char';
          span.textContent = char;
          targetParent.appendChild(span);
        });
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') {
          targetParent.appendChild(document.createElement('br'));
        } else {
          const clone = node.cloneNode(false);
          targetParent.appendChild(clone);
          prepareChars(node, clone);
        }
      }
    });
  }

  const source = document.createElement('div');
  source.innerHTML = textEl.innerHTML;

  const fragment = document.createDocumentFragment();
  prepareChars(source, fragment);

  textEl.innerHTML = '';
  textEl.appendChild(fragment);

  const charEls = Array.from(textEl.querySelectorAll('.char'));

  // 動きを減らす設定の場合は、タイピングせず最初から全文表示
  if (prefersReducedMotion) {
    charEls.forEach((el) => el.classList.add('is-shown'));
    return;
  }

  let index = 0;
  let timer = null;

  function typeChar() {
    if (index >= charEls.length) {
      timer = null;
      return;
    }
    charEls[index].classList.add('is-shown');
    index += 1;
    timer = setTimeout(typeChar, typingSpeed);
  }

  function start() {
    timer = setTimeout(typeChar, startDelay);
  }

  // フォントが表示できる状態になってからタイピング開始
  fontReady.then(start);

  // 画面を離れた/戻ったときに止まったままにならないよう、未完了なら続きから再開
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    } else if (!timer && index < charEls.length) {
      timer = setTimeout(typeChar, typingSpeed);
    }
  });
})();