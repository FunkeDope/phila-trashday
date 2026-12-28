// Runs before the page is drawn, so the first frame is already in the saved
// layout and, with no address to load, without the loader. app.js does the
// rest.
(() => {
  const root = document.documentElement;
  // Material You takes the system's accent color where the browser shares it.
  // Firefox does, except on Windows, and Chrome does for an installed app.
  // Elsewhere AccentColor is a fixed blue or nothing, and CSS can't tell that
  // from a real one, so the browser's name has to.
  const agent = navigator.userAgent;
  const shares = agent.includes('Firefox/')
    ? !agent.includes('Windows')
    : Boolean(navigator.userAgentData) && matchMedia('(display-mode: standalone)').matches;
  if (shares && CSS.supports('color', 'oklch(from AccentColor 0.5 c h)')) {
    root.dataset.accent = '';
  }
  try {
    const layout = localStorage.getItem('phila-trashday.design');
    if (['curb', 'timeline', 'tiles', 'tearoff', 'schedule', 'material', 'apple'].includes(layout)) {
      root.dataset.layout = layout;
    }
    const saved = localStorage.getItem('phila-trashday.saved') || '';
    if (!localStorage.getItem('phila-trashday.address') && !saved.includes('"default":true')) {
      root.dataset.fresh = '';
    }
  } catch {
    // Storage is blocked, so the default layout stays.
  }
})();
