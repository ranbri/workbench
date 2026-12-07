// Builds a vertical "on this page" dot navigator from whatever sections
// already exist — every .panel.hud-frame > h2 in <main>, in document
// order. No new per-page markup needed anywhere, including project.html,
// whose panels are built dynamically by project.js's section() helper.
// Static pages call refreshSectionRail() on DOMContentLoaded; project.js
// calls it explicitly once its async-loaded content is in the DOM.
const RAIL_REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let railObserver = null;

function railSlugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
}

function refreshSectionRail() {
  const main = document.querySelector("main");
  const headings = main ? Array.from(main.querySelectorAll(".panel.hud-frame > h2")) : [];
  let rail = document.getElementById("sectionRail");

  if (!headings.length) {
    if (rail) rail.remove();
    return;
  }

  const used = new Set();
  const sections = headings.map((h2) => {
    const panel = h2.parentElement;
    if (!panel.id) {
      const base = railSlugify(h2.textContent);
      let id = base;
      let n = 2;
      while (used.has(id) || (document.getElementById(id) && document.getElementById(id) !== panel)) id = `${base}-${n++}`;
      panel.id = id;
    }
    used.add(panel.id);
    return { id: panel.id, label: h2.textContent, panel };
  });

  if (!rail) {
    rail = document.createElement("nav");
    rail.id = "sectionRail";
    rail.className = "section-rail";
    rail.setAttribute("aria-label", "Sections on this page");
    document.body.appendChild(rail);
  }

  rail.innerHTML = sections
    .map((s) => `<a class="icon-nav-item" href="#${s.id}" data-rail-target="${s.id}" title="${escapeHtml(s.label)}"><span class="icon-nav-label">${escapeHtml(s.label)}</span></a>`)
    .join("");

  rail.querySelectorAll("[data-rail-target]").forEach((dot) => {
    dot.addEventListener("click", (e) => {
      e.preventDefault();
      const target = document.getElementById(dot.dataset.railTarget);
      if (target) target.scrollIntoView({ behavior: RAIL_REDUCE_MOTION ? "auto" : "smooth", block: "start" });
    });
  });

  if (railObserver) railObserver.disconnect();
  railObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const dot = rail.querySelector(`[data-rail-target="${entry.target.id}"]`);
        if (dot) dot.classList.toggle("active", entry.isIntersecting);
      });
    },
    { rootMargin: "-40% 0px -50% 0px" }
  );
  sections.forEach((s) => railObserver.observe(s.panel));
}

document.addEventListener("DOMContentLoaded", refreshSectionRail);
