/* HOLOCAD FX: chỉ trang trí, không đọc hay ghi dữ liệu dự án. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (calm) return;
  const fine = matchMedia('(pointer:fine)').matches;
  const home = document.body.classList.contains('home');

  const add = (cls, tag = 'div') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
    return el;
  };
  const store = (s, k, v) => { try { return v === undefined ? window[s].getItem(k) : window[s].setItem(k, v); } catch (e) { return null; } };

  // Đến từ trang chủ: library hiện dần
  if (!home && store('sessionStorage', 'holocad.fx') === '1') {
    store('sessionStorage', 'holocad.fx', '0');
    const el = add('fx-flash in');
    setTimeout(() => el.remove(), 800);
  }

  if (home) {
    let muted = store('localStorage', 'holocad.mute') === '1', busy = false, ctx;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-snd';
    const label = () => { btn.textContent = muted ? '♪ OFF' : '♪ ON'; btn.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); };
    btn.onclick = () => { muted = !muted; store('localStorage', 'holocad.mute', muted ? '1' : '0'); label(); };
    label();
    document.querySelector('nav .btn').before(btn);

    // Âm thanh tổng hợp bằng Web Audio, không cần file
    const sound = () => {
      if (muted) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        ctx.resume();
        const t = ctx.currentTime;
        const tone = (type, f1, f2, start, len, vol, attack = .02) => {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = type;
          o.frequency.setValueAtTime(f1, t + start);
          o.frequency.exponentialRampToValueAtTime(f2, t + start + len);
          g.gain.setValueAtTime(.0001, t + start);
          g.gain.exponentialRampToValueAtTime(vol, t + start + attack);
          g.gain.exponentialRampToValueAtTime(.0001, t + start + len);
          o.connect(g).connect(ctx.destination);
          o.start(t + start);
          o.stop(t + start + len);
        };
        tone('sawtooth', 55, 440, 0, .9, .09, .6);      // tụ năng lượng
        tone('sine', 220, 1760, .1, .8, .07, .5);
        tone('square', 1500, 2400, .6, .3, .035);       // laser
        tone('sine', 160, 32, .9, .45, .5);             // bụp trầm
        const n = ctx.createBufferSource(), buf = ctx.createBuffer(1, ctx.sampleRate * .35, ctx.sampleRate), d = buf.getChannelData(0), g = ctx.createGain();
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
        n.buffer = buf;
        g.gain.value = .18;
        n.connect(g).connect(ctx.destination);
        n.start(t + .9);
      } catch (e) {}
    };

    addEventListener('click', e => {
      const a = e.target.closest('a[href^="app.html"]');
      if (!a || busy || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      busy = true;
      store('sessionStorage', 'holocad.fx', '1');
      const go = () => { location.href = a.href; };
      document.querySelectorAll('main :is(h1,h2,h3,p,li,.btn,.card,details), #legal :is(h2,details), footer').forEach(el => {
        const top = el.getBoundingClientRect().top;
        el.style.animationDelay = Math.max(0, Math.min(1, top / innerHeight)) * .22 + 's';
        el.classList.add('fx-wipe');
      });
      document.body.classList.add('fx-diving');
      add('fx-line');
      add('fx-flash out');
      sound();
      window.fxT = performance.now();
      setTimeout(go, window.fxReady ? 1220 : 500);
      // Bấm thêm lần nữa để bỏ qua
      setTimeout(() => { addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); }, 100);
    });
    addEventListener('pageshow', e => { if (e.persisted && busy) location.reload(); });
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
