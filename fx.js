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
    setTimeout(() => el.remove(), 900);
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
        tone('sawtooth', 45, 330, .6, 2.6, .07, 2);   // tụ hạt
        tone('sine', 180, 1100, .6, 2.6, .05, 2);
        tone('square', 700, 2600, 3.2, .8, .03, .3);  // quét
        tone('triangle', 880, 880, 4.1, .5, .08);     // hiện chữ
        const noise = (start, len, vol) => {
          const n = ctx.createBufferSource(), buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = buf.getChannelData(0), g = ctx.createGain();
          for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
          n.buffer = buf;
          g.gain.value = vol;
          n.connect(g).connect(ctx.destination);
          n.start(t + start);
        };
        noise(4.7, .3, .4);                            // điện giật
        tone('sawtooth', 2200, 70, 4.7, .28, .18, .005);
        tone('square', 95, 90, 4.7, .3, .15, .005);
        noise(5.1, .85, .12);                          // lao vào
        tone('sine', 150, 30, 5.2, .75, .5);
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
        el.style.animationDelay = Math.max(0, Math.min(1, top / innerHeight)) * .5 + 's';
        el.classList.add('fx-wipe');
      });
      document.body.classList.add('fx-diving');
      const stage = add('fx-logo');
      stage.innerHTML = '<div class="fx-jolt"><svg viewBox="0 0 192 192"><defs><linearGradient id="fxg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#00f3ff"/><stop offset="1" stop-color="#b829ea"/></linearGradient></defs><rect width="192" height="192" rx="40" fill="#05060f"/><path d="M96 18 163 57V135L96 174 29 135V57Z" fill="none" stroke="url(#fxg)" stroke-width="10"/><g stroke="#00f3ff" stroke-width="5" stroke-linejoin="round"><path d="M59 70 96 90 133 70V111L96 132 59 111Z" fill="#033a44"/><path d="M96 43 133 63 96 83 59 63Z" fill="#56146f"/></g></svg><b>HOLOCAD</b></div><i></i>';
      add('fx-flash out');
      sound();
      window.fxT = performance.now();
      setTimeout(go, window.fxReady ? 6000 : 700);
      // Bấm thêm lần nữa để bỏ qua
      setTimeout(() => { addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); }, 500);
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
  }, { passive: true });
})();
