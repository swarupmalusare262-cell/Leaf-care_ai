(() => {
  'use strict';
  const scenes = [...document.querySelectorAll('.lp-cinema-hero, .lp-cinema-explore')];
  if (!scenes.length) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let frame = 0;
  const coords = new Map();
  for (const scene of scenes) {
    scene.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !fine.matches || reduced.matches) return;
      const r = scene.getBoundingClientRect();
      coords.set(scene, [((e.clientX-r.left)/Math.max(1,r.width)-.5)*22, ((e.clientY-r.top)/Math.max(1,r.height)-.5)*18]);
      schedule();
    });
    scene.addEventListener('pointerleave', () => { coords.delete(scene); schedule(); });
  }
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  function render() {
    frame = 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 1;
    const mobile = window.innerWidth <= 760;
    for (const scene of scenes) {
      const rect = scene.getBoundingClientRect();
      const progress = reduced.matches ? 0 : clamp((vh - rect.top) / (rect.height + vh), 0, 1);
      const drift = reduced.matches ? 0 : (progress - .5) * (mobile ? 35 : 100);
      const [x,y] = reduced.matches || !fine.matches ? [0,0] : (coords.get(scene)||[0,0]);
      scene.style.setProperty('--cinema-pointer-x', x.toFixed(2)+'px');
      scene.style.setProperty('--cinema-pointer-y', y.toFixed(2)+'px');
      scene.style.setProperty('--cinema-scroll', String(progress));
      scene.style.setProperty('--cinema-drift', `${drift.toFixed(2)}px`);
    }
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(render); }
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule, {passive:true});
  reduced.addEventListener?.('change', () => { coords.clear(); schedule(); });
  fine.addEventListener?.('change', () => { coords.clear(); schedule(); });
  schedule();
})();
