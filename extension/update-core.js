/* Pure helpers for Chrome's installed versions and the one supported release page. */
(() => {
  "use strict";
  const releases = "https://github.com/K0g1/Excalidraw-Revamped/releases";
  function parts(value) {
    if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(value)) return null;
    const n = value.split(".").map(Number);
    return n.every(x => x <= 65535) && n.some(Boolean) ? n : null;
  }
  function compare(a, b) {
    const x = parts(a), y = parts(b);
    if (!x || !y) return null;
    for (let i = 0; i < 4; i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return Math.sign(d);
    }
    return 0;
  }
  const newer = (v, current) => compare(v, current) === 1 ? v : null;
  function inspectedTag(tab) {
    // activeTab grants information about this tab only after the toolbar click.
    // Do not inspect titles at all unless the URL is an exact project tag URL.
    const prefix = releases + "/tag/";
    if (typeof tab?.url !== "string" || !tab.url.startsWith(prefix)) return {kind:"other"};
    const m = /^v?((?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2})$/.exec(tab.url.slice(prefix.length));
    if (!m || !parts(m[1]) || tab.status !== "complete" || tab.pendingUrl) return {kind:"unverified"};
    // GitHub can serve a sign-in page or a 404 *at the tag URL* for private repos.
    // A title is only corroboration of the viewed release; never proof it is latest,
    // that it has a ZIP asset, or that Chrome has staged an update.
    if (typeof tab.title !== "string" || !/^Release\s+.+?\s+[·]\s+K0g1\/Excalidraw-Revamped\s+[·]\s+GitHub$/i.test(tab.title))
      return {kind:"unverified"};
    return {kind:"observed", version:m[1]};
  }
  function state(manifest, staged, seen) {
    return { installed: manifest.version,
      native: manifest.update_url === "https://clients2.google.com/service/update2/crx",
      staged: newer(staged, manifest.version), observed: newer(seen, manifest.version) };
  }
  function inspectedList(tab) {
    return tab?.url === releases && tab.status === "complete" && !tab.pendingUrl &&
      tab.title === "Releases · K0g1/Excalidraw-Revamped · GitHub";
  }
  // Chrome serializes this exact bundled, closure-free function into the one
  // user-selected top frame. Recheck origin/path after navigation, before DOM reads.
  function releaseNumbersOnOpenedList() {
    if (window !== window.top || location.href !== "https://github.com/K0g1/Excalidraw-Revamped/releases" ||
      document.readyState !== "complete" || document.title !== "Releases · K0g1/Excalidraw-Revamped · GitHub") return [];
    const versions = [];
    for (const section of [...document.querySelectorAll("section[data-release-anchor][aria-labelledby]")].slice(0, 25)) {
      if (section.hidden || !section.getClientRects().length) continue;
      const tag = /^release-(v?((?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}))$/.exec(section.getAttribute("data-release-anchor") || "");
      if (!tag) continue;
      const title = document.getElementById(section.getAttribute("aria-labelledby"));
      if (title?.tagName !== "H2" || !section.contains(title)) continue;
      // Inspect only release chrome, never release notes, assets, bodies or text inputs.
      const metadata = selector => [...section.querySelectorAll(selector)].filter(el =>
        !el.closest(".markdown-body, .comment-body, details, include-fragment"));
      if (metadata(".Label").some(el => /\bdraft\b/i.test(el.textContent))) continue;
      if (!metadata("a.Link--primary[href]").some(el => el.getAttribute("href") ===
        "/K0g1/Excalidraw-Revamped/releases/tag/" + tag[1])) continue;
      if (!metadata("relative-time[datetime]").some(el => Number.isFinite(Date.parse(el.getAttribute("datetime"))))) continue;
      versions.push(tag[2]);
    }
    return versions;
  }
  globalThis.RevUpdateCore = Object.freeze({ releases, parts, compare, newer, inspectedTag, inspectedList, releaseNumbersOnOpenedList, state });
  if (typeof module === "object" && module.exports) module.exports = globalThis.RevUpdateCore;
})();
