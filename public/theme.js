// Route pages follow the theme chosen in the app (src/utils/theme.ts, same key; dark by default).
// A file of its own: the site's Content-Security-Policy allows no inline scripts.
(function () {
  var choice = null;
  try {
    choice = localStorage.getItem('alatoo_guard_theme');
  } catch {
    // no storage: stay dark
  }
  var light = choice === 'light' || (choice === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  if (!light) return;
  document.documentElement.dataset.theme = 'light';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#eef1f5');
})();
