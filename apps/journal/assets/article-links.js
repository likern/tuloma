// Keep normal fragment navigation, including keyboard and context-menu actions.
const status = document.getElementById('permalink-status');
let hideStatus;

function announce(message) {
  clearTimeout(hideStatus);
  status.textContent = message;
  hideStatus = setTimeout(() => { status.textContent = ''; }, 3800);
}

function revealPassage() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target?.matches('.passage, .equation, #article-start')) return;
  const fold = target.closest('details');
  if (fold) fold.open = true;

  // The LOS plots and web fonts can resize earlier paragraphs after the
  // browser has followed the fragment. Stop following as soon as the reader acts.
  const controller = new AbortController();
  const { signal } = controller;
  function align() {
    if (signal.aborted) return;
    const top = target.getBoundingClientRect().top;
    if (top < 8 || top > 64) target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(align) : null;
  observer?.observe(document.querySelector('.article-content'));
  function stop() {
    observer?.disconnect();
    controller.abort();
  }
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange', 'pagehide']) {
    window.addEventListener(event, stop, { once: true, passive: true, signal });
  }
  document.fonts?.ready.then(align);
  requestAnimationFrame(align);
}
window.addEventListener('hashchange', revealPassage);
if (performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') revealPassage();

for (const link of document.querySelectorAll('a.permalink')) {
  if (navigator.clipboard?.writeText) {
    link.title = link.title.replace('Постоянная ссылка', 'Скопировать ссылку');
    link.setAttribute('aria-label', link.title);
  }
  link.addEventListener('click', async event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href);
    url.search = '';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url.href);
        announce('Постоянная ссылка скопирована.');
        return;
      }
    } catch { /* Native fragment navigation remains available. */ }
    announce('Ссылка открыта. Адрес можно скопировать из строки браузера.');
  });
}
