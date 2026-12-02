(function () {
  'use strict';
  var cur = null, PINK = 0xff2bd6, GREY = 0x5f6368;

  function loadScript(src, cb, fail) {
    var s = document.createElement('script'); s.src = src; s.onload = function () { cb(s); }; s.onerror = fail; document.head.appendChild(s);
  }

  function close() {
    if (!cur) return;
    cancelAnimationFrame(cur.raf); window.removeEventListener('resize', cur.onResize);
    try { cur.renderer.dispose(); cur.renderer.forceContextLoss(); } catch (e) {  }
    if (cur.script && cur.script.parentNode) cur.script.parentNode.removeChild(cur.script);
    cur.root.innerHTML = ''; cur = null; window.__proxyScene = null;
  }

  function open(root, name, opts) {
    close(); opts = opts || {}; root.innerHTML = '<div class="pv-msg">Loading the 3D proxy...</div>';
    var token = {}; open.token = token;
    var fail = function () { if (open.token === token) { root.innerHTML = ''; if (opts.onFail) opts.onFail(); } };
    var go = function () {
      if (open.token !== token) return;
      window.__proxyScene = null;
      loadScript('proxy/scenes/' + name + '.js', function (script) {
        var P = window.__proxyScene, stray = P && P.probe && P.probe.renderer.domElement;
        if (open.token !== token) { if (stray && stray.parentNode) stray.parentNode.removeChild(stray); return; }
        if (!P || !P.probe) { fail(); return; }
        try { build(root, P, script, opts); } catch (e) { fail(); }
      }, fail);
    };
    if (window.THREE) go(); else loadScript('proxy/three.min.js', go, fail);
  }

  function build(root, P, script, opts) {
    var T = window.THREE, probe = P.probe, renderer = probe.renderer, scene = probe.scene, N = P.FRAMES, aspect = P.WIDTH / P.HEIGHT;
    root.innerHTML = '<div class="pv-view"></div><div class="pv-bar"><button data-m="free" class="on">Free view</button><button data-m="target">Target camera</button>' +
      '<button data-m="source">Source camera</button><span class="pv-hint">Drag: rotate &nbsp; Scroll: zoom &nbsp; Right-drag: move</span></div>';
    var view = root.querySelector('.pv-view'), canvas = renderer.domElement; view.appendChild(canvas);
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block'; canvas.style.touchAction = 'none';

    var V = function (a) { return new T.Vector3(a[0], a[1], a[2]); };
    var pivot = V(P.PIVOT), tp = P.TARGET.map(function (s) { return V(s.position); }), sp = P.SOURCE.map(function (s) { return V(s.position); });
    var R0 = sp[0].distanceTo(pivot), ext = R0;
    tp.concat(sp).forEach(function (p) { ext = Math.max(ext, p.distanceTo(pivot)); });
    pivot.y += 0.12 * R0;
    var helpers = new T.Group(); scene.add(helpers);
    function basic(color, opacity) { return new T.MeshBasicMaterial({ color: color, fog: false, transparent: opacity < 1, opacity: opacity, side: T.DoubleSide, depthWrite: opacity >= 1 }); }
    function tube(pts, color, r) {
      var dist = 0, i; for (i = 1; i < pts.length; i++) dist += pts[i].distanceTo(pts[i - 1]);
      if (dist < 1e-4 * ext) return;
      helpers.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 240, r, 8, false), basic(color, 1)));
    }
    function frustum(color, size) {
      var g = new T.Group(), h = size, w = h * aspect, d = size * 2.2, c = [[-w, h, -d], [w, h, -d], [w, -h, -d], [-w, -h, -d]], r = size * 0.07, i;
      function rod(a, b) {
        var va = V(a), vb = V(b), len = va.distanceTo(vb), m = new T.Mesh(new T.CylinderGeometry(r, r, len, 8), basic(color, 1));
        m.position.copy(va).add(vb).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), vb.clone().sub(va).normalize()); g.add(m);
      }
      for (i = 0; i < 4; i++) { rod([0, 0, 0], c[i]); rod(c[i], c[(i + 1) % 4]); }
      var pos = []; for (i = 0; i < 4; i++) { var n = c[(i + 1) % 4]; pos.push(0, 0, 0, c[i][0], c[i][1], c[i][2], n[0], n[1], n[2]); }
      pos.push(c[0][0], c[0][1], c[0][2], c[1][0], c[1][1], c[1][2], c[2][0], c[2][1], c[2][2], c[0][0], c[0][1], c[0][2], c[2][0], c[2][1], c[2][2], c[3][0], c[3][1], c[3][2]);
      var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.add(new T.Mesh(geo, basic(color, 0.28)));
      g.add(new T.Mesh(new T.SphereGeometry(size * 0.22, 14, 10), basic(color, 1)));
      helpers.add(g); return g;
    }
    tube(sp, GREY, ext * 0.006); tube(tp, PINK, ext * 0.011);
    var mS = frustum(GREY, ext * 0.05), mT = frustum(PINK, ext * 0.085);

    var near = probe.camera.near, far = probe.camera.far;
    var free = new T.PerspectiveCamera(42, aspect, near, far * 3), tcam = new T.PerspectiveCamera(30, aspect, near, far);
    var off = sp[0].clone().sub(pivot), sph = { r: ext * 2.3, th: Math.atan2(off.x, off.z) + 0.55, ph: 0.95 };
    function placeFree() {
      sph.ph = Math.min(1.52, Math.max(0.06, sph.ph)); sph.r = Math.min(ext * 12, Math.max(R0 * 0.2, sph.r));
      free.position.set(pivot.x + sph.r * Math.sin(sph.ph) * Math.sin(sph.th), pivot.y + sph.r * Math.cos(sph.ph), pivot.z + sph.r * Math.sin(sph.ph) * Math.cos(sph.th));
      free.lookAt(pivot);
    }
    var camTop = -1e9; tp.concat(sp).forEach(function (p) { camTop = Math.max(camTop, p.y); });
    var roof = [], roofSpan = ext * 0.8;
    probe.pose(0); scene.updateMatrixWorld(true);
    scene.traverse(function (o) {
      if (!o.isMesh || o.parent === helpers || helpers.children.indexOf(o.parent) >= 0) return;
      var b = new T.Box3().setFromObject(o), sz = b.getSize(new T.Vector3());
      if (b.min.y > camTop && Math.max(sz.x, sz.z) > roofSpan && sz.y < Math.max(sz.x, sz.z) * 0.5) roof.push(o);
    });
    if (roof.length) { sph.ph = 0.55; sph.r = ext * 1.6; }
    placeFree();

    var mode = 'free', frame = 0, t0 = performance.now(), drag = null, bar = root.querySelector('.pv-bar');
    function setMode(m) { mode = m; Array.prototype.forEach.call(bar.querySelectorAll('button[data-m]'), function (b) { b.classList.toggle('on', b.getAttribute('data-m') === m); }); }
    Array.prototype.forEach.call(bar.querySelectorAll('button[data-m]'), function (b) { b.onclick = function () { setMode(b.getAttribute('data-m')); }; });
    canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; canvas.setPointerCapture(e.pointerId); if (mode !== 'free') setMode('free'); });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) {
        var k = sph.r / canvas.clientHeight * 1.2, rt = new T.Vector3().setFromMatrixColumn(free.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(free.matrixWorld, 1);
        pivot.addScaledVector(rt, -dx * k).addScaledVector(up, dy * k);
      } else { sph.th -= dx * 0.006; sph.ph -= dy * 0.006; }
      placeFree();
    });
    canvas.addEventListener('pointerup', function () { drag = null; }); canvas.addEventListener('pointercancel', function () { drag = null; });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('wheel', function (e) { e.preventDefault(); if (mode !== 'free') setMode('free'); sph.r *= Math.exp(e.deltaY * 0.0012); placeFree(); }, { passive: false });

    function resize() {
      var w = view.clientWidth, h = Math.round(w / aspect); if (!w) return; view.style.height = h + 'px';
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false);
    }
    function setCam(c, s) { c.position.fromArray(s.position); c.quaternion.fromArray(s.quaternion); c.updateMatrixWorld(true); }
    function loop() {
      var f = opts.clock ? opts.clock() : null;
      frame = (f === null || f === undefined) ? Math.floor((performance.now() - t0) / 1000 * 16) % N : Math.min(N - 1, Math.max(0, f));
      probe.pose(frame); setCam(mS, P.SOURCE[frame]); setCam(mT, P.TARGET[frame]);
      var cam = free;
      if (mode === 'source') { probe.setSource(frame); cam = probe.camera; }
      else if (mode === 'target') { var s = P.TARGET[frame]; setCam(tcam, s); tcam.fov = s.fov; tcam.updateProjectionMatrix(); cam = tcam; }
      helpers.visible = mode === 'free';
      for (var ri = 0; ri < roof.length; ri++) roof[ri].visible = mode !== 'free';
      renderer.render(scene, cam);
      cur.raf = requestAnimationFrame(loop);
    }
    cur = { root: root, renderer: renderer, script: script, raf: 0, onResize: resize, api: { setMode: setMode, frame: function () { return frame; } } };
    window.addEventListener('resize', resize); resize(); loop();
    if (opts.onReady) opts.onReady();
  }

  window.ProxyViewer = { open: open, close: close, current: function () { return cur; } };
})();
