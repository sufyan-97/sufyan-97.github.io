/* Page behaviour: reviews, ticker, reveals, scrambled labels, counters, diagrams, cursor frame. */
(function () {
  'use strict';

  var root = document.documentElement;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- small things ---------- */

  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  // The address is assembled here so it is not sitting in the markup for scrapers.
  all('a.mail').forEach(function (a) {
    var addr = a.getAttribute('data-u') + '@' + a.getAttribute('data-h');
    a.href = 'mailto:' + addr;
    a.textContent = addr;
  });

  /* ---------- reviews ---------- */

  // The section is built only from the entries in #reviews-data. With an empty
  // list it stays hidden, so nothing is shown until there are real reviews.
  var NS = 'http://www.w3.org/2000/svg';
  var STAR = 'M8 1.3l2.06 4.2 4.64.67-3.36 3.26.8 4.6L8 11.86l-4.14 2.17.8-4.6L1.3 6.17l4.64-.67z';
  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function starRow(cls) {
    var row = make('span', cls);
    for (var i = 0; i < 5; i++) {
      var s = document.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', '0 0 16 16');
      s.setAttribute('aria-hidden', 'true');
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', STAR);
      s.appendChild(p);
      row.appendChild(s);
    }
    return row;
  }
  // Five outlined stars with a filled row on top, cut to the score, so 4.5
  // shows as four and a half and is never rounded up.
  function stars(n) {
    var box = make('span', 'stars');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', 'Rated ' + (Math.round(n * 10) / 10) + ' out of 5');
    box.appendChild(starRow('stars-base'));
    var fill = starRow('stars-fill');
    fill.style.width = (Math.max(0, Math.min(5, n)) * 20).toFixed(1) + '%';
    box.appendChild(fill);
    return box;
  }
  (function () {
    var section = document.getElementById('reviews');
    var box = document.getElementById('quotes');
    var data = document.getElementById('reviews-data');
    if (!section || !box || !data) return;
    var list = [];
    try { list = JSON.parse(data.textContent || '[]'); } catch (e) { list = []; }
    if (!(list instanceof Array)) return;
    list = list.filter(function (r) { return r && typeof r.quote === 'string' && r.quote && typeof r.name === 'string' && r.name; });
    if (!list.length) return;

    var sum = 0, rated = 0;
    list.forEach(function (r, i) {
      var fig = make('figure', 'quote');
      fig.setAttribute('data-reveal', '');
      fig.style.setProperty('--d', (Math.min(i, 3) * 0.08).toFixed(2) + 's');
      var bq = make('blockquote');
      var score = Number(r.rating);
      if (score >= 1 && score <= 5) { bq.appendChild(stars(score)); sum += score; rated++; }
      bq.appendChild(make('p', '', r.quote));
      fig.appendChild(bq);
      var cap = make('figcaption');
      cap.appendChild(make('b', '', r.name));
      if (r.role) cap.appendChild(make('span', '', String(r.role)));
      if (r.source || r.url) {
        var label = 'via ' + (r.source || 'source');
        if (typeof r.url === 'string' && /^https:\/\//.test(r.url)) {
          var a = make('a', 'link', label);
          a.href = r.url; a.target = '_blank'; a.rel = 'noopener';
          cap.appendChild(a);
        } else cap.appendChild(make('span', '', label));
      }
      fig.appendChild(cap);
      box.appendChild(fig);
    });

    var rating = document.getElementById('rating');
    if (rating && rated) {
      var avg = sum / rated;
      var big = make('b', '', avg.toFixed(1));
      big.appendChild(make('em', '', '/ 5'));
      rating.appendChild(big);
      rating.appendChild(stars(avg));
      rating.appendChild(make('span', '', 'from ' + rated + (rated === 1 ? ' review' : ' reviews')));
      rating.hidden = false;
    }
    section.hidden = false;
    var link = document.getElementById('nav-reviews');
    if (link) link.hidden = false;
  })();

  /* ---------- ticker ---------- */

  // One list in the markup; three copies are added here so the band can loop.
  all('.ticker').forEach(function (t) {
    var track = t.querySelector('.ticker-track'), list = track && track.querySelector('ul');
    if (!list || still) return;
    for (var i = 0; i < 3; i++) {
      var copy = list.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      track.appendChild(copy);
    }
    t.classList.add('run');
  });

  /* ---------- cards light up under the pointer ---------- */

  if (!still && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    all('.card').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty('--mx', (e.clientX - r.left).toFixed(0) + 'px');
        c.style.setProperty('--my', (e.clientY - r.top).toFixed(0) + 'px');
      }, { passive: true });
    });
  }

  /* ---------- reveal on scroll ---------- */

  function onceVisible(els, fn, margin) {
    if (!('IntersectionObserver' in window)) { els.forEach(fn); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        fn(en.target);
      });
    }, { rootMargin: margin || '0px 0px -12% 0px', threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  }

  // The hero is on screen from the start, so it does not wait for a scroll.
  var heroBits = all('.hero [data-reveal]');
  window.setTimeout(function () { heroBits.forEach(function (el) { el.classList.add('in'); }); }, 80);
  onceVisible(all('[data-reveal]').filter(function (el) { return heroBits.indexOf(el) < 0; }), function (el) { el.classList.add('in'); });

  /* ---------- labels that decode themselves ---------- */

  var GLYPHS = '01<>/[]{}=+*#_';
  function scramble(el) {
    var text = el.textContent, n = text.length, t0 = window.performance.now(), dur = 420 + n * 16;
    (function frame(now) {
      var p = clamp((now - t0) / dur, 0, 1), keep = Math.floor(p * n), out = text.slice(0, keep);
      for (var i = keep; i < n; i++) out += text.charAt(i) === ' ' ? ' ' : GLYPHS.charAt((Math.random() * GLYPHS.length) | 0);
      el.textContent = out;
      if (p < 1) window.requestAnimationFrame(frame); else el.textContent = text;
    })(t0);
  }
  if (!still) onceVisible(all('[data-scramble]'), scramble);

  /* ---------- counters ---------- */

  function count(el) {
    var to = parseFloat(el.getAttribute('data-count')), t0 = window.performance.now(), dur = 1500;
    (function frame(now) {
      var p = clamp((now - t0) / dur, 0, 1);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 4))));
      if (p < 1) window.requestAnimationFrame(frame);
    })(t0);
  }
  if (!still) {
    all('[data-count]').forEach(function (el) { el.textContent = '0'; });
    onceVisible(all('[data-count]'), count);
  }

  /* ---------- the opening paragraph lights up word by word ---------- */

  var wordy = [];
  if (!still) {
    all('[data-words]').forEach(function (el) {
      var words = el.textContent.replace(/\s+/g, ' ').trim().split(' ');
      el.textContent = '';
      var spans = words.map(function (w, i) {
        var s = document.createElement('span');
        s.className = 'w';
        s.textContent = w;
        el.appendChild(s);
        if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
        return s;
      });
      wordy.push({ el: el, spans: spans, lit: -1 });
    });
  }

  /* ---------- scroll-linked bits ---------- */

  var nav = document.getElementById('nav');
  var bar = document.getElementById('progress');
  var timeline = document.getElementById('timeline');
  var queued = false;

  function onScroll() {
    queued = false;
    var y = window.scrollY, vh = window.innerHeight;
    var max = document.documentElement.scrollHeight - vh;
    if (nav) nav.classList.toggle('scrolled', y > 30);
    if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? clamp(y / max, 0, 1) : 0) + ')';

    wordy.forEach(function (w) {
      var r = w.el.getBoundingClientRect();
      var p = clamp((vh * 0.88 - r.top) / (r.height + vh * 0.38), 0, 1);
      var lit = Math.round(p * w.spans.length);
      if (lit === w.lit) return;
      w.lit = lit;
      for (var i = 0; i < w.spans.length; i++) w.spans[i].classList.toggle('on', i < lit);
    });

    if (timeline) {
      var t = timeline.getBoundingClientRect();
      timeline.style.setProperty('--p', clamp((vh * 0.62 - t.top) / t.height, 0, 1).toFixed(4));
    }
  }
  function queue() { if (!queued) { queued = true; window.requestAnimationFrame(onScroll); } }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  onScroll();

  // highlight the section being read
  var links = {};
  all('.nav nav a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
  if ('IntersectionObserver' in window) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var a = links[en.target.id];
        if (a) a.classList.toggle('on', en.isIntersecting);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    all('main section[id]').forEach(function (s) { spy.observe(s); });
  }

  /* ---------- architecture diagrams ---------- */

  // node: [id, label, column, row, key?]   edge: [from, to, options?]
  var DIAGRAMS = {
    energy: {
      nodes: [['ui', 'Angular', 0, 1], ['api', 'REST API', 1, 1], ['a', 'Service', 2, 0], ['b', 'Service', 2, 1], ['c', 'Service', 2, 2], ['db', 'PostgreSQL', 3, 1]],
      edges: [['ui', 'api'], ['api', 'a'], ['api', 'b'], ['api', 'c'], ['a', 'db'], ['b', 'db'], ['c', 'db']],
      group: { label: 'AWS', from: 1, to: 3 }
    },
    ims: {
      nodes: [['loan', 'Loan system', 0, 1], ['mq', 'RabbitMQ', 1, 1, 1], ['ui', 'Angular', 2, 0], ['ims', 'IMS / .NET', 2, 1], ['db', 'SQL Server', 3, 1]],
      edges: [['loan', 'mq', { both: 1 }], ['mq', 'ims', { both: 1 }], ['ui', 'ims'], ['ims', 'db']]
    },
    eatzya: {
      nodes: [['c', 'Consumer', 0, 0], ['r', 'Restaurant', 0, 1], ['d', 'Rider', 0, 2], ['api', '.NET API', 1.5, 1, 1], ['db', 'SQL Server', 3, 1]],
      edges: [['c', 'api'], ['r', 'api'], ['d', 'api'], ['api', 'db']]
    },
    odd: {
      nodes: [['diner', 'Diner', 0, 0], ['rest', 'Restaurant', 1, 1], ['rider', 'Rider', 2, 1, 1], ['ngo', 'NGO', 3, 1], ['pts', 'Reward points', 3, 0]],
      edges: [['diner', 'rest'], ['rest', 'rider'], ['rider', 'ngo'], ['ngo', 'pts'], ['ngo', 'rest', { under: 1, label: 'food request' }]]
    },
    ukfood: {
      nodes: [['c', 'Consumer app', 0, 0], ['r', 'Restaurant app', 0, 1], ['d', 'Rider app', 0, 2], ['adm', 'Admin / Angular', 1.5, 0], ['api', 'Node API', 1.5, 1, 1], ['my', 'MySQL', 3, 0], ['mo', 'MongoDB', 3, 1], ['pay', 'Payments', 3, 2]],
      edges: [['c', 'api'], ['r', 'api'], ['d', 'api'], ['adm', 'api'], ['api', 'my'], ['api', 'mo'], ['api', 'pay']]
    },
    jewel: {
      nodes: [['ui', 'Angular', 0, 1], ['auth', 'Roles', 1, 1, 1], ['o', 'Orders', 2, 0], ['s', 'Stock', 2, 1], ['v', 'Sales', 2, 2], ['db', 'SQL', 3, 1]],
      edges: [['ui', 'auth'], ['auth', 'o'], ['auth', 's'], ['auth', 'v'], ['o', 'db'], ['s', 'db'], ['v', 'db']],
      group: { label: '.NET Framework', from: 1, to: 2 }
    },
    truck: {
      nodes: [['ui', 'React app', 0, 1], ['api', 'Django API', 1, 1], ['val', 'Valhalla routes', 2, 0], ['met', 'Open-Meteo', 2, 2], ['risk', 'Risk ranking', 3, 1, 1]],
      edges: [['ui', 'api', { both: 1 }], ['api', 'val'], ['api', 'met'], ['val', 'risk'], ['met', 'risk']]
    },
    menu: {
      nodes: [['q', 'Question', 0, 0], ['need', 'Need detection', 1.5, 0], ['ret', 'Retrieval', 3, 0], ['llm', 'LLM', 3, 2], ['safe', 'Safety check', 1.5, 2, 1], ['out', 'Reply', 0, 2]],
      edges: [['q', 'need'], ['need', 'ret'], ['ret', 'llm'], ['llm', 'safe'], ['safe', 'out']]
    }
  };

  var VW = 520, VH = 250, NODE_H = 30;
  function svg(tag, attrs, parent) {
    var el = document.createElementNS(NS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  }
  function colX(c) { return 62 + c * 132; }
  function rowY(r) { return 50 + r * 75; }

  function route(a, b, opt) {
    if (opt && opt.under) {
      var low = Math.max(a.y, b.y) + 62;
      return 'M' + a.x + ' ' + (a.y + NODE_H / 2) + 'V' + low + 'H' + b.x + 'V' + (b.y + NODE_H / 2);
    }
    if (Math.abs(a.x - b.x) < 4) {
      var v = b.y > a.y ? 1 : -1;
      return 'M' + a.x + ' ' + (a.y + v * NODE_H / 2) + 'V' + (b.y - v * NODE_H / 2);
    }
    var h = b.x > a.x ? 1 : -1, x1 = a.x + h * a.w / 2, x2 = b.x - h * b.w / 2;
    if (Math.abs(a.y - b.y) < 4) return 'M' + x1 + ' ' + a.y + 'H' + x2;
    return 'M' + x1 + ' ' + a.y + 'H' + (x1 + x2) / 2 + 'V' + b.y + 'H' + x2;
  }

  function drawDiagram(host) {
    var spec = DIAGRAMS[host.getAttribute('data-diagram')];
    if (!spec) return;
    var el = svg('svg', { viewBox: '0 0 ' + VW + ' ' + VH, 'aria-hidden': 'true', focusable: 'false' }, host);
    var map = {};
    spec.nodes.forEach(function (n) {
      map[n[0]] = { label: n[1], x: colX(n[2]), y: rowY(n[3]), w: Math.max(58, n[1].length * 6.2 + 20), key: !!n[4] };
    });

    if (spec.group) {
      var gx = colX(spec.group.from) - 64, gw = colX(spec.group.to) + 64 - gx;
      svg('rect', { class: 'group', x: gx, y: 12, width: gw, height: VH - 24 }, el);
      svg('text', { class: 'group-label', x: gx + 9, y: 27 }, el).textContent = spec.group.label;
    }

    var paths = [];
    spec.edges.forEach(function (e, i) {
      var d = route(map[e[0]], map[e[1]], e[2]);
      var p = svg('path', { class: 'edge', d: d }, el);
      var len = Math.ceil(p.getTotalLength());
      p.style.setProperty('--len', String(len));
      p.style.setProperty('--d', (0.25 + i * 0.07).toFixed(2) + 's');
      paths.push({ d: d, len: len, both: e[2] && e[2].both });
      if (e[2] && e[2].label) {
        var a = map[e[0]], b = map[e[1]];
        var t = svg('text', { class: 'edge-label', x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 53, 'text-anchor': 'middle' }, el);
        t.textContent = e[2].label;
        t.style.setProperty('--d', '1s');
      }
    });

    if (!still) {
      paths.forEach(function (p, i) {
        var dur = (Math.max(1.5, p.len / 52) + (i % 3) * 0.23).toFixed(2) + 's';
        var one = svg('rect', { class: 'pkt', x: -2.5, y: -2.5, width: 5, height: 5 }, el);
        svg('animateMotion', { dur: dur, repeatCount: 'indefinite', path: p.d }, one);
        if (p.both) {
          var two = svg('rect', { class: 'pkt', x: -2.5, y: -2.5, width: 5, height: 5 }, el);
          svg('animateMotion', { dur: dur, repeatCount: 'indefinite', path: p.d, keyPoints: '1;0', keyTimes: '0;1', calcMode: 'linear' }, two);
        }
      });
    }

    spec.nodes.forEach(function (n, i) {
      var m = map[n[0]];
      var g = svg('g', { class: 'node' + (m.key ? ' key' : '') }, el);
      g.style.setProperty('--d', (i * 0.06).toFixed(2) + 's');
      svg('rect', { x: m.x - m.w / 2, y: m.y - NODE_H / 2, width: m.w, height: NODE_H }, g);
      svg('text', { x: m.x, y: m.y + 0.5 }, g).textContent = m.label;
    });

    if (el.pauseAnimations) el.pauseAnimations();
    return el;
  }

  var diagrams = all('.diagram');
  diagrams.forEach(function (host) { host._svg = drawDiagram(host); });
  if ('IntersectionObserver' in window) {
    var stage = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var s = en.target._svg;
        if (en.isIntersecting) en.target.classList.add('in');
        if (!s || !s.pauseAnimations) return;
        if (en.isIntersecting) s.unpauseAnimations(); else s.pauseAnimations();
      });
    }, { threshold: 0.3 });
    diagrams.forEach(function (d) { stage.observe(d); });
  } else {
    diagrams.forEach(function (d) { d.classList.add('in'); if (d._svg && d._svg.unpauseAnimations) d._svg.unpauseAnimations(); });
  }

  /* ---------- cursor frame: four corners that wrap whatever you point at ---------- */

  var cursor = document.getElementById('cursor');
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (cursor && fine && !still) {
    var cur = { x: -100, y: -100, w: 26, h: 26 }, goal = { x: -100, y: -100, w: 26, h: 26 };
    var mouse = { x: -100, y: -100 }, target = null, seen = false;

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      mouse.x = e.clientX; mouse.y = e.clientY;
      if (!seen) { seen = true; cur.x = mouse.x; cur.y = mouse.y; cursor.classList.add('on'); }
      var t = e.target && e.target.closest ? e.target.closest('a, button, [data-field="hero"], [data-field="text"]') : null;
      target = t;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', function () { cursor.classList.remove('on'); seen = false; });

    (function loop() {
      window.requestAnimationFrame(loop);
      if (target && !target.hasAttribute('data-field') && document.contains(target)) {
        var r = target.getBoundingClientRect(), pad = 7;
        goal.w = r.width + pad * 2; goal.h = r.height + pad * 2;
        goal.x = r.left + r.width / 2; goal.y = r.top + r.height / 2;
      } else {
        var size = target ? 92 : 26;          // over a dot-matrix word, match the window it opens
        goal.w = size; goal.h = size; goal.x = mouse.x; goal.y = mouse.y;
      }
      cur.x += (goal.x - cur.x) * 0.24; cur.y += (goal.y - cur.y) * 0.24;
      cur.w += (goal.w - cur.w) * 0.2; cur.h += (goal.h - cur.h) * 0.2;
      cursor.style.width = cur.w.toFixed(1) + 'px';
      cursor.style.height = cur.h.toFixed(1) + 'px';
      cursor.style.transform = 'translate3d(' + (cur.x - cur.w / 2).toFixed(1) + 'px,' + (cur.y - cur.h / 2).toFixed(1) + 'px,0)';
    })();
  }

  root.classList.add('ready');
})();
