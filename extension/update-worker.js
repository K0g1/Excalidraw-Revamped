/* Called only from the local extension worker; no network, GitHub injection or external messages. */
(() => {
  "use strict";
  const C = globalThis.RevUpdateCore, rt = chrome.runtime, manager = rt.getURL("updates.html");
  const TYPE = "exr-updates-v1", STAGED = "revamped-native-update-v1", SEEN = "revamped-viewed-release-v1";
  const tracked = id => "revamped-update-board-v1:" + id;
  const site = s => s?.id === rt.id && s.frameId === 0 && Number.isInteger(s.tab?.id) && s.url === "https://excalidraw.com/";
  const own = s => s?.id === rt.id && s.frameId === 0 && Number.isInteger(s.tab?.id) && typeof s.url === "string" && s.url.split("#")[0] === manager;
  const get = async (area, k) => (await area.get(k))[k];
  const read = async () => C.state(rt.getManifest(), ...(await Promise.all([
    get(chrome.storage.session, STAGED), get(chrome.storage.local, SEEN)])));
  let chain = Promise.resolve();  // serialize two observations and keep the maximum
  function remember(area, key, version) {
    const work = chain.then(async () => {
      if (!C.newer(version, rt.getManifest().version)) return;
      const old = await get(area, key);
      if (C.compare(old, version) !== 1) await area.set({[key]: version});
    });
    chain = work.catch(() => {});
    return work;
  }
  async function announce() {
    const s = await read(), version = s.staged || s.observed;
    await chrome.action.setBadgeText({text: version ? "↑" : ""});
    await chrome.action.setTitle({title: s.staged ? "Chrome update " + s.staged + " is ready" :
      s.observed ? "GitHub release " + s.observed + " is newer" : "Excalidraw Revamped updates"});
    const ids = (await chrome.tabs.query({})).map(t => t.id).filter(Number.isInteger);
    const records = ids.length ? await chrome.storage.session.get(ids.map(tracked)) : {};
    await Promise.all(ids.filter(id => records[tracked(id)]).map(id =>
      chrome.tabs.sendMessage(id, {type:TYPE, op:"notice", state:s}, {frameId:0}).catch(() => {})));
  }
  async function openManager(fragment = "") {
    const url = manager + (fragment ? "#" + fragment : "");
    const existing = (await rt.getContexts({contextTypes:["TAB"]})).find(c =>
      c.frameId === 0 && Number.isInteger(c.tabId) && c.documentUrl?.split("#")[0] === manager);
    if (existing) {
      try {
        const tab = await chrome.tabs.update(existing.tabId, {url, active:true});
        if (Number.isInteger(tab?.windowId)) await chrome.windows.update(tab.windowId, {focused:true}).catch(() => {});
        return;
      } catch { /* tab closed between lookup and update */ }
    }
    await chrome.tabs.create({url, active:true});
  }
  chrome.action.onClicked.addListener(tab => {
    void (async () => {
      if (tab?.url === C.releases) {
        if (!C.inspectedList(tab) || !Number.isInteger(tab.id)) { await openManager("unverified"); return; }
        if (!await chrome.permissions.contains({permissions:["scripting"]})) { await openManager("enable"); return; }
        const frames = await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},
          world:"ISOLATED", func:C.releaseNumbersOnOpenedList});
        const result = frames.find(f => f.frameId === 0)?.result;
        const versions = Array.isArray(result) ? result.slice(0,25).filter(v =>
          typeof v === "string" && v.split(".").length === 3 && C.parts(v)) : [];
        const highest = versions.reduce((a,b) => !a || C.compare(b,a) === 1 ? b : a, null);
        if (!highest) { await openManager("unverified-list"); return; }
        await remember(chrome.storage.local, SEEN, highest); await announce();
        await openManager("list-" + highest); return;
      }
      const result = C.inspectedTag(tab);
      if (result.kind === "observed") {
        await remember(chrome.storage.local, SEEN, result.version);
        await announce();
      }
      await openManager(result.kind === "observed" ? "tag-" + result.version :
        result.kind === "unverified" ? "unverified" : "");
    })().catch(() => { void openManager("error").catch(() => {}); });
  });
  rt.onUpdateAvailable.addListener(details => {
    void remember(chrome.storage.session, STAGED, details?.version).then(announce).catch(() => {});
  });
  rt.onInstalled.addListener(() => { void announce().catch(() => {}); });
  rt.onStartup.addListener(() => { void announce().catch(() => {}); });
  chrome.tabs.onRemoved.addListener(id => { void chrome.storage.session.remove(tracked(id)).catch(() => {}); });
  async function guard() {
    // Never force-close a tab, write a workspace, or treat an unreachable editor
    // as clean. A registered tab that navigated away counts until it closes.
    const [all, boards, contexts] = await Promise.all([chrome.tabs.query({}),
      chrome.tabs.query({url:"https://excalidraw.com/*"}), rt.getContexts({contextTypes:["TAB"]})]);
    const ids = all.map(t => t.id).filter(Number.isInteger);
    const records = ids.length ? await chrome.storage.session.get(ids.map(tracked)) : {};
    if (boards.length || ids.some(id => records[tracked(id)])) return "boards-open";
    if (contexts.some(c => c.documentUrl?.split("#")[0] === rt.getURL("workspace-picker.html") ||
      c.documentUrl?.split("#")[0] === rt.getURL("editor-pane.html"))) return "workspace-open";
    return "";
  }
  let applying = false, activityEpoch = 0;
  chrome.tabs.onCreated?.addListener(() => { activityEpoch++; });
  chrome.tabs.onUpdated?.addListener((_id, changed) => { if (changed.status === "loading") activityEpoch++; });
  async function handle(msg, sender) {
    if (site(sender)) {
      if (msg.op === "open") { await openManager(); return {}; }
      if (msg.op === "hello") {
        activityEpoch++;
        await chrome.storage.session.set({[tracked(sender.tab.id)]: true});
        return await read();
      }
      throw new Error("Not a workspace action.");
    }
    if (!own(sender)) throw new Error("Open Extension updates to continue.");
    if (msg.op === "status") return await read();
    if (msg.op === "check") {
      const state = await read();
      if (state.staged) return {...state, result:"staged"};
      if (!state.native) return {...state, result:"manual"};
      const result = await rt.requestUpdateCheck(); // user click only; no polling.
      if (result.status === "update_available") {
        await remember(chrome.storage.session, STAGED, result.version);
        await announce();
      }
      return {...await read(), result: result.status};
    }
    if (msg.op === "apply") {
      if (applying) return {result:"busy"};
      applying = true;
      try {
        const pending = (await read()).staged;
        // A GitHub version, URL fragment or caller-supplied version cannot stage.
        if (!pending) return {result:"not-staged"};
        const epoch = activityEpoch;
        const blocked = await guard();
        if (blocked) return {result:blocked};
        if ((await read()).staged !== pending) return {result:"changed"};
        if (epoch !== activityEpoch) return {result:"tabs-changed"};
        rt.reload();  // only Chrome's own staged package; no host-page reload
        return {result:"applying"};
      } finally { applying = false; }
    }
    throw new Error("Unknown update action.");
  }
  rt.onMessage.addListener((m, s, reply) => {
    if (m?.type !== TYPE || (!site(s) && !own(s))) return false;
    handle(m, s).then(data => reply({ok:true, data}), () => reply({ok:false}));
    return true;
  });
})();
