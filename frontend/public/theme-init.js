// Apply the saved theme before first paint so dark mode never flashes light.
// Keep the key in sync with src/app/theme.tsx.
try {
  var saved = localStorage.getItem('snapserve-theme')
  var dark =
    saved === 'dark' ||
    (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  if (dark) document.documentElement.classList.add('dark')
} catch (_) {}
