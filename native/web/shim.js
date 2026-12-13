// Fitkin phone app: runs before the web app starts. Only included in the iOS / Android builds.
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var platform = C.getPlatform();
  document.documentElement.classList.add('native', 'native-' + platform);
  // The app is already installed: hide "Add to Home Screen" tips and Safari-only notes
  try { Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }); } catch (e) { /* ignore */ }
  // Every file is already on the phone, so the website's offline cache (service worker) isn't needed.
  // A stand-in keeps the web code happy without caching stale copies between app updates.
  try {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      controller: null,
      register: function () { return Promise.resolve({ update: function () {} }); },
      getRegistrations: function () { return Promise.resolve([]); },
      addEventListener: function () {}, removeEventListener: function () {},
    } });
  } catch (e) { /* ignore */ }
  // Android's in-app browser has no share sheet: use the phone's own
  if (!navigator.share && C.registerPlugin) {
    var Share = C.registerPlugin('Share');
    navigator.share = function (d) {
      d = d || {};
      if (d.files && d.files.length) return Promise.reject(new DOMException('Sharing files is not supported', 'NotAllowedError'));
      return Share.share({ title: d.title, text: d.text, url: d.url, dialogTitle: d.title }).then(function () {}, function (e) {
        if (/cancel/i.test(String(e && e.message))) throw new DOMException('Share canceled', 'AbortError');
        throw e;
      });
    };
  }
})();
