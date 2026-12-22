// Toolbar button: show the dashboard over the current MSX tab, or open MSX first.
// Tabs waiting for MSX (including a sign-in) are kept in session storage, so nothing depends on this worker staying alive.
const MSX = 'https://microsoftsales.crm.dynamics.com';
const HOME = MSX + '/';                              // redirects to the Microsoft sign-in when needed
const LANDING = MSX + '/api/data/v9.2/WhoAmI';       // light page to show the dashboard on; only answers 401 when signed out
const WAIT_MS = 30 * 60 * 1000;
const FEED = 'https://raw.githubusercontent.com/AkramMSFT/MSX-GBB-Dashboard-Extension/main/latest.json';
const RUNNING = chrome.runtime.getManifest().version;
const HOUR = 60 * 60 * 1000;
const isMsx = url => typeof url === 'string' && url.startsWith(MSX + '/');
const isBlank = url => !url || /^(about:blank|chrome-search:|https:\/\/ntp\.msn\.|[a-z]+:\/\/(newtab|new-tab-page|startpage))/i.test(url);
const key = id => 'waiting-' + id, triedKey = id => 'tried-' + id;
const isErrorPage = e => /error page/i.test(e?.message || '');
const get = async k => (await chrome.storage.session.get(k))[k];
const failed = e => flag('MSX dashboard could not start: ' + e.message);

chrome.action.onClicked.addListener(open);

async function open(tab) {
  try {
    if (isMsx(tab.url)) {
      try { return await start(tab.id); } catch (e) { if (isErrorPage(e)) return await openVia(tab.id, HOME); throw e; }
    }
    await openVia(isBlank(tab.url) ? tab.id : (await chrome.tabs.create({ url: 'about:blank', index: tab.index + 1 })).id, HOME);
  } catch (e) { failed(e); }
}

async function openVia(id, url) {
  await chrome.storage.session.set({ [key(id)]: Date.now() });
  await chrome.tabs.update(id, { url });
}

// resume.js reports every MSX page load, and reports again once MSX accepts the sign-in.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const id = sender.tab?.id;
  if (id === undefined || !['msx-page', 'msx-signed-in'].includes(msg?.type)) return;
  (async () => {
    if (msg.type === 'msx-signed-in') { await openVia(id, LANDING); return reply({}); }
    const since = await get(key(id)), waiting = msg.signIn || (since && Date.now() - since < WAIT_MS);
    if (waiting && !sender.url.startsWith(LANDING)) return reply({ probe: true });
    if (since) await chrome.storage.session.remove(key(id));
    if (waiting || msg.resume) await start(id);
    reply({ started: !!(waiting || msg.resume) });
  })().catch(e => { failed(e); reply({ started: false }); });
  return true;
});

// A refresh after the sign-in expired ends on the browser's own 401 page, where resume.js cannot run: go and sign in.
chrome.tabs.onUpdated.addListener(async (id, info, tab) => {
  if (info.status !== 'complete' || !tab.url?.startsWith(LANDING)) return;
  try { await chrome.scripting.executeScript({ target: { tabId: id }, func: () => 1 }); }
  catch (e) {
    if (!isErrorPage(e)) return;
    if (Date.now() - (await get(triedKey(id)) || 0) < 20000) return flag('MSX refused this sign-in. Open MSX in this browser and check that you can use it there.');
    await chrome.storage.session.set({ [triedKey(id)]: Date.now() });
    await openVia(id, HOME);
  }
});

chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove([key(id), triedKey(id)]));

async function start(tabId) {
  if (await applyUpdate(tabId)) return;
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (version, notice) => Object.assign(document.documentElement.dataset, { msxDashboard: version, msxUpdate: notice }),
    args: [RUNNING, await updateNotice()],
  });
  await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', files: ['msx-dashboard.js'] });
  flag('');
}

function flag(msg) {
  chrome.action.setBadgeText({ text: msg ? '!' : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#c42b1c' });
  chrome.action.setTitle({ title: msg || 'Open MSX dashboard (Alt+Shift+M)' });
}

function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function ownFile(name) {
  try { return await (await fetch(chrome.runtime.getURL(name), { cache: 'no-store' })).json(); } catch (e) { return null; }
}

// The browser keeps running the old version after the files in the folder change, so restart the extension, then open the dashboard.
async function applyUpdate(tabId) {
  const disk = (await ownFile('manifest.json'))?.version;
  if (!disk || !newer(disk, RUNNING) || (await chrome.storage.local.get('applied')).applied === disk) return false;
  await chrome.storage.local.set({ applied: disk, openAfter: { id: tabId, at: Date.now() } });
  chrome.runtime.reload();
  return true;
}

chrome.runtime.onInstalled.addListener(async () => {
  const { openAfter } = await chrome.storage.local.get('openAfter');
  await chrome.storage.local.remove('openAfter');
  if (!openAfter || Date.now() - openAfter.at > 60000) return;
  try { await open(await chrome.tabs.get(openAfter.id)); } catch (e) { failed(e); }
});

// 'manual 2.4' when a newer version is published, 'helper 2.4' when the update helper should have installed it by now, otherwise ''.
async function updateNotice() {
  if (!FEED) return '';
  const { feed } = await chrome.storage.local.get('feed');
  if (!feed || Date.now() - feed.at > 6 * HOUR) checkFeed(feed);
  if (!feed || !newer(feed.version, RUNNING)) return '';
  const helper = await ownFile('helper.json');
  if (helper && Date.now() - feed.since < 72 * HOUR) return '';
  return (helper ? 'helper ' : 'manual ') + feed.version;
}

// Reads the published version number only. Code is never loaded from the network.
async function checkFeed(last) {
  try {
    const { version } = await (await fetch(FEED, { credentials: 'omit', cache: 'no-cache' })).json();
    if (!/^\d+(\.\d+){1,3}$/.test(version)) return;
    await chrome.storage.local.set({ feed: { version, at: Date.now(), since: last?.version === version ? last.since : Date.now() } });
  } catch (e) { /* offline or blocked: checked again next time */ }
}
