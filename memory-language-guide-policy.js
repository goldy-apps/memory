/* Goldy Magic Memory: language guide display policy (20261220-1502).
 * Show the automatic language selection guide only on the 1st and 2nd browser opens.
 * Never auto-show it when opened as an installed desktop / Home Screen app (standalone/fullscreen).
 * Keeps manual language switching in the header and profile page intact.
 */
(() => {
  'use strict';

  const LANG_KEY = 'goldy.notepad.lang';
  const CONFIRMED_KEY = LANG_KEY + '.explicit-choice';
  const GUIDE_DONE_KEY = 'goldy.memory.first-guide';
  const OPEN_COUNT_KEY = 'goldy.memory.language-guide.open-count';
  const MAX_AUTO_OPENS = 2;

  const read = (k) => {
    try { return localStorage.getItem(k); } catch { return null; }
  };
  const write = (k, v) => {
    try { localStorage.setItem(k, v); } catch {}
  };
  const isValidLang = (v) => v === 'zh' || v === 'en';

  const isStandalone = () => {
    try {
      return navigator.standalone === true ||
        matchMedia('(display-mode: standalone)').matches ||
        matchMedia('(display-mode: fullscreen)').matches;
    } catch {
      return navigator.standalone === true;
    }
  };

  const standalone = isStandalone();
  const prevCount = parseInt(read(OPEN_COUNT_KEY) || '0', 10);
  const openCount = Number.isFinite(prevCount) && prevCount > 0 ? prevCount + 1 : 1;
  write(OPEN_COUNT_KEY, String(openCount));

  const suppressed = standalone || openCount > MAX_AUTO_OPENS;

  if (suppressed) {
    if (!isValidLang(read(LANG_KEY))) {
      const browserLang = /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
      write(LANG_KEY, browserLang);
    }
    write(CONFIRMED_KEY, '1');
    write(GUIDE_DONE_KEY, '1');
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('goldy-open') === '1') {
        u.searchParams.delete('goldy-open');
        history.replaceState(history.state, '', u);
      }
    } catch {}
  }

  window.GoldyMemoryLanguageGuidePolicy = {
    standalone,
    openCount,
    maxAutoOpens: MAX_AUTO_OPENS,
    suppressed
  };
})();
