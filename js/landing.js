/* ==========================================================
   CLINIC O'CLOCK - Landing Page Interactions (optimized)
   ========================================================== */
(function () {
  'use strict';

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  function toast(message, type, title) {
    if (window.App && typeof App.showToast === 'function') {
      App.showToast(message, type, title);
      return;
    }
    let box = $('#landingToastBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'landingToastBox';
      box.className = 'landing-toast-box';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'landing-toast ' + (type || 'success');
    el.innerHTML = '<strong>' + (title || 'Clinic O’Clock') + '</strong><span></span>';
    el.querySelector('span').textContent = message;
    box.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  /* ---------- Mobile navigation ---------- */
  const toggle = $('#menuToggle');
  const mobileNav = $('#mobileNav');
  function setMenu(open) {
    if (!toggle || !mobileNav) return;
    mobileNav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    toggle.innerHTML = open ? '<i data-lucide="x"></i>' : '<i data-lucide="menu"></i>';
    if (window.lucide) window.lucide.createIcons();
  }
  if (toggle && mobileNav) {
    toggle.addEventListener('click', () => setMenu(!mobileNav.classList.contains('open')));
    $$('[data-mobile-nav]').forEach(link => link.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
    document.addEventListener('click', (e) => {
      if (mobileNav.classList.contains('open') && !mobileNav.contains(e.target) && !toggle.contains(e.target)) setMenu(false);
    });
  }

  /* ---------- Header glass, scroll progress & active nav ---------- */
  const siteHeader = $('#siteHeader');
  if (siteHeader) {
    const progress = document.createElement('div');
    progress.className = 'scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    siteHeader.appendChild(progress);

    let ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY || document.documentElement.scrollTop || 0;
        siteHeader.classList.toggle('scrolled', y > 24);
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        progress.style.transform = `scaleX(${Math.min(1, Math.max(0, y / max))})`;
        ticking = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
  }

  const navLinks = $$('.nav-link[href^="#"]');
  const sections = navLinks.map(l => $(l.getAttribute('href'))).filter(Boolean);
  function updateActiveNav() {
    if (!sections.length) return;
    const probe = window.scrollY + window.innerHeight * 0.3;
    let current = sections[0].id;
    sections.forEach(s => { if (s.offsetTop <= probe) current = s.id; });
    navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === '#' + current));
  }
  window.addEventListener('scroll', updateActiveNav, { passive: true });
  updateActiveNav();

  /* ---------- Scroll reveal (with safety fallback) ---------- */
  const revealTargets = $$('.feature-card, .workflow-step, .role-card, .about-content, .about-visual, .contact-info, .contact-form-wrap, .section-heading');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealTargets.forEach(el => el.classList.add('visible'));
  } else {
    revealTargets.forEach((el, i) => {
      el.classList.add('reveal');
      el.style.transitionDelay = ((i % 4) * 70) + 'ms';
    });
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -20px 0px' });
    revealTargets.forEach(el => io.observe(el));
    // Fallback: never leave content hidden if IO callbacks are throttled (e.g. background tab).
    setTimeout(() => revealTargets.forEach(el => el.classList.add('visible')), 1000);
  }

  /* ---------- Subtle 3D tilt on hero card (rAF-throttled) ---------- */
  const heroCard = $('.hero-visual-card');
  const heroVisual = $('.hero-visual');
  if (heroCard && heroVisual && finePointer && !reduceMotion) {
    let frame = 0;
    let px = 0, py = 0;
    heroVisual.addEventListener('pointermove', (e) => {
      const r = heroVisual.getBoundingClientRect();
      px = (e.clientX - r.left) / r.width - 0.5;
      py = (e.clientY - r.top) / r.height - 0.5;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        heroCard.style.transform = `perspective(1000px) rotateY(${(px * 5).toFixed(2)}deg) rotateX(${(-py * 5).toFixed(2)}deg) translateY(-4px)`;
        frame = 0;
      });
    }, { passive: true });
    heroVisual.addEventListener('pointerleave', () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      heroCard.style.transform = '';
    });
  }

  /* ---------- Contact form (real Supabase insert when available) ---------- */
  const form = $('#contactForm');
  if (form) {
    const setErr = (n, msg) => {
      const el = form.querySelector('[data-error-for="' + n + '"]');
      if (el) el.textContent = msg || '';
      const field = form.elements.namedItem(n);
      if (field) field.classList.toggle('error', !!msg);
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ['name', 'email', 'message'].forEach(n => setErr(n, ''));
      const name = String(form.elements.name.value || '').trim();
      const email = String(form.elements.email.value || '').trim();
      const message = String(form.elements.message.value || '').trim();
      let ok = true;
      if (!name) { setErr('name', 'Please enter your name.'); ok = false; }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setErr('email', 'Please enter a valid email address.'); ok = false; }
      if (!message) { setErr('message', 'Please enter a message.'); ok = false; }
      if (!ok) return;

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        if (window.SUPABASE_CONFIGURED && window.sb) {
          const { error } = await window.sb.from('contact_messages').insert({ name, email, message });
          if (error) throw error;
          form.reset();
          toast('Thanks for reaching out! We’ll get back to you soon.', 'success', 'Message sent');
        } else {
          toast('Backend is not connected yet. Add your Supabase config to enable messages.', 'warning', 'Not connected');
        }
      } catch (err) {
        console.warn('[Contact] submit failed', err);
        toast('Could not send your message right now. Please try again later.', 'error', 'Message not sent');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  /* ---------- Lazy Three.js hero accent ---------- */
  function initThree(THREE) {
    const canvas = $('#heroThreeCanvas');
    if (!canvas || !THREE) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) {
      console.warn('[Three] WebGL unavailable', e);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0.2, 8);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.DirectionalLight(0x8fb6ff, 1.1);
    key.position.set(3, 4, 5);
    scene.add(key);
    const fill = new THREE.PointLight(0x5eead4, 0.9, 30);
    fill.position.set(-4, -2, 4);
    scene.add(fill);

    const group = new THREE.Group();
    scene.add(group);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.16, 24, 96),
      new THREE.MeshPhysicalMaterial({ color: 0x5b8def, metalness: 0.25, roughness: 0.18, transparent: true, opacity: 0.55, clearcoat: 0.6 })
    );
    ring.position.set(1.2, 0.1, -0.5);
    ring.rotation.set(0.55, -0.35, 0);
    group.add(ring);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.06, 16, 72),
      new THREE.MeshBasicMaterial({ color: 0x7dd3c7, transparent: true, opacity: 0.55 })
    );
    ring2.position.set(1.2, 0.1, -0.5);
    ring2.rotation.set(1.05, 0.25, 0);
    group.add(ring2);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55, 0),
      new THREE.MeshPhysicalMaterial({ color: 0x3B6FE0, metalness: 0.15, roughness: 0.2, transparent: true, opacity: 0.85 })
    );
    core.position.set(1.2, 0.1, -0.2);
    group.add(core);

    const orbGeo = new THREE.SphereGeometry(0.08, 12, 12);
    const orbBaseMat = new THREE.MeshBasicMaterial({ color: 0x3B6FE0, transparent: true, opacity: 0.35 });
    const orbs = [];
    for (let i = 0; i < 14; i++) {
      const orb = new THREE.Mesh(orbGeo, orbBaseMat.clone());
      const a = (i / 14) * Math.PI * 2;
      const r = 2.1 + (i % 3) * 0.18;
      orb.material.opacity = 0.18 + (i % 4) * 0.06;
      orb.userData = { a, r, speed: 0.002 + (i % 5) * 0.0005, yScale: 0.55 + (i % 2) * 0.1 };
      group.add(orb);
      orbs.push(orb);
    }

    const dotsGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(40 * 3);
    for (let i = 0; i < 40; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2 - 1;
    }
    dotsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dots = new THREE.Points(dotsGeo, new THREE.PointsMaterial({ color: 0x7aa7ff, size: 0.035, transparent: true, opacity: 0.55 }));
    scene.add(dots);

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    let t = 0;
    function render() {
      if (!reduceMotion) t += 0.008;
      ring.rotation.z += reduceMotion ? 0 : 0.0025;
      ring.rotation.y += reduceMotion ? 0 : 0.0015;
      ring2.rotation.z -= reduceMotion ? 0 : 0.002;
      ring2.rotation.x += reduceMotion ? 0 : 0.001;
      core.rotation.x += reduceMotion ? 0 : 0.006;
      core.rotation.y += reduceMotion ? 0 : 0.008;
      core.position.y = 0.1 + Math.sin(t * 1.2) * 0.08;
      orbs.forEach(orb => {
        const d = orb.userData;
        if (!reduceMotion) d.a += d.speed;
        orb.position.set(1.2 + Math.cos(d.a) * d.r, 0.1 + Math.sin(d.a) * d.r * d.yScale, -0.5 + Math.sin(d.a * 1.3) * 0.25);
      });
      dots.rotation.y = t * 0.03;
      dots.rotation.x = Math.sin(t * 0.2) * 0.02;
      renderer.render(scene, camera);
    }

    let raf = 0;
    let visible = true;
    let loadedOnce = false;
    function loop() {
      if (!visible || document.hidden || reduceMotion) { raf = 0; return; }
      render();
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (!raf && !document.hidden && visible && !reduceMotion) raf = requestAnimationFrame(loop);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    resize();
    render();
    loadedOnce = true;

    if ('ResizeObserver' in window) {
      let roFrame = 0;
      const ro = new ResizeObserver(() => {
        if (roFrame) return;
        roFrame = requestAnimationFrame(() => { resize(); if (!raf) render(); roFrame = 0; });
      });
      ro.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', resize, { passive: true });
    }

    if ('IntersectionObserver' in window && !reduceMotion) {
      const vis = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) start(); else stop();
      }, { threshold: 0.01 });
      vis.observe(canvas);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    start();
    return loadedOnce;
  }
  let threeLoading = false;

  function loadThree() {
    if (threeLoading) return;
    threeLoading = true;
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js')
      .then(mod => initThree(mod))
      .catch(() => { /* decorative accent only; fail silently */ });
  }

  if ($('#heroThreeCanvas')) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      loadThree();
    } else {
      const loader = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
          loader.disconnect();
          loadThree();
        }
      }, { rootMargin: '200px' });
      loader.observe($('#heroThreeCanvas'));
      // Fallback for environments where IO callbacks are throttled.
      setTimeout(loadThree, 500);
    }
  }

  if (window.lucide) window.lucide.createIcons();
})();
