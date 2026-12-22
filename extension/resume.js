// Runs on every MSX page load. Reopens the dashboard when it was open in this tab before a refresh or a sign-in.
(() => {
  if (window !== window.top) return;
  // Tells the dashboard that the part of the extension that survives a refresh is running.
  document.documentElement.dataset.msxDashboard = chrome.runtime.getManifest().version;
  const KEY = 'msxDashboardOpen';
  let resume = false, signIn = false;
  try {
    const url = sessionStorage.getItem(KEY);
    signIn = url === 'sign-in';
    if (url && !signIn) {
      const type = performance.getEntriesByType('navigation')[0]?.type;
      resume = url === location.href || type === 'reload';
      if (!resume) sessionStorage.removeItem(KEY);
    }
  } catch (e) {}
  let cover;
  if (resume) {
    cover = document.createElement('style');
    cover.id = 'msx-dashboard-cover';
    cover.textContent = 'html{background:#f3f4f7!important}body{visibility:hidden!important}';
    document.documentElement.appendChild(cover);
    setTimeout(() => cover.remove(), 15000);
  }
  chrome.runtime.sendMessage({ type: 'msx-page', resume, signIn }).then(async r => {
    if (!r?.started) cover?.remove();
    // Pages shown during the sign-in are MSX pages too: go on only when MSX answers as signed in.
    if (r?.probe && (await fetch('/api/data/v9.2/WhoAmI', { headers: { Accept: 'application/json' }, cache: 'no-store' })).ok) await chrome.runtime.sendMessage({ type: 'msx-signed-in' });
  }).catch(() => cover?.remove());
})();
