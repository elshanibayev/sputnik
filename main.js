/* =========================================================
   SPUTNIK PRODUCING — логика
   · орбитальное кольцо (canvas, задний/передний слой)
   · 2D-спутник: орбита → сход с орбиты → S-траектория → возврат
   · sticky-студия, горизонтальная галерея артистов, оверлей «занавес-линза»
   · слайдер-орбита и волновой слайдер «Атмосфера студии»
   ========================================================= */
(() => {
  'use strict';

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
  const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = reduceMotion ? 'auto' : 'smooth';

  /* ---------- elements ---------- */
  const hero = $('#top');
  const ringBackEl = $('.ring--back');
  const ringFrontEl = $('.ring--front');
  const ringBack = ringBackEl.getContext('2d');
  const ringFront = ringFrontEl.getContext('2d');
  const logoMark = $('.logo__mark');
  const caption = $('.hero__caption');
  const sat = $('.sat');
  const trailEl = $('.trail');
  const trailCtx = trailEl.getContext('2d');
  const progressBar = $('.progress__bar');

  const studio = $('.studio');
  const studioSticky = $('.studio__sticky');
  const spaceCards = $$('.space-card');

  const artists = $('.artists');
  const artistsSticky = $('.artists__sticky');
  const track = $('.artists__track');
  const artistCards = $$('.artist-card');
  const artPrev = $('[data-art="prev"]');
  const artNext = $('[data-art="next"]');

  const releases = $('.releases');
  const toTopBtn = $('.to-top');

  /* ---------- state ---------- */
  const SAT_HX = 34, SAT_HY = 14;           // координаты центра «головы» в элементе .sat
  const ORBIT_SPEED = TAU / 10.5;            // один оборот ≈ 10.5 с
  const RING_TILT = -9 * Math.PI / 180;
  const RING_PEAK = 0.25;                    // яркая дуга спереди-справа, слева плавно затухает в 0
  const U_RISE0 = 0.08, U_PEAK = 0.34, U_FALL1 = 0.92;
  const RING_DARK = RING_PEAK - U_PEAK * TAU; // центр полностью прозрачного участка
  const TAIL_N = 12;                         // компактная эластичная цепочка для светящегося хвоста

  const S = {
    W: 0, H: 0, dpr: 1, mobile: false, baseScale: 1,
    heroTop: 0, heroH: 1, maxScroll: 1,
    ring: { cx: 0, cy: 0, rx: 100, ry: 30, ct: Math.cos(RING_TILT), st: Math.sin(RING_TILT) },
    studio: { top: 0, pinLen: 1, cards: [] },
    art: { top: 0, pinLen: 1, maxT: 1, cardW: 300, step: 330, padL: 0, cardTop: 0, cardBottom: 0, n: artistCards.length },
    path: null,
  };

  /* ---------- ring geometry ---------- */
  function ringPoint(t) {
    const R = S.ring, c = Math.cos(t), s = Math.sin(t);
    return [R.cx + R.rx * c * R.ct - R.ry * s * R.st, R.cy + R.rx * c * R.st + R.ry * s * R.ct];
  }
  // Яркость кольца в точке t (0…1). Satellite использует ту же функцию → синхронное затухание.
  function ringAlpha(t) {
    let u = ((t - RING_DARK) % TAU + TAU) % TAU / TAU;
    if (u <= U_RISE0 || u >= U_FALL1) return 0;
    if (u < U_PEAK) return smooth(U_RISE0, U_PEAK, u);
    return Math.pow(1 - smooth(U_PEAK, U_FALL1, u), 0.9);
  }

  function sizeCanvas(c, w, h) {
    const W = Math.round(w * S.dpr), H = Math.round(h * S.dpr);
    if (c.width !== W) c.width = W;
    if (c.height !== H) c.height = H;
  }

  function drawRing() {
    const w = S.W, h = S.heroH;
    sizeCanvas(ringBackEl, w, h);
    sizeCanvas(ringFrontEl, w, h);
    for (const ctx of [ringBack, ringFront]) {
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'butt';
    }
    const N = 480;
    const k = Math.max(0.75, Math.min(1.25, S.ring.rx / 380)); // толщина зависит от размера кольца
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const t0 = (i / N) * TAU, t1 = ((i + 1) / N) * TAU, tm = (t0 + t1) / 2;
        const a = ringAlpha(tm);
        if (a < 0.004) continue;
        const sn = Math.sin(tm);
        const ctx = sn < 0 ? ringBack : ringFront;   // дальняя дуга — за логотипом
        const depth = 1 + 0.22 * sn;
        const p0 = ringPoint(t0), p1 = ringPoint(t1);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        if (pass === 0) {
          ctx.strokeStyle = `rgba(230,190,106,${(a * 0.14).toFixed(4)})`;
          ctx.lineWidth = (3 + 9 * a) * k * depth;
        } else {
          const w2 = a * a;
          const r = Math.round(lerp(230, 255, w2)), g = Math.round(lerp(190, 250, w2)), b = Math.round(lerp(106, 236, w2));
          ctx.strokeStyle = `rgba(${r},${g},${b},${Math.min(1, a * 1.08).toFixed(4)})`;
          ctx.lineWidth = (0.6 + 1.8 * a) * k * depth;
        }
        ctx.stroke();
      }
    }
  }

  /* ---------- flight path (keyframes: scroll → viewport x,y) ---------- */
  // монотонные кубические сплайны (Fritsch–Butland): без выбросов, мягкие развороты
  function slopes(s, v) {
    const n = s.length, d = new Array(n - 1), m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d[i] = (v[i + 1] - v[i]) / (s[i + 1] - s[i]);
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
      const h0 = s[i] - s[i - 1], h1 = s[i + 1] - s[i];
      const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
    return m;
  }

  function buildPath() {
    const { W, H, mobile } = S;
    const K = [];
    const add = (s, x, y) => K.push({ s, x, y });

    add(0, W * 0.72, H * 0.36);
    add(S.heroH * 0.72, W * (mobile ? 0.22 : 0.2), H * 0.56);

    // студия: спокойное плавное скольжение без резких прыжков по высоте/ширине
    const st = S.studio;
    add(st.top - H * 0.25, W * (mobile ? 0.84 : 0.22), H * 0.28);
    st.cards.forEach((c, i) => {
      const s = st.top + ((i + 0.5) / st.cards.length) * st.pinLen;
      if (mobile) add(s, c.x + c.w - 20 + (i === 1 ? -10 : 0), c.y + c.h * 0.28);
      else add(s, c.x + c.w * 0.5, c.y + (i === 1 ? 10 : -4));
    });

    // артисты: спутник спокойно парит у края галереи и почти не смещается при листании фото
    const ar = S.art;
    const artY = clamp(ar.cardTop - 10, H * 0.2, H * 0.36);
    add(ar.top - H * 0.3, W * (mobile ? 0.84 : 0.84), artY - 12);
    add(ar.top + ar.pinLen * 0.5, W * (mobile ? 0.82 : 0.80), artY + 8);
    add(ar.top + ar.pinLen, W * (mobile ? 0.78 : 0.76), artY - 4);

    // релизы: один мягкий переход и спокойная позиция на фоне секции
    const relTop = releases.getBoundingClientRect().top + window.scrollY;
    add(relTop - H * 0.25, W * (mobile ? 0.18 : 0.16), H * 0.36);
    add(relTop + releases.offsetHeight * 0.5 - H * 0.5, W * (mobile ? 0.85 : 0.86), H * 0.24);

    // финал — над футером / кнопкой «В начало» без перекрытия текста
    const br = toTopBtn.getBoundingClientRect();
    const fr = $('.footer').getBoundingClientRect();
    const endY = mobile ? fr.top + window.scrollY - S.maxScroll + 2 : br.top + window.scrollY - S.maxScroll - 44;
    add(S.maxScroll, br.left + br.width * 0.5, endY);

    K.sort((a, b) => a.s - b.s);
    const P = [];
    for (const k of K) {
      k.s = clamp(k.s, 0, S.maxScroll);
      if (!P.length || k.s > P[P.length - 1].s + 24) P.push(k);
    }
    const s = P.map((k) => k.s), xs = P.map((k) => k.x), ys = P.map((k) => k.y);
    S.path = { s, xs, ys, mx: slopes(s, xs), my: slopes(s, ys) };
  }

  const pathOut = { x: 0, y: 0, dx: 0, dy: 0 };
  function pathAt(sc) {
    const P = S.path, s = P.s, n = s.length;
    if (n === 1 || sc <= s[0]) { pathOut.x = P.xs[0]; pathOut.y = P.ys[0]; pathOut.dx = pathOut.dy = 0; return pathOut; }
    if (sc >= s[n - 1]) { pathOut.x = P.xs[n - 1]; pathOut.y = P.ys[n - 1]; pathOut.dx = pathOut.dy = 0; return pathOut; }
    let i = 0;
    while (i < n - 2 && sc >= s[i + 1]) i++;
    const h = s[i + 1] - s[i], u = (sc - s[i]) / h, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const d00 = 6 * u2 - 6 * u, d10 = 3 * u2 - 4 * u + 1, d01 = -6 * u2 + 6 * u, d11 = 3 * u2 - 2 * u;
    const herm = (v, m) => h00 * v[i] + h10 * h * m[i] + h01 * v[i + 1] + h11 * h * m[i + 1];
    const dherm = (v, m) => (d00 * v[i] + d10 * h * m[i] + d01 * v[i + 1] + d11 * h * m[i + 1]) / h;
    pathOut.x = herm(P.xs, P.mx); pathOut.y = herm(P.ys, P.my);
    pathOut.dx = dherm(P.xs, P.mx); pathOut.dy = dherm(P.ys, P.my);
    return pathOut;
  }

  /* ---------- measurements ---------- */
  function localOffset(el, anc) {
    let x = 0, y = 0, n = el;
    while (n && n !== anc) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    if (n === anc) return { x, y };
    const a = anc.getBoundingClientRect(), b = el.getBoundingClientRect();
    return { x: b.left - a.left, y: b.top - a.top };
  }

  function measureGallery() {
    const n = artistCards.length;
    const cw = artistCards[0].offsetWidth;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 24;
    const padL = Math.max(0, (S.W - cw) / 2);
    track.style.paddingLeft = padL + 'px';
    track.style.paddingRight = padL + 'px';
    const step = cw + gap;
    const maxT = (n - 1) * step;
    const pinLen = Math.round(maxT * 1.15);
    artists.style.height = pinLen + artistsSticky.offsetHeight + 'px';
    const off = localOffset(artistCards[0], artistsSticky);
    Object.assign(S.art, { cardW: cw, step, padL, maxT, pinLen, cardTop: off.y, cardBottom: off.y + artistCards[0].offsetHeight });
  }

  let measuredW = 0, measuredH = 0;
  function measure() {
    S.W = root.clientWidth;
    S.H = window.innerHeight;
    S.dpr = Math.min(window.devicePixelRatio || 1, 2);
    S.mobile = S.W < 760;
    S.baseScale = S.mobile ? 0.82 : S.W > 1600 ? 1.2 : 1.06;
    measuredW = S.W; measuredH = S.H;

    measureGallery();

    const sy = window.scrollY;
    const hr = hero.getBoundingClientRect();
    S.heroTop = hr.top + sy;
    S.heroH = hero.offsetHeight;

    // кольцо вокруг логотипа
    const m = logoMark.getBoundingClientRect();
    const R = S.ring;
    R.cx = m.left + m.width / 2 - hr.left;
    R.cy = m.top + m.height / 2 - hr.top;
    R.rx = Math.min(m.width * 0.6, S.W * 0.47);
    R.ry = Math.max(m.height * 0.8, R.rx * 0.2);
    let maxY = -Infinity;
    for (let i = 0; i < 64; i++) maxY = Math.max(maxY, ringPoint((i / 64) * TAU)[1]);
    caption.style.top = Math.round(Math.max(maxY + 26, m.bottom - hr.top + 30)) + 'px';
    drawRing();

    // студия
    const st = studio.getBoundingClientRect();
    S.studio.top = st.top + sy;
    S.studio.pinLen = Math.max(1, studio.offsetHeight - studioSticky.offsetHeight);
    S.studio.cards = spaceCards.map((c) => { const o = localOffset(c, studioSticky); return { x: o.x, y: o.y, w: c.offsetWidth, h: c.offsetHeight }; });

    // артисты
    S.art.top = artists.getBoundingClientRect().top + sy;

    S.maxScroll = Math.max(1, root.scrollHeight - S.H);

    sizeCanvas(trailEl, S.W, S.H);
    buildPath();
    layoutRel();
    lastGalleryT = -1;
  }

  /* ---------- main loop ---------- */
  let lastNow = performance.now();
  let time = 0;
  let orbitT = RING_PEAK - 0.9;      // старт на восходящей (светлой) части дуги
  let sScroll = window.scrollY;
  let lastScroll = window.scrollY;
  let scrollVel = 0;
  let dispX = 0, dispY = 0, dispInit = false;
  let velX = 0, velY = 0;
  let flightAng = Math.PI * 0.35;
  let angleDisp = 0;
  let satZ = '';
  let activeStudio = -2;
  let lastGalleryT = -1;
  let trailWasDrawn = false;
  let returningTop = false;
  let retStartScroll = 1, retStartX = 0, retStartY = 0;
  const tailNodes = Array.from({ length: TAIL_N }, () => ({ x: 0, y: 0 }));

  function resetTail(x, y) {
    for (let i = 0; i < TAIL_N; i++) { tailNodes[i].x = x; tailNodes[i].y = y; }
    if (trailWasDrawn) {
      trailCtx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      trailCtx.clearRect(0, 0, S.W, S.H);
      trailWasDrawn = false;
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    time += dt;

    const sc = window.scrollY;
    const rawVel = (sc - lastScroll) / dt;
    lastScroll = sc;
    scrollVel += (rawVel - scrollVel) * (1 - Math.exp(-dt * 5));

    if (!returningTop) {
      sScroll += (sc - sScroll) * (1 - Math.exp(-dt * 8));
      if (Math.abs(sc - sScroll) < 0.15) sScroll = sc;
    }

    progressBar.style.transform = `scaleX(${clamp(sc / S.maxScroll, 0, 1).toFixed(4)})`;

    /* — орбита — */
    orbitT += dt * (reduceMotion ? ORBIT_SPEED * 0.4 : ORBIT_SPEED);
    if (orbitT > TAU * 1000) orbitT -= TAU * 1000;
    const R = S.ring, c = Math.cos(orbitT), s = Math.sin(orbitT);
    const ox = R.cx + R.rx * c * R.ct - R.ry * s * R.st;
    const oBaseY = R.cy + R.rx * c * R.st + R.ry * s * R.ct + S.heroTop;
    const oy = oBaseY - sc;
    const oAng = Math.atan2(-R.rx * s * R.st + R.ry * c * R.ct, -R.rx * s * R.ct - R.ry * c * R.st); // касательная
    const oAlpha = ringAlpha(orbitT);
    const oScale = 1 + 0.18 * s;      // ближняя дуга заметно выходит на передний план

    let b = 0;
    let tx = ox, ty = oy, alpha = oAlpha, scale = oScale;
    let tailStrength = oAlpha * 0.85;

    if (returningTop) {
      // плавный возврат ВМЕСТЕ с пользователем по короткой прямой дуге прямо на орбиту
      const u = clamp(1 - sc / retStartScroll, 0, 1);
      const eu = easeInOutCubic(u);
      const arc = Math.sin(Math.PI * eu) * (S.mobile ? 26 : 60);
      tx = lerp(retStartX, ox, eu) - arc;
      ty = lerp(retStartY, oBaseY, eu);
      b = 1 - eu;
      alpha = lerp(1, oAlpha, smooth(0.78, 1, eu));
      scale = lerp(1.04, oScale, eu);
      tailStrength = lerp(1, oAlpha * 0.85, smooth(0.78, 1, eu));
      if (sc <= 4 || u >= 0.996) {
        returningTop = false;
        sScroll = 0;
        scrollVel = 0;
        clearTimeout(returnTimer);
      }
    } else {
      /* — сход с орбиты только после порога прокрутки (при лёгком скролле остаётся на кольце) — */
      b = smooth(S.heroH * 0.14, S.heroH * 0.68, sScroll);
      if (b > 0) {
        const P = pathAt(sScroll);
        const fx = clamp(P.x + Math.cos(time * 0.85) * 2.5, 26, S.W - 26);
        const fy = clamp(P.y + Math.sin(time * 1.25) * 3, 30, S.H - 30);
        tx = lerp(ox, fx, b);
        ty = lerp(oy, fy, b);
        alpha = lerp(oAlpha, 1, smooth(0, 0.45, b));
        scale = lerp(oScale, 1.04, b);
        tailStrength = lerp(oAlpha * 0.85, 1, smooth(0, 0.45, b));
      }
    }

    if (!dispInit) {
      dispX = tx; dispY = ty; angleDisp = oAng; dispInit = true;
      resetTail(dispX, dispY);
    }
    const prevX = dispX, prevY = dispY;
    const posK = returningTop ? (1 - Math.exp(-dt * 11)) : lerp(1, 1 - Math.exp(-dt * 7.5), b);
    dispX += (tx - dispX) * posK;
    dispY += (ty - dispY) * posK;

    /* — эластичный цельный светящийся короткий хвост — */
    updateTail(dt, dispX, dispY);

    // выравниваем 3 антенны строго вдоль эластичного хвоста — всегда 100% в одном направлении
    const ref = tailNodes[2];
    const tdx = dispX - ref.x, tdy = dispY - ref.y;
    if ((b > 0.05 || returningTop) && Math.hypot(tdx, tdy) > 1.5) {
      flightAng = Math.atan2(tdy, tdx);
    }
    const targetAng = returningTop
      ? lerpAngle(flightAng, oAng, smooth(0.82, 1, 1 - b))
      : (b > 0 ? lerpAngle(oAng, flightAng, smooth(0, 0.22, b)) : oAng);
    const angK = lerp(1, 1 - Math.exp(-dt * 14), returningTop ? Math.max(0.4, b) : b);
    angleDisp = lerpAngle(angleDisp, targetAng, angK);

    // ближняя дуга (s >= 0) — поверх логотипа и кольца (z=6), дальняя (s < 0) — за логотипом (z=2)
    const z = returningTop || b > 0.15 || s >= 0 ? '6' : '2';
    if (z !== satZ) {
      sat.style.zIndex = z;
      trailEl.style.zIndex = z === '6' ? '5' : '2';
      satZ = z;
    }
    sat.style.transform =
      `translate3d(${(dispX - SAT_HX).toFixed(2)}px,${(dispY - SAT_HY).toFixed(2)}px,0) rotate(${angleDisp.toFixed(4)}rad) scale(${(scale * S.baseScale).toFixed(3)})`;
    sat.style.opacity = alpha.toFixed(3);

    drawTail(reduceMotion ? 0 : tailStrength, angleDisp);

    /* — студия — */
    const st = S.studio;
    if (sc > st.top - S.H && sc < st.top + st.pinLen + S.H) {
      const q = (sc - st.top) / st.pinLen;
      const idx = q < -0.12 ? -1 : clamp(Math.floor(q * spaceCards.length), 0, spaceCards.length - 1);
      if (idx !== activeStudio) {
        spaceCards.forEach((el, i) => el.classList.toggle('is-active', i === idx));
        activeStudio = idx;
      }
    }

    /* — галерея артистов — */
    const ar = S.art;
    if (sc > ar.top - S.H * 1.2 && sc < ar.top + ar.pinLen + S.H * 1.2) {
      const T = ar.pinLen > 0 ? (clamp(sc - ar.top, 0, ar.pinLen) / ar.pinLen) * ar.maxT : 0;
      if (Math.abs(T - lastGalleryT) > 0.1) {
        lastGalleryT = T;
        track.style.transform = `translate3d(${(-T).toFixed(2)}px,0,0)`;
        const half = S.W / 2;
        artistCards.forEach((el, i) => {
          const center = ar.padL + i * ar.step + ar.cardW / 2 - T;
          const d = clamp((center - half) / half, -1.6, 1.6);
          const ad = Math.abs(d);
          el.style.transform =
            `perspective(1100px) rotateY(${(-d * 16).toFixed(2)}deg) translateZ(${(-ad * 70).toFixed(1)}px) scale(${(1 - Math.min(ad, 1) * 0.06).toFixed(3)})`;
          el.classList.toggle('is-center', ad < 0.25);
        });
        const idx = Math.round(T / ar.step);
        artPrev.disabled = idx <= 0;
        artNext.disabled = idx >= ar.n - 1;
      }
    }

    requestAnimationFrame(frame);
  }

  function updateTail(dt, hx, hy) {
    // при резком скачке координат (ресайз) не тянем хвост через весь экран
    if (Math.hypot(hx - tailNodes[0].x, hy - tailNodes[0].y) > 220) {
      resetTail(hx, hy);
      return;
    }
    tailNodes[0].x = hx;
    tailNodes[0].y = hy;
    const follow = 1 - Math.exp(-dt * 15);
    const maxSeg = 4.6 * S.baseScale; // короткий эластичный шлейф (~50px макс.)
    for (let i = 1; i < TAIL_N; i++) {
      const prev = tailNodes[i - 1], cur = tailNodes[i];
      cur.x += (prev.x - cur.x) * follow;
      cur.y += (prev.y - cur.y) * follow;
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      const d = Math.hypot(dx, dy);
      if (d > maxSeg) {
        cur.x = prev.x + (dx / d) * maxSeg;
        cur.y = prev.y + (dy / d) * maxSeg;
      }
    }
  }

  function drawTail(strength, ang) {
    const ctx = trailCtx;
    if (strength <= 0.01) {
      if (trailWasDrawn) {
        ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
        ctx.clearRect(0, 0, S.W, S.H);
        trailWasDrawn = false;
      }
      return;
    }
    // отбираем узлы и при спокойном парении мягко сохраняем короткий светящийся хвост вдоль антенн
    const pts = [tailNodes[0]];
    let rawLen = 0;
    for (let i = 1; i < TAIL_N; i++) {
      const lp = pts[pts.length - 1], p = tailNodes[i];
      const d = Math.hypot(p.x - lp.x, p.y - lp.y);
      if (d > 0.6) { pts.push(p); rawLen += d; }
    }
    const minLen = 28 * S.baseScale;
    if (rawLen < minLen) {
      const addLen = minLen - rawLen;
      const last = pts[pts.length - 1];
      const bx = -Math.cos(ang), by = -Math.sin(ang);
      pts.push({ x: last.x + bx * addLen * 0.5, y: last.y + by * addLen * 0.5 });
      pts.push({ x: last.x + bx * addLen, y: last.y + by * addLen });
    }

    // гладкий Catmull-Rom сплайн (без граней и изломов)
    const curve = [];
    const sub = 4;
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];
      for (let j = 0; j < sub; j++) {
        const t = j / sub, t2 = t * t, t3 = t2 * t;
        curve.push({
          x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    curve.push({ x: pts[n - 1].x, y: pts[n - 1].y });

    // длина дуги
    const m = curve.length;
    const cum = new Array(m);
    cum[0] = 0;
    for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + Math.hypot(curve[k].x - curve[k - 1].x, curve[k].y - curve[k - 1].y);
    const L = cum[m - 1];
    const vis = strength * smooth(4, 18, L);

    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.clearRect(0, 0, S.W, S.H);
    if (vis <= 0.01) { trailWasDrawn = false; return; }
    trailWasDrawn = true;

    // нормали вдоль кривой для цельной сужающейся ленты
    const nx = new Array(m), ny = new Array(m);
    let lnx = 0, lny = 1;
    for (let k = 0; k < m; k++) {
      const a = curve[Math.max(0, k - 1)], b2 = curve[Math.min(m - 1, k + 1)];
      const dx = b2.x - a.x, dy = b2.y - a.y, d = Math.hypot(dx, dy);
      if (d > 1e-4) { lnx = -dy / d; lny = dx / d; }
      nx[k] = lnx; ny[k] = lny;
    }

    const head = curve[0], tip = curve[m - 1];
    if (Math.hypot(tip.x - head.x, tip.y - head.y) < 1) { trailWasDrawn = false; return; }

    // один цельный светящийся хвост: мягкий золотой ореол + яркое ядро, сходящее на нет
    const layers = [
      { hw: 9.5 * S.baseScale, stops: [[0, `rgba(230,190,106,${(0.32 * vis).toFixed(3)})`], [0.42, `rgba(230,190,106,${(0.11 * vis).toFixed(3)})`], [1, 'rgba(230,190,106,0)']] },
      { hw: 4.5 * S.baseScale, stops: [[0, `rgba(252,225,156,${(0.60 * vis).toFixed(3)})`], [0.45, `rgba(230,190,106,${(0.20 * vis).toFixed(3)})`], [1, 'rgba(230,190,106,0)']] },
      { hw: 2.0 * S.baseScale, stops: [[0, `rgba(255,252,240,${(0.98 * vis).toFixed(3)})`], [0.32, `rgba(252,225,156,${(0.65 * vis).toFixed(3)})`], [0.72, `rgba(230,190,106,${(0.14 * vis).toFixed(3)})`], [1, 'rgba(230,190,106,0)']] },
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const lay of layers) {
      ctx.beginPath();
      for (let k = 0; k < m; k++) {
        const w = lay.hw * Math.pow(1 - cum[k] / L, 1.35);
        const px = curve[k].x + nx[k] * w, py = curve[k].y + ny[k] * w;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      for (let k = m - 1; k >= 0; k--) {
        const w = lay.hw * Math.pow(1 - cum[k] / L, 1.35);
        ctx.lineTo(curve[k].x - nx[k] * w, curve[k].y - ny[k] * w);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(head.x, head.y, tip.x, tip.y);
      for (const [stop, col] of lay.stops) grad.addColorStop(stop, col);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- gallery navigation ---------- */
  function galleryGo(i) {
    const ar = S.art;
    i = clamp(i, 0, ar.n - 1);
    const T = Math.min(i * ar.step, ar.maxT);
    const top = ar.top + (ar.maxT > 0 ? (T / ar.maxT) * ar.pinLen : 0);
    window.scrollTo({ top, behavior: scrollBehavior });
  }
  function galleryIndex() {
    const ar = S.art;
    const T = ar.pinLen > 0 ? (clamp(window.scrollY - ar.top, 0, ar.pinLen) / ar.pinLen) * ar.maxT : 0;
    return Math.round(T / ar.step);
  }
  artPrev.addEventListener('click', () => galleryGo(galleryIndex() - 1));
  artNext.addEventListener('click', () => galleryGo(galleryIndex() + 1));

  // горизонтальный свайп по ленте → соседняя карточка (вертикальный скролл остаётся нативным)
  addSwipe(artistsSticky, (d) => galleryGo(galleryIndex() + d));

  function addSwipe(el, cb) {
    let x0 = 0, y0 = 0, active = false;
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; active = true;
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (!active) return;
      active = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) cb(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /* ---------- artist profile overlay (curtain-lens) ---------- */
  const ARTISTS = [
    { name: 'VEGA', genre: 'Синти-поп', photo: 'ФОТО 4', listeners: '412K', releases: '14', since: '2021',
      bio: 'Голос ночного города: холодные синтезаторы, тёплый вокал и мелодии, которые остаются в голове после первого прослушивания. Альбом «Нулевая гравитация» записан целиком в вокальной кабине Sputnik.',
      tracks: [['Нулевая гравитация', '3:41'], ['Неон над Невой', '3:12'], ['Сигнал', '4:05'], ['Тише звёзд', '3:28']] },
    { name: 'Лайка', genre: 'Инди-поп', photo: 'ФОТО 5', listeners: '268K', releases: '9', since: '2022',
      bio: 'Камерные песни о смелости и одиночестве с живыми гитарами и ламповой теплотой. Лайка записывает демо на диктофон, а потом доводит их до финала в зале живых инструментов.',
      tracks: [['Белая Лайка', '3:55'], ['Первый полёт', '2:58'], ['Притяжение', '3:34'], ['Домой', '4:12']] },
    { name: 'NORD 7', genre: 'Хип-хоп · Битмейкинг', photo: 'ФОТО 6', listeners: '530K', releases: '21', since: '2020',
      bio: 'Продюсер и рэпер с плотным аналоговым звуком и сэмплами советских радиопередач. Автор битов для половины резидентов лейбла.',
      tracks: [['Позывной', '2:47'], ['Байконур', '3:19'], ['Холодный старт', '3:02'], ['Седьмой', '2:36']] },
    { name: 'Марк Зенит', genre: 'Соул · R&B', photo: 'ФОТО 7', listeners: '186K', releases: '7', since: '2023',
      bio: 'Бархатный вокал, живые клавиши и духовые. EP «Тёплый аналог» сведён полностью на аналоговой цепи студии.',
      tracks: [['Тёплый аналог', '4:21'], ['Медленно', '3:48'], ['Зенит', '3:37'], ['После полуночи', '5:02']] },
    { name: 'ORBITA', genre: 'Электроника · Дуэт', photo: 'ФОТО 8', listeners: '344K', releases: '12', since: '2021',
      bio: 'Дуэт продюсеров, соединяющий модульные синтезаторы и танцевальный грув. Их лайв-сеты собираются из студийных сессий в реальном времени.',
      tracks: [['Первая космическая', '5:14'], ['Апогей', '4:46'], ['Перигей', '4:58'], ['Телеметрия', '6:03']] },
  ];

  const modal = $('.modal');
  const lens = $('.lens');
  const modalClose = $('.modal__close');
  const mField = (k) => $(`[data-m="${k}"]`, modal);
  let modalOrigin = { x: 0, y: 0, r: 0 };
  let modalReturnFocus = null;
  let modalOpen = false;
  let modalRaf = 0;

  function fillModal(a) {
    mField('photo').textContent = a.photo;
    mField('genre').textContent = a.genre;
    mField('name').textContent = a.name;
    mField('bio').textContent = a.bio;
    mField('listeners').textContent = a.listeners;
    mField('releases').textContent = a.releases;
    mField('since').textContent = a.since;
    const ol = mField('tracks');
    ol.innerHTML = '';
    for (const [t, d] of a.tracks) {
      const li = document.createElement('li');
      const s1 = document.createElement('span'); s1.textContent = t;
      const s2 = document.createElement('span'); s2.textContent = d;
      li.append(s1, s2);
      ol.append(li);
    }
  }

  function animateLens(opening) {
    cancelAnimationFrame(modalRaf);
    const { x, y, r } = modalOrigin;
    const dur = reduceMotion ? 220 : (opening ? 900 : 760);
    lens.style.transition = 'none';
    lens.style.width = lens.style.height = r * 2 + 'px';
    lens.style.left = x - r + 'px';
    lens.style.top = y - r + 'px';
    const t0 = performance.now();
    const tick = (now) => {
      const p = clamp((now - t0) / dur, 0, 1);
      const e = easeInOutCubic(p);
      const k = opening ? e : 1 - e;
      const rad = k * r;
      modal.style.clipPath = `circle(${rad.toFixed(1)}px at ${x}px ${y}px)`;
      lens.style.transform = `scale(${k.toFixed(4)})`;
      lens.style.opacity = Math.sin(Math.PI * p).toFixed(3);
      if (p < 1) {
        modalRaf = requestAnimationFrame(tick);
      } else {
        lens.style.opacity = '0';
        if (opening) {
          modal.style.clipPath = 'none';
        } else {
          modal.classList.remove('is-visible');
        }
      }
    };
    modalRaf = requestAnimationFrame(tick);
  }

  function openModal(i, x, y, trigger) {
    if (modalOpen) return;
    modalOpen = true;
    modalReturnFocus = trigger || null;
    fillModal(ARTISTS[i]);
    const W = window.innerWidth, H = window.innerHeight;
    const r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 20;
    modalOrigin = { x, y, r };
    modal.scrollTop = 0;
    modal.style.setProperty('--mx', x + 'px');
    modal.style.setProperty('--my', y + 'px');
    modal.style.clipPath = `circle(0px at ${x}px ${y}px)`;
    modal.classList.add('is-visible');
    void modal.offsetWidth;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    root.classList.add('is-locked');
    animateLens(true);
    setTimeout(() => modalClose.focus({ preventScroll: true }), 300);
  }

  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    root.classList.remove('is-locked');
    animateLens(false);
    if (modalReturnFocus) modalReturnFocus.focus({ preventScroll: true });
  }

  $$('[data-profile]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      let x = e.clientX, y = e.clientY;
      if (!x && !y) { const r = btn.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
      openModal(+btn.dataset.profile, x, y, btn);
    });
  });
  modalClose.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab' && modalOpen) {         // фокус внутри диалога
      e.preventDefault();
      modalClose.focus();
    }
  });

  /* ---------- releases: mode switch ---------- */
  const modeSwitch = $('.mode-switch');
  const modeBtns = $$('[data-mode]', modeSwitch);
  const panels = { orbit: $('#panel-orbit'), atmo: $('#panel-atmo') };
  modeBtns.forEach((btn) => btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    modeSwitch.dataset.mode = mode;
    modeBtns.forEach((b) => { const on = b === btn; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    Object.entries(panels).forEach(([k, p]) => p.classList.toggle('is-active', k === mode));
  }));

  /* ---------- releases: orbit slider ---------- */
  const relStage = $('.rel-stage');
  const relCards = $$('.rel-card');
  const relDots = buildDots($('[data-dots="rel"]'), relCards.length, (i) => relGo(i));
  let relIdx = 0;
  const relPrevOffset = relCards.map(() => 0);

  function relOffset(i) {
    const n = relCards.length;
    let o = i - relIdx;
    if (o > n / 2) o -= n;
    if (o < -n / 2) o += n;
    return o;
  }
  function layoutRel() {
    const w = relCards[0].offsetWidth || 280;
    const spread = S.mobile ? 0.5 : 0.66;
    relCards.forEach((el, i) => {
      const o = relOffset(i), ao = Math.abs(o);
      // карточка, перескакивающая через «зад» карусели, — без анимации
      if (Math.abs(o - relPrevOffset[i]) > 2) { el.classList.add('no-anim'); void el.offsetWidth; }
      el.style.transform =
        `translate(-50%,-50%) translateX(${(o * w * spread).toFixed(1)}px) translateZ(${(-ao * 170).toFixed(0)}px) rotateY(${(-o * 26).toFixed(1)}deg) scale(${(1 - ao * 0.07).toFixed(3)})`;
      el.style.opacity = ao === 0 ? 1 : ao === 1 ? 0.62 : 0.26;
      el.style.zIndex = 10 - ao;
      el.classList.toggle('is-active', o === 0);
      el.setAttribute('aria-hidden', o === 0 ? 'false' : 'true');
      if (el.classList.contains('no-anim')) requestAnimationFrame(() => el.classList.remove('no-anim'));
      relPrevOffset[i] = o;
    });
    relDots.forEach((d, i) => d.classList.toggle('is-active', i === relIdx));
  }
  function relGo(i) {
    const n = relCards.length;
    relIdx = ((i % n) + n) % n;
    layoutRel();
  }
  $('[data-rel="prev"]').addEventListener('click', () => relGo(relIdx - 1));
  $('[data-rel="next"]').addEventListener('click', () => relGo(relIdx + 1));
  relStage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') relGo(relIdx - 1);
    if (e.key === 'ArrowRight') relGo(relIdx + 1);
  });
  addPointerSwipe(relStage, (d) => relGo(relIdx + d), (target) => {
    const card = target.closest('.rel-card');
    if (card) relGo(relCards.indexOf(card));
  });

  /* ---------- releases: atmosphere wave slider ---------- */
  const atmoStage = $('.atmo__stage');
  const atmoSlides = $$('.atmo-slide');
  const wave = $('.atmo__wave');
  const wavePath = $('path', wave);
  const atmoDots = buildDots($('[data-dots="atmo"]'), atmoSlides.length, (i) => atmoGo(i, i > atmoIdx ? 1 : -1));
  let atmoIdx = 0, atmoBusy = false;
  atmoDots[0].classList.add('is-active');

  function atmoGo(next, d) {
    const n = atmoSlides.length;
    next = ((next % n) + n) % n;
    if (atmoBusy || next === atmoIdx) return;
    atmoBusy = true;
    const cur = atmoSlides[atmoIdx], inc = atmoSlides[next];
    const w = atmoStage.clientWidth, h = atmoStage.clientHeight;
    const amp = Math.max(26, w * 0.07);
    const N = 32;
    const dur = reduceMotion ? 300 : 1250;
    wave.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const build = (p) => {
      const e = easeInOutCubic(p);
      const span = w + amp * 2.2;
      const f = d > 0 ? w + amp * 1.1 - e * span : -amp * 1.1 + e * span;
      const a = amp * (0.35 + 0.65 * Math.sin(Math.PI * p));
      const pts = [];
      for (let k = 0; k <= N; k++) {
        const yy = (k / N) * h;
        const xx = f + a * Math.sin((k / N) * TAU * 1.1 + p * 5.5);
        pts.push([xx, yy]);
      }
      return pts;
    };
    const edge = d > 0 ? w + amp * 3 : -amp * 3;
    const apply = (p) => {
      const pts = build(p);
      const poly = pts.map(([px, py]) => `${px.toFixed(1)}px ${py.toFixed(1)}px`).join(',');
      inc.style.clipPath = `polygon(${poly},${edge}px ${h}px,${edge}px 0px)`;
      wavePath.setAttribute('d', 'M' + pts.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join(' L'));
      wave.style.opacity = Math.sin(Math.PI * p).toFixed(3);
    };
    apply(0);
    inc.classList.add('is-incoming');
    cur.classList.add('is-leaving');
    atmoDots.forEach((dd, i) => dd.classList.toggle('is-active', i === next));
    const t0 = performance.now();
    const step = (now) => {
      const p = clamp((now - t0) / dur, 0, 1);
      apply(p);
      if (p < 1) { requestAnimationFrame(step); return; }
      cur.classList.remove('is-current', 'is-leaving');
      inc.classList.remove('is-incoming');
      inc.classList.add('is-current');
      inc.style.clipPath = '';
      wave.style.opacity = 0;
      atmoIdx = next;
      atmoBusy = false;
    };
    requestAnimationFrame(step);
  }
  $('[data-atmo="prev"]').addEventListener('click', () => atmoGo(atmoIdx - 1, -1));
  $('[data-atmo="next"]').addEventListener('click', () => atmoGo(atmoIdx + 1, 1));
  atmoStage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') atmoGo(atmoIdx - 1, -1);
    if (e.key === 'ArrowRight') atmoGo(atmoIdx + 1, 1);
  });
  addPointerSwipe(atmoStage, (d) => atmoGo(atmoIdx + d, d));

  /* ---------- shared UI helpers ---------- */
  function buildDots(container, n, onClick) {
    const dots = [];
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dot';
      b.setAttribute('aria-label', `Слайд ${i + 1}`);
      b.addEventListener('click', () => onClick(i));
      container.append(b);
      dots.push(b);
    }
    return dots;
  }

  // свайп мышью/пальцем; короткий тап без сдвига → onTap
  function addPointerSwipe(el, onSwipe, onTap) {
    let x0 = 0, y0 = 0, down = false, id = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      down = true; id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
    });
    const end = (e) => {
      if (!down || e.pointerId !== id) return;
      down = false;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) onSwipe(dx < 0 ? 1 : -1);
      else if (onTap && Math.abs(dx) < 8 && Math.abs(dy) < 8 && e.type === 'pointerup') onTap(e.target);
    };
    el.addEventListener('pointerup', end);
    // браузер отменил жест в пользу вертикальной прокрутки — просто сбрасываем
    el.addEventListener('pointercancel', () => { down = false; });
    el.addEventListener('dragstart', (e) => e.preventDefault());
  }

  /* ---------- footer ---------- */
  let returnTimer = 0;
  function cancelReturn() {
    if (!returningTop) return;
    returningTop = false;
    sScroll = window.scrollY;
    clearTimeout(returnTimer);
  }
  window.addEventListener('wheel', cancelReturn, { passive: true });
  window.addEventListener('touchstart', cancelReturn, { passive: true });
  toTopBtn.addEventListener('click', () => {
    const sc = window.scrollY;
    if (sc <= 10) return;
    returningTop = true;
    retStartScroll = sc;
    retStartX = dispX;
    retStartY = dispY;
    orbitT = RING_PEAK - 0.55;
    velX = velY = 0;
    clearTimeout(returnTimer);
    returnTimer = setTimeout(cancelReturn, 2600);
    window.scrollTo({ top: 0, behavior: scrollBehavior });
  });

  /* ---------- reveal on scroll ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { threshold: 0.15 });
    $$('.reveal').forEach((el) => io.observe(el));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- resize handling ---------- */
  let resizeQueued = false;
  function queueMeasure() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; measure(); });
  }
  window.addEventListener('resize', () => {
    const w = root.clientWidth, h = window.innerHeight;
    // на телефонах адресная строка меняет только высоту — не пересобираем всё ради неё
    if (w === measuredW && Math.abs(h - measuredH) < 140 && S.mobile) {
      S.H = h;
      sizeCanvas(trailEl, S.W, S.H);
      return;
    }
    queueMeasure();
  });
  window.addEventListener('orientationchange', queueMeasure);
  window.addEventListener('load', queueMeasure);
  if ('ResizeObserver' in window) {
    let lastH = 0;
    new ResizeObserver(() => {
      const h = root.scrollHeight;
      if (Math.abs(h - lastH) > 2) { lastH = h; queueMeasure(); }
    }).observe(document.body);
  }

  /* ---------- start ---------- */
  measure();
  const ready = () => { measure(); root.classList.add('is-ready'); };
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(ready);
    setTimeout(() => root.classList.add('is-ready'), 1500);
  } else {
    ready();
  }
  requestAnimationFrame((t) => { lastNow = t; requestAnimationFrame(frame); });
})();
