// Phone menu, shared by every page.
document.documentElement.classList.add('js');
(() => {
  const toggle = document.querySelector('.nav-toggle');
  const links = document.getElementById('navLinks');
  const setOpen = open => {
    toggle.setAttribute('aria-expanded', String(open));
    links.classList.toggle('is-open', open);
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && links.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
})();
