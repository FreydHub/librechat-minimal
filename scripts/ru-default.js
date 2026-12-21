/* Loaded synchronously before LibreChat: seed only an unset language preference. */
(function () {
  var cookie = document.cookie.match(/(?:^|;\s*)lang=([^;]*)/);
  var stored = null;
  try { stored = localStorage.getItem('lang'); } catch (_) { /* Cookies still work. */ }
  if ((cookie && cookie[1]) || stored) return;
  try { localStorage.setItem('lang', JSON.stringify('ru')); } catch (_) { /* Optional. */ }
  document.cookie = 'lang=ru; Path=/; Max-Age=31536000; SameSite=Lax';
  document.documentElement.lang = 'ru';
})();
