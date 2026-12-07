// Progressively enhances .trace dividers: reveals left-to-right the first
// time one scrolls into view. Exposed as window.enhanceTraces so pages that
// inject .trace elements after an async fetch (project.js) can re-run it
// once their content lands.
const TRACE_REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let traceObserver = null;

function enhanceTraces() {
  const traces = document.querySelectorAll(".trace:not([data-trace-enhanced])");
  if (!traces.length) return;

  traces.forEach((el) => {
    el.dataset.traceEnhanced = "1";
    if (TRACE_REDUCE_MOTION) return; // stay in the always-visible default state
    el.classList.add("will-reveal");
    if (!traceObserver) {
      traceObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add("revealed");
        });
      }, { threshold: 0.2 });
    }
    traceObserver.observe(el);
  });
}

enhanceTraces();
