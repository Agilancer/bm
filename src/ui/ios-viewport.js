// WebKit can finish moving the page several frames after a keyboard,
// toolbar or orientation change. Keep the canvas and controls on the
// same viewport. Never resize GPU attachments to the keyboard's height.
export function installIOSViewport(win = window) {
  const doc = win.document, root = doc.documentElement, vv = win.visualViewport;
  root.classList.add('ios-game');
  const full = installHomeScreenHeight(win);
  let frame = 0, early, late, lastHeight = 0;
  const sync = () => {
    frame = 0;
    if (doc.hidden || doc.activeElement?.matches?.('input, textarea, [contenteditable="true"]')) return;
    if (vv && Math.abs(vv.scale - 1) > 0.01) return;
    // Reset the document only. Scrollable menus keep their own position.
    if (win.scrollX || win.scrollY || vv?.offsetTop || vv?.offsetLeft) win.scrollTo(0, 0);
    const height = Math.round(Math.max(win.innerHeight, vv?.height || 0, full()));
    if (height > 0 && height !== lastHeight) {
      root.style.setProperty('--ios-game-height', height + 'px');
      lastHeight = height;
    }
  };
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(sync); };
  const settle = () => {
    schedule();
    win.clearTimeout(early);
    win.clearTimeout(late);
    early = win.setTimeout(schedule, 180);
    late = win.setTimeout(schedule, 650);
  };
  for (const event of ['resize', 'orientationchange', 'pageshow']) win.addEventListener(event, settle);
  doc.addEventListener('focusout', settle);
  doc.addEventListener('visibilitychange', settle);
  win.addEventListener('scroll', schedule, { passive: true });
  vv?.addEventListener('resize', settle);
  vv?.addEventListener('scroll', schedule, { passive: true });
  settle();
}

// Played from the home screen the game has the whole screen, but after the name prompt's keyboard (or a turn) WebKit can go
// on reporting a window shorter than the screen: the canvas, the HUD and the thumbs all stopped short of the bottom with a
// black band under them. There the screen's own height is the page's, for the stylesheet and for everything that measures
// innerHeight. (Only while the window is the screen's full width, so an iPad's split view is left alone.) Returns the
// screen's height when it applies, else 0.
function installHomeScreenHeight(win) {
  const nav = win.navigator, scr = win.screen;
  const standalone = nav?.standalone === true || !!win.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)')?.matches;
  if (!standalone || !scr) return () => 0;
  const full = () => {
    const long = Math.max(scr.width, scr.height), short = Math.min(scr.width, scr.height), w = win.innerWidth;
    return Math.abs(w - long) <= 2 ? short : Math.abs(w - short) <= 2 ? long : 0;
  };
  let owner = win, d = null;
  while (owner && !(d = Object.getOwnPropertyDescriptor(owner, 'innerHeight'))) owner = Object.getPrototypeOf(owner);
  if (d?.get && d.configurable !== false) {
    const own = d.get;
    try {
      Object.defineProperty(win, 'innerHeight', { configurable: true, enumerable: d.enumerable, get() { return Math.max(own.call(win), full()); } });
    } catch { /* (left as WebKit has it: the stylesheet still gets the screen's height) */ }
  }
  return full;
}
