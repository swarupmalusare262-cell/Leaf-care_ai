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

// A quiet reading-progress line and active-section navigation. Neither is needed
// for access to the tools, so old browsers and reduced-motion users remain supported.
(() => {
  const root=document.documentElement;
  if (!root || !root.style || typeof document.querySelector !== 'function') return;
  const header=document.querySelector('.lp-header');
  if (!header) return;
  const links=[...document.querySelectorAll('.lp-nav a[href^="#"]')];
  const sections=links.map(link=>document.getElementById(link.hash.slice(1)));
  let queued=false;
  const refresh=()=>{
    queued=false;
    const max=Math.max(1,root.scrollHeight-window.innerHeight);
    header.style.setProperty('--lp-progress',String(Math.min(1,Math.max(0,window.scrollY/max))));
    let active=-1;
    sections.forEach((section,index)=>{if(section && section.getBoundingClientRect().top <= window.innerHeight*.43) active=index;});
    links.forEach((link,index)=>{if(index===active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});
  };
  const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(refresh);}};
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule,{passive:true});
  schedule();
})();
