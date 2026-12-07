export function initScrollAnimations(): () => void {
  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s: string, c: ParentNode = document) => Array.from(c.querySelectorAll<HTMLElement>(s));

  root.classList.add('js-anim');

  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  document.body.appendChild(bar);

  const toTop = document.createElement('button');
  toTop.className = 'to-top';
  toTop.setAttribute('aria-label', 'Back to top');
  toTop.textContent = '↑';
  const onTopClick = () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  toTop.addEventListener('click', onTopClick);
  document.body.appendChild(toTop);

  $$('.section-head h2').forEach((h2) => {
    if (h2.dataset.splitDone) return;
    h2.dataset.splitDone = '1';
    const parts = h2.innerHTML.split(/<br\s*\/?>/i);
    h2.innerHTML = parts
      .map((line, i) => {
        const withDot = line.replace(
          /<span[^>]*style="[^"]*color:\s*var\(--(lime|orange)\)[^"]*"[^>]*>\.<\/span>/i,
          (m) => m.replace('<span ', '<span class="hl-dot" ')
        );
        return `<span class="hl" style="--d:${i * 120}ms">${withDot}</span>`;
      })
      .join('');
  });

  const mh = document.querySelector<HTMLElement>('.manifesto h2');
  if (mh && !mh.dataset.splitDone) {
    mh.dataset.splitDone = '1';
    const wrap = (node: ChildNode) => {
      if (node.nodeType === 3) {
        const frag = document.createDocumentFragment();
        (node.textContent || '').split(/(\s+)/).forEach((t) => {
          if (!t) return;
          if (/^\s+$/.test(t)) {
            frag.appendChild(document.createTextNode(t));
            return;
          }
          const s = document.createElement('span');
          s.className = 'w';
          s.textContent = t;
          frag.appendChild(s);
        });
        node.replaceWith(frag);
      } else if (node.nodeType === 1 && (node as HTMLElement).tagName !== 'BR') {
        Array.from(node.childNodes).forEach(wrap);
        if (!(node as HTMLElement).querySelector('.w')) {
          (node as HTMLElement).classList.add('w');
        }
      }
    };
    Array.from(mh.childNodes).forEach(wrap);
  }

  const tag = (
    sel: string,
    opts: { dir?: 'left' | 'right' | 'zoom' | 'alt'; hover?: boolean; base?: number; step?: number; mod?: number } = {}
  ) => {
    $$(sel).forEach((el, i) => {
      el.classList.add('rv');
      if (opts.dir) {
        el.classList.add(opts.dir === 'alt' ? (i % 2 ? 'rv-right' : 'rv-left') : 'rv-' + opts.dir);
      }
      if (opts.hover) el.classList.add('hoverable');
      el.style.setProperty('--d', ((opts.base || 0) + (opts.step || 0) * (i % (opts.mod || 99))) + 'ms');
    });
  };

  tag('.section-head p', { base: 250 });
  tag('.controls', { dir: 'left' });
  tag('.metric', { step: 80, mod: 3, dir: 'zoom', hover: true });
  tag('.viz-stack > .viz-card', {});
  tag('.device-shot', { step: 140, dir: 'alt' });
  tag('.device-insight', { base: 200 });
  tag('.viz-grid > .viz-card', { step: 150 });
  tag('.strip-item', { step: 140 });
  tag('.math-card', { step: 130, mod: 2, dir: 'alt', hover: true });
  tag('.math-note', {});
  tag('.data-card', { step: 140, hover: true });
  tag('.material-foot', { base: 200 });
  tag('.footer', {});
  tag('.oct-h', {});

  const observers: IntersectionObserver[] = [];
  const toObserve = $$('.rv, .section-head, .manifesto, .strip-grid');

  if (reduce || !('IntersectionObserver' in window)) {
    toObserve.forEach((el) => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add('in');
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' }
    );
    const ioReset = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) e.target.classList.remove('in');
        });
      },
      { threshold: 0 }
    );
    toObserve.forEach((el) => {
      io.observe(el);
      ioReset.observe(el);
    });
    observers.push(io, ioReset);
  }

  const hero = document.querySelector<HTMLElement>('.hero');
  if (hero && !reduce && 'IntersectionObserver' in window) {
    const heroIo = new IntersectionObserver(
      (es) => {
        es.forEach((e) => root.classList.toggle('hero-off', !e.isIntersecting));
      },
      { threshold: 0 }
    );
    heroIo.observe(hero);
    observers.push(heroIo);
  }

  const links = $$('.navlink');
  const sections = links
    .map((a) => {
      const href = a.getAttribute('href');
      return href ? document.querySelector<HTMLElement>(href) : null;
    })
    .filter((s): s is HTMLElement => Boolean(s));

  if ('IntersectionObserver' in window && sections.length) {
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
          }
        });
      },
      { rootMargin: '-40% 0px -50% 0px' }
    );
    sections.forEach((s) => spy.observe(s));
    observers.push(spy);
  }

  const counters = $$('[data-count]');
  const countUp = (el: HTMLElement) => {
    const to = +(el.dataset.count || 0);
    if (reduce) {
      el.textContent = String(to);
      return;
    }
    const t0 = performance.now();
    const dur = 1100;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(to * eased));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  if ('IntersectionObserver' in window && counters.length) {
    const countIo = new IntersectionObserver(
      (es) => {
        es.forEach((en) => {
          const el = en.target as HTMLElement & { _on?: boolean };
          if (en.isIntersecting) {
            if (!el._on) {
              el._on = true;
              countUp(el);
            }
          } else if (en.intersectionRatio === 0) {
            el._on = false;
            el.textContent = '0';
          }
        });
      },
      { threshold: [0, 0.6] }
    );
    counters.forEach((c) => {
      c.textContent = '0';
      countIo.observe(c);
    });
    observers.push(countIo);
  }

  const parts = {
    title: document.querySelector<HTMLElement>('.hero-title'),
    sub: document.querySelector<HTMLElement>('.hero-sub'),
    chip: document.querySelector<HTMLElement>('.chip-art'),
    temp: document.querySelector<HTMLElement>('.temp-sticker'),
    lime: document.querySelector<HTMLElement>('.lime-sticker'),
    core: document.querySelector<HTMLElement>('.core-tag'),
    foot: document.querySelector<HTMLElement>('.stage-foot'),
  };
  const manifestoWords = $$('.manifesto .w');
  const manifesto = document.querySelector<HTMLElement>('.manifesto');
  let ticking = false;

  const update = () => {
    ticking = false;
    const y = window.scrollY || window.pageYOffset;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    bar.style.transform = 'scaleX(' + Math.min(1, y / max) + ')';
    toTop.classList.toggle('show', y > 700);
    if (reduce) return;

    if (hero) {
      const r = hero.getBoundingClientRect();
      if (r.bottom > 0) {
        const p = Math.min(1, Math.max(0, -r.top / r.height));
        const set = (el: HTMLElement | null, k: number) => {
          if (el) el.style.translate = '0 ' + (p * k).toFixed(1) + 'px';
        };
        set(parts.title, 90);
        set(parts.sub, 40);
        set(parts.chip, -70);
        set(parts.temp, -110);
        set(parts.lime, -150);
        set(parts.core, 60);
        set(parts.foot, 30);
        if (parts.title) parts.title.style.opacity = String(1 - p * 0.85);
        if (parts.chip) parts.chip.style.rotate = (p * 14).toFixed(1) + 'deg';
      }
    }

    if (manifesto && manifestoWords.length) {
      const r = manifesto.getBoundingClientRect();
      const vh = window.innerHeight;
      const prog = Math.min(1, Math.max(0, (vh * 0.92 - r.top) / (vh * 0.55)));
      const upto = Math.round(prog * manifestoWords.length);
      manifestoWords.forEach((w, i) => w.classList.toggle('on', i < upto));
    }
  };

  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();

  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    toTop.removeEventListener('click', onTopClick);
    observers.forEach((o) => o.disconnect());
    bar.remove();
    toTop.remove();
  };
}
