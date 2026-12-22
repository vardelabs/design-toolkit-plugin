(() => {
  // An overlay is the author's own markup, so a figure in it is never a shot, whatever its id.
  const figures = [...document.querySelectorAll('figure[id^="shot-"]')].filter((figure) => !figure.closest('.overlay'));
  if (!figures.length) return;
  const ZOOM_LIMIT = 4;
  const STEP = 1.4;

  document.documentElement.classList.add('viewer-on');
  const main = document.querySelector('main');
  const viewer = document.createElement('div');
  viewer.id = 'viewer';
  viewer.tabIndex = -1;
  viewer.setAttribute('role', 'dialog');
  viewer.setAttribute('aria-modal', 'true');
  viewer.setAttribute('aria-label', 'Full-size shot');
  viewer.innerHTML = `<div class="canvas"><img alt=""></div>
    <button class="turn previous" aria-label="Previous shot"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 5l-7 7 7 7"/></svg></button>
    <button class="turn next" aria-label="Next shot"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 5l7 7-7 7"/></svg></button>
    <button class="leave">Close</button>
    <button class="scale smaller" aria-label="Zoom out">&minus;</button>
    <button class="scale fit" aria-label="Fit to screen">Fit</button>
    <button class="scale larger" aria-label="Zoom in">+</button>
    <div class="caption" aria-live="polite"></div>`;
  document.body.append(viewer);
  const part = (name) => viewer.querySelector(`.${name}`);
  const canvas = part('canvas');
  const img = canvas.querySelector('img');

  let current = -1;
  let width = 0;
  let height = 0;
  let fit = 1;
  let scale = 1;
  let x = 0;
  let y = 0;

  const within = (offset, shown, room) => (shown <= room ? (room - shown) / 2 : Math.min(0, Math.max(room - shown, offset)));

  function draw() {
    x = within(x, width * scale, canvas.clientWidth);
    y = within(y, height * scale, canvas.clientHeight);
    img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }

  function fitToScreen() {
    const sides = canvas.clientWidth > 640 ? 136 : 16;
    fit = Math.min(1, (canvas.clientWidth - sides) / width, (canvas.clientHeight - 112) / height);
    scale = fit;
    draw();
  }

  // Keeps the point under (left, top) in place.
  function zoom(factor, left = canvas.clientWidth / 2, top = canvas.clientHeight / 2) {
    const next = Math.min(Math.max(fit, ZOOM_LIMIT), Math.max(fit, scale * factor));
    x = left - (left - x) * (next / scale);
    y = top - (top - y) * (next / scale);
    scale = next;
    draw();
  }

  function pan(dx, dy) {
    x += dx;
    y += dy;
    draw();
  }

  function show(index) {
    current = index;
    const source = figures[index].querySelector('img');
    if (!source.naturalWidth) source.addEventListener('load', () => { if (current === index) show(index); }, { once: true });
    width = source.naturalWidth || 1;
    height = source.naturalHeight || 1;
    img.style.width = `${width}px`;
    img.style.height = `${height}px`;
    img.src = source.src;
    img.alt = source.alt;
    part('caption').textContent = `${index + 1} of ${figures.length}: ${source.alt}`;
    // A focused button that turns disabled would swallow the arrow keys.
    viewer.focus();
    part('previous').disabled = index === 0;
    part('next').disabled = index === figures.length - 1;
    fitToScreen();
  }

  function turn(by) {
    if (figures[current + by]) show(current + by);
  }

  function open(index) {
    viewer.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    main.inert = true;
    show(index);
  }

  function close() {
    const link = figures[current].querySelector('.open');
    current = -1;
    viewer.classList.remove('on');
    document.documentElement.style.overflow = '';
    main.inert = false;
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: 'nearest' });
  }

  figures.forEach((figure, index) => figure.querySelector('.open').addEventListener('click', (event) => {
    event.preventDefault();
    open(index);
  }));
  const actions = {
    previous: () => turn(-1), next: () => turn(1), leave: close,
    smaller: () => zoom(1 / STEP), larger: () => zoom(STEP), fit: fitToScreen,
  };
  Object.entries(actions).forEach(([name, act]) => part(name).addEventListener('click', act));

  const keys = {
    ArrowLeft: actions.previous, ArrowRight: actions.next, Escape: close,
    '+': actions.larger, '=': actions.larger, '-': actions.smaller, 0: fitToScreen,
  };
  document.addEventListener('keydown', (event) => {
    if (current < 0 || event.metaKey || event.ctrlKey || event.altKey || !keys[event.key]) return;
    event.preventDefault();
    keys[event.key]();
  });

  // A trackpad pinch arrives as a ctrl+wheel. The listener covers the whole viewer, because a pinch over a
  // button would zoom the page.
  viewer.addEventListener('wheel', (event) => {
    event.preventDefault();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    if (event.ctrlKey || event.metaKey) zoom(Math.exp(-event.deltaY * unit * 0.01), event.clientX, event.clientY);
    else pan(-event.deltaX * unit, -event.deltaY * unit);
  }, { passive: false });

  // Safari reports a trackpad pinch only through its own gesture events.
  let pinched = 1;
  viewer.addEventListener('gesturestart', (event) => {
    event.preventDefault();
    pinched = event.scale;
  });
  viewer.addEventListener('gesturechange', (event) => {
    event.preventDefault();
    // iOS sends these beside the touch events that already drive the zoom.
    if (fingers.size) return;
    zoom(event.scale / pinched, event.clientX, event.clientY);
    pinched = event.scale;
  });

  const fingers = new Map();
  let dragged = false;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    canvas.setPointerCapture(event.pointerId);
    if (!fingers.size) dragged = false;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  canvas.addEventListener('pointermove', (event) => {
    const was = fingers.get(event.pointerId);
    if (!was) return;
    const now = { x: event.clientX, y: event.clientY };
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const gap = (point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
      zoom(gap(now) / gap(was), (now.x + other.x) / 2, (now.y + other.y) / 2);
      dragged = true;
    } else {
      dragged ||= Math.abs(now.x - was.x) + Math.abs(now.y - was.y) > 2;
      pan(now.x - was.x, now.y - was.y);
    }
    fingers.set(event.pointerId, now);
  });

  function lift(event) {
    if (!fingers.delete(event.pointerId) || fingers.size || dragged || event.type === 'pointercancel') return;
    const box = img.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) close();
  }
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('dblclick', (event) => {
    if (scale > fit) fitToScreen();
    else zoom(Math.max(1, fit * 2) / scale, event.clientX, event.clientY);
  });
  window.addEventListener('resize', () => { if (current >= 0) fitToScreen(); });

  // Going Back from a #shot-N link leaves a fragment that names no shot.
  function followFragment() {
    const linked = figures.findIndex((figure) => `#${figure.id}` === location.hash);
    if (linked >= 0) open(linked);
    else if (current >= 0) close();
  }
  window.addEventListener('hashchange', followFragment);
  followFragment();
})();
