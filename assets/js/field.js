/*
  Routed dot field.

  A fixed canvas holds a grid of faint dots and a few thousand "packets".
  Packets only ever move along one axis at a time, like traces on a circuit
  board, and they are recruited from the grid to spell whatever element on the
  page is marked with data-field: the name in the hero, the section numerals,
  the closing line. Stationary packets are ink, moving ones are signal orange.
*/
(function () {
  'use strict';

  var root = document.documentElement;
  function giveUp() { root.classList.add('field-off'); }

  var canvas = document.getElementById('field');
  if (!canvas || !canvas.getContext) { giveUp(); return; }
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { giveUp(); return; }
  var ctx = canvas.getContext('2d');
  if (!ctx) { giveUp(); return; }

  var INK = '236,231,221';
  var ACC = '255,90,31';
  var HIST = 7;            // trail length, in frames
  var STEP = 44;           // spacing of the background grid
  var WINDOW = 46;         // half-size of the square the pointer opens in a word

  var W = 0, H = 0, DPR = 1, N = 0, quality = 1;
  var scrollNow = 0, scrollVel = 0;

  // one entry per packet
  var px, py, tx, ty, via, wait, spd, dot, hx, hy;
  var frame, axis, leg, state, role, vis, cool, hp, order, act;
  // frame: 0 = fixed to the viewport, 1 = fixed to the document
  // state: 0 = settled, 1 = waiting to leave, 2 = moving
  // role:  0 = grid, 1 = part of a word

  var nodes = new Float32Array(0), nodeCount = 0;
  var shapes = [], active = -1, K = 0, pending = -2, pendingAt = 0;
  var pointer = { x: -1e4, y: -1e4, on: false };
  var hud = document.getElementById('hud'), hudAt = 0, moving = 0;
  var last = 0, nextHop = 0, running = false;
  var probe = { frames: 0, total: 0, done: false };

  /* ---------- set-up ---------- */

  function measure() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
  }

  function makeGrid() {
    var cols = Math.floor(W / STEP) + 1, rows = Math.floor(H / STEP) + 1;
    var ox = (W - (cols - 1) * STEP) / 2, oy = (H - (rows - 1) * STEP) / 2;
    nodeCount = cols * rows;
    nodes = new Float32Array(nodeCount * 2);
    for (var r = 0, n = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++, n++) {
        nodes[n * 2] = ox + c * STEP;
        nodes[n * 2 + 1] = oy + r * STEP;
      }
    }
  }

  function sendHome(i) {
    var n = (i * 7919) % nodeCount;
    tx[i] = nodes[n * 2];
    ty[i] = nodes[n * 2 + 1];
  }

  function alloc(n) {
    N = n;
    px = new Float32Array(n); py = new Float32Array(n);
    tx = new Float32Array(n); ty = new Float32Array(n);
    via = new Float32Array(n); wait = new Float32Array(n);
    spd = new Float32Array(n); dot = new Float32Array(n);
    hx = new Float32Array(n * HIST); hy = new Float32Array(n * HIST);
    frame = new Uint8Array(n); axis = new Uint8Array(n); leg = new Uint8Array(n);
    state = new Uint8Array(n); role = new Uint8Array(n); vis = new Uint8Array(n);
    cool = new Uint8Array(n); hp = new Uint8Array(n);
    order = new Int32Array(n); act = new Int32Array(n);
    for (var i = 0; i < n; i++) {
      order[i] = i;
      sendHome(i);
      px[i] = tx[i]; py[i] = ty[i];
      dot[i] = 2; spd[i] = 1;
    }
    active = -1; K = 0; pending = -2;
  }

  /* ---------- turning page elements into dot positions ---------- */

  function sample(blocks, bx, by, bw, bh, budget) {
    var w = Math.max(2, Math.ceil(bw)), h = Math.max(2, Math.ceil(bh));
    var oc = document.createElement('canvas');
    oc.width = w; oc.height = h;
    var c = oc.getContext('2d', { willReadFrequently: true });
    if (!c) return null;
    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    for (var b = 0; b < blocks.length; b++) {
      var k = blocks[b];
      c.font = k.font;
      var spaced = 'letterSpacing' in c;
      if (spaced) c.letterSpacing = k.spacing;
      var m = c.measureText(k.text);
      var asc = m.fontBoundingBoxAscent || k.size * 0.93;
      var desc = m.fontBoundingBoxDescent || k.size * 0.27;
      var base = k.top - by + (k.height - (asc + desc)) / 2 + asc;
      if (k.right) {
        c.textAlign = 'right';
        c.fillText(k.text, k.left + k.width - bx, base);
      } else {
        c.textAlign = 'left';
        c.save();
        c.translate(k.left - bx, 0);
        if (!spaced && m.width > 0) c.scale(k.width / m.width, 1);
        c.fillText(k.text, 0, base);
        c.restore();
      }
    }
    var data = c.getImageData(0, 0, w, h).data;

    var filled = 0, x, y;
    for (y = 1; y < h; y += 3) for (x = 1; x < w; x += 3) if (data[(y * w + x) * 4 + 3] > 110) filled++;
    filled *= 9;
    if (!filled) return null;

    var step = Math.max(3, Math.min(11, Math.sqrt(filled / budget)));
    var pts = [];
    for (var tries = 0; tries < 4; tries++) {
      pts.length = 0;
      for (y = step / 2; y < h; y += step) {
        for (x = step / 2; x < w; x += step) {
          if (data[((y | 0) * w + (x | 0)) * 4 + 3] > 110) pts.push(bx + x, by + y);
        }
      }
      if (pts.length / 2 <= budget) break;
      step *= Math.sqrt(pts.length / 2 / budget) * 1.02;
    }
    var count = Math.min(budget, pts.length / 2);
    for (var i = count - 1; i > 0; i--) {             // shuffle, so packets cross paths
      var j = (Math.random() * (i + 1)) | 0;
      var ax = pts[i * 2], ay = pts[i * 2 + 1];
      pts[i * 2] = pts[j * 2]; pts[i * 2 + 1] = pts[j * 2 + 1];
      pts[j * 2] = ax; pts[j * 2 + 1] = ay;
    }
    return { xy: new Float32Array(pts.slice(0, count * 2)), count: count, dot: Math.max(1.5, Math.min(6, step * 0.62)) };
  }

  function readShapes() {
    var list = [], els = document.querySelectorAll('[data-field]'), top = window.scrollY;
    for (var e = 0; e < els.length; e++) {
      var el = els[e], kind = el.getAttribute('data-field');
      var lines = el.querySelectorAll('.line');
      if (!lines.length) lines = [el];
      var blocks = [], L = 1e9, T = 1e9, R = -1e9, B = -1e9;
      for (var i = 0; i < lines.length; i++) {
        var r = lines[i].getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        var cs = window.getComputedStyle(lines[i]);
        var text = el.getAttribute('data-text') || lines[i].textContent.replace(/\s+/g, ' ').trim();
        if (cs.textTransform === 'uppercase') text = text.toUpperCase();
        blocks.push({
          text: text,
          font: cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily,
          spacing: cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing,
          size: parseFloat(cs.fontSize) || 16,
          left: r.left, top: r.top + top, width: r.width, height: r.height,
          right: kind === 'num'
        });
        if (r.left < L) L = r.left;
        if (r.right > R) R = r.right;
        if (r.top + top < T) T = r.top + top;
        if (r.bottom + top > B) B = r.bottom + top;
      }
      if (!blocks.length) continue;
      var pad = blocks[0].size * 0.3;
      var share = kind === 'num' ? 0.3 : kind === 'hero' ? 0.86 : 0.62;
      var s = sample(blocks, L - pad, T - pad, R - L + pad * 2, B - T + pad * 2, Math.floor(N * share));
      if (!s) continue;
      list.push({ top: T, bottom: B, mid: (T + B) / 2, left: L, span: Math.max(1, R - L), xy: s.xy, count: s.count, dot: s.dot });
    }
    shapes = list;
  }

  /* ---------- routing ---------- */

  function toFrame(i, f) {
    if (frame[i] === f) return;
    var d = f === 1 ? scrollNow : -scrollNow, b = i * HIST;
    py[i] += d;
    for (var k = 0; k < HIST; k++) hy[b + k] += d;
    frame[i] = f;
  }

  // Packets that scrolled far out of sight join from just outside the screen.
  function bringNear(i) {
    var off = frame[i] ? scrollNow : 0, y = py[i] - off;
    if (y < -60) py[i] = off - 60 - Math.random() * 140;
    else if (y > H + 60) py[i] = off + H + 60 + Math.random() * 140;
  }

  function launch(i, delay) {
    var a = Math.random() < 0.5 ? 0 : 1;
    var from = a ? py[i] : px[i], to = a ? ty[i] : tx[i];
    axis[i] = a;
    leg[i] = 0;
    via[i] = from + (to - from) * (0.1 + Math.random() * 0.9);
    spd[i] = 0.7 + Math.random() * 0.75;
    wait[i] = delay;
    state[i] = delay > 0 ? 1 : 2;
    cool[i] = 0;
    hp[i] = 0;
    for (var b = i * HIST, k = 0; k < HIST; k++) { hx[b + k] = px[i]; hy[b + k] = py[i]; }
  }

  function setShape(index) {
    var s = index >= 0 ? shapes[index] : null;
    var count = s ? s.count : 0;
    for (var j = 0; j < N; j++) {
      var i = order[j];
      if (j < count) {
        toFrame(i, 1);
        bringNear(i);
        tx[i] = s.xy[j * 2];
        ty[i] = s.xy[j * 2 + 1];
        role[i] = 1;
        dot[i] = vis[i] ? dot[i] : s.dot;
        launch(i, (tx[i] - s.left) / s.span * 0.6 + Math.random() * 0.3);
      } else if (role[i] === 1) {
        toFrame(i, 0);
        bringNear(i);
        sendHome(i);
        role[i] = 0;
        launch(i, Math.random() * 0.4);
      }
    }
    active = index;
    K = count;
  }

  function pickShape(now) {
    var best = -1, near = 1e9, mid = scrollNow + H * 0.5;
    for (var s = 0; s < shapes.length; s++) {
      var sh = shapes[s];
      if (sh.bottom < scrollNow - H * 0.12 || sh.top > scrollNow + H * 0.9) continue;
      var d = Math.abs(sh.mid - mid);
      if (d < near) { near = d; best = s; }
    }
    if (best === active) { pending = -2; return; }
    if (best !== pending) { pending = best; pendingAt = now; return; }
    if (now - pendingAt > 110) { setShape(best); pending = -2; }
  }

  // A little constant traffic: packets swap in and out of the word, or hop across the grid.
  function traffic(now) {
    if (now < nextHop || K >= N) return;
    nextHop = now + 70 + Math.random() * 150;
    if (K > 0 && Math.random() < 0.65) {
      var ja = (Math.random() * K) | 0, jb = K + ((Math.random() * (N - K)) | 0);
      var a = order[ja], b = order[jb];
      if (state[a] || state[b] || cool[a] || cool[b]) return;
      var y = ty[a] - scrollNow;
      if (y < 0 || y > H) return;
      toFrame(b, 1);
      tx[b] = tx[a]; ty[b] = ty[a]; role[b] = 1; dot[b] = dot[a];
      launch(b, 0);
      toFrame(a, 0);
      sendHome(a); role[a] = 0;
      launch(a, 0);
      order[ja] = b; order[jb] = a;
    } else {
      var i = order[K + ((Math.random() * (N - K)) | 0)];
      if (state[i]) return;
      var n = (Math.random() * nodeCount) | 0;
      tx[i] = nodes[n * 2]; ty[i] = nodes[n * 2 + 1];
      launch(i, 0);
    }
  }

  function advance(i, ex, ey, k) {
    var l = leg[i];
    var onX = l === 1 ? axis[i] === 1 : axis[i] === 0;
    var goal = l === 0 ? via[i] : (onX ? ex : ey);
    var cur = onX ? px[i] : py[i];
    var d = goal - cur, ad = d < 0 ? -d : d;
    if (ad <= 0.6) {
      if (onX) px[i] = goal; else py[i] = goal;
      if (l === 0) leg[i] = 1;
      else if (l === 1) leg[i] = 2;
      else {
        var rest = onX ? ey - py[i] : ex - px[i];
        if (rest > 0.6 || rest < -0.6) leg[i] = 1;
        else {
          state[i] = 0;
          cool[i] = HIST + 5;
          vis[i] = role[i];
          if (role[i] && active >= 0 && shapes[active]) dot[i] = shapes[active].dot;
        }
      }
      return;
    }
    var v = ad * 0.17;
    if (v > 36) v = 36; else if (v < 1.3) v = 1.3;
    v *= spd[i] * k;
    if (v > ad) v = ad;
    if (onX) px[i] += d > 0 ? v : -v; else py[i] += d > 0 ? v : -v;
  }

  /* ---------- frame ---------- */

  function loop(now) {
    if (!running) return;
    window.requestAnimationFrame(loop);
    tick(now);
  }

  function tick(now) {
    var dt = now - last;
    if (!(dt > 0)) dt = 16.7;
    if (dt > 50) dt = 50;
    last = now;
    var k = dt / 16.667;

    var s = window.scrollY;
    scrollVel += ((s - scrollNow) - scrollVel) * 0.35;
    scrollNow = s;

    pickShape(now);
    traffic(now);

    // Fixed steps, so trails and timing look the same at any frame rate.
    var steps = Math.round(k);
    if (steps < 1) steps = 1; else if (steps > 3) steps = 3;
    var nAct = 0, j, i, st;
    var on = pointer.on, mx = pointer.x, my = pointer.y + scrollNow;
    for (var step = 0; step < steps; step++) {
      nAct = 0;
      moving = 0;
      for (j = 0; j < N; j++) {
        i = order[j];
        st = state[i];
        var ex = tx[i], ey = ty[i];
        if (on && j < K) {
          var dx = ex - mx, dy = ey - my;
          if (dx < WINDOW && dx > -WINDOW && dy < WINDOW && dy > -WINDOW) {
            if ((dx < 0 ? -dx : dx) >= (dy < 0 ? -dy : dy)) ex = mx + (dx >= 0 ? WINDOW : -WINDOW);
            else ey = my + (dy >= 0 ? WINDOW : -WINDOW);
          }
        }
        if (st === 1) {
          wait[i] -= 0.016667;
          if (wait[i] <= 0) state[i] = st = 2;
        } else if (st === 0 && j < K) {
          var ox = ex - px[i], oy = ey - py[i];
          if (ox > 0.6 || ox < -0.6 || oy > 0.6 || oy < -0.6) { state[i] = st = 2; leg[i] = 2; spd[i] = 1.6; }
        }
        if (st === 2) { moving++; advance(i, ex, ey, 1); }
        if (st === 2 || cool[i]) {
          var p = hp[i] = (hp[i] + 1) % HIST;
          hx[i * HIST + p] = px[i];
          hy[i * HIST + p] = py[i];
          if (st !== 2) cool[i]--;
          act[nAct++] = i;
        }
      }
    }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // the grid: dots stretch into dashes while the page is scrolling
    var stretch = Math.min(34, Math.abs(scrollVel) * 0.9), n;
    ctx.fillStyle = 'rgba(' + INK + ',0.12)';
    ctx.beginPath();
    for (n = 0; n < nodeCount; n++) ctx.rect(nodes[n * 2] - 0.75, nodes[n * 2 + 1] - 0.75 - stretch / 2, 1.5, 1.5 + stretch);
    ctx.fill();

    // trails
    var a, b, off;
    ctx.lineWidth = 1;
    for (var t = 0; t < HIST - 1; t++) {
      ctx.beginPath();
      for (a = 0; a < nAct; a++) {
        i = act[a]; b = i * HIST;
        var p0 = (hp[i] - t + HIST * 2) % HIST, p1 = (p0 - 1 + HIST) % HIST;
        var x0 = hx[b + p0], y0 = hy[b + p0], x1 = hx[b + p1], y1 = hy[b + p1];
        if (x0 === x1 && y0 === y1) continue;
        off = frame[i] ? scrollNow : 0;
        ctx.moveTo(x0, y0 - off);
        ctx.lineTo(x1, y1 - off);
      }
      ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.8 * (1 - t / (HIST - 1))).toFixed(3) + ')';
      ctx.stroke();
    }

    // settled packets
    var y, d;
    ctx.fillStyle = 'rgba(' + INK + ',0.95)';
    ctx.beginPath();
    for (i = 0; i < N; i++) {
      if (!vis[i] || state[i] === 2 || cool[i]) continue;
      y = py[i] - (frame[i] ? scrollNow : 0);
      if (y < -8 || y > H + 8) continue;
      d = dot[i];
      ctx.rect(px[i] - d / 2, y - d / 2, d, d);
    }
    ctx.fill();

    // packets in flight, and those that have just locked in
    ctx.fillStyle = 'rgb(' + ACC + ')';
    ctx.beginPath();
    for (a = 0; a < nAct; a++) {
      i = act[a];
      if (state[i] === 2) d = 2.4;
      else if (vis[i]) d = dot[i];
      else continue;
      y = py[i] - (frame[i] ? scrollNow : 0);
      if (y < -8 || y > H + 8) continue;
      ctx.rect(px[i] - d / 2, y - d / 2, d, d);
    }
    ctx.fill();

    if (hud && now - hudAt > 160) {
      hudAt = now;
      hud.textContent = N.toLocaleString('en-US') + ' packets / ' + moving.toLocaleString('en-US') + ' in transit';
    }

    // If the first seconds run slowly, carry on with fewer packets.
    if (!probe.done) {
      probe.frames++; probe.total += dt;
      if (probe.frames === 150) {
        probe.done = true;
        if (probe.total / probe.frames > 23 && quality === 1) { quality = 0.5; build(); }
      }
    }
  }

  /* ---------- lifecycle ---------- */

  function build() {
    measure();
    makeGrid();
    alloc(Math.round(Math.max(1900, Math.min(6400, W * H / 240)) * quality));
    scrollNow = window.scrollY;
    readShapes();
  }

  var refreshTimer = 0;
  function refresh() {                     // the layout moved; read positions again
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(function () {
      if (!running) return;
      var was = active >= 0 ? shapes[active] : null;
      readShapes();
      var now = active >= 0 ? shapes[active] : null;
      var same = was && now && was.count === now.count && Math.abs(was.top - now.top) < 0.5 && Math.abs(was.left - now.left) < 0.5;
      if (!same) active = -3;              // forces the current word to be laid out again
    }, 180);
  }

  var sizeW = 0, sizeH = 0, resizeTimer = 0;
  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (w === sizeW && Math.abs(h - sizeH) < 140) return;
      sizeW = w; sizeH = h;
      build();
    }, 200);
  }

  function start() {
    if (running) return;
    build();
    sizeW = W; sizeH = H;
    running = true;
    root.classList.add('field-on');
    last = window.performance.now();
    window.requestAnimationFrame(loop);

    window.addEventListener('resize', onResize);
    window.addEventListener('load', refresh);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', refresh);
    if (window.ResizeObserver) {
      var docH = document.body.scrollHeight;
      new window.ResizeObserver(function () {
        var h = document.body.scrollHeight;
        if (Math.abs(h - docH) > 3) { docH = h; refresh(); }
      }).observe(document.body);
    }
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', function () { pointer.on = false; });
    window.addEventListener('blur', function () { pointer.on = false; });
  }

  // Wait for the display font, so the dots are sampled from the right letters.
  var ready = document.fonts && document.fonts.load
    ? Promise.all([document.fonts.load('800 64px "Bricolage"'), document.fonts.ready])
    : Promise.resolve();
  var fallback = window.setTimeout(start, 1500);
  ready.then(function () { window.clearTimeout(fallback); start(); }, function () { window.clearTimeout(fallback); start(); });
})();
