// Runs before the page is drawn, so the first frame is already in the saved
// layout and, with no address to load, without the loader. app.js does the
// rest.
(() => {
  const root = document.documentElement;
  try {
    const layout = localStorage.getItem('phila-trashday.design');
    if (['blue', 'material', 'apple'].includes(layout)) {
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
