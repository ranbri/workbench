// Minimal STL viewer: parses binary + ASCII STL and flat-shades it onto a
// 2D canvas with drag-to-rotate. Hand-rolled for the same reason
// circuit.js is (see its header) — a real 3D library can't be added under
// this app's no-CDN/no-frontend-npm constraint, and vendoring ~600KB of
// Three.js to answer "what shape is this part" isn't worth it.
//
// Honest about its ceiling: orthographic projection, one directional
// light, painter's-algorithm depth sorting, no textures or smooth
// normals. It tells you the shape; it is not a CAD viewer.
//
// Wrapped in an IIFE on purpose: project.html also loads lightbox.js,
// which declares bare top-level `let dragging` / `let pointerId` in
// shared global scope — a second top-level declaration of either name on
// that page is a redeclaration SyntaxError that would kill this file.
(function () {
  // Binary STL is 80-byte header + uint32 count + 50 bytes per triangle.
  // Detect by that exact length, NOT by a leading "solid" — plenty of
  // binary exporters write "solid ..." into the 80-byte header, so the
  // text sniff gets it wrong precisely on the files most likely to break.
  function looksBinary(buffer) {
    if (buffer.byteLength < 84) return false;
    const count = new DataView(buffer).getUint32(80, true);
    return 84 + count * 50 === buffer.byteLength;
  }

  function parseBinaryStl(buffer) {
    const view = new DataView(buffer);
    const count = view.getUint32(80, true);
    const tris = [];
    let off = 84;
    for (let i = 0; i < count; i++) {
      // Skip the stored normal (often zero/garbage) and derive our own.
      const ax = view.getFloat32(off + 12, true), ay = view.getFloat32(off + 16, true), az = view.getFloat32(off + 20, true);
      const bx = view.getFloat32(off + 24, true), by = view.getFloat32(off + 28, true), bz = view.getFloat32(off + 32, true);
      const cx = view.getFloat32(off + 36, true), cy = view.getFloat32(off + 40, true), cz = view.getFloat32(off + 44, true);
      tris.push([ax, ay, az, bx, by, bz, cx, cy, cz]);
      off += 50;
    }
    return tris;
  }

  function parseAsciiStl(text) {
    const tris = [];
    const nums = [];
    const re = /vertex\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/g;
    let m;
    while ((m = re.exec(text))) {
      nums.push(+m[1], +m[2], +m[3]);
      if (nums.length === 9) {
        tris.push(nums.slice());
        nums.length = 0;
      }
    }
    return tris;
  }

  function parseStl(buffer) {
    if (looksBinary(buffer)) return parseBinaryStl(buffer);
    const text = new TextDecoder().decode(buffer);
    return parseAsciiStl(text);
  }

  function bounds(tris) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) {
      for (let v = 0; v < 9; v += 3) {
        for (let a = 0; a < 3; a++) {
          const val = t[v + a];
          if (val < lo[a]) lo[a] = val;
          if (val > hi[a]) hi[a] = val;
        }
      }
    }
    return { lo, hi };
  }

  function cssVar(el, name, fallback) {
    const v = getComputedStyle(el).getPropertyValue(name).trim();
    return v || fallback;
  }

  // Resolve any CSS colour token — hex, rgb(), or a color-mix() expression,
  // which custom themes use — down to [r,g,b], by letting the browser do it:
  // assign it as a `color` and read the computed value back, which is always
  // rgb(). Avoids hand-parsing CSS colour syntax.
  function resolveRgb(el, name, fallback) {
    const probe = document.createElement("span");
    probe.style.cssText = "display:none";
    probe.style.color = cssVar(el, name, fallback);
    el.appendChild(probe);
    const m = getComputedStyle(probe).color.match(/[\d.]+/g);
    probe.remove();
    return m ? [+m[0], +m[1], +m[2]] : [168, 98, 47];
  }

  // Mounts a parsed mesh into `canvas` and returns { dispose, info }.
  // `info` is what the caller shows as a caption (triangle count + size).
  // opts.spin: idle auto-rotate, for the homepage hero. Off by default so a
  // file preview sits still while you read it.
  function mountStl(canvas, buffer, opts = {}) {
    let tris;
    try {
      tris = parseStl(buffer);
    } catch {
      tris = [];
    }
    if (!tris.length) return { dispose() {}, info: null, ok: false };

    const { lo, hi } = bounds(tris);
    const center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const extent = Math.max(size[0], size[1], size[2]) || 1;

    const ctx = canvas.getContext("2d");
    // Above this many triangles, a full painter's sort every pointermove
    // gets visibly sluggish in plain JS, so drags render a strided subset
    // and the full mesh lands once the pointer comes up.
    const HEAVY = 24000;
    const heavy = tris.length > HEAVY;

    let rotX = -0.5;
    let rotY = 0.6;
    let queued = false;
    let coarse = false;
    let disposed = false;

    function draw() {
      queued = false;
      if (disposed) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 400;
      const h = canvas.clientHeight || 300;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Shade by darkening the colour, NOT by globalAlpha: alpha made dim
      // faces translucent, so with painter's sorting you saw straight
      // through the model into its own interior. Invisible at 180px,
      // obvious the moment the hero expands to 560px.
      const [fr, fg, fb] = resolveRgb(canvas, "--orange", "#a8622f");
      // One flat colour + alpha shading loses facet edges on a low-poly
      // solid — a cube seen 3/4-on reads as one blob because its dim faces
      // fade into the background. Outlining each triangle in the page
      // colour separates them. Skipped above 2k triangles, where the
      // outlines would merge into a grey mass and cost a stroke per face.
      const outline = tris.length < 2000 ? cssVar(canvas, "--bg", "#0b0f14") : null;
      const scale = (Math.min(w, h) * 0.78) / extent;
      const cx = Math.cos(rotX), sx = Math.sin(rotX);
      const cy = Math.cos(rotY), sy = Math.sin(rotY);

      // Rotate → project → accumulate, then sort back-to-front and fill.
      const step = coarse && heavy ? Math.ceil(tris.length / HEAVY) : 1;
      const faces = [];
      for (let i = 0; i < tris.length; i += step) {
        const t = tris[i];
        const pts = [];
        let depth = 0;
        for (let v = 0; v < 9; v += 3) {
          let x = t[v] - center[0];
          let y = t[v + 1] - center[1];
          let z = t[v + 2] - center[2];
          // yaw then pitch
          const x1 = x * cy + z * sy;
          const z1 = -x * sy + z * cy;
          const y1 = y * cx - z1 * sx;
          const z2 = y * sx + z1 * cx;
          pts.push(w / 2 + x1 * scale, h / 2 - y1 * scale);
          depth += z2;
        }
        // Face normal from the projected-space edges gives us both the
        // shade and the backface sign for free.
        const ux = pts[2] - pts[0], uy = pts[3] - pts[1];
        const vx = pts[4] - pts[0], vy = pts[5] - pts[1];
        const cross = ux * vy - uy * vx;
        faces.push({ pts, depth: depth / 3, shade: cross });
      }
      faces.sort((a, b) => a.depth - b.depth);

      const maxAbs = faces.reduce((m, f) => Math.max(m, Math.abs(f.shade)), 1);
      for (const f of faces) {
        // 0.28..1 keeps unlit faces visible instead of crushing to black.
        const lit = 0.28 + 0.72 * Math.min(Math.abs(f.shade) / maxAbs, 1);
        ctx.fillStyle = `rgb(${(fr * lit) | 0},${(fg * lit) | 0},${(fb * lit) | 0})`;
        ctx.beginPath();
        ctx.moveTo(f.pts[0], f.pts[1]);
        ctx.lineTo(f.pts[2], f.pts[3]);
        ctx.lineTo(f.pts[4], f.pts[5]);
        ctx.closePath();
        ctx.fill();
        if (outline) {
          ctx.strokeStyle = outline;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }

    function schedule() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(draw);
    }

    let activePointer = null;
    let lastX = 0;
    let lastY = 0;

    function onDown(e) {
      activePointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      coarse = true;
      canvas.setPointerCapture(activePointer);
      canvas.style.cursor = "grabbing";
    }
    function onMove(e) {
      if (e.pointerId !== activePointer) return;
      rotY += (e.clientX - lastX) * 0.01;
      rotX += (e.clientY - lastY) * 0.01;
      rotX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rotX));
      lastX = e.clientX;
      lastY = e.clientY;
      schedule();
    }
    function onUp(e) {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      coarse = false;
      canvas.style.cursor = "grab";
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      schedule(); // land the full-fidelity render
    }

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";

    const onResize = () => schedule();
    window.addEventListener("resize", onResize);
    schedule();

    // Idle spin, same 9 deg/s the CSS chip in hero3d.js used, so swapping
    // one hero for the other doesn't change the page's tempo. Pauses while
    // dragging so the pointer wins, and never starts under reduced motion.
    // ponytail: redraws the full mesh each frame — a >100k-triangle hero
    // will drop frames; gate `coarse = true` while spinning if that happens.
    let spinRaf = null;
    if (opts.spin && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let last = null;
      const tick = (now) => {
        if (disposed) return;
        if (last !== null && activePointer === null) {
          rotY += ((now - last) / 1000) * 0.157; // rad/s ≈ 9 deg/s
          draw();
        }
        last = now;
        spinRaf = requestAnimationFrame(tick);
      };
      spinRaf = requestAnimationFrame(tick);
    }

    const round = (n) => Math.round(n * 100) / 100;
    return {
      ok: true,
      info: `${tris.length.toLocaleString()} triangles · ${round(size[0])} × ${round(size[1])} × ${round(size[2])} units`,
      // draw() re-reads clientWidth/Height, so this is all a caller needs
      // after resizing the canvas via CSS (no resize event fires for that).
      redraw: schedule,
      dispose() {
        disposed = true;
        if (spinRaf) cancelAnimationFrame(spinRaf);
        window.removeEventListener("resize", onResize);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
      },
    };
  }

  window.mountStl = mountStl;
  window.parseStlForTest = parseStl; // used by the verification script only
})();
