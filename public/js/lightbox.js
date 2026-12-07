// ---- Lightbox — direct manipulation, drag-to-dismiss with momentum ----
// Shared by project.html (project/gallery/step images) and parts.html
// (part image thumbnails) — requires #lightboxOverlay/#lightboxImg to
// exist in the page and motion.js to be loaded first.
const lightboxOverlay = qs("#lightboxOverlay");
const lightboxImg = qs("#lightboxImg");

let lbBgV = 0; // 0..1, drives backdrop opacity + blur together
let lbX = 0, lbY = 0, lbScale = 0.3, lbOpacity = 0;
let originX = 0, originY = 0;
let stopBg = () => {};
let stopImgAnim = () => {};
let dragging = false;
let pointerId = null;
let dragBaseY = 0;
const moveHistory = [];

function applyBg(v) {
  lbBgV = v;
  lightboxOverlay.style.background = `rgba(8, 11, 15, ${(0.85 * v).toFixed(3)})`;
  const blur = 16 * v;
  lightboxOverlay.style.backdropFilter = `blur(${blur.toFixed(1)}px)`;
  lightboxOverlay.style.webkitBackdropFilter = lightboxOverlay.style.backdropFilter;
}
function applyImgTransform() {
  lightboxImg.style.opacity = lbOpacity;
  lightboxImg.style.transform = `translate(${lbX.toFixed(1)}px, ${lbY.toFixed(1)}px) scale(${lbScale.toFixed(4)})`;
}

function wireLightbox(scope = document) {
  qsa(".zoomable", scope).forEach((img) => {
    if (img.dataset.lightboxWired) return; // reRenderSteps() re-wires just its own scope; never double-bind
    img.dataset.lightboxWired = "1";
    img.addEventListener("click", () => openLightbox(img.src, img));
  });
}

function openLightbox(src, thumbEl) {
  const rect = thumbEl.getBoundingClientRect();
  originX = rect.left + rect.width / 2 - window.innerWidth / 2;
  originY = rect.top + rect.height / 2 - window.innerHeight / 2;

  lightboxImg.src = src;
  lightboxOverlay.classList.add("open");

  stopBg();
  stopImgAnim();
  lbX = originX;
  lbY = originY;
  lbScale = 0.3;
  lbOpacity = 0;
  applyImgTransform();

  stopBg = springTo(() => lbBgV, applyBg, 1, { damping: 1, response: 0.36 });
  const stopX = springTo(() => lbX, (v) => { lbX = v; applyImgTransform(); }, 0, { damping: 0.88, response: 0.4 });
  const stopY = springTo(() => lbY, (v) => { lbY = v; applyImgTransform(); }, 0, { damping: 0.88, response: 0.4 });
  const stopS = springTo(() => lbScale, (v) => { lbScale = v; applyImgTransform(); }, 1, { damping: 0.88, response: 0.4 });
  const stopO = springTo(() => lbOpacity, (v) => { lbOpacity = v; applyImgTransform(); }, 1, { damping: 1, response: 0.3 });
  stopImgAnim = () => { stopX(); stopY(); stopS(); stopO(); };
}

function closeLightbox(flingVelocityY) {
  stopBg();
  stopImgAnim();
  const dismissing = typeof flingVelocityY === "number";
  const targetY = dismissing ? window.innerHeight : originY;
  const targetX = dismissing ? lbX : originX;

  stopBg = springTo(() => lbBgV, applyBg, 0, {
    damping: 1, response: 0.3,
    onDone: () => { lightboxOverlay.classList.remove("open"); },
  });
  const stopX = springTo(() => lbX, (v) => { lbX = v; applyImgTransform(); }, targetX, { damping: 1, response: 0.32 });
  const stopY = springTo(() => lbY, (v) => { lbY = v; applyImgTransform(); }, targetY, {
    damping: 1, response: 0.32, velocity: flingVelocityY || 0,
  });
  const stopS = springTo(() => lbScale, (v) => { lbScale = v; applyImgTransform(); }, 0.3, { damping: 1, response: 0.32 });
  const stopO = springTo(() => lbOpacity, (v) => { lbOpacity = v; applyImgTransform(); }, 0, { damping: 1, response: 0.26 });
  stopImgAnim = () => { stopX(); stopY(); stopS(); stopO(); };
}

function springBackOpen(flingVelocityY) {
  stopBg();
  stopImgAnim();
  stopBg = springTo(() => lbBgV, applyBg, 1, { damping: 1, response: 0.32 });
  const stopY = springTo(() => lbY, (v) => { lbY = v; applyImgTransform(); }, 0, {
    damping: 0.86, response: 0.34, velocity: flingVelocityY || 0,
  });
  const stopS = springTo(() => lbScale, (v) => { lbScale = v; applyImgTransform(); }, 1, { damping: 1, response: 0.32 });
  const stopO = springTo(() => lbOpacity, (v) => { lbOpacity = v; applyImgTransform(); }, 1, { damping: 1, response: 0.32 });
  stopImgAnim = () => { stopY(); stopS(); stopO(); };
}

lightboxImg.addEventListener("pointerdown", (e) => {
  pointerId = e.pointerId;
  lightboxImg.setPointerCapture(pointerId);
  stopBg();
  stopImgAnim();
  dragging = true;
  dragBaseY = e.clientY - lbY;
  moveHistory.length = 0;
  moveHistory.push({ y: e.clientY, t: e.timeStamp });
  lightboxImg.style.cursor = "grabbing";
});

document.addEventListener("pointermove", (e) => {
  if (!dragging || e.pointerId !== pointerId) return;
  let dy = e.clientY - dragBaseY;
  if (dy < 0) dy = rubberband(dy, window.innerHeight * 0.5);
  lbY = dy;
  const progress = Math.min(Math.abs(dy) / (window.innerHeight * 0.5), 1);
  lbScale = 1 - progress * 0.12;
  lbOpacity = 1 - progress * 0.6;
  applyImgTransform();
  applyBg(1 - progress * 0.7);

  moveHistory.push({ y: e.clientY, t: e.timeStamp });
  if (moveHistory.length > 5) moveHistory.shift();
});

function endDrag(e) {
  if (!dragging || e.pointerId !== pointerId) return;
  dragging = false;
  lightboxImg.style.cursor = "grab";
  lightboxImg.releasePointerCapture(pointerId);

  const first = moveHistory[0];
  const last = moveHistory[moveHistory.length - 1];
  const dt = last && first ? (last.t - first.t) / 1000 : 0;
  const velocityY = dt > 0 ? (last.y - first.y) / dt : 0;

  const projected = lbY + project(velocityY);
  const dismissThreshold = window.innerHeight * 0.22;
  if (Math.abs(projected) > dismissThreshold || Math.abs(lbY) > dismissThreshold) {
    closeLightbox(velocityY);
  } else {
    springBackOpen(velocityY);
  }
}
document.addEventListener("pointerup", endDrag);
document.addEventListener("pointercancel", endDrag);

lightboxOverlay.addEventListener("click", (e) => {
  if (e.target === lightboxOverlay && !dragging) closeLightbox();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && lightboxOverlay.classList.contains("open")) closeLightbox();
});
