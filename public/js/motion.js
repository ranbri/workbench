// Dependency-free spring engine. Critically damped by default (no overshoot);
// pass a lower damping ratio for momentum-driven interactions (drags, flicks).
const REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function springTo(get, set, target, opts = {}) {
  const damping = opts.damping ?? 1.0;
  const response = opts.response ?? 0.35;
  const onDone = opts.onDone;
  const stiffness = (2 * Math.PI / response) ** 2;
  const dampingCoef = 2 * damping * Math.sqrt(stiffness);
  let velocity = opts.velocity ?? 0;
  let value = get();

  if (REDUCE_MOTION) {
    set(target);
    if (onDone) onDone();
    return () => {};
  }

  let raf = null;
  let stopped = false;
  let last = null;

  function tick(now) {
    if (stopped) return;
    if (last === null) last = now;
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 1 / 30); // clamp huge gaps (tab-switch, devtools pause)

    const displacement = value - target;
    const springForce = -stiffness * displacement;
    const dampingForce = -dampingCoef * velocity;
    const accel = springForce + dampingForce;
    velocity += accel * dt;
    value += velocity * dt;
    set(value);

    if (Math.abs(displacement) < 0.01 && Math.abs(velocity) < 0.01) {
      set(target);
      if (onDone) onDone();
      return;
    }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  // Returns a stop function; callers grab the live value via `get()` again
  // (the presentation value) to retarget/interrupt instead of jumping.
  return () => { stopped = true; if (raf) cancelAnimationFrame(raf); };
}

// Apple's momentum-projection formula: where a flick of this velocity (px/s)
// would coast to, given exponential deceleration.
function project(velocity, decelerationRate = 0.998) {
  return (velocity / 1000) * decelerationRate / (1 - decelerationRate);
}

// Progressive edge resistance — the further past the boundary, the less
// following. `overshoot` and `dimension` in the same unit (px).
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
