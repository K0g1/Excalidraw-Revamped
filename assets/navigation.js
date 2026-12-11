// Keep a skip-link usable on a hash-routed page without changing its route.
const skip = document.querySelector(".skip-link");
skip?.addEventListener("click", (event) => {
  const target = document.getElementById("main-content");
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start", behavior: "instant" });
});

// Give each article a useful title in a browser tab or screen reader.
// Hashes only look up trusted, page-authored text; never copy a visitor's URL into markup.
const homeTitle = document.title;
function updateTitle() {
  const match = /^#\/docs(?:\/([^/?#]+))?/.exec(location.hash);
  if (!match) {
    document.title = homeTitle;
    return;
  }
  const heading = document.querySelector("main h1");
  document.title =
    (heading?.textContent?.trim() || "Documentation") +
    " · Excalidraw Revamped";
}
function titleAfterRoute() {
  requestAnimationFrame(() => requestAnimationFrame(updateTitle));
}
window.addEventListener("hashchange", titleAfterRoute);
titleAfterRoute();
