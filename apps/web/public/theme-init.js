// Runs before the page paints, so a dark-mode visitor never sees a white flash.
// lib/theme.js keeps the same rule (key 'foodloop-theme': light | dark | system).
try {
  var p = localStorage.getItem('foodloop-theme')
  var dark = p === 'dark' || (p === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  if (dark) {
    document.documentElement.classList.add('dark')
    document.documentElement.style.colorScheme = 'dark'
  }
} catch (e) { /* storage blocked: light */ }
