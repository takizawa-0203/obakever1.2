// ------------------------------------------------
// フォント(sicprintempspetit)の読み込み完了を待つ
//  - 各HTMLの <head> で用意した Promise（Adobe Fonts の active/inactive で解決、5秒で強制解決）
// ------------------------------------------------
const fontReady = window.fontReady || Promise.resolve();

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
// サーチ画面:3ページ構成の操作ガイドオーバーレイ＆シャッター遷移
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

  // シャッターボタン・演出オーバーレイ・遷移先URL
  const shutterBtn = document.getElementById('shutter');
  const shutterFx = document.getElementById('shutter_fx');
  const LAB_PAGE_URL = 'scan.html?g=' + (window.OBAKE ? window.OBAKE.currentId() : '02');
  const sendBtn = document.getElementById('shutter_next_btn');
  const cameraVideo = document.getElementById('camera');
  const resultPhoto = document.getElementById('result_photo');
  let isSending = false;

  // シャッターを押した瞬間のカメラ映像を、結果カードの写真（canvas）に描き写す
  function captureResultPhoto() {
    if (!resultPhoto || !cameraVideo || !cameraVideo.videoWidth) return;
    try {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(resultPhoto.offsetWidth * dpr));
      const ch = Math.max(1, Math.round(resultPhoto.offsetHeight * dpr));
      resultPhoto.width = cw;
      resultPhoto.height = ch;
      const vw = cameraVideo.videoWidth;
      const vh = cameraVideo.videoHeight;
      // object-fit: cover と同じ要領で、中央を切り出して枠いっぱいに描く
      const s = Math.max(cw / vw, ch / vh);
      const sw = cw / s;
      const sh = ch / s;
      resultPhoto.getContext('2d').drawImage(cameraVideo, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, cw, ch);
    } catch (e) { /* 描けなくても演出は続ける（写真は暗い背景のまま） */ }
  }

  // 撮影日をカード下部に入れる（例：2026.12.13）
  const CAPTURE_NO = 1; // カードの通し番号（現在は固定。No.001）
  const cardDate = document.getElementById('card_date');
  function setCardDate() {
    if (!cardDate) return;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
    cardDate.textContent = 'No.' + String(CAPTURE_NO).padStart(3, '0') + '/' + ymd;
    cardDate.setAttribute('datetime', d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()));
  }

  // シャッター音（Web Audio で合成。音を出したくない場合は false に）
  const SHUTTER_SOUND = true;
  let audioCtx = null;
  function playShutterSound() {
    if (!SHUTTER_SOUND) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const ctx = audioCtx;
      const now = ctx.currentTime;
      const click = (t, freq, vol) => {
        const len = Math.floor(ctx.sampleRate * 0.05);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = 0.9;
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        src.connect(bp); bp.connect(g); g.connect(ctx.destination);
        src.start(t);

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(60, t + 0.04);
        const og = ctx.createGain();
        og.gain.setValueAtTime(vol * 0.8, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(og); og.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.06);
      };
      click(now + 0.2, 3200, 0.5);  // 羽根が閉じる「カッ」
      click(now + 0.38, 2200, 0.4);  // 羽根が開く「シャッ」
    } catch (e) { /* 音が出せなくても演出は続ける */ }
  }

  // セリフ吹き出し・ミッション札関連の要素
  const voiceContent = document.querySelector('.voice_content');
  const searchTextEl = document.getElementById('search_text');
  const originalVoiceHtml = searchTextEl ? searchTextEl.innerHTML : '';
  const spottedVoiceHtml = '<span class="search_highlight">カゲ</span>が見えた！撮影して！';

  const missionEl = document.querySelector('.search_mission');
  const missionTextEl = document.querySelector('.search_mission_text');
  const originalMissionHtml = missionTextEl ? missionTextEl.innerHTML : '';
  const spottedMissionHtml = '<small>MISSION</small>あやしいカゲを撮影';

  // ARオバケ表示レイヤー
  const arGhostLayer = document.getElementById('ar_ghost_layer');

  const steps = [
    {
      step: 1,
      img: 'img/tutorial_step1.webp',
      alt: '端末を持って会場内を見渡しているイラスト',
      html: '端末を持って<span class="tutorial_highlight">会場内を見渡して</span>みよう！',
      buttonText: '次へ'
    },
    {
      step: 2,
      img: 'img/tutorial_step2.webp',
      alt: '怪しいカゲを照準に合わせるイラスト',
      html: '<span class="tutorial_highlight">あやしいカゲ</span>を発見したら撮影しよう！',
      buttonText: '次へ'
    },
    {
      step: 3,
      img: 'img/tutorial_step3.webp',
      alt: 'シャッターボタンを押して撮影するイラスト',
      html: 'スキャンして<span class="tutorial_highlight">研究所に報告</span>しよう！',
      buttonText: '閉じる'
    }
  ];

  const typingSpeed = 65;                  // 1文字あたりのタイピング間隔（ms）
  const bubbleFadeInWait = 800;            // 吹き出しフェードイン完了を待つ時間（ms）
  const hideAfterFinishMs = 5500;          // 打ち終わりからフェードアウトまでの待ち時間（ms）
  const spottedDelayMs = 1500;             // 影が見えてからセリフ表示開始までの待ち時間（ms）
  const missionHideAfterSpottedMs = 1000;  // 影が見えてからはじめのミッション札を消すまでの待ち時間（ms）

  let currentIndex = 0;
  let showTimer = null;
  let typingTimer = null;
  let hideTimer = null;
  let arSpawnTimer = null;
  let spottedVoiceTimer = null;
  let missionHideTimer = null;
  let missionSlideTimer = null;
  let rafId = null;
  let isCapturing = false;

  // シャッターボタンの状態切り替え（'disabled': グレーアウト / 'spotted': 元の色に戻して発光）
  function setShutterState(state) {
    if (!shutterBtn) return;
    shutterBtn.classList.remove('is-disabled', 'is-spotted');
    if (state === 'disabled') {
      shutterBtn.classList.add('is-disabled');
      shutterBtn.setAttribute('aria-disabled', 'true');
    } else if (state === 'spotted') {
      shutterBtn.classList.add('is-spotted');
      shutterBtn.removeAttribute('aria-disabled');
    } else {
      shutterBtn.removeAttribute('aria-disabled');
    }
  }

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
    if (spottedVoiceTimer) {
      clearTimeout(spottedVoiceTimer);
      spottedVoiceTimer = null;
    }
    if (missionHideTimer) {
      clearTimeout(missionHideTimer);
      missionHideTimer = null;
    }
    if (missionSlideTimer) {
      clearTimeout(missionSlideTimer);
      missionSlideTimer = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // ミッション札を右からスライド＆フェードインさせる
  function slideInMission(nextHtml) {
    if (!missionEl) return;
    if (missionTextEl && typeof nextHtml === 'string') {
      missionTextEl.innerHTML = nextHtml;
    }
    void missionEl.offsetWidth;
    missionEl.classList.add('is-slide-in');
  }

  // ミッション札を右へスライド＆フェードアウトさせる
  function slideOutMission() {
    if (!missionEl) return;
    missionEl.classList.remove('is-slide-in');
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

  // 吹き出しをフェードインさせたあと、1文字ずつタイピングし、打ち終わりから一定時間後にフェードアウト
  function runTypedMessage(htmlContent, { onThreeQuarter, onFinished } = {}) {
    if (!voiceContent || !searchTextEl) return;

    if (typingTimer) {
      clearTimeout(typingTimer);
      typingTimer = null;
    }
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlContent;

    const fragment = document.createDocumentFragment();
    prepareChars(tempDiv, fragment);

    searchTextEl.innerHTML = '';
    searchTextEl.appendChild(fragment);

    const charEls = Array.from(searchTextEl.querySelectorAll('.char'));
    const threeQuarterIndex = Math.ceil((charEls.length * 3) / 4);
    let threeQuarterTriggered = false;
    let index = 0;

    function typeChar() {
      if (index < charEls.length) {
        charEls[index].classList.add('is-shown');
        index += 1;

        if (!threeQuarterTriggered && index >= threeQuarterIndex) {
          threeQuarterTriggered = true;
          if (typeof onThreeQuarter === 'function') {
            onThreeQuarter();
          }
        }

        typingTimer = setTimeout(typeChar, typingSpeed);
      } else {
        hideTimer = setTimeout(() => {
          voiceContent.classList.remove('is-visible');
          if (typeof onFinished === 'function') {
            onFinished();
          }
        }, hideAfterFinishMs);
      }
    }

    voiceContent.classList.add('is-visible');
    typingTimer = setTimeout(() => {
      rafId = requestAnimationFrame(typeChar);
    }, bubbleFadeInWait);
  }

  // オバケの影が見えて1.5秒後にセリフをフェードイン → 文字が3/4見えたタイミングで新しいミッション札をスライドイン
  function startSpottedVoiceSequence() {
    if (!voiceContent || !searchTextEl) return;

    if (spottedVoiceTimer) {
      clearTimeout(spottedVoiceTimer);
      spottedVoiceTimer = null;
    }

    spottedVoiceTimer = setTimeout(() => {
      spottedVoiceTimer = null;
      voiceContent.classList.remove('is-visible');
      void voiceContent.offsetWidth;

      runTypedMessage(spottedVoiceHtml, {
        onThreeQuarter: () => {
          slideInMission(spottedMissionHtml);
        }
      });
    }, spottedDelayMs);
  }

  function resetArGhost() {
    if (arSpawnTimer) {
      clearTimeout(arSpawnTimer);
      arSpawnTimer = null;
    }
    if (spottedVoiceTimer) {
      clearTimeout(spottedVoiceTimer);
      spottedVoiceTimer = null;
    }
    if (missionHideTimer) {
      clearTimeout(missionHideTimer);
      missionHideTimer = null;
    }
    if (arGhostLayer) {
      arGhostLayer.classList.remove('is-active');
    }
    if (missionTextEl && originalMissionHtml) {
      missionTextEl.innerHTML = originalMissionHtml;
    }
    setShutterState('disabled');
  }

  // .voice_content が消えた8.5秒後にARオバケを表示し、シャッターボタンを元の色に戻して発光させる
  function scheduleArGhostAfterVoiceHide() {
    if (arSpawnTimer) {
      clearTimeout(arSpawnTimer);
      arSpawnTimer = null;
    }
    arSpawnTimer = setTimeout(() => {
      if (arGhostLayer) {
        arGhostLayer.classList.add('is-active');
      }
      setShutterState('spotted');
      if (missionHideTimer) {
        clearTimeout(missionHideTimer);
      }
      missionHideTimer = setTimeout(() => {
        missionHideTimer = null;
        slideOutMission();
      }, missionHideAfterSpottedMs);
      startSpottedVoiceSequence();
    }, 3500);
  }

  function playVoiceMessage() {
    if (!voiceContent || !searchTextEl) return;

    clearVoiceTimers();
    resetArGhost();
    voiceContent.classList.remove('is-visible');
    slideOutMission();

    // 0.3秒後にふわっと表示を開始し、表示から2.6秒後に最初のミッション札をスライドイン
    showTimer = setTimeout(() => {
      missionSlideTimer = setTimeout(() => {
        missionSlideTimer = null;
        slideInMission(originalMissionHtml);
      }, 1700);

      runTypedMessage(originalVoiceHtml, {
        onFinished: scheduleArGhostAfterVoiceHide
      });
    }, 300);
  }

  // 操作ガイドを見終えたかどうか（2回目以降の調査ではガイドを出さない）
  const TUTORIAL_SEEN_KEY = 'obakeTutorialSeen';
  function hasSeenTutorial() {
    try { return localStorage.getItem(TUTORIAL_SEEN_KEY) === '1'; } catch (e) { return false; }
  }
  function markTutorialSeen() {
    try { localStorage.setItem(TUTORIAL_SEEN_KEY, '1'); } catch (e) { /* 保存不可なら毎回表示 */ }
  }

  async function closeTutorial() {
    markTutorialSeen();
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

  // オバケの影が見えた後（.is-spotted 付与時）にシャッターを押したら演出と余韻を再生し、画面を止めて「研究所に送信」ボタンを表示
  if (shutterBtn) {
    shutterBtn.addEventListener('click', () => {
      if (!shutterBtn.classList.contains('is-spotted') || isCapturing) {
        return;
      }

      isCapturing = true;
      shutterBtn.classList.remove('is-spotted');

      clearVoiceTimers();
      if (voiceContent) {
        voiceContent.classList.remove('is-visible');
      }
      slideOutMission();

      captureResultPhoto();
      setCardDate();
      playShutterSound();

      if (shutterFx) {
        shutterFx.classList.remove('is-playing', 'is-captured', 'is-leaving');
        void shutterFx.offsetWidth;
        shutterFx.classList.add('is-playing');

        // 1. 羽根が閉じきった瞬間（約0.25秒）：カメラ映像とARオバケを止めて「写真」にする
        setTimeout(() => {
          if (cameraVideo) {
            cameraVideo.pause();
          }
          if (arGhostLayer) {
            arGhostLayer.classList.add('is-frozen');
          }
        }, 245);

        // 2. 羽根が開ききるころ（約0.68秒）：キャプチャ確定の演出へ
        setTimeout(() => {
          if (arGhostLayer) {
            arGhostLayer.classList.remove('is-active');
          }
          shutterFx.classList.add('is-captured');
          // キャプチャ確定画面では照準を消す
          document.body.classList.add('is-captured');
        }, 680);

        // 3. 余韻のあと「研究所に送信」ボタンを表示（画面はここで止まる）
        setTimeout(() => {
          shutterFx.classList.add('is-ready');
          if (sendBtn) {
            sendBtn.focus({ preventScroll: true });
          }
        }, 680 + 900);
      }
    });
  }

  // 「研究所に送信」ボタン：オバケが吸い込まれて消える → 濃紺（#2e3350）へフェード → scan.html へ遷移
  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      if (isSending) {
        return;
      }
      isSending = true;
      sendBtn.disabled = true;

      if (!shutterFx) {
        window.location.href = LAB_PAGE_URL;
        return;
      }

      // 1. オバケが吸い込まれて消える（0.52秒）
      shutterFx.classList.add('is-sending');

      // 2. 消えきってから濃紺へフェード
      setTimeout(() => {
        shutterFx.classList.add('is-leaving');
      }, 600);

      // 3. フェード完了後に scan.html へ遷移
      setTimeout(() => {
        window.location.href = LAB_PAGE_URL;
      }, 600 + 300);
    });
  }

  setShutterState('disabled');
  renderStep(0);

  // 2回目以降：ガイドは出さず、すぐに調査（セリフ → ARオバケ出現）を始める
  if (hasSeenTutorial()) {
    overlay.hidden = true;
    playVoiceMessage();

    // ジャイロの許可：iOSはタップ操作の中でしか尋ねられないので、最初のタップで一度だけ行う
    // （許可ダイアログが不要な端末では、そのまま有効にする）
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      document.addEventListener('pointerdown', () => {
        arGhostController.requestGyroPermission();
      }, { once: true });
    } else {
      arGhostController.requestGyroPermission();
    }
  }
})();

