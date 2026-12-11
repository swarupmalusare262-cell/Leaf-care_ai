/* Decorative animated falling leaves for authentication pages only.
   Accessible: no focusable elements; respects motion settings and page visibility. */
(() => {
  const layer = document.getElementById('authAtmosphere');
  if (!layer || !window.matchMedia) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const leafSvg = '<svg viewBox="0 0 40 52" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M19 47C-4 32 0 13 35 3c9 27-1 41-16 44Z" fill="#43cba8" stroke="#b2f8d7" stroke-width="1"/><path d="M11 50 30 10M19 35 8 23M24 25 34 18" stroke="#d3ffea" stroke-width="1.1" fill="none"/></svg>';

  function renderLeaves() {
    layer.replaceChildren();
    if (reducedMotion.matches) return;
    const count = window.innerWidth < 760 ? 4 : 11;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const leaf = document.createElement('span');
      leaf.className = 'auth-falling-leaf';
      leaf.style.setProperty('--x', (3 + Math.random() * 94).toFixed(2) + '%');
      leaf.style.setProperty('--size', (15 + Math.random() * 16).toFixed(0) + 'px');
      leaf.style.setProperty('--drift', ((Math.random() - .5) * 210).toFixed(0) + 'px');
      leaf.style.setProperty('--duration', (11 + Math.random() * 11).toFixed(1) + 's');
      leaf.style.setProperty('--delay', (-Math.random() * 19).toFixed(1) + 's');
      leaf.innerHTML = leafSvg;
      fragment.append(leaf);
    }
    layer.append(fragment);
  }

  function syncVisibility() {
    layer.style.display = document.hidden ? 'none' : '';
  }
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', renderLeaves);
  else if (reducedMotion.addListener) reducedMotion.addListener(renderLeaves);
  document.addEventListener('visibilitychange', syncVisibility);
  renderLeaves();
  syncVisibility();
})();
