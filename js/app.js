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