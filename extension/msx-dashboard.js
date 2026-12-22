// MSX opportunity dashboard. Live mode: run in a microsoftsales.crm.dynamics.com tab; it reads data with the
// signed-in session and shows the dashboard in a frame over the page. Offline mode: msxDashboard(snapshot) renders saved data.
async function msxDashboard(snapshot, frame) {
  // In live mode everything below draws in the frame and uses its fetch, away from the MSX page's own scripts.
  const window = frame || globalThis, document = window.document, fetch = window.fetch.bind(window);
  const VERSION = '2.4';
  const NEWS = ['The project is now called MSX-GBB-Dashboard-Extension on GitHub, and there is an installer for Mac. There is nothing you need to do.'];
  const REPO = 'https://github.com/AkramMSFT/MSX-GBB-Dashboard-Extension';
  const outdated = !!frame && globalThis.document.documentElement.dataset.msxDashboard !== VERSION;
  const [updateBy, updateTo] = (frame && globalThis.document.documentElement.dataset.msxUpdate || '').split(' ');
  const CFG = {
    tpids: [],
    topics: {
      E7: /\bE7\b|Frontier/i,
      E5: /\bE5\b/i,
      Perception: /percep/i,
      DfC: /defender\s*for\s*cloud|\bD4C\b|\bDfC\b|\bMDC\b|defender\s*for\s*(servers|storage|sql|containers|databases|apis|cspm)|\bCSPM\b|\bCNAPP\b/i,
      Security: /secur|sentinel|\bSIEM\b|\bXDR\b|defender|purview|\bentra\b|identity|zero\s*trust|intune/i,
    },
    staleDays: 30,
    recentDays: 7,
  };
  const STAGES = ['Listen & Consult', 'Inspire & Design', 'Empower & Achieve', 'Realize Value', 'Manage & Optimize'];
  const POST_STATUS = ['On track', 'Technical win', 'Commercial win', 'Won', 'Likely to GA', 'Too Early', 'At Risk', 'Blocked', 'Cancelled', 'Lost'];
  const GBB_STATUS = POST_STATUS;
  const ACTIVITIES = ['POC/Pilot', 'Whiteboarding', 'Demo', 'Pitch', 'Innovation Hub/EBC', 'Architecture Review Meeting', 'Internal', 'Perception Pricing Review'];
  const GBB_FIELDS = ['Activities', 'Status', 'Blockers', 'Next steps', 'Notes'];
  const F = '@OData.Community.Display.V1.FormattedValue';
  const KEY = 'msxDashboardTpids';
  const SUP_KEY = 'msxDashboardSupporting', OPEN_KEY = 'msxDashboardOpen', STATE_KEY = 'msxDashboardState', SEEN_KEY = 'msxDashboardSeen';
  const readList = k => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) && v.length ? v.map(String) : null; } catch (e) { return null; } };
  const stored = () => readList(KEY);
  let TPIDS = stored() || CFG.tpids;
  let SUPPORT = snapshot ? [] : (readList(SUP_KEY) || []).filter(t => !TPIDS.includes(t));
  const NAMES = {};
  const API = 'https://microsoftsales.crm.dynamics.com/api/data/v9.2/';
  const HDR = { headers: { Accept: 'application/json', Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue",odata.maxpagesize=1000' } };
  const today = new Date().toISOString().slice(0, 10);
  const daysAgo = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = v => v ? '$' + Math.round(v).toLocaleString('en-US') : '—';
  const short = v => !v ? '$0' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : '$' + Math.round(v / 1e3) + 'k';
  const sum = (a, k = 'val') => a.reduce((s, r) => s + (r[k] || 0), 0);
  const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  const inList = (k, ids) => encodeURIComponent(ids.map(i => `${k} eq ${i}`).join(' or '));
  const plain = h => (new DOMParser().parseFromString(String(h || '').replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, '\n$&'), 'text/html').body.textContent || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  const MSX = 'https://microsoftsales.crm.dynamics.com';
  const oppUrl = id => `${MSX}/main.aspx?pagetype=entityrecord&etn=opportunity&id=${id}`;
  const stageIdx = s => STAGES.findIndex(x => (s || '').toLowerCase().includes(x.toLowerCase()));

  // Every MSX call goes through here. Reads are retried when MSX is busy or the connection drops; writes never are.
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const signIn = m => Object.assign(new Error(m), { auth: true });
  async function api(path, opt = {}) {
    const read = !opt.method, tries = read ? 4 : 1, url = path.startsWith('https:') ? path : API + path;
    for (let i = 1; ; i++) {
      let r;
      try { r = await fetch(url, { ...HDR, ...opt, signal: AbortSignal.timeout(90000) }); }
      catch (e) {
        if (i < tries) { await pause(700 * i * i); continue; }
        throw signIn(e.name === 'TimeoutError' ? 'MSX did not answer in time' : 'MSX could not be reached. Your sign-in may have expired, or you are offline');
      }
      if ([429, 502, 503, 504].includes(r.status) && i < tries) { await pause(Math.min(+r.headers.get('Retry-After') || i * i, 30) * 1000); continue; }
      if (r.status === 401) throw signIn('Your MSX sign-in has expired');
      if (r.ok && !read) return r;
      const text = await r.text();
      let j; try { j = JSON.parse(text); } catch (e) {}
      if (!r.ok || j?.error) throw new Error(j?.error?.message || `MSX answered with HTTP ${r.status}`);
      if (!j) throw signIn('MSX answered with a page instead of data. Your sign-in may have expired');
      return j;
    }
  }
  async function all(path) {
    const out = []; let url = path;
    while (url) { const j = await api(url); out.push(...j.value); url = j['@odata.nextLink']; }
    return out;
  }
  async function pool(items, n, fn) {
    const res = []; let i = 0;
    await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } }));
    return res;
  }

  // ---------- shell ----------
  if (!snapshot && !frame) {
    if (location.origin !== MSX) {
      if (confirm('The MSX dashboard runs on an MSX page. Open MSX now? Then click the MSX dashboard button again.')) location.href = MSX + '/api/data/v9.2/WhoAmI';
      return;
    }
    try {
      if (document.getElementById('msx-dashboard-frame')) return;
      const f = document.createElement('iframe');
      f.id = 'msx-dashboard-frame';
      f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;border:0;z-index:2147483647;background:#f3f4f7;visibility:visible';
      (document.body || document.documentElement).appendChild(f);
      sessionStorage.setItem(OPEN_KEY, location.href);
      f.dataset.title = document.title; document.title = 'MSX dashboard';
      msxDashboard(null, f.contentWindow).catch(e => fatal(f, e));
      f.focus();
    } catch (e) { alert('MSX dashboard could not start: ' + e.message); }
    return;
  }
  function fatal(f, e) {
    sessionStorage.removeItem(STATE_KEY);
    const b = f.contentDocument.body; b.textContent = 'The MSX dashboard stopped: ' + e.message + '. Refresh the page to start again.';
    b.style.cssText = 'font:16px Segoe UI,sans-serif;margin:40px';
  }
  const LOADING = `<div id=load><div class=spin></div><div id=lmsg>Connecting to MSX…</div></div>`;
  document.documentElement.innerHTML = `<head><meta charset=utf-8><title>MSX dashboard</title><style>${css()}</style></head><body>${LOADING}</body>`;
  const say = m => { const e = document.getElementById('lmsg'); if (e) e.textContent = m; };

  // ---------- data ----------
  let D;
  if (snapshot) { D = { ...snapshot, at: new Date(snapshot.at), offline: true }; }

  function loadError(e) {
    document.body.innerHTML = `<div id=load><b>The data could not be loaded</b><div>${esc(e.message)}.</div><div>
      <button class="act pri" data-le=retry>Try again</button>${e.auth ? '<button class=act data-le=signin>Sign in to MSX</button>' : ''}<button class=act data-le=accounts>My accounts</button>${D ? '<button class=act data-le=back>Back to the dashboard</button>' : ''}<button class=act data-le=close>Close</button></div></div>`;
    document.querySelectorAll('[data-le]').forEach(b => b.onclick = () => ({
      retry: refresh, signin: () => { sessionStorage.setItem(OPEN_KEY, 'sign-in'); location.href = MSX + '/'; },
      accounts: openAccounts, back: render, close })[b.dataset.le]());
  }

  async function load() {
    say('Connecting to MSX…');
    const me = (await api('WhoAmI')).UserId;
    const [user, myDt, pw] = await Promise.all([
      api(`systemusers(${me})?$select=fullname`),
      all(`msp_dealteams?$select=_msp_parentopportunityid_value,msp_dateadded,createdon&$filter=_msp_dealteamuserid_value eq ${me} and statecode eq 0`),
      all(`msp_workloads?$select=msp_name&$filter=contains(msp_name,'Perception')`),
    ]);
    const ctx = { me, myName: user.fullname || '', added: {}, perc: new Set() };
    myDt.forEach(d => ctx.added[d._msp_parentopportunityid_value] = (d.msp_dateadded || d.createdon || '').slice(0, 10));
    say('Reading Perception milestones…');
    await pool(pw, 4, async w => (await all(`msp_engagementmilestones?$select=_msp_opportunityid_value&$filter=_msp_workloadlkid_value eq ${w.msp_workloadid}`)).forEach(m => ctx.perc.add(m._msp_opportunityid_value)));
    const { rows, seen } = await loadRows([...TPIDS, ...SUPPORT], ctx);
    say('Checking your deal teams in other accounts…');
    return { me, myName: ctx.myName, rows, at: new Date(), ctx, elsewhere: await dealTeamsElsewhere(ctx, seen).catch(() => []) };
  }

  // Accounts outside both lists where the user is on the deal team of an open opportunity.
  async function dealTeamsElsewhere(ctx, seen) {
    const ids = Object.keys(ctx.added).filter(id => !seen.has(id)), by = {};
    await pool(chunks(ids, 25), 4, async ch => (await all(`opportunities?$select=name&$expand=parentaccountid($select=msp_mstopparentid)&$filter=statecode eq 0 and (${inList('opportunityid', ch)})`))
      .forEach(o => { const t = o.parentaccountid?.msp_mstopparentid; if (t) by[t] = (by[t] || 0) + 1; }));
    const known = Object.keys(by).filter(t => !TPIDS.includes(t) && !SUPPORT.includes(t));
    const names = await lookup(known);
    return known.map(t => ({ t, name: names[t] || t, n: by[t] })).sort((a, b) => b.n - a.n);
  }

  async function loadRows(tpids, ctx) {
    const { me, added } = ctx;
    say('Reading accounts…');
    const top = await lookup(tpids);
    say('Reading open opportunities…');
    const opps = (await pool(tpids, 6, t => all(`opportunities?$select=name,estimatedvalue,estimatedclosedate,stepname,msp_opportunitynumber,_parentaccountid_value,_ownerid_value,msp_salesplay&$filter=statecode eq 0 and parentaccountid/msp_mstopparentid eq '${t}'`)
      .then(v => v.map(o => ({ ...o, tpid: t }))))).flat();
    const sel = opps.map(o => {
      const t = Object.keys(CFG.topics).filter(k => CFG.topics[k].test(o.name || ''));
      if (ctx.perc.has(o.opportunityid) && !t.includes('Perception')) t.push('Perception');
      return { o, t, mine: o.opportunityid in added };
    }).filter(x => x.mine || x.t.length);
    const ids = sel.map(x => x.o.opportunityid);
    const det = {}, team = {}, ms = {}, notes = {}, acts = {};
    let done = 0;
    await pool(chunks(ids, 15), 4, async ch => {
      const [d, t, m, n, a] = await Promise.all([
        all(`opportunities?$select=description,msp_forecastcomments,modifiedon&$filter=${inList('opportunityid', ch)}`),
        all(`msp_dealteams?$select=_msp_parentopportunityid_value,_msp_dealteamuserid_value&$filter=statecode eq 0 and (${inList('_msp_parentopportunityid_value', ch)})`),
        all(`msp_engagementmilestones?$select=msp_milestonenumber,msp_name,msp_monthlyuse,msp_milestonedate,_msp_workloadlkid_value,msp_milestonestatus,msp_commitmentrecommendation,_msp_opportunityid_value,statecode&$filter=${inList('_msp_opportunityid_value', ch)}`),
        all(`annotations?$select=subject,notetext,createdon,modifiedon,_createdby_value,_objectid_value,isdocument,filename&$filter=${inList('_objectid_value', ch)}`),
        all(`activitypointers?$select=subject,description,activitytypecode,createdon,actualend,scheduledend,statecode,_regardingobjectid_value,_ownerid_value&$filter=${inList('_regardingobjectid_value', ch)}`),
      ]);
      d.forEach(v => det[v.opportunityid] = v);
      t.forEach(v => (team[v._msp_parentopportunityid_value] ??= new Set()).add(v['_msp_dealteamuserid_value' + F]));
      m.forEach(v => (ms[v._msp_opportunityid_value] ??= []).push({
        num: v.msp_milestonenumber, name: v.msp_name, monthly: v.msp_monthlyuse || 0, date: (v.msp_milestonedate || '').slice(0, 10),
        workload: v['_msp_workloadlkid_value' + F] || '', status: v['msp_milestonestatus' + F] || '', commit: v['msp_commitmentrecommendation' + F] || '',
        active: v.statecode === 0 && !/completed|cancel|duplicate|lost/i.test(v['msp_milestonestatus' + F] || ''),
      }));
      n.forEach(v => (notes[v._objectid_value] ??= []).push({
        kind: 'Note', subject: v.subject || '', text: plain(v.notetext), at: v.createdon, by: v['_createdby_value' + F] || '',
        byMe: v._createdby_value === me, file: v.isdocument ? v.filename : '',
      }));
      a.filter(v => v.activitytypecode !== 'opportunityclose').forEach(v => (acts[v._regardingobjectid_value] ??= []).push({
        kind: v['activitytypecode' + F] || v.activitytypecode, subject: v.subject || '', text: plain(v.description),
        at: v.actualend || v.createdon, by: v['_ownerid_value' + F] || '', byMe: v._ownerid_value === me, state: v['statecode' + F] || '',
      }));
      done += ch.length; say(`Reading details, milestones and timeline… ${done} of ${ids.length}`);
    });

    const rows = sel.map(({ o, t, mine }) => {
      const id = o.opportunityid, d = det[id] || {};
      const tl = [...(notes[id] || []), ...(acts[id] || [])].sort((a, b) => b.at.localeCompare(a.at));
      tl.forEach(e => e.gbb = e.kind === 'Note' && /^\s*security gbb update/i.test(e.subject) ? parseGbb(e.text) : null);
      const g = tl.filter(e => e.gbb);
      return {
        id, tpid: o.tpid, acct: top[o.tpid] || o.tpid, sub: o['_parentaccountid_value' + F] || '', num: o.msp_opportunitynumber, name: o.name,
        topics: t.length ? t : ['Other'], val: o.estimatedvalue || 0, close: o.estimatedclosedate || '', stage: (o.stepname || '').replace(/^\d-\d-/, ''),
        owner: o['_ownerid_value' + F] || '', play: o['msp_salesplay' + F] || '', mod: (d.modifiedon || '').slice(0, 10),
        desc: plain(d.description), fc: plain(d.msp_forecastcomments), team: [...(team[id] || [])].filter(Boolean), mine, added: added[id] || '',
        ms: (ms[id] || []).sort((a, b) => a.date.localeCompare(b.date)), tl, gbb: g, lastGbb: g[0] || null,
        lastTouch: tl[0] ? tl[0].at.slice(0, 10) : '',
        pms: (ms[id] || []).filter(m => /perception/i.test(m.workload)).sort((a, b) => a.date.localeCompare(b.date)),
      };
    });
    return { rows, seen: new Set(opps.map(o => o.opportunityid)) };
  }

  function parseGbb(text) {
    const keys = ['Title', 'Activities', 'Status', 'Blockers', 'Next steps', 'Notes'];
    const out = {};
    keys.forEach(k => {
      const m = text.match(new RegExp(k + '\\s*:\\s*([\\s\\S]*?)(?=\\s*(?:' + keys.join('|') + ')\\s*:|$)', 'i'));
      out[k] = m ? m[1].trim() : '';
    });
    out.statusNorm = GBB_STATUS.find(s => out.Status.toLowerCase().startsWith(s.toLowerCase())) || (out.Status ? 'Other' : '');
    return out;
  }

  // ---------- state + render ----------
  const S = { view: 'overview', scope: 'own', team: 'y', acct: '', topic: '', q: '', sort: { k: 'val', asc: false }, open: null, tlMe: false, pTeam: '', sTeam: '', form: null, msg: null, busy: false, ae: null, sel: [], bulk: null, sup: { q: '', found: null, msg: '', ok: false, busy: false } };
  const FRESH = JSON.stringify(S), KEEP = ['view', 'scope', 'team', 'acct', 'topic', 'q', 'sort', 'open', 'tlMe', 'pTeam', 'sTeam', 'form', 'sel', 'bulk'];
  const stale = daysAgo(CFG.staleDays), recent = daysAgo(CFG.recentDays);
  let accts = [];

  // Filters, selection and drafts survive a refresh of this tab; Close clears them.
  function keep() {
    if (!snapshot) try { sessionStorage.setItem(STATE_KEY, JSON.stringify(Object.fromEntries(KEEP.map(k => [k, S[k]])))); } catch (e) {}
  }
  function restore() {
    try {
      const o = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
      if (!o) return;
      KEEP.forEach(k => { if (k in o) S[k] = o[k]; });
      [S.form, S.bulk].forEach(f => { if (f) f.busy = false; });
      Object.values(S.bulk?.res || {}).forEach(x => { if (x.st === 'busy') x.st = 'wait'; });
    } catch (e) {}
  }

  async function refresh() {
    if (S.bulk?.busy) return;
    document.body.innerHTML = LOADING;
    try { D = await load(); } catch (e) { return loadError(e); }
    show();
  }
  function show() {
    const ids = new Set(D.rows.map(r => r.id));
    if (!ids.has(S.open)) S.open = null;
    if (S.form && !ids.has(S.form.id)) S.form = null;
    S.sel = S.sel.filter(id => ids.has(id));
    if (S.bulk) { S.bulk.ids = S.bulk.ids.filter(id => ids.has(id)); if (!S.bulk.ids.length) S.bulk = null; }
    try { render(); } catch (e) { Object.assign(S, JSON.parse(FRESH)); render(); }
  }
  function close() {
    if (S.bulk?.busy) return;
    if ((S.form || S.bulk && !S.bulk.done) && !confirm('Discard this GBB update?')) return;
    sessionStorage.removeItem(OPEN_KEY); sessionStorage.removeItem(STATE_KEY);
    const f = window.frameElement;
    if (!f) return history.back();
    // The page underneath is a technical MSX page when the button opened it: go to MSX itself instead.
    if (/WhoAmI/i.test(location.pathname)) { location.href = MSX + '/'; return; }
    f.ownerDocument.title = f.dataset.title || 'MSX'; f.remove();
  }

  function saveCopy() {
    const data = JSON.stringify({ me: D.me, rows: D.rows.map(r => ({ ...r, sup: isSup(r) })), at: D.at }).replace(/</g, '\\x3c');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>MSX dashboard</title></head><body>`
      + `<script>window.__MSX_DATA=${data};<\/script><script>${msxDashboard.toString()}\nmsxDashboard(window.__MSX_DATA);<\/script></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `MSX dashboard ${D.at.toISOString().slice(0, 10)}.html`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const isSup = r => D.offline ? !!r.sup : SUPPORT.includes(r.tpid);
  const supports = () => D.offline ? [...new Set(D.rows.filter(isSup).map(r => r.tpid))] : SUPPORT;
  const teamKey = () => ({ perception: 'pTeam', support: 'sTeam' }[S.view] || 'team');
  const scoped = () => { const want = S.view === 'support' ? 'sup' : supports().length ? S.scope : 'own'; return D.rows.filter(r => want === 'all' || (want === 'sup') === isSup(r)); };
  function filtered() {
    const q = S.q.toLowerCase(), p = S.view === 'perception', team = S[teamKey()];
    return scoped().filter(r => (!team || (team === 'y') === r.mine) && (!S.acct || r.acct === S.acct) && (p ? r.topics.includes('Perception') : !S.topic || r.topics.includes(S.topic))
      && (!q || (r.num + ' ' + r.name + ' ' + r.acct + ' ' + r.owner + ' ' + r.team.join(' ') + ' ' + r.desc + ' ' + r.fc + ' ' + r.sub).toLowerCase().includes(q)));
  }

  function hint(R) {
    const k = teamKey();
    if (R.length || !S[k]) return '';
    const v = S[k]; S[k] = ''; const n = filtered().length; S[k] = v;
    return n ? `<div class=hint>No opportunities ${v === 'y' ? 'on your deal team' : 'outside your deal team'} match these filters. ${n} match without that filter. <button class=act data-act=allteam>Show all opportunities</button></div>` : '';
  }

  function updates() {
    if (D.offline) return '';
    const how = `<a href="${REPO}#update" target=_blank rel=noopener>How to update</a>`;
    return (updateTo ? `<div class=hint><b>Version ${esc(updateTo)} is available.</b> ${updateBy === 'helper' ? 'The automatic update has not installed it on this PC.' : 'You have version ' + VERSION + '.'} ${how}</div>` : '')
      + (localStorage.getItem(SEEN_KEY) === VERSION ? '' : `<div class=hint><b>Updated to version ${VERSION}.</b> ${NEWS.map(esc).join(' ')} <a href="${REPO}/blob/main/CHANGELOG.md" target=_blank rel=noopener>All changes</a> <button class=act data-act=seen>OK</button></div>`);
  }

  function render() {
    accts = [...new Set(scoped().map(r => r.acct))].sort();
    if (S.acct && !accts.includes(S.acct)) S.acct = '';
    const R = filtered();
    const y = window.scrollY, ay = document.querySelector('aside')?.scrollTop || 0, sameDrawer = render.open === S.open;
    render.open = S.open;
    document.body.innerHTML = `
      <header>
        <div class=brand title="Version ${VERSION}">MSX dashboard <span class=sub>${accts.length} accounts · ${D.offline ? 'offline copy from' : 'loaded'} ${D.at.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          ${D.offline ? `<span class=off>For current data, click the MSX dashboard button in your browser</span>` : `<button class=act data-act=refresh>Refresh</button><button class=act data-act=accounts>My accounts</button><button class=act data-act=save>Save offline copy</button><button class=act data-act=close>Close</button>`}</div>
        <nav>${[['overview', 'Overview'], ['opps', 'Opportunities'], ['perception', 'Perception'], ['timeline', 'Timeline'], ['gbb', 'GBB updates'], ['support', 'Supporting']].map(([k, l]) => `<button data-view=${k} class="${S.view === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
        <div class=filters>
          ${S.view === 'support' || !supports().length ? '' : `<select data-f=scope title="Which accounts to show">${[['own', 'My accounts'], ['sup', 'Supporting accounts'], ['all', 'My + supporting']].map(([k, l]) => `<option value=${k} ${S.scope === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
          ${(k => `<select data-f=${k}><option value="">All opportunities</option><option value=y ${S[k] === 'y' ? 'selected' : ''}>On my deal team</option><option value=n ${S[k] === 'n' ? 'selected' : ''}>Not on my team</option></select>`)(teamKey())}
          <select data-f=acct><option value="">All accounts</option>${accts.map(a => `<option ${S.acct === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
          ${S.view === 'perception' ? '' : `<select data-f=topic><option value="">All topics</option>${[...Object.keys(CFG.topics), 'Other'].map(t => `<option value=${t} ${S.topic === t ? 'selected' : ''}>${t === 'DfC' ? 'Defender for Cloud' : t}</option>`).join('')}</select>`}
          <input data-f=q placeholder="Search name, people, notes" value="${esc(S.q)}">
          <span class=count>${R.length} opportunities · ${short(sum(R))}</span>
        </div>
        ${hint(R)}
        ${updates()}
        ${outdated ? `<div class="hint old"><b>One step left to finish the update to version ${VERSION}.</b> Open <code>${/Edg\//.test(navigator.userAgent) ? 'edge' : 'chrome'}://extensions</code>, click the reload arrow on MSX dashboard, then refresh this page. Until then, refreshing closes the dashboard.</div>` : ''}
      </header>
      <main>${S.ae ? accountsEditor(false) : { overview, opps, perception, timeline, gbb, support }[S.view](R)}</main>
      <div id=bar></div>
      ${S.ae ? '' : S.bulk ? bulkPanel() : S.open ? drawer(D.rows.find(r => r.id === S.open)) : ''}`;
    document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px');
    window.scrollTo(0, render.view === S.view ? y : 0);
    render.view = S.view;
    const a = document.querySelector('aside'); if (a && sameDrawer) a.scrollTop = ay;
    wire(); drawBar(); keep();
  }

  function kpi(label, value, sub, cls = '') { return `<div class="kpi ${cls}"><div class=kl>${label}</div><div class=kv>${value}</div><div class=ks>${sub}</div></div>`; }
  function bars(items, fmt = v => v) {
    const max = Math.max(1, ...items.map(i => i.v));
    return `<div class=bars>${items.map(i => `<div class=bar ${i.f ? `data-${i.f[0]}="${esc(i.f[1])}"` : ''}><div class=bl title="${esc(i.l)}">${esc(i.l)}</div><div class=bt><div class=bf style="width:${(i.v / max * 100).toFixed(1)}%"></div></div><div class=bv>${fmt(i.v)}${i.n != null ? ` <span>· ${i.n}</span>` : ''}</div></div>`).join('')}</div>`;
  }

  function overview(R) {
    const od = R.filter(r => r.close && r.close < today), noVal = R.filter(r => !r.val), ms = R.flatMap(r => r.ms.filter(m => m.active));
    const mine = R.filter(r => r.mine), noUpd = mine.filter(r => !r.lastGbb || r.lastGbb.at.slice(0, 10) < stale);
    const byAcct = accts.map(a => { const x = R.filter(r => r.acct === a); return { l: a, v: sum(x), n: x.length, f: ['acct', a] }; }).filter(i => i.n).sort((a, b) => b.v - a.v);
    const byStage = STAGES.map(s => { const x = R.filter(r => r.stage === s); return { l: s, v: x.length, n: null, val: sum(x) }; });
    const byTopic = [...Object.keys(CFG.topics), 'Other'].map(t => { const x = R.filter(r => r.topics.includes(t)); return { l: t === 'DfC' ? 'Defender for Cloud' : t, v: sum(x), n: x.length, f: ['topic', t] }; }).filter(i => i.n);
    const msAll = R.flatMap(r => r.ms);
    const msStatus = [...new Set(msAll.map(m => m.status || 'No status'))].map(s => ({ l: s, v: msAll.filter(m => (m.status || 'No status') === s).length })).sort((a, b) => b.v - a.v);
    const gb = gbbStatusBars(R);
    const soon =R.filter(r => r.close && r.close >= today && r.close <= daysAgo(-30)).sort((a, b) => a.close.localeCompare(b.close));
    const attention = [
      ...od.map(r => ({ r, why: `Close date ${r.close} has passed` })),
      ...soon.map(r => ({ r, why: `Closes ${r.close}` })),
      ...(S.team !== 'n' ? noUpd.map(r => ({ r, why: r.lastGbb ? `Last GBB update ${r.lastGbb.at.slice(0, 10)}` : 'No GBB update yet' })) : []),
    ];
    const seen = new Set(); const att = attention.filter(a => !seen.has(a.r.id) && seen.add(a.r.id));
    return `
      <section class=kpis>
        ${kpi('Opportunities', R.length, short(sum(R)) + ' pipeline')}
        ${kpi('Active milestones', ms.length, short(sum(ms, 'monthly')) + ' / month')}
        ${kpi('Past close date', od.length, short(sum(od)), od.length ? 'warn' : '')}
        ${kpi('Closing in 30 days', soon.length, short(sum(soon)))}
        ${kpi('No value set', noVal.length, 'value is $0')}
        ${S.team !== 'n' ? kpi('Need a GBB update', noUpd.length, `none in ${CFG.staleDays} days`, noUpd.length ? 'warn' : '') : ''}
      </section>
      <section class=grid>
        <div class=card><h3>Pipeline by account</h3>${bars(byAcct, short)}</div>
        <div class=card><h3>Stage progress</h3>
          <div class=funnel>${byStage.map((s, i) => `<div class=fs><div class=fn>${i + 1}</div><div class=fl>${s.l}</div><div class=fc>${s.v}</div><div class=fv>${short(s.val)}</div></div>`).join('')}</div>
          <h3 class=mt>By topic</h3>${bars(byTopic, short)}</div>
        <div class=card><h3>Milestone status <span class=muted>all milestones</span></h3>${msAll.length ? bars(msStatus) : '<p class=muted>No milestones.</p>'}
          <h3 class=mt>Latest GBB status</h3>${gb.length ? bars(gb) : '<p class=muted>No GBB updates yet.</p>'}</div>
        <div class="card wide"><h3>Needs attention <span class=muted>${att.length}</span></h3>
          ${att.length ? `<table><tbody>${att.slice(0, 40).map(({ r, why }) => `<tr data-open=${r.id}><td>${esc(r.acct)}</td><td><b>${esc(r.name)}</b><div class=muted>${r.num}</div></td><td class=n>${money(r.val)}</td><td>${stageBar(r.stage)}</td><td class=warnt>${esc(why)}</td></tr>`).join('')}</tbody></table>` : '<p class=muted>Nothing needs attention.</p>'}</div>
      </section>`;
  }

  function stageBar(s) {
    const i = stageIdx(s);
    return `<div class=stage title="${esc(s)}">${STAGES.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}<span>${esc(s || '—')}</span></div>`;
  }

  function opps(R) {
    const cols = [['acct', 'Account'], ['name', 'Opportunity'], ['topics', 'Tags'], ['val', 'Value'], ['close', 'Close'], ['stage', 'Progress'], ['ms', 'Milestones'], ['lastGbb', 'Last GBB update'], ['lastTouch', 'Last activity'], ['owner', 'Owner']];
    const key = { val: r => r.val, close: r => r.close || '9999', stage: r => stageIdx(r.stage), ms: r => sum(r.ms.filter(m => m.active), 'monthly'), lastGbb: r => r.lastGbb?.at || '', lastTouch: r => r.lastTouch, topics: r => r.topics.join() }[S.sort.k] || (r => String(r[S.sort.k] || '').toLowerCase());
    const sorted = [...R].sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * (S.sort.asc ? 1 : -1); });
    return `<table class=list><thead><tr>${pickAll()}${cols.map(([k, l]) => `<th data-sort=${k} class="${S.sort.k === k ? (S.sort.asc ? 'asc' : 'desc') : ''}">${l}</th>`).join('')}</tr></thead><tbody>
      ${sorted.map(r => { const am = r.ms.filter(m => m.active); return `<tr data-open=${r.id} class="${S.open === r.id ? 'sel' : ''}">${pick(r)}
        <td>${esc(r.acct)}${r.sub && r.sub !== r.acct ? `<div class=muted>${esc(r.sub)}</div>` : ''}</td>
        <td><b>${esc(r.name)}</b><div class=muted>${r.num}</div></td>
        <td>${r.mine ? '<span class="tag me">My team</span>' : ''}${r.added >= recent ? `<span class="tag new">Added ${r.added.slice(8)}/${r.added.slice(5, 7)}</span>` : ''}${r.topics.map(t => `<span class=tag>${t}</span>`).join('')}</td>
        <td class=n>${money(r.val)}</td>
        <td class="${r.close && r.close < today ? 'warnt' : ''}">${r.close || '—'}</td>
        <td>${stageBar(r.stage)}</td>
        <td>${am.length ? `${am.length} · ${short(sum(am, 'monthly'))}/mo` : '<span class=muted>—</span>'}</td>
        <td>${r.lastGbb ? `${r.lastGbb.at.slice(0, 10)}<div><span class="st ${cls(r.lastGbb.gbb.statusNorm)}">${esc(r.lastGbb.gbb.Status || '—')}</span></div>` : '<span class=muted>—</span>'}</td>
        <td>${r.lastTouch || '<span class=muted>—</span>'}</td>
        <td>${esc(r.owner)}</td></tr>`; }).join('')}
      </tbody></table>`;
  }

  function perception(R) {
    const pm = R.flatMap(r => r.pms.map(m => ({ ...m, r })));
    const act = pm.filter(m => m.active), committed = act.filter(m => /^committed/i.test(m.commit));
    const next60 = act.filter(m => m.date >= today && m.date <= daysAgo(-60));
    const mine = R.filter(r => r.mine), noUpd = mine.filter(r => !r.lastGbb || r.lastGbb.at.slice(0, 10) < stale);
    const byAcct = [...new Set(R.map(r => r.acct))].map(a => { const x = act.filter(m => m.r.acct === a); return { l: a, v: sum(x, 'monthly'), n: R.filter(r => r.acct === a).length, f: ['acct', a] }; }).sort((a, b) => b.v - a.v || b.n - a.n);
    const months = [...new Set(act.map(m => m.date.slice(0, 7)))].filter(Boolean).sort();
    const byMonth = months.map(mo => { const x = act.filter(m => m.date.startsWith(mo)); return { l: new Date(mo + '-01T00:00:00Z').toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), v: sum(x, 'monthly'), n: x.length }; });
    const msStatus = [...new Set(pm.map(m => m.status || 'No status'))].map(s => ({ l: s, v: pm.filter(m => (m.status || 'No status') === s).length })).sort((a, b) => b.v - a.v);
    const gb = gbbStatusBars(R);
    const rows =[...R].sort((a, b) => (b.mine - a.mine) || (a.pms.find(m => m.active)?.date || '9999').localeCompare(b.pms.find(m => m.active)?.date || '9999'));
    return `
      <section class=kpis>
        ${kpi('Perception opportunities', R.length, `${mine.length} on my team · ${R.length - mine.length} not`)}
        ${kpi('Active Perception milestones', act.length, short(sum(act, 'monthly')) + ' / month')}
        ${kpi('Committed', committed.length, short(sum(committed, 'monthly')) + ' / month')}
        ${kpi('Uncommitted', act.length - committed.length, short(sum(act, 'monthly') - sum(committed, 'monthly')) + ' / month')}
        ${kpi('Milestones due in 60 days', next60.length, short(sum(next60, 'monthly')) + ' / month')}
        ${kpi('Mine needing a GBB update', noUpd.length, `none in ${CFG.staleDays} days`, noUpd.length ? 'warn' : '')}
      </section>
      <section class=grid>
        <div class=card><h3>Monthly milestone value by account</h3>${byAcct.length ? bars(byAcct, short) : '<p class=muted>None.</p>'}</div>
        <div class=card><h3>Milestone value by month</h3>${byMonth.length ? bars(byMonth, short) : '<p class=muted>No active milestones.</p>'}</div>
        <div class=card><h3>Milestone status <span class=muted>all Perception milestones</span></h3>${pm.length ? bars(msStatus) : '<p class=muted>None.</p>'}
          <h3 class=mt>Latest GBB status</h3>${gb.length ? bars(gb) : '<p class=muted>No GBB updates yet.</p>'}</div>
      </section>
      <table class="list mt">
        <thead><tr>${pickAll()}<th>Account</th><th>Opportunity</th><th>Progress</th><th>Perception milestones</th><th>Next milestone</th><th>Last GBB update</th><th>Next steps</th><th>Owner</th></tr></thead><tbody>
        ${rows.map(r => { const a = r.pms.filter(m => m.active), nx = a[0], g = r.lastGbb; return `<tr data-open=${r.id}>${pick(r)}
          <td>${esc(r.acct)}${r.sub && r.sub !== r.acct ? `<div class=muted>${esc(r.sub)}</div>` : ''}</td>
          <td><b>${esc(r.name)}</b><div class=muted>${r.num}</div>${r.mine ? '<span class="tag me">My team</span>' : '<span class=tag>Not on my team</span>'}${r.added >= recent ? `<span class="tag new">Added ${r.added.slice(8)}/${r.added.slice(5, 7)}</span>` : ''}</td>
          <td>${stageBar(r.stage)}</td>
          <td>${a.length ? `${a.length} active · ${short(sum(a, 'monthly'))}/mo` : '<span class=muted>None active</span>'}${r.pms.length > a.length ? `<div class=muted>${r.pms.length - a.length} closed</div>` : ''}</td>
          <td>${nx ? `<span class="${nx.date < today ? 'warnt' : ''}">${nx.date}</span><div class=muted>${esc(nx.num)} · ${esc(nx.status)} · ${esc(nx.commit)}</div>` : '<span class=muted>—</span>'}</td>
          <td class="${r.mine && (!g || g.at.slice(0, 10) < stale) ? 'warnt' : ''}">${g ? `${g.at.slice(0, 10)}<div><span class="st ${cls(g.gbb.statusNorm)}">${esc(g.gbb.Status || '—')}</span></div>` : r.mine ? 'None' : '<span class=muted>—</span>'}</td>
          <td>${esc(g?.gbb['Next steps'] || '')}</td>
          <td>${esc(r.owner)}</td></tr>`; }).join('') || '<tr><td colspan=9 class=muted>No Perception opportunities match the filters.</td></tr>'}
        </tbody></table>`;
  }

  const statusLabel = g => g.statusNorm && g.statusNorm !== 'Other' ? g.statusNorm : (g.Status.split(/[.,;]/)[0].trim().replace(/^\w/, c => c.toUpperCase()).replace(/\B\w+/g, w => w.toLowerCase()) || 'No status');
  function gbbStatusBars(R) {
    const c = {}; R.forEach(r => { if (r.lastGbb) { const l = statusLabel(r.lastGbb.gbb); c[l] = (c[l] || 0) + 1; } });
    return Object.entries(c).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v);
  }
  const cls = s => ({ 'On track': 'ok', 'Likely to GA': 'ok', 'Blocked': 'bad', 'Technical win': 'win', 'Commercial win': 'win', 'Won': 'win', 'Lost': 'bad', 'Cancelled': 'bad', 'At Risk': 'risk' }[s] || '');

  function entry(e, r) {
    const g = e.gbb;
    return `<div class="ev ${g ? 'gbb' : ''}">
      <div class=eh><span class=ek>${esc(g ? 'GBB update' : e.kind)}</span>${r ? `<a data-open=${r.id}>${esc(r.acct)} · ${esc(r.name)}</a>` : ''}<span class=muted>${e.at.slice(0, 16).replace('T', ' ')} · ${esc(e.by)}</span></div>
      ${g ? `<div class=gg><div><b>Status</b> <span class="st ${cls(g.statusNorm)}">${esc(g.Status || '—')}</span></div><div><b>Activities</b> ${esc(g.Activities || '—')}</div>
        <div><b>Blockers</b> ${esc(g.Blockers || '—')}</div><div><b>Next steps</b> ${esc(g['Next steps'] || '—')}</div><div class=full><b>Notes</b> ${esc(g.Notes || '—')}</div></div>`
        : `${e.subject ? `<div class=es>${esc(e.subject)}</div>` : ''}${e.text ? `<div class=et>${esc(e.text.slice(0, 1200))}</div>` : ''}${e.file ? `<div class=muted>Attachment: ${esc(e.file)}</div>` : ''}`}
    </div>`;
  }

  function timeline(R) {
    const ev = R.flatMap(r => r.tl.filter(e => !S.tlMe || e.byMe).map(e => ({ e, r }))).sort((a, b) => b.e.at.localeCompare(a.e.at));
    return `<div class=tlbar><label><input type=checkbox data-tlme ${S.tlMe ? 'checked' : ''}> Only entries I created</label><span class=muted>${ev.length} entries</span></div>
      <div class=feed>${ev.slice(0, 300).map(({ e, r }) => entry(e, r)).join('') || '<p class=muted>No timeline entries.</p>'}</div>`;
  }

  function gbb(R) {
    const mine = R.filter(r => r.mine).sort((a, b) => (a.lastGbb?.at || '').localeCompare(b.lastGbb?.at || ''));
    const all = R.flatMap(r => r.gbb.map(e => ({ e, r })));
    const dupes = R.filter(r => { const d = r.gbb.map(e => e.at.slice(0, 10)); return d.length !== new Set(d).size; });
    return `<section class=kpis>
        ${kpi('GBB updates logged', all.length, `on ${R.filter(r => r.gbb.length).length} opportunities`)}
        ${kpi('Mine without an update', mine.filter(r => !r.lastGbb).length, 'never updated', 'warn')}
        ${kpi(`Stale (> ${CFG.staleDays} days)`, mine.filter(r => r.lastGbb && r.lastGbb.at.slice(0, 10) < stale).length, 'last update is old')}
        ${kpi('Possible duplicates', dupes.length, 'two updates on the same day', dupes.length ? 'warn' : '')}
      </section>
      <table class=list><thead><tr>${pickAll()}<th>Account</th><th>Opportunity</th><th>Progress</th><th>Updates</th><th>Last update</th><th>Status</th><th>Next steps</th></tr></thead><tbody>
      ${mine.map(r => { const g = r.lastGbb; return `<tr data-open=${r.id}>${pick(r)}<td>${esc(r.acct)}</td><td><b>${esc(r.name)}</b><div class=muted>${r.num}</div></td><td>${stageBar(r.stage)}</td>
        <td class=n>${r.gbb.length}</td><td class="${!g || g.at.slice(0, 10) < stale ? 'warnt' : ''}">${g ? g.at.slice(0, 10) : 'None'}</td>
        <td>${g ? `<span class="st ${cls(g.gbb.statusNorm)}">${esc(g.gbb.Status)}</span>` : ''}</td><td>${esc(g?.gbb['Next steps'] || '')}</td></tr>`; }).join('') || '<tr><td colspan=8 class=muted>Switch the first filter to "On my deal team" or "All".</td></tr>'}
      </tbody></table>`;
  }

  function drawer(r) {
    if (!r) return '';
    const am = r.ms;
    return `<aside><div class=dh><div><div class=muted>${esc(r.acct)}${r.sub && r.sub !== r.acct ? ' · ' + esc(r.sub) : ''}</div><h2>${esc(r.name)}</h2>
        <div class=muted>${r.num} · <a href="${oppUrl(r.id)}" target=_blank>Open in MSX ↗</a></div></div><button data-close>✕</button></div>
      ${actions(r)}
      <div class=dg>
        <div><b>Value</b>${money(r.val)}</div><div><b>Close</b><span class="${r.close && r.close < today ? 'warnt' : ''}">${r.close || '—'}</span></div>
        <div><b>Owner</b>${esc(r.owner)}</div><div><b>Sales play</b>${esc(r.play || '—')}</div>
        <div class=full><b>Progress</b>${stageBar(r.stage)}</div>
        <div class=full><b>Deal team</b>${r.team.map(esc).join(', ') || '—'}</div>
        ${r.desc ? `<div class=full><b>Description</b>${esc(r.desc)}</div>` : ''}
        ${r.fc ? `<div class=full><b>Forecast comments</b><div class=et>${esc(r.fc)}</div></div>` : ''}
      </div>
      <h3>Milestones <span class=muted>${am.length}</span></h3>
      ${am.length ? `<table><thead><tr><th>Milestone</th><th>Workload</th><th>Monthly</th><th>Date</th><th>Status</th></tr></thead><tbody>${am.map(m => `<tr class="${m.active ? '' : 'dim'}"><td>${esc(m.num)}<div class=muted>${esc(m.name)}</div></td><td>${esc(m.workload)}</td><td class=n>${money(m.monthly)}</td><td>${m.date}</td><td>${esc(m.status)}<div class=muted>${esc(m.commit)}</div></td></tr>`).join('')}</tbody></table>` : '<p class=muted>No milestones.</p>'}
      <h3>Timeline <span class=muted>${r.tl.length}</span></h3>
      <div class=feed>${r.tl.map(e => entry(e)).join('') || '<p class=muted>No notes or activities yet.</p>'}</div>
    </aside>`;
  }

  // ---------- writes: GBB update and deal team ----------
  const p2 = n => String(n).padStart(2, '0');
  const gbbTitle = () => { const x = new Date(); return `Security GBB Update - ${p2(x.getDate())}/${p2(x.getMonth() + 1)}/${x.getFullYear()}`; };
  const gbbValues = f => ({ Activities: [...ACTIVITIES.filter(a => f.Activities.includes(a)), f.ActExtra.trim()].filter(Boolean).join(', '), Status: f.Status, Blockers: f.Blockers.trim(), 'Next steps': f['Next steps'].trim(), Notes: f.Notes.trim() });
  const noteHtml = v => '<div class="ck-content" data-wrapper="true" dir="ltr" style="--ck-image-style-spacing: 1.5em; --ck-inline-image-style-spacing: calc(var(--ck-image-style-spacing) / 2); font-family: Segoe UI; font-size: 11pt;"><p style="margin: 0;">'
    + GBB_FIELDS.map(k => `${k}: ${esc(v[k]).replace(/\r?\n/g, '<br>')}`).join('<br>') + '</p></div>';

  async function send(method, path, body) {
    const r = await api(path, { method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'OData-MaxVersion': '4.0', 'OData-Version': '4.0' }, body: JSON.stringify(body) });
    return (r.headers.get('OData-EntityId') || '').match(/\(([^)]+)\)$/)?.[1];
  }

  const isDated = (subject, title) => /^\s*security gbb update/i.test(subject || '') && subject.includes(title.slice(-10));
  const hasToday = r => r.tl.some(e => e.kind === 'Note' && isDated(e.subject, gbbTitle()));
  const sameNote = (a, b) => { const x = parseGbb(plain(a)), y = parseGbb(plain(b)); return GBB_FIELDS.every(k => x[k].replace(/\s+/g, ' ') === y[k].replace(/\s+/g, ' ')); };
  function addNote(r, n, by, byMe) {
    if (r.tl.some(e => e.kind === 'Note' && e.at === n.createdon && e.subject === n.subject)) return;
    const e = { kind: 'Note', subject: n.subject, text: plain(n.notetext), at: n.createdon, by, byMe, file: '' };
    e.gbb = parseGbb(e.text);
    r.tl.unshift(e); r.gbb.unshift(e); r.lastGbb = e; r.lastTouch = e.at.slice(0, 10);
  }

  // Looks in MSX before writing, and gives the note its id here: MSX refuses a second note with the same id, so neither
  // a retry nor the browser resending a dropped request can post it twice.
  // Returns 'ok' (posted), 'had' (this exact note is already there) or 'dated' (another update has the same date).
  async function postGbb(r, f, title, again) {
    const html = noteHtml(gbbValues(f)), me = D.myName || 'You';
    const there = (await all(`annotations?$select=subject,notetext,createdon,_createdby_value&$filter=_objectid_value eq ${r.id} and startswith(subject,'Security GBB Update')`)).filter(n => isDated(n.subject, title));
    there.forEach(n => addNote(r, n, n['_createdby_value' + F] || '', n._createdby_value === D.me));
    if (there.some(n => n._createdby_value === D.me && sameNote(n.notetext, html))) return 'had';
    if (there.length && !again) return 'dated';
    const id = globalThis.crypto.randomUUID();
    try { await send('POST', 'annotations', { annotationid: id, subject: title, notetext: html, 'objectid_opportunity@odata.bind': `/opportunities(${r.id})` }); }
    catch (e) {
      if (e.auth) e.message += '. Trying again first checks whether the note arrived';
      if (e.auth || !(await all(`annotations?$select=subject&$filter=annotationid eq ${id}`)).length) throw e;
    }
    let n;
    try { n = await api(`annotations(${id})?$select=subject,notetext,createdon`); } catch (e) { n = { subject: title, notetext: html, createdon: new Date().toISOString() }; }
    addNote(r, n, me, true);
    return 'ok';
  }

  async function joinTeam(r) {
    const team = () => all(`msp_dealteams?$select=_msp_dealteamuserid_value&$filter=statecode eq 0 and _msp_parentopportunityid_value eq ${r.id}`);
    let t = await team();
    if (!t.some(x => x._msp_dealteamuserid_value === D.me)) {
      await send('POST', 'msp_dealteams', { 'msp_parentopportunityid@odata.bind': `/opportunities(${r.id})`, 'msp_dealteamuserid@odata.bind': `/systemusers(${D.me})`, msp_dateadded: new Date().toISOString() });
      t = await team();
      if (!t.some(x => x._msp_dealteamuserid_value === D.me)) throw new Error('the record was created but you are not on the active deal team. Check it in MSX.');
    }
    r.team = t.map(x => x['_msp_dealteamuserid_value' + F]).filter(Boolean); r.mine = true; r.added = r.added || today;
  }

  function actions(r) {
    if (D.offline) return '';
    const f = S.form && S.form.id === r.id ? S.form : null;
    const m = S.msg && S.msg.id === r.id ? `<div class="msg ${S.msg.ok ? 'ok' : 'bad'}">${esc(S.msg.text)}</div>` : '';
    const btns = (r.mine ? '' : `<button class="act pri" data-do=join ${S.busy ? 'disabled' : ''}>${S.busy ? 'Adding you…' : 'Add me to the deal team'}</button>`)
      + (f ? '' : `<button class="act pri" data-do=gbb>Add GBB update</button>`);
    return m + (btns ? `<div class=acts>${btns}</div>` : '') + (f ? gbbForm(r, f) : '');
  }

  const newForm = o => ({ ...o, Activities: [], ActExtra: '', Status: '', Blockers: '', 'Next steps': '', Notes: '' });
  const cur = () => S.bulk || S.form;
  const missing = f => !f.Activities.length && !f.ActExtra.trim() ? 'Choose at least one activity, or type one in the box.' : !f.Status ? 'Choose a status.' : '';
  const errBox = f => f.err ? `<div class="msg bad">${esc(f.err)}</div>` : '';
  const notePreview = (f, title) => { const v = gbbValues(f); return `<div class=prev><b>${esc(title)}</b>\n${GBB_FIELDS.map(k => `${k}: ${esc(v[k])}`).join('\n')}</div>`; };
  const gbbInputs = f => `
      <div class=fr><b>Title</b>${esc(gbbTitle())}</div>
      <div class=fr><b>Activities</b><div class=chk>${ACTIVITIES.map(a => `<label><input type=checkbox data-fa="${esc(a)}" ${f.Activities.includes(a) ? 'checked' : ''}> ${esc(a)}</label>`).join('')}</div>
        <input class=fx data-ft=ActExtra placeholder="Other activities or insights (optional)" value="${esc(f.ActExtra)}"></div>
      <div class=fr><b>Status</b><div class=chk>${POST_STATUS.map(s => `<label><input type=radio name=gst data-fs="${esc(s)}" ${f.Status === s ? 'checked' : ''}> ${esc(s)}</label>`).join('')}</div></div>
      ${['Blockers', 'Next steps', 'Notes'].map(k => `<div class=fr><b>${k}</b><textarea data-ft="${k}" rows=2>${esc(f[k])}</textarea></div>`).join('')}`;

  function gbbForm(r, f) {
    const off = f.busy ? 'disabled' : '';
    if (f.preview) return `<div class=form><h3>Check, then post</h3>${notePreview(f, gbbTitle())}${hasToday(r) ? '<div class="msg bad">This opportunity already has a GBB update dated today. Posting adds a second one.</div>' : ''}${errBox(f)}
        <button class="act pri" data-do=post ${off}>${f.busy ? 'Posting…' : 'Post to MSX'}</button><button class=act data-do=edit ${off}>Back to edit</button><button class=act data-do=cancel ${off}>Cancel</button></div>`;
    return `<div class=form><h3>New GBB update</h3>${gbbInputs(f)}
      ${errBox(f)}<button class="act pri" data-do=preview>Preview</button>${r.lastGbb ? `<button class=act data-do=copy>Copy from last update</button>` : ''}<button class=act data-do=cancel>Cancel</button></div>`;
  }

  async function act(k, r) {
    const f = S.form;
    if (f?.busy || S.busy) return;
    if (k === 'gbb') { S.form = newForm({ id: r.id }); S.msg = null; }
    else if (k === 'cancel') S.form = null;
    else if (k === 'edit') { f.preview = false; f.err = ''; }
    else if (k === 'copy') {
      const g = r.lastGbb.gbb;
      const parts = (g.Activities || '').split(',').map(x => x.trim()).filter(Boolean);
      Object.assign(f, { Activities: ACTIVITIES.filter(x => parts.some(p => p.toLowerCase() === x.toLowerCase())), ActExtra: parts.filter(p => !ACTIVITIES.some(x => x.toLowerCase() === p.toLowerCase())).join(', '), Status: POST_STATUS.includes(g.statusNorm) ? g.statusNorm : '', Blockers: g.Blockers || '', 'Next steps': g['Next steps'] || '', Notes: g.Notes || '', err: '' });
    }
    else if (k === 'preview') { f.err = missing(f); f.preview = !f.err; }
    else if (k === 'post') {
      const again = hasToday(r), title = gbbTitle();
      f.busy = true; f.err = ''; hold(true); render();
      try {
        const st = await postGbb(r, f, title, again);
        if (st === 'dated') f.err = 'Not posted: a GBB update dated today was added in MSX after this page loaded. Click Post to MSX again to add yours as well.';
        else { S.form = null; S.msg = { id: r.id, ok: true, text: st === 'had' ? `This exact update is already in MSX as "${title}". Nothing was added.` : `Posted "${title}" to MSX.` }; }
      } catch (e) { f.err = 'Not posted: ' + e.message; }
      f.busy = false; hold(false);
    }
    else if (k === 'join') {
      if (!confirm(`Add yourself to the deal team of:\n\n${r.name} (${r.num})\n${r.acct}`)) return;
      S.busy = true; S.msg = null; render();
      try { await joinTeam(r); S.msg = { id: r.id, ok: true, text: 'You are now on the deal team.' }; }
      catch (e) { S.msg = { id: r.id, ok: false, text: 'Not added: ' + e.message }; }
      S.busy = false;
    }
    render();
  }

  // Asks before leaving the page while something is being written.
  const guard = e => { e.preventDefault(); e.returnValue = ''; };
  const hold = on => globalThis[on ? 'addEventListener' : 'removeEventListener']('beforeunload', guard);

  // ---------- one GBB update for several opportunities ----------
  const row = id => D.rows.find(r => r.id === id);
  const pick = r => D.offline ? '' : `<td class=pk><input type=checkbox data-pick=${r.id} aria-label="Select ${esc(r.name)}" ${S.sel.includes(r.id) ? 'checked' : ''}></td>`;
  const pickAll = () => D.offline ? '' : '<th class=pk><input type=checkbox data-pickall aria-label="Select all shown" title="Select all shown"></th>';
  function drawBar() {
    const bar = document.getElementById('bar'), n = S.sel.length, on = n && !S.bulk && !S.ae;
    bar.className = on ? 'on' : '';
    bar.innerHTML = on ? `<b>${n} selected</b><span>${new Set(S.sel.map(id => row(id).acct)).size} account(s)</span><button class="act pri" data-bar=bulk>Add the same GBB update</button><button class=act data-bar=clear>Clear selection</button>` : '';
    bar.querySelectorAll('[data-bar]').forEach(b => b.onclick = () => {
      if (b.dataset.bar === 'clear') S.sel = [];
      else {
        if (S.form && !confirm('Discard the GBB update you started for one opportunity?')) return;
        S.form = null; S.open = null; S.bulk = newForm({ ids: [...S.sel], res: {}, again: false });
      }
      render();
    });
    const boxes = [...document.querySelectorAll('[data-pick]')], a = document.querySelector('[data-pickall]');
    boxes.forEach(b => b.checked = S.sel.includes(b.dataset.pick));
    if (a) { const c = boxes.filter(b => b.checked).length; a.checked = c > 0 && c === boxes.length; a.indeterminate = c > 0 && c < boxes.length; }
  }

  const posted = (b, id) => ['ok', 'had'].includes(b.res[id]?.st);
  const todo = b => b.ids.filter(id => !posted(b, id) && (b.again || !hasToday(row(id))));
  function bulkPanel() {
    const b = S.bulk, off = b.busy ? 'disabled' : '', did = b.ids.filter(id => posted(b, id)).length, t = todo(b), bad = b.ids.filter(id => b.res[id]?.st === 'bad').length;
    const skip = b.ids.filter(id => !posted(b, id) && hasToday(row(id))).length;
    const state = id => { const x = b.res[id], r = row(id);
      return x?.st === 'busy' ? '<span class=st>Posting…</span>' : x?.st === 'ok' ? '<span class="st ok">Posted</span>' : x?.st === 'had' ? '<span class="st ok">Already in MSX</span>'
        : x?.st === 'bad' ? `<span class="st bad">${x.lost ? 'Not confirmed' : 'Not posted'}</span><div class=muted>${esc(x.msg)}</div>` : hasToday(r) && !b.again ? '<span class="st risk">Skipped</span><div class=muted>has an update dated today</div>' : '<span class=st>Ready</span>'; };
    const list = `<table><tbody>${b.ids.map(id => { const r = row(id); return `<tr><td><b>${esc(r.name)}</b><div class=muted>${esc(r.acct)} · ${esc(r.num)}${r.mine ? '' : ' · not on your deal team'}</div></td><td>${b.preview ? state(id) : ''}</td><td class=n>${did || b.busy ? '' : `<button class=act data-bdrop=${id} title="Remove from this update">✕</button>`}</td></tr>`; }).join('')}</tbody></table>`;
    const body = b.preview ? `<div class=form><h3>${did || b.busy ? 'Progress' : 'Check, then post'}</h3>${notePreview(b, did ? b.title : gbbTitle())}
        ${skip ? `<label class=again><input type=checkbox data-bagain ${b.again ? 'checked' : ''} ${off}> Also post to the ${skip} that already ${skip === 1 ? 'has' : 'have'} a GBB update dated today</label>` : ''}
        ${did || bad ? `<div class="msg ${bad ? 'bad' : 'ok'}">${did} of ${b.ids.length} posted${bad ? `, ${bad} not` : ''}.${b.busy ? ' Keep this tab open.' : ''}</div>` : ''}${errBox(b)}
        ${b.busy ? `<button class=act data-bdo=stop ${b.stop ? 'disabled' : ''}>${b.stop ? 'Stopping…' : 'Stop after this one'}</button>`
          : `${t.length ? `<button class="act pri" data-bdo=post>${did || bad ? 'Post to the remaining' : 'Post to'} ${t.length} ${t.length === 1 ? 'opportunity' : 'opportunities'}</button>` : ''}${did ? `<button class="act ${t.length ? '' : 'pri'}" data-bdo=done>Done</button>` : '<button class=act data-bdo=edit>Back to edit</button><button class=act data-bdo=cancel>Cancel</button>'}`}</div>`
      : `<div class=form><h3>New GBB update</h3>${gbbInputs(b)}${errBox(b)}<button class="act pri" data-bdo=preview>Preview</button><button class=act data-bdo=cancel>Cancel</button></div>`;
    return `<aside class=bulk><div class=dh><div><h2>Same GBB update for ${b.ids.length} ${b.ids.length === 1 ? 'opportunity' : 'opportunities'}</h2><div class=muted>Each opportunity gets its own note, with the same text.</div></div></div>
      ${body}<h3>Opportunities</h3>${list}</aside>`;
  }
  function drawBulk() {
    const a = document.querySelector('aside.bulk'); if (!a || !S.bulk) return;
    const y = a.scrollTop; a.outerHTML = bulkPanel(); document.querySelector('aside.bulk').scrollTop = y;
    wireForm(); keep();
  }
  async function bulkAct(k) {
    const b = S.bulk;
    if (k === 'stop') { b.stop = true; return drawBulk(); }
    if (b.busy) return;
    if (k === 'cancel') { S.bulk = null; return render(); }
    if (k === 'done') { const left = todo(b); S.sel = left; S.bulk = null; return render(); }
    if (k === 'edit') Object.assign(b, { preview: false, err: '' });
    if (k === 'preview') { b.err = missing(b); b.preview = !b.err; }
    if (k === 'post') {
      if (!b.ids.some(id => posted(b, id))) b.title = gbbTitle();
      Object.assign(b, { busy: true, stop: false, err: '' }); hold(true);
      for (const id of todo(b)) {
        if (b.stop) break;
        b.res[id] = { st: 'busy' }; drawBulk();
        try { const st = await postGbb(row(id), b, b.title, b.again); if (st === 'dated') delete b.res[id]; else b.res[id] = { st }; }
        catch (e) {
          b.res[id] = { st: 'bad', msg: e.message, lost: !!e.auth };
          if (e.auth) { b.err = 'Stopped: the rest were not tried. Sign in to MSX in another tab, then post to the remaining opportunities.'; break; }
        }
      }
      b.busy = false; b.done = !todo(b).length; hold(false);
      return render();
    }
    drawBulk();
  }

  // ---------- account list ----------
  function parseTpids(text) {
    const out = [];
    String(text).split(/\r?\n/).forEach(l => { const n = l.match(/\d{4,10}/g) || []; (/[a-z]/i.test(l) ? n.slice(-1) : n).forEach(x => out.includes(x) || out.push(x)); });
    return out;
  }
  async function lookup(tpids) {
    const names = {};
    for (const ch of chunks(tpids, 20))
      (await all(`accounts?$select=name,msp_mstopparentid,msp_parentinglevelcode&$filter=${encodeURIComponent(ch.map(t => `msp_mstopparentid eq '${t}'`).join(' or '))}`))
        .forEach(a => { const t = a.msp_mstopparentid; if (!names[t] || /top/i.test(a['msp_parentinglevelcode' + F] || '')) names[t] = a.name; });
    Object.assign(NAMES, names);
    return names;
  }
  function openAccounts() {
    if (S.bulk?.busy) return;
    const n = { ...NAMES }; (D?.rows || []).forEach(r => n[r.tpid] ??= r.acct);
    S.ae = { text: TPIDS.map(t => n[t] && n[t] !== t ? `${n[t]}  ${t}` : t).join('\n'), msg: '' };
    S.open = null; drawAccounts(); window.scrollTo(0, 0);
  }
  function accountsEditor(first) {
    const e = S.ae;
    return `<div class="card setup"><h2>My accounts</h2>
      <p>${first ? 'Add the accounts you work on to start.' : 'These are the accounts you own. Accounts you only support go in the Supporting tab.'} Paste one TPID per line. A line such as <code>CONTOSO BANK 1234567</code> also works: the number at the end is used. Every account under a TPID is included.</p>
      <p class=muted>The list is saved in this browser only, and the dashboard checks each TPID in MSX before saving it.</p>
      <textarea data-ae rows=14 placeholder="1234567&#10;FABRIKAM GROUP 7654321">${esc(e.text)}</textarea>
      ${e.msg ? `<div class="msg ${e.ok ? 'ok' : 'bad'}">${esc(e.msg)}</div>` : ''}
      <div class=aeb><button class="act pri" data-ae-do=save ${e.busy ? 'disabled' : ''}>${e.busy ? 'Checking in MSX…' : 'Save and load'}</button>${first ? '' : `<button class=act data-ae-do=cancel ${e.busy ? 'disabled' : ''}>Cancel</button>`}${CFG.tpids.length && stored() ? `<button class=act data-ae-do=reset ${e.busy ? 'disabled' : ''}>Use the built-in list</button>` : ''}</div></div>`;
  }
  function drawSetup() {
    localStorage.setItem(SEEN_KEY, VERSION);
    document.body.innerHTML = `<header><div class=brand>MSX dashboard</div></header><main>${accountsEditor(true)}</main>`;
    wireAccounts();
  }
  const drawAccounts = () => D ? render() : drawSetup();
  async function saveAccounts() {
    const e = S.ae, t = parseTpids(e.text);
    if (!t.length) { Object.assign(e, { ok: false, msg: 'No TPIDs found. Paste at least one.' }); return drawAccounts(); }
    Object.assign(e, { busy: true, msg: '' }); drawAccounts();
    try {
      const names = await lookup(t), miss = t.filter(x => !names[x]);
      e.text = t.map(x => names[x] ? `${names[x]}  ${x}` : x).join('\n');
      if (miss.length) { Object.assign(e, { busy: false, ok: false, msg: `Not found in MSX: ${miss.join(', ')}. Correct or remove ${miss.length > 1 ? 'them' : 'it'}, then save again.` }); return drawAccounts(); }
      localStorage.setItem(KEY, JSON.stringify(t));
    } catch (err) { Object.assign(e, { busy: false, ok: false, msg: 'Could not check the TPIDs: ' + err.message }); return drawAccounts(); }
    TPIDS = t; S.ae = null; S.acct = ''; setSupport(SUPPORT.filter(x => !t.includes(x))); refresh();
  }

  // ---------- supporting accounts ----------
  function setSupport(t) {
    localStorage.setItem(SUP_KEY, JSON.stringify(t)); SUPPORT = t;
  }
  function support(R) {
    const u = S.sup, list = supports(), off = u.busy ? 'disabled' : '', add = (t, l) => `<button class=act data-sadd=${t} ${off}>${l}</button>`;
    const known = t => TPIDS.includes(t) ? '<span class="tag me">My account</span>' : SUPPORT.includes(t) ? '<span class=tag>Added</span>' : add(t, 'Add');
    const more = D.offline ? [] : (D.elsewhere || []).filter(x => !TPIDS.includes(x.t) && !SUPPORT.includes(x.t));
    return `<section class=grid>
      <div class=card><h3>Accounts you support <span class=muted>${list.length}</span></h3>
        <p class=muted>Accounts you don't own but help with. They stay out of the other tabs' totals unless you switch the first filter there to Supporting accounts or My + supporting.</p>
        ${D.offline ? '' : `<div class=sadd><input data-sq placeholder="TPID or account name" value="${esc(u.q)}" ${off}><button class="act pri" data-sgo ${off}>${u.busy ? 'Working…' : 'Find or add'}</button></div>
        ${u.msg ? `<div class="msg ${u.ok ? 'ok' : 'bad'}">${esc(u.msg)}</div>` : ''}
        ${u.found ? `<table><tbody>${u.found.map(x => `<tr><td><b>${esc(x.name)}</b><div class=muted>TPID ${esc(x.t)}${x.via ? ` · matches ${esc(x.via)}` : ''}</div></td><td class=n>${known(x.t)}</td></tr>`).join('')}</tbody></table>` : ''}`}
        ${list.length ? `<table class=mt><thead><tr><th>Account</th><th>TPID</th><th>Shown</th><th>On my team</th><th></th></tr></thead><tbody>${list.map(t => { const x = D.rows.filter(r => r.tpid === t); return `<tr><td>${esc(NAMES[t] || x[0]?.acct || t)}</td><td>${esc(t)}</td><td class=n>${x.length}</td><td class=n>${x.filter(r => r.mine).length}</td><td class=n>${D.offline ? '' : `<button class=act data-sdel=${t} ${off}>Remove</button>`}</td></tr>`; }).join('')}</tbody></table>` : ''}</div>
      ${more.length ? `<div class=card><h3>Suggested <span class=muted>you are on deal teams here</span></h3><table><tbody>${more.map(x => `<tr><td><b>${esc(x.name)}</b><div class=muted>TPID ${esc(x.t)} · on ${x.n} deal team${x.n === 1 ? '' : 's'}</div></td><td class=n>${add(x.t, 'Add')}</td></tr>`).join('')}</tbody></table></div>` : ''}
      </section>
      ${list.length ? `<div class=mt>${R.length ? opps(R) : '<p class=muted>No opportunities to show with these filters.</p>'}</div>` : ''}`;
  }
  async function supportWork(fn) {
    const u = S.sup; if (u.busy) return;
    Object.assign(u, { busy: true, msg: '' }); render();
    try { await fn(u); } catch (e) { Object.assign(u, { ok: false, msg: e.message + '.' }); }
    u.busy = false; if (S.view === 'support' && !S.ae) render();
  }
  async function addSupport(u, tpids) {
    const own = tpids.filter(t => TPIDS.includes(t)), t = tpids.filter(x => !TPIDS.includes(x) && !SUPPORT.includes(x));
    const names = await lookup(t), good = t.filter(x => names[x]), miss = t.filter(x => !names[x]);
    if (good.length) { const { rows } = await loadRows(good, D.ctx); D.rows.push(...rows); setSupport([...SUPPORT, ...good]); u.q = ''; }
    const m = [];
    if (good.length) m.push(`Added ${good.map(x => names[x]).join(', ')}`);
    if (own.length) m.push(`Already in My accounts: ${own.map(x => NAMES[x] || x).join(', ')}`);
    if (miss.length) m.push(`Not found in MSX: ${miss.join(', ')}`);
    Object.assign(u, { ok: !own.length && !miss.length, msg: (m.join('. ') || 'Already in the list') + '.' });
  }
  const findSupport = () => supportWork(async u => {
    const text = u.q.trim(); u.found = null;
    if (/^[\d\s,;]+$/.test(text)) { const t = parseTpids(text); if (t.length) return addSupport(u, t); }
    if (text.length < 3) throw new Error('Type a TPID, or at least 3 letters of the account name');
    const hit = {};
    (await all(`accounts?$select=name,msp_mstopparentid&$top=200&$filter=${encodeURIComponent(`contains(name,'${text.replace(/'/g, "''")}') and msp_mstopparentid ne null`)}`)).forEach(a => hit[a.msp_mstopparentid] ??= a.name);
    const t = Object.keys(hit).slice(0, 25), names = await lookup(t);
    u.found = t.map(x => ({ t: x, name: names[x] || hit[x], via: hit[x] === names[x] ? '' : hit[x] }));
    if (!t.length) throw new Error(`No account in MSX matches "${text}"`);
  });
  function wireAccounts() {
    const b = document.body, ta = b.querySelector('textarea[data-ae]');
    if (ta) ta.oninput = () => { S.ae.text = ta.value; };
    b.querySelectorAll('[data-ae-do]').forEach(x => x.onclick = () => {
      const k = x.dataset.aeDo;
      if (k === 'save') saveAccounts();
      else if (k === 'cancel') { S.ae = null; render(); }
      else if (k === 'reset' && confirm(`Go back to the built-in list of ${CFG.tpids.length} accounts?`)) { localStorage.removeItem(KEY); TPIDS = CFG.tpids; S.ae = null; S.acct = ''; setSupport(SUPPORT.filter(x => !TPIDS.includes(x))); refresh(); }
    });
  }

  function wire() {
    const b = document.body;
    b.querySelectorAll('[data-view]').forEach(e => e.onclick = () => { S.view = e.dataset.view; render(); });
    b.querySelectorAll('select[data-f]').forEach(e => e.onchange = () => {
      S[e.dataset.f] = e.value; if (e.dataset.f === 'scope') S.acct = '';
      render();
    });
    const q = b.querySelector('input[data-f=q]');
    q.oninput = () => { S.q = q.value; clearTimeout(wire.t); wire.t = setTimeout(() => { render(); const n = document.querySelector('input[data-f=q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    b.querySelectorAll('[data-sort]').forEach(e => e.onclick = () => { const k = e.dataset.sort; S.sort = { k, asc: S.sort.k === k ? !S.sort.asc : !['val', 'ms', 'lastGbb', 'lastTouch'].includes(k) }; render(); });
    b.querySelectorAll('[data-open]').forEach(e => e.onclick = ev => { ev.stopPropagation(); if (S.bulk) return; if (S.form && S.form.id !== e.dataset.open) { if (S.form.busy || !confirm('Discard the GBB update you started?')) return; S.form = null; } S.open = e.dataset.open; render(); });
    b.querySelectorAll('[data-acct]').forEach(e => e.onclick = () => { S.acct = e.dataset.acct; if (S.view !== 'perception') S.view = 'opps'; render(); });
    b.querySelectorAll('[data-topic]').forEach(e => e.onclick = () => { S.topic = e.dataset.topic; S.view = e.dataset.topic === 'Perception' ? 'perception' : 'opps'; render(); });
    const does = { seen: () => { localStorage.setItem(SEEN_KEY, VERSION); render(); }, refresh, close, accounts: openAccounts, save: saveCopy, allteam: () => { S[teamKey()] = ''; render(); } };
    b.querySelectorAll('[data-act]').forEach(e => e.onclick = () => does[e.dataset.act]());
    const c = b.querySelector('[data-close]'); if (c) c.onclick = () => { if (S.form?.busy || S.form && S.form.id === S.open && !confirm('Discard this GBB update?')) return; S.open = null; S.form = null; render(); };
    const t = b.querySelector('[data-tlme]'); if (t) t.onchange = () => { S.tlMe = t.checked; render(); };
    b.querySelectorAll('.pk').forEach(e => e.onclick = ev => ev.stopPropagation());
    b.querySelectorAll('[data-pick]').forEach(e => e.onchange = () => { S.sel = S.sel.filter(x => x !== e.dataset.pick); if (e.checked) S.sel.push(e.dataset.pick); drawBar(); keep(); });
    const pa = b.querySelector('[data-pickall]'); if (pa) pa.onchange = () => { const ids = [...b.querySelectorAll('[data-pick]')].map(e => e.dataset.pick); S.sel = S.sel.filter(x => !ids.includes(x)); if (pa.checked) S.sel.push(...ids); drawBar(); keep(); };
    const sq = b.querySelector('[data-sq]'); if (sq) { sq.oninput = () => { S.sup.q = sq.value; }; sq.onkeydown = e => { if (e.key === 'Enter') findSupport(); }; b.querySelector('[data-sgo]').onclick = findSupport; }
    b.querySelectorAll('[data-sadd]').forEach(e => e.onclick = () => supportWork(u => addSupport(u, [e.dataset.sadd])));
    b.querySelectorAll('[data-sdel]').forEach(e => e.onclick = () => { const t = e.dataset.sdel; setSupport(SUPPORT.filter(x => x !== t)); D.rows = D.rows.filter(r => r.tpid !== t); Object.assign(S.sup, { ok: true, msg: `Removed ${NAMES[t] || t} from this list. Nothing changed in MSX.` }); show(); });
    wireForm(); wireAccounts();
    document.onkeydown = e => { if (e.key === 'Escape' && S.open && !S.form) { S.open = null; render(); } };
  }

  function wireForm() {
    const b = document.body;
    b.querySelectorAll('[data-do]').forEach(e => e.onclick = ev => { ev.stopPropagation(); act(e.dataset.do, row(S.open)); });
    b.querySelectorAll('[data-bdo]').forEach(e => e.onclick = () => bulkAct(e.dataset.bdo));
    b.querySelectorAll('[data-bdrop]').forEach(e => e.onclick = () => { S.bulk.ids = S.bulk.ids.filter(x => x !== e.dataset.bdrop); S.sel = S.sel.filter(x => x !== e.dataset.bdrop); if (!S.bulk.ids.length) { S.bulk = null; return render(); } drawBulk(); });
    const ag = b.querySelector('[data-bagain]'); if (ag) ag.onchange = () => { S.bulk.again = ag.checked; drawBulk(); };
    b.querySelectorAll('[data-fa]').forEach(e => e.onchange = () => { const f = cur(), a = f.Activities.filter(x => x !== e.dataset.fa); if (e.checked) a.push(e.dataset.fa); f.Activities = a; keep(); });
    b.querySelectorAll('[data-fs]').forEach(e => e.onchange = () => { cur().Status = e.dataset.fs; keep(); });
    b.querySelectorAll('[data-ft]').forEach(e => e.oninput = () => { cur()[e.dataset.ft] = e.value; keep(); });
  }

  function css() {
    return `*{box-sizing:border-box}body{margin:0;font:13px/1.45 "Segoe UI",system-ui,sans-serif;background:#f3f4f7;color:#1c1d22}
    a{color:#0f5fc6;cursor:pointer;text-decoration:none}a:hover{text-decoration:underline}
    #load{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:14px;color:#444}
    .spin{width:34px;height:34px;border:3px solid #d5dbe6;border-top-color:#0f5fc6;border-radius:50%;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}
    header{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #e1e3e8;padding:10px 22px;display:grid;grid-template-columns:auto 1fr;gap:8px 24px;align-items:center}
    .brand{font-size:17px;font-weight:600}.sub{font-size:12px;font-weight:400;color:#666;margin-left:8px}
    .act{font:inherit;font-size:12px;font-weight:400;margin-left:10px;padding:3px 10px;border:1px solid #c6cad3;border-radius:6px;background:#fff;cursor:pointer}.act:hover{background:#f0f4fb}
    .off{font-size:12px;font-weight:400;margin-left:10px;padding:2px 8px;border-radius:6px;background:#fff0d4;color:#8a5a00}
    nav{display:flex;gap:4px;justify-self:end}nav button{font:inherit;border:0;background:none;padding:6px 12px;border-radius:6px;cursor:pointer;color:#444}nav button.on{background:#e8eefb;color:#0f4fa8;font-weight:600}
    .filters{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    select,input{font:inherit;padding:5px 8px;border:1px solid #c6cad3;border-radius:6px;background:#fff}input[data-f=q]{min-width:240px}.hint{margin-top:8px;padding:7px 12px;background:#fff6e0;border:1px solid #f0d08a;border-radius:6px;color:#5c4300;font-size:13px}.hint .act{margin-left:8px}.count{color:#555;margin-left:4px}
    main{padding:16px 22px 40px}
    .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}
    .kpi{background:#fff;border:1px solid #e1e3e8;border-radius:8px;padding:12px 14px}.kl{color:#555;font-size:12px}.kv{font-size:24px;font-weight:600;margin:2px 0}.ks{color:#666;font-size:12px}
    .kpi.warn{border-left:4px solid #c4472b}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px}.card{background:#fff;border:1px solid #e1e3e8;border-radius:8px;padding:14px 16px}.card.wide{grid-column:1/-1}
    h3{font-size:13px;margin:0 0 10px;color:#333}h3.mt{margin-top:18px}table.mt{margin-top:16px}.muted{color:#777;font-weight:400;font-size:12px}
    .bars{display:flex;flex-direction:column;gap:6px}.bar{display:grid;grid-template-columns:150px 1fr 90px;gap:8px;align-items:center}.bar[data-acct],.bar[data-topic]{cursor:pointer}.bar[data-acct]:hover .bl,.bar[data-topic]:hover .bl{color:#0f5fc6}
    .bl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}.bt{background:#eef0f4;border-radius:3px;height:12px}.bf{background:#3b76d4;height:100%;border-radius:3px;min-width:2px}.bv{font-size:12px;text-align:right;white-space:nowrap}.bv span{color:#777}
    .funnel{display:flex;flex-direction:column;gap:4px}.fs{display:grid;grid-template-columns:22px 1fr 40px 70px;gap:8px;align-items:center;padding:5px 8px;background:#f6f8fb;border-radius:5px}.fn{width:20px;height:20px;border-radius:50%;background:#3b76d4;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center}.fc{font-weight:600;text-align:right}.fv{color:#666;text-align:right;font-size:12px}
    table{width:100%;border-collapse:collapse;background:#fff;font:inherit;color:inherit}th,td{padding:7px 8px;border-bottom:1px solid #eceef2;text-align:left;vertical-align:top}th{font-weight:600;background:#fafbfc;color:#444;white-space:nowrap}
    table.list{border:1px solid #e1e3e8;border-collapse:separate;border-spacing:0}table.list th{cursor:pointer;position:sticky;top:var(--hh,0);z-index:2}th.asc:after{content:" ▲";font-size:9px}th.desc:after{content:" ▼";font-size:9px}
    tr[data-open]{cursor:pointer}tr[data-open]:hover td{background:#f5f8fe}tr.sel td{background:#eaf1fd}tr.dim td{color:#999}td.n{text-align:right;white-space:nowrap}
    .warnt{color:#b3261e;font-weight:600}
    .tag{display:inline-block;font-size:11px;font-weight:600;padding:1px 6px;border-radius:4px;background:#e8eefb;color:#1d4fa3;margin:0 3px 3px 0}.tag.me{background:#e2f3e7;color:#17663a}.tag.new{background:#fff0d4;color:#8a5a00}
    .stage{display:flex;gap:2px;align-items:center;white-space:nowrap}.stage i{width:14px;height:6px;border-radius:2px;background:#e1e4ea}.stage i.on{background:#3b76d4}.stage span{margin-left:6px;font-size:12px;color:#555}
    .st{display:inline-block;font-size:11px;font-weight:600;padding:1px 7px;border-radius:10px;background:#eceef2;color:#444}.st.ok{background:#e2f3e7;color:#17663a}.st.bad{background:#fbe3e0;color:#a1281b}.st.win{background:#e4ecfb;color:#1d4fa3}.st.risk{background:#fff0d4;color:#8a5a00}
    .tlbar{display:flex;gap:16px;align-items:center;margin-bottom:12px}
    .feed{display:flex;flex-direction:column;gap:10px}.ev{background:#fff;border:1px solid #e1e3e8;border-radius:8px;padding:10px 12px}.ev.gbb{border-left:4px solid #3b76d4}
    .eh{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:4px}.ek{font-size:11px;font-weight:700;text-transform:uppercase;color:#3b5c99;letter-spacing:.3px}
    .es{font-weight:600}.et{white-space:pre-wrap;color:#333}.gg{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px}.gg .full{grid-column:1/-1}.gg b{color:#555;margin-right:4px}
    aside{position:fixed;top:0;right:0;bottom:0;width:min(620px,100%);background:#fff;border-left:1px solid #d9dce3;box-shadow:-6px 0 24px rgba(0,0,0,.08);z-index:10;overflow:auto;padding:18px 20px}
    .dh{display:flex;justify-content:space-between;gap:12px}.dh h2{margin:4px 0;font-size:18px}.dh button{border:0;background:#f0f2f5;border-radius:6px;width:30px;height:30px;cursor:pointer;font-size:14px}
    .dg{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;margin:16px 0}.dg b{display:block;font-size:11px;color:#666;text-transform:uppercase;letter-spacing:.3px;margin-bottom:2px}.dg .full{grid-column:1/-1}
    aside h3{margin-top:18px}
    .act.pri{background:#0f5fc6;border-color:#0f5fc6;color:#fff}.act.pri:hover{background:#0c4fa6}.act:disabled{opacity:.6;cursor:default}
    .acts{margin:12px 0 0 -10px}.msg{margin-top:10px;padding:7px 12px;border-radius:6px;font-size:13px}.msg.ok{background:#e2f3e7;color:#17663a}.msg.bad{background:#fbe3e0;color:#a1281b}
    .form{margin-top:12px;padding:12px 14px;border:1px solid #d5dbe6;border-radius:8px;background:#fafbfd}.form h3{margin-top:0}.form .act:first-of-type{margin-left:0}.form .msg{margin-bottom:10px}
    .fr{margin-bottom:10px}.fr>b{display:block;font-size:11px;color:#666;text-transform:uppercase;letter-spacing:.3px;margin-bottom:3px}
    .chk{display:flex;flex-wrap:wrap;gap:4px 14px}.chk label{white-space:nowrap;cursor:pointer}textarea{width:100%;font:inherit;padding:5px 8px;border:1px solid #c6cad3;border-radius:6px;resize:vertical}.fx{width:100%;margin-top:6px}
    .prev{white-space:pre-wrap;background:#fff;border:1px solid #e1e3e8;border-radius:6px;padding:10px 12px;margin-bottom:10px}
    .card.setup{max-width:760px}.card.setup h2{margin:0 0 8px;font-size:18px}.card.setup p{margin:0 0 8px}.card.setup textarea{font-family:Consolas,monospace;font-size:13px}.aeb{margin-top:12px}.aeb .act:first-child{margin-left:0}
    code{background:#eef0f4;padding:1px 5px;border-radius:4px}
    .hint.old{grid-column:1/-1}
    .pk{width:32px;text-align:center;cursor:default}.pk input{width:16px;height:16px;margin:1px 0;cursor:pointer}
    #bar{display:none}#bar.on{display:flex;gap:12px;align-items:center;position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9;background:#1c2b45;color:#fff;padding:10px 16px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);white-space:nowrap}#bar .act{margin:0;color:#1c1d22}#bar .act.pri{color:#fff}
    aside.bulk table{margin-top:6px}aside .act{margin-bottom:4px}.again{display:block;margin-bottom:10px}
    .sadd{display:flex;gap:8px;margin:10px 0}.sadd input{flex:1;min-width:0}.sadd .act{margin:0}div.mt{margin-top:16px}#load .act{margin:0 4px}`;
  }

  if (!snapshot) {
    restore();
    if (!TPIDS.length) { S.ae = { text: '', msg: '' }; drawSetup(); return 'setup'; }
    try { D = await load(); } catch (e) { loadError(e); return 'error'; }
  }
  show();
  return 'rendered ' + D.rows.length;
}
msxDashboard(window.__MSX_DATA);