// ------------------------------------------------
// ホーム画面:吹き出しのセリフを1文字ずつタイピング風に表示
// ------------------------------------------------
(function initHomeBubbleTyping() {
  const textEl = document.querySelector('.home_bubble_text');
  if (!textEl) return; // home.html 以外では何もしない

  const startDelay = 200;   // 表示開始までの待ち時間（ms）
  const typingSpeed = 50;   // 1文字あたりのタイピング間隔（ms）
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

// ------------------------------------------------
// スキャン画面:転送 → スキャン(下→上) → 正体が現れる(上→下) → 現像完了
// ------------------------------------------------
(function initScan() {
  const stage = document.getElementById('scan_stage');
  const sendBtn = document.getElementById('scan_send_btn');
  if (!stage || !sendBtn) return; // scan.html 以外では何もしない

  const body = document.body;
  const line = stage.querySelector('.scan_line');
  const shadow = stage.querySelector('.scan_ghost_shadow');
  const real = stage.querySelector('.scan_ghost_real');
  const progressBox = document.querySelector('.scan_progress');
  const bar = document.getElementById('scan_bar');
  const status = document.getElementById('scan_status');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // タイムライン(ms)
  const T_APPEAR = 800;  // ビーム＋シルエット出現
  const T_UP = 3700;     // スキャンライン 下→上
  const T_HOLD = 270;    // 頂点で一瞬止まる
  const T_DOWN = 3700;   // スキャンライン 上→下（ここで正体が現れる）
  const T_SCAN = T_UP + T_HOLD + T_DOWN;

  // 進捗バーのセグメント
  const SEGMENTS = 20;
  const segs = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const seg = document.createElement('i');
    bar.appendChild(seg);
    segs.push(seg);
  }

  const easeInOut = (t) => 0.5 - Math.cos(Math.PI * t) / 2;

  function setProgress(ratio) {
    const on = Math.round(ratio * SEGMENTS);
    segs.forEach((seg, i) => seg.classList.toggle('is-on', i < on));
    bar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }

  // p: 0=下端 / 1=上端
  function render(p, phase) {
    const h = stage.clientHeight;
    line.style.transform = `translateY(${((1 - p) * h).toFixed(1)}px)`;
    line.classList.toggle('is-up', phase === 'up');
    line.classList.toggle('is-down', phase === 'down');
    if (phase === 'up') {
      shadow.style.setProperty('--shadow-top', '0%');
      real.style.setProperty('--real-bottom', '100%');
    } else {
      // ラインより上=正体 / ラインより下=シルエット
      shadow.style.setProperty('--shadow-top', `${((1 - p) * 100).toFixed(2)}%`);
      real.style.setProperty('--real-bottom', `${(p * 100).toFixed(2)}%`);
    }
  }

  function finish() {
    render(0, 'down');
    setProgress(1);
    body.classList.add('is-done');
    status.textContent = '現像完了しました';
    // 次の画面への遷移などは、この通知を受け取って実装してください
    document.dispatchEvent(new CustomEvent('scan:complete'));
    // 現像完了を少し見せてから、結果画面へ移行
    transitionToScanResult();
  }

  function runScan() {
    const start = performance.now();
    function tick(now) {
      const t = now - start;
      if (t >= T_SCAN) { finish(); return; }
      let p, phase;
      if (t < T_UP) {
        p = easeInOut(t / T_UP); phase = 'up';
      } else if (t < T_UP + T_HOLD) {
        p = 1; phase = 'up';
      } else {
        p = 1 - easeInOut((t - T_UP - T_HOLD) / T_DOWN); phase = 'down';
      }
      render(p, phase);
      setProgress(t / T_SCAN);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function startScan() {
    sendBtn.disabled = true;
    progressBox.hidden = false;
    body.classList.add('is-scanning');
    render(0, 'up');
    setProgress(0);

    if (reduceMotion) {
      setTimeout(finish, 600);
      return;
    }
    setTimeout(runScan, T_APPEAR);
  }

  sendBtn.addEventListener('click', startScan, { once: true });
})();

// 既存のスキャン完了タイミング（is-done 付与後）に呼び出す関数
function transitionToScanResult() {
    // 初めて正体を確認したオバケを図鑑に登録する
    const ghostId = window.OBAKE ? window.OBAKE.currentId() : null;
    if (ghostId) window.OBAKE.markFound(ghostId);

    const body = document.body;
    const resultSection = document.getElementById('scan_result');
    const nextBtn = document.getElementById('scan_result_next');

    // 1. スキャン完了状態にする（「現像完了しました」＋オバケ発光）
    body.classList.add('is-done');

    // 2. 0.9秒後に結果画面へアニメーション移行
    setTimeout(() => {
        body.classList.add('is-result');
        if (resultSection) {
            resultSection.setAttribute('aria-hidden', 'false');
        }
    }, 900);

    // 3. 結果画面表示後、画面タップまたはボタンタップで次へ進む
    if (nextBtn) {
        const goNext = () => {
            window.location.href = 'zukan.html' + (ghostId ? '?new=' + ghostId : '');
        };
        nextBtn.addEventListener('click', goNext, { once: true });
    }
}

// ------------------------------------------------
// ホーム画面:調査員スプライトシート再生（11x6 / 60f / 15fps）
// ------------------------------------------------
(function initHomeInvestigatorSprite() {
  const el = document.getElementById('home_investigator_sprite');
  if (!el) return; // home.html 以外では何もしない

  const COLS = 11;
  const ROWS = 6;
  const TOTAL_FRAMES = 60;
  const FPS = 15;
  const frameDuration = 1000 / FPS;

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function applyFrame(index) {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const x = COLS > 1 ? (col / (COLS - 1)) * 100 : 0;
    const y = ROWS > 1 ? (row / (ROWS - 1)) * 100 : 0;
    el.style.backgroundPosition = `${x}% ${y}%`;
  }

  applyFrame(0);
  if (prefersReducedMotion || TOTAL_FRAMES <= 1) return;

  let rafId = null;
  let lastTime = 0;
  let frame = 0;

  function tick(now) {
    if (document.hidden) {
      rafId = null;
      return;
    }
    if (!lastTime) lastTime = now;

    const elapsed = now - lastTime;
    if (elapsed >= frameDuration) {
      lastTime = now - (elapsed % frameDuration);
      frame = (frame + 1) % TOTAL_FRAMES;
      applyFrame(frame);
    }
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId !== null) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  start();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });
})();