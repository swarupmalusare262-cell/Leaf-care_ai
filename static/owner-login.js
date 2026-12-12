/* Owner login is deliberately separate from farmer auth.
   Password reveal is local-only; no password is logged or transmitted
   beyond the standard encrypted form submission. */
(() => {
  const input = document.getElementById('ownerPassword');
  const button = document.getElementById('ownerPasswordToggle');
  if (!input || !button) return;
  button.addEventListener('click', () => {
    const revealed = input.type === 'password';
    input.type = revealed ? 'text' : 'password';
    button.textContent = revealed ? 'Hide' : 'Show';
    button.setAttribute('aria-pressed', String(revealed));
    button.setAttribute('aria-label', revealed ? 'Hide owner password' : 'Show owner password');
    input.focus();
  });
})();