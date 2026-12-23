/* HOLOCAD FX: chỉ trang trí, không đọc hay ghi dữ liệu dự án. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (calm) return;
  const fine = matchMedia('(pointer:fine)').matches;
  const home = document.body.classList.contains('home');

  const gate = (dir, rings) => {
    const g = document.createElement('div');
    g.className = 'fx-gate ' + dir;
    g.setAttribute('aria-hidden', 'true');
    g.innerHTML = rings ? '<i></i><i></i><i></i>' : '';
    document.body.append(g);
    return g;
  };

  // Mở cửa khi đến từ trang chủ
  try {
    if (!home && sessionStorage.getItem('holocad.fx')) {
      sessionStorage.removeItem('holocad.fx');
      const g = gate('in');
      setTimeout(() => g.remove(), 800);
    }
  } catch (e) {}

  if (home) {
    addEventListener('click', e => {
      const a = e.target.closest('a[href^="app.html"]');
      if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      try { sessionStorage.setItem('holocad.fx', '1'); } catch (err) {}
      gate('out', true);
      setTimeout(() => { location.href = a.href; }, 650);
    });
    addEventListener('pageshow', () => document.querySelectorAll('.fx-gate').forEach(g => g.remove()));
  }

  if (!fine) return;
  let aim;
  if (home) {
    aim = document.createElement('div');
    aim.className = 'fx-aim';
    document.body.append(aim);
  }

  let last;
  const reset = el => { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); };
  addEventListener('pointermove', e => {
    const t = e.target;
    if (home) {
      window.fxPointer = true;
      aim.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      aim.classList.toggle('on', !!t.closest('a,button,summary'));
    }
    const card = t.closest(home ? '.card' : '#portalShell .glass-card');
    if (last && last !== card) reset(last);
    last = card;
    // Đứng yên khi menu 3 chấm đang mở để dễ bấm
    if (card && !card.querySelector('.action-dropdown:not(.hidden)')) {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--x', x * 100 + '%');
      card.style.setProperty('--y', y * 100 + '%');
      card.style.setProperty('--rx', (0.5 - y) * 9 + 'deg');
      card.style.setProperty('--ry', (x - 0.5) * 9 + 'deg');
    } else if (card) reset(card);

    const logo = !home && document.querySelector('#section-showcase .float-anim svg');
    if (logo && logo.getClientRects().length) {
      const r = logo.getBoundingClientRect();
      const clamp = v => Math.max(-35, Math.min(35, v));
      logo.style.setProperty('--ly', clamp((e.clientX - r.left - r.width / 2) / 12) + 'deg');
      logo.style.setProperty('--lx', clamp((r.top + r.height / 2 - e.clientY) / 12) + 'deg');
    }
  }, { passive: true });
})();
