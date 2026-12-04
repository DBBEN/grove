// Applies the saved (or system) theme before the app renders, to avoid a flash of the wrong colours.
try {
  var t = localStorage.getItem('grove-theme');
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
} catch (e) {}
