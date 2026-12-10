(() => {
  "use strict";
  const el = id => document.getElementById(id), C = globalThis.RevUpdateCore;
  const rpc = async op => {
    const reply = await chrome.runtime.sendMessage({type:"exr-updates-v1", op});
    if (!reply?.ok) throw new Error("Update status unavailable.");
    return reply.data;
  };
  const installed = chrome.runtime.getManifest().version;
  el("installed").textContent = installed;
  const messages = {
    "boards-open":"A drawing tab is still open. Save or export your work, resolve save warnings and close the Excalidraw tabs before applying. If you navigated away from a workspace, close that tab too.",
    "workspace-open":"Close the workspace-access tab or split editor before applying. No tabs have been closed for you.",
    "not-staged":"Chrome has not staged an update. A viewed GitHub release is not a staged update.",
    "changed":"The staged version changed. Check the notice and try again.",
    "tabs-changed":"A tab opened or navigated during the check. Make sure your work is saved and try again.",
    busy:"Another apply request is already in progress.", applying:"Chrome is applying its staged update. Reopen this page to verify the installed version.",
    throttled:"Chrome is checking less often. Try later or let Chrome check automatically.",
    no_update:"Chrome did not report a newer version on its channel. This does not check private GitHub releases.",
    manual:"This unpacked release has no Chrome update service. Compare a release on GitHub instead.",
    update_available:"Chrome reported an update.", staged:"Chrome has staged an update."
  };
  function render(s) {
    el("native").hidden = !s.native && !s.staged;
    el("apply").hidden = !s.staged;
    el("check").hidden = !s.native || !!s.staged;
    el("native-text").textContent = s.staged ? "Chrome has staged version " + s.staged + ". Save your work and close the drawing and workspace-access tabs before applying." :
      "Chrome manages this install and checks for updates automatically.";
    el("notice").textContent = s.staged ? "Chrome update " + s.staged + " is ready." :
      s.observed ? "GitHub release " + s.observed + " was newer than your installed version when checked. An unpacked install must be updated manually." :
      s.native ? "" : "This unpacked release cannot install a new ZIP from GitHub automatically.";
  }
  function observation() {
    const value = location.hash.slice(1);
    if (value === "unverified") return "Could not verify that release page. Sign in to GitHub, open the release from the list, wait for it to finish loading and click the extension icon again.";
    if (value === "enable") return "Release-list checks are off. Enable them here, then click the extension icon on the release list. Or compare one tag without enabling anything.";
    if (value === "unverified-list") return "No published numeric release could be verified on this page. Open a release and compare its tag instead.";
    if (value.startsWith("list-") && C.parts(value.slice(5))) {
      const v = value.slice(5);
      return "Highest verified numeric tag on the open release list: " + v + ". " +
        (C.compare(v, installed) === 1 ? "A newer version was found." : "No newer version was found on that page.") + " Other pages were not checked.";
    }
    if (value === "error") return "Could not complete the release comparison. Try again from the published release page.";
    if (value.startsWith("tag-") && C.parts(value.slice(4))) {
      const v = value.slice(4), cmp = C.compare(v, installed);
      return "Viewed tag: " + v + ". " + (cmp === 1 ? "This tag is newer." :
        cmp === 0 ? "This tag matches your installed version." : "This tag is older than your installed version.") + " Other releases were not checked.";
    }
    return "";
  }
  let working = false;
  async function listControls() {
    const has = await chrome.permissions.contains({permissions:["scripting"]}).catch(() => false);
    el("enable-list").hidden = has; el("disable-list").hidden = !has;
  }
  for (const [id, enable] of [["enable-list",true],["disable-list",false]]) {
    el(id).addEventListener("click", async ev => {
      if (!ev.isTrusted) return;
      const p = {permissions:["scripting"]};
      try {
        const ok = enable ? await chrome.permissions.request(p) : await chrome.permissions.remove(p);
        el("result").textContent = !ok ? "No permission change was made. You can still compare an individual release." :
          enable ? "Release-list checks enabled. Open the GitHub release list and click the extension icon there." : "Release-list checks turned off.";
      } catch { el("result").textContent = "Could not change permission. You can still compare an individual release."; }
      await listControls();
    });
  }
  async function refresh(reset = false) {
    try {
      render(await rpc("status"));
      if (reset) el("result").textContent = observation();
    } catch {
      el("apply").hidden = true; el("check").hidden = true;
      el("notice").textContent = "Could not read Chrome’s update status. No update has been applied.";
    }
  }
  for (const id of ["apply","check"]) el(id).addEventListener("click", async ev => {
    if (!ev.isTrusted || working) return;
    working = true; el(id).disabled = true;
    if (id === "apply") el("result").textContent = "Asking Chrome to apply its staged update…";
    try {
      const response = await rpc(id);
      el("result").textContent = messages[response.result] || "Chrome did not return a usable update status.";
      if (id === "check") await refresh();
    } catch {
      el("result").textContent = id === "apply" ? "Chrome may have reloaded the extension. Reopen this page to verify the installed version." :
        "Chrome’s update check could not be completed. Try later.";
    } finally { working = false; el(id).disabled = false; }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === "local" && changes["revamped-viewed-release-v1"]) ||
      (area === "session" && changes["revamped-native-update-v1"])) void refresh();
  });
  window.addEventListener("hashchange", () => void refresh(true));
  void listControls();
  void refresh(true);
})();
