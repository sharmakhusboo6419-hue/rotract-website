// Sliding photo show at the top of the Gallery page. Swipe, use the arrows, or let it play.
const PhotoSlider = (() => {
  const SECONDS_PER_PHOTO = 5;

  const root = document.getElementById('slider');
  const track = root.querySelector('.slider-track');
  const count = root.querySelector('.slider-count');
  const controls = root.querySelector('.slider-controls');
  const pause = root.querySelector('.slider-pause');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let playing = !calm;
  let timer = null;

  const total = () => track.children.length;
  const current = () => Math.round(track.scrollLeft / (track.clientWidth || 1));

  function goTo(index) {
    const target = (index + total()) % total();
    track.scrollTo({ left: target * track.clientWidth, behavior: calm ? 'auto' : 'smooth' });
  }

  function update() {
    count.textContent = `${Math.min(current() + 1, total())} / ${total()}`;
    pause.textContent = playing ? 'Pause' : 'Play';
  }

  // Every move restarts the wait, so a photo you just chose is not whisked away.
  function schedule() {
    clearInterval(timer);
    if (!playing || total() < 2) return;
    timer = setInterval(() => {
      const busy = document.hidden || track.matches(':hover, :focus-visible') || track.querySelector(':focus-visible');
      if (!busy) goTo(current() + 1);
    }, SECONDS_PER_PHOTO * 1000);
  }

  function slide(photo, index) {
    const item = document.createElement('figure');
    item.className = 'slide';
    const image = document.createElement('img');
    image.src = photo.imageUrl;
    image.alt = photo.title || 'Event photo';
    if (index > 1) image.loading = 'lazy';
    const text = document.createElement('figcaption');
    const title = document.createElement('h2');
    title.textContent = photo.title || 'Event Photo';
    const caption = document.createElement('p');
    caption.textContent = photo.caption || '';
    text.append(title, caption);
    if (photo.deleteButton) text.append(photo.deleteButton);
    item.append(image, text);
    return item;
  }

  function show(photos) {
    track.replaceChildren(...photos.map(slide));
    root.hidden = photos.length === 0;
    controls.hidden = photos.length < 2;
    track.scrollLeft = 0;
    update();
    schedule();
  }

  track.addEventListener('scroll', () => { update(); schedule(); }, { passive: true });
  root.querySelectorAll('[data-step]').forEach(button =>
    button.addEventListener('click', () => goTo(current() + Number(button.dataset.step))));
  pause.addEventListener('click', () => { playing = !playing; update(); schedule(); });

  return { show };
})();
