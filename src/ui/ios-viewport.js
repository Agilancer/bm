// WebKit can finish moving the page several frames after a keyboard,
// toolbar or orientation change. Keep the canvas and controls on the
// same viewport. Never resize GPU attachments to the keyboard's height.
export function installIOSViewport(win = window) {
  const doc = win.document, root = doc.documentElement, vv = win.visualViewport;
  root.classList.add('ios-game');
  let frame = 0, early, late, lastHeight = 0;
  const sync = () => {
    frame = 0;
    if (doc.hidden || doc.activeElement?.matches?.('input, textarea, [contenteditable="true"]')) return;
    if (vv && Math.abs(vv.scale - 1) > 0.01) return;
    // Reset the document only. Scrollable menus keep their own position.
    if (win.scrollX || win.scrollY || vv?.offsetTop || vv?.offsetLeft) win.scrollTo(0, 0);
    const height = Math.round(Math.max(win.innerHeight, vv?.height || 0));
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
