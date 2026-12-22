/* Apply the deployment's language policy before LibreChat initializes. */
(function () {
  var policy = document.querySelector && document.querySelector('meta[name="librechat-language-policy"]');
  var forceRussian = (policy && policy.getAttribute('content') === 'ru') || (document.documentElement.getAttribute && document.documentElement.getAttribute('data-force-language') === 'ru');
  var cookie = document.cookie.match(/(?:^|;\s*)lang=([^;]*)/);
  var stored = null;
  try { stored = localStorage.getItem('lang'); } catch (_) { /* Cookies still work. */ }
  if (!forceRussian && ((cookie && cookie[1]) || stored)) return;
  try { localStorage.setItem('lang', JSON.stringify('ru')); } catch (_) { /* Optional. */ }
  document.cookie = 'lang=ru; Path=/; Max-Age=31536000; SameSite=Lax';
  document.documentElement.lang = 'ru';
})();
