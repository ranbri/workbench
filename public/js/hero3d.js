// Decorative homepage-only 3D chip. Real CSS 3D (transform-style: preserve-3d),
// not a canvas illustration. Idle auto-rotate; grab-and-spin with the pointer;
// on release the spin velocity decays back to the idle rate via motion.js's
// spring — momentum handoff + interruptible re-grab, same principles as the
// lightbox in project.js, applied to rotation instead of translation.
(function () {
  const scene = document.querySelector(".hero3d");
  const chip = document.getElementById("hero3dChip");
  if (!scene || !chip) return;

  const REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let rotX = -18;
  let rotY = -20;
  const idleSpin = 9; // deg/s
  let velY = REDUCE_MOTION ? 0 : idleSpin;
  let dragging = false;
  let pointerId = null;
  let history = [];
  let stopSpring = null;

  function apply() {
    chip.style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg)`;
  }
  apply();
  if (REDUCE_MOTION) return; // static — no idle spin, no drag inertia

  let last = null;
  function frame(now) {
    if (last === null) last = now;
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    if (!dragging) {
      rotY += velY * dt;
      apply();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  scene.addEventListener("pointerdown", (e) => {
    dragging = true;
    pointerId = e.pointerId;
    scene.setPointerCapture(pointerId);
    scene.classList.add("grabbing");
    if (stopSpring) { stopSpring(); stopSpring = null; }
    history = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
  });

  scene.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const prev = history[history.length - 1];
    rotY += (e.clientX - prev.x) * 0.5;
    rotX = Math.max(-60, Math.min(60, rotX - (e.clientY - prev.y) * 0.5));
    apply();
    history.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (history.length > 5) history.shift();
  });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    scene.classList.remove("grabbing");
    try { scene.releasePointerCapture(pointerId); } catch {}
    const first = history[0];
    const tail = history[history.length - 1];
    const dt = Math.max((tail.t - first.t) / 1000, 0.001);
    velY = ((tail.x - first.x) * 0.5) / dt; // release angular velocity, deg/s
    stopSpring = springTo(() => velY, (v) => { velY = v; }, idleSpin, { damping: 1, response: 1.2 });
  }
  scene.addEventListener("pointerup", endDrag);
  scene.addEventListener("pointercancel", endDrag);
})();
