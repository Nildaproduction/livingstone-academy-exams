(() => {
  'use strict';
  const splash = document.getElementById('la-campus-splash');
  if (!splash) return;
  const root = document.documentElement;
  root.classList.add('la-campus-loading');
  const started = performance.now();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const minVisible = reduced ? 0 : 250;
  let observer, endTimer, requested = false, finished = false;
  // Keep the emblem visible for a brief entrance; never delay a slow or failed page indefinitely.
  const dismiss = () => {
    if (finished) return;
    finished = true;
    clearTimeout(endTimer);
    observer?.disconnect();
    root.classList.remove('la-campus-loading');
    splash.classList.add('la-campus-dismissing');
    splash.setAttribute('aria-hidden', 'true');
    splash.style.pointerEvents='none';
    window.setTimeout(() => splash.remove(), reduced ? 0 : 300);
  };
  const ready = () => {
    if (requested || finished) return;
    requested = true;
    window.setTimeout(dismiss, Math.max(0, minVisible - (performance.now() - started)));
  };
  endTimer = window.setTimeout(dismiss, 2800);
  const waitForScreen = () => {
    if (finished) return;
    if (!splash.hasAttribute('data-wait-for-app')) { ready(); return; }
    const app = document.getElementById('app');
    const message = document.getElementById('msg');
    const rendered = () => Boolean(app?.firstElementChild || app?.textContent.trim() || message?.textContent.trim());
    if (rendered() || !app) { ready(); return; }
    observer = new MutationObserver(() => { if (rendered()) ready(); });
    observer.observe(app, { childList:true, subtree:true, characterData:true });
    if (message) observer.observe(message, { childList:true, subtree:true, characterData:true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', waitForScreen, { once:true });
  else waitForScreen();
  // A restored back/forward page should resume normally rather than retaining an opening overlay.
  window.addEventListener('pageshow', event => { if (event.persisted) dismiss(); });
})();
