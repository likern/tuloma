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
  const fold = target?.closest('details');
  if (fold && !fold.open) {
    fold.open = true;
    target.scrollIntoView();
  }
}
window.addEventListener('hashchange', revealPassage);
revealPassage();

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
