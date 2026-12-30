// Dark unless light was chosen with the sun/moon button. Runs before the page is drawn, so it
// never flashes the wrong colours. A separate file because the security policy does not allow
// scripts inside the HTML.
let theme = 'dark';
try {
  if (localStorage.getItem('theme') === 'light') theme = 'light';
} catch { /* storage is blocked: stay dark */ }
document.documentElement.dataset.theme = theme;
