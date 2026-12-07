// ---- Circuit — boolean power-propagation simulation (no Ohm's-law math),
// rendered as an interactive 2D SVG diagram. See CLAUDE.md's Design system
// section for why: no no-build-step circuit-sim library actually fits, so
// this is deliberately simple, hand-rolled the same way lightbox.js/
// trace.js/codeblock.js are rather than pulling in a dependency.

// Plain BFS from every power source. A switch that's off blocks
// propagation past itself; a wire leading into it still "reaches" it
// (matching a real open contact), it just doesn't conduct further.
function simulateCircuit(nodes, wires) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  wires.forEach((w) => {
    if (adj.has(w.from)) adj.get(w.from).push(w.to);
    if (adj.has(w.to)) adj.get(w.to).push(w.from);
  });

  const powered = new Set(nodes.filter((n) => n.role === "power").map((n) => n.id));
  const queue = [...powered];
  while (queue.length) {
    const id = queue.shift();
    const node = byId.get(id);
    if (node.role === "switch" && !node.on) continue;
    for (const next of adj.get(id) || []) {
      if (!powered.has(next)) {
        powered.add(next);
        queue.push(next);
      }
    }
  }
  return powered;
}

// No manual drag-to-position for this first version — nodes auto-layout
// in three columns by role, stacked vertically within each column.
const CIRCUIT_COLUMN_BY_ROLE = { power: 0, switch: 1, passthrough: 1, output: 2 };
const CIRCUIT_COL_X = [70, 260, 450];
const CIRCUIT_ROW_GAP = 76;
const CIRCUIT_NODE_R = 22;
const CIRCUIT_ROLE_GLYPH = { power: "⚡", switch: "⏻", output: "●", passthrough: "—" };
const CIRCUIT_ROLE_LABEL = { power: "Power", switch: "Switch", output: "Output", passthrough: "Passthrough" };

function circuitLayout(nodes) {
  const columns = [[], [], []];
  nodes.forEach((n) => columns[CIRCUIT_COLUMN_BY_ROLE[n.role] ?? 1].push(n));
  const positions = new Map();
  columns.forEach((col, ci) => {
    col.forEach((n, ri) => {
      positions.set(n.id, { x: CIRCUIT_COL_X[ci], y: 46 + ri * CIRCUIT_ROW_GAP });
    });
  });
  const maxRows = Math.max(1, ...columns.map((c) => c.length));
  return { positions, height: Math.max(46 + maxRows * CIRCUIT_ROW_GAP + 24, 160) };
}

function circuitInnerHtml(circuit) {
  const nodes = circuit.nodes || [];
  const wires = circuit.wires || [];
  const { positions, height } = circuitLayout(nodes);
  const powered = simulateCircuit(nodes, wires);

  const wireEls = wires.map((w) => {
    const a = positions.get(w.from);
    const b = positions.get(w.to);
    if (!a || !b) return "";
    const isPowered = powered.has(w.from) && powered.has(w.to);
    return `<line class="circuit-wire${isPowered ? " circuit-wire-powered" : ""}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`;
  }).join("");

  const nodeEls = nodes.map((n) => {
    const pos = positions.get(n.id);
    if (!pos) return "";
    const isPowered = powered.has(n.id);
    const isSwitch = n.role === "switch";
    const classes = [
      "circuit-node", `circuit-node-${n.role}`,
      isPowered ? "circuit-node-powered" : "",
      isSwitch ? "circuit-node-switch" : "",
      isSwitch && n.on ? "circuit-node-on" : "",
    ].filter(Boolean).join(" ");
    return `
      <g class="${classes}" ${isSwitch ? `data-circuit-toggle="${escapeHtml(n.id)}"` : ""} tabindex="${isSwitch ? "0" : "-1"}">
        <circle cx="${pos.x}" cy="${pos.y}" r="${CIRCUIT_NODE_R}" />
        <text class="circuit-node-glyph" x="${pos.x}" y="${pos.y}" dy="0.35em" text-anchor="middle">${CIRCUIT_ROLE_GLYPH[n.role] || "?"}</text>
        <text class="circuit-node-label" x="${pos.x}" y="${pos.y + CIRCUIT_NODE_R + 16}" text-anchor="middle">${escapeHtml(n.label)}</text>
      </g>`;
  }).join("");

  return `
    <svg class="circuit-svg" viewBox="0 0 520 ${height}" preserveAspectRatio="xMidYMid meet">
      ${wireEls}
      ${nodeEls}
    </svg>
    <p class="hint circuit-hint">Click a switch (⏻) to toggle it — power flows from ⚡ to ● unless an open switch blocks the path.</p>`;
}

// section() is defined in project.js, loaded before this file.
function renderCircuit(circuit) {
  const nodes = (circuit && circuit.nodes) || [];
  if (!nodes.length) return "";
  return section("Circuit", `<div id="circuitInner">${circuitInnerHtml(circuit)}</div>`);
}

function wireCircuit(circuit, slug) {
  const container = qs("#circuitInner");
  if (!container) return;
  const current = { nodes: circuit.nodes.map((n) => ({ ...n })), wires: circuit.wires.map((w) => ({ ...w })) };

  container.addEventListener("click", async (e) => {
    const g = e.target.closest("[data-circuit-toggle]");
    if (!g) return;
    const node = current.nodes.find((n) => n.id === g.dataset.circuitToggle);
    if (!node) return;

    node.on = !node.on;
    container.innerHTML = circuitInnerHtml(current);
    try {
      await apiSendJson(`/api/projects/${encodeURIComponent(slug)}/circuit`, "PATCH", { circuit: current });
    } catch (err) {
      node.on = !node.on;
      container.innerHTML = circuitInnerHtml(current);
      alert(err.message);
    }
  });
}
