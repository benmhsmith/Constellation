// Runs before the page draws, so a saved theme shows at once instead of flashing the default first.
// The server's setting (Settings → Appearance) is applied again by app.js once it loads.
try { const t = localStorage.getItem('constellation:theme'); if (t && t !== 'night') document.documentElement.dataset.theme = t; } catch { /* fine */ }
