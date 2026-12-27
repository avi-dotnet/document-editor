"use strict";
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = o => JSON.parse(JSON.stringify(o));

let state = { width: 1080, height: 1080, background: "#ffffff", backgroundImage: null, elements: [] };
let selectedId = null, zoom = 0.6, undoStack = [], redoStack = [];
let pdfPages = [], pdfPageIndex = 0, pdfFile = null;

const templates = [
  { name: "Social post", size: [1080, 1080], bg: "#6d28d9", title: "Your big idea", sub: "Add a short supporting line here", accent: "#22d3ee" },
  { name: "Business poster", size: [1240, 1754], bg: "#0f172a", title: "Grand Opening", sub: "Quality service, honest prices", accent: "#f59e0b" },
  { name: "Presentation", size: [1600, 900], bg: "#ffffff", title: "Project update", sub: "What we built, what comes next", accent: "#7c3aed" },
  { name: "Certificate", size: [1600, 1131], bg: "#fffbeb", title: "Certificate of Achievement", sub: "Presented with appreciation", accent: "#b45309" },
  { name: "Resume header", size: [1240, 1754], bg: "#ffffff", title: "Your Name", sub: "Senior Software Engineer", accent: "#0891b2" },
];

function status(msg) { $("#status").textContent = msg; }
function selected() { return state.elements.find(e => e.id === selectedId); }
function snapshot() {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 80) undoStack.shift();
  redoStack = [];
}
function restore(json) {
  state = JSON.parse(json); selectedId = null; render();
}
function baseEl(type, extra = {}) {
  return Object.assign({
    id: uid(), type, x: state.width / 2 - 180, y: state.height / 2 - 60,
    w: 360, h: 120, rotation: 0, text: "", font: "Arial", size: 42,
    color: "#17202b", fill: "#7c3aed", opacity: 1, bold: false, italic: false,
    align: "center", shape: "rectangle", src: null,
  }, extra);
}
function addElement(el) { snapshot(); state.elements.push(el); selectedId = el.id; render(); }

function renderTemplates() {
  $("#templateList").innerHTML = templates.map((t, i) =>
    `<button class="template" data-template="${i}">
       <span class="thumb" style="background:${t.bg};color:${t.bg === "#ffffff" || t.bg === "#fffbeb" ? "#17202b" : "#fff"}">
       <b>${t.title}</b><span>${t.sub}</span></span>
       <small>${t.name} • ${t.size[0]} × ${t.size[1]}</small></button>`).join("");
  document.querySelectorAll("[data-template]").forEach(b =>
    b.onclick = () => applyTemplate(templates[+b.dataset.template]));
}
function applyTemplate(t) {
  snapshot();
  state = { width: t.size[0], height: t.size[1], background: t.bg, backgroundImage: null, elements: [] };
  const dark = !["#ffffff", "#fffbeb"].includes(t.bg);
  state.elements.push(
    baseEl("shape", { x: 70, y: 70, w: 150, h: 18, fill: t.accent, shape: "rounded" }),
    baseEl("text", { x: 70, y: t.size[1] * 0.28, w: t.size[0] - 140, h: 220, text: t.title,
      size: Math.round(t.size[0] / 13), bold: true, align: "left", color: dark ? "#ffffff" : "#17202b" }),
    baseEl("text", { x: 70, y: t.size[1] * 0.28 + 240, w: t.size[0] - 220, h: 130, text: t.sub,
      size: Math.round(t.size[0] / 28), align: "left", color: dark ? "#e2e8f0" : "#475569" }),
    baseEl("shape", { x: t.size[0] - 300, y: t.size[1] - 300, w: 220, h: 220, fill: t.accent, shape: "circle", opacity: .85 }),
  );
  $("#projectName").value = t.name; selectedId = null; fitZoom(); render();
  status(t.name + " template ready");
}

function elementHTML(el) {
  const c = document.createElement("div");
  c.className = "content";
  if (el.type === "image" || el.type === "signature") {
    const img = document.createElement("img"); img.src = el.src; img.alt = el.type; c.appendChild(img);
  } else if (el.type === "shape") {
    c.style.background = el.fill;
    if (el.shape === "circle") c.style.borderRadius = "50%";
    if (el.shape === "rounded") c.style.borderRadius = "28px";
    if (el.shape === "triangle") c.style.clipPath = "polygon(50% 0,100% 100%,0 100%)";
    if (el.shape === "star") c.style.clipPath =
      "polygon(50% 0,62% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,38% 35%)";
    if (el.shape === "line") { c.style.height = "6px"; c.style.marginTop = (el.h / 2 - 3) + "px"; }
  } else {
    c.textContent = el.text;
    c.style.fontFamily = el.font; c.style.fontSize = el.size + "px"; c.style.color = el.color;
    c.style.fontWeight = el.bold ? "800" : "400"; c.style.fontStyle = el.italic ? "italic" : "normal";
    c.style.textAlign = el.align; c.style.lineHeight = "1.15"; c.style.padding = "8px";
    if (el.type === "note") { c.style.background = "#fef3c7"; c.style.border = "2px solid #f59e0b"; c.style.borderRadius = "10px"; }
    if (el.type === "field") { c.style.background = "rgba(255,255,255,.92)"; c.style.border = "2px solid #64748b"; c.style.borderRadius = "6px"; }
    if (el.type === "highlight") { c.style.background = "rgba(250,204,21,.45)"; }
  }
  return c;
}

function render() {
  const stage = $("#stage");
  stage.style.width = state.width + "px"; stage.style.height = state.height + "px";
  stage.style.background = state.background;
  stage.style.transform = `scale(${zoom})`;
  stage.innerHTML = "";
  if (state.backgroundImage) {
    const bg = document.createElement("img");
    bg.className = "locked-bg"; bg.src = state.backgroundImage; bg.alt = "Locked document page";
    stage.appendChild(bg);
  }
  state.elements.forEach(el => {
    const node = document.createElement("div");
    node.className = "el" + (el.id === selectedId ? " selected" : "");
    node.dataset.id = el.id;
    Object.assign(node.style, { left: el.x + "px", top: el.y + "px", width: el.w + "px",
      height: el.h + "px", opacity: el.opacity, transform: `rotate(${el.rotation}deg)` });
    node.appendChild(elementHTML(el));
    if (el.id === selectedId) {
      const r = document.createElement("span"); r.className = "handle resize"; node.appendChild(r);
      const t = document.createElement("span"); t.className = "handle rotate"; node.appendChild(t);
    }
    node.addEventListener("pointerdown", ev => startPointer(ev, el, node));
    node.addEventListener("dblclick", () => {
      if (["text", "note", "field"].includes(el.type)) {
        const text = prompt("Edit text", el.text);
        if (text !== null) { snapshot(); el.text = text; render(); }
      }
    });
    stage.appendChild(node);
  });
  $("#zoomLabel").textContent = Math.round(zoom * 100) + "%";
  $("#bgColor").value = state.background.startsWith("#") ? state.background : "#ffffff";
  renderLayers(); renderProps();
}

function renderLayers() {
  const list = $("#layerList");
  list.innerHTML = [...state.elements].reverse().map(el =>
    `<button class="layer ${el.id === selectedId ? "active" : ""}" data-layer="${el.id}">
      ${el.type === "text" ? "T" : el.type === "shape" ? "◆" : "▣"}
      <span>${(el.text || el.shape || el.type).slice(0, 26)}</span><small>${el.type}</small></button>`).join("")
    || '<p class="hint">No layers yet.</p>';
  list.querySelectorAll("[data-layer]").forEach(b =>
    b.onclick = () => { selectedId = b.dataset.layer; render(); });
}

function renderProps() {
  const el = selected();
  $("#noSelection").hidden = !!el; $("#propForm").hidden = !el;
  if (!el) return;
  $("#pText").value = el.text || ""; $("#pFont").value = el.font; $("#pSize").value = el.size;
  $("#pColor").value = el.color; $("#pFill").value = el.fill;
  $("#pOpacity").value = Math.round(el.opacity * 100);
  $("#pW").value = Math.round(el.w); $("#pH").value = Math.round(el.h); $("#pRot").value = Math.round(el.rotation);
}

function startPointer(ev, el, node) {
  ev.preventDefault(); ev.stopPropagation();
  const wasSelected = selectedId === el.id;
  selectedId = el.id;
  const mode = ev.target.classList.contains("resize") ? "resize"
    : ev.target.classList.contains("rotate") ? "rotate" : "move";
  if (!wasSelected) render();
  const start = { x: ev.clientX, y: ev.clientY, el: clone(el) };
  let changed = false;
  const move = e => {
    const dx = (e.clientX - start.x) / zoom, dy = (e.clientY - start.y) / zoom;
    if (!changed && Math.hypot(dx, dy) > 2) { snapshot(); changed = true; }
    if (mode === "move") { el.x = start.el.x + dx; el.y = start.el.y + dy; }
    if (mode === "resize") { el.w = Math.max(24, start.el.w + dx); el.h = Math.max(18, start.el.h + dy); }
    if (mode === "rotate") {
      const rect = $("#stage").getBoundingClientRect();
      const cx = rect.left + (el.x + el.w / 2) * zoom, cy = rect.top + (el.y + el.h / 2) * zoom;
      el.rotation = Math.round(Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI + 90);
    }
    render();
  };
  const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
  addEventListener("pointermove", move); addEventListener("pointerup", up);
}

function fitZoom() {
  const box = $("#stageScroll").getBoundingClientRect();
  zoom = Math.max(.08, Math.min((box.width - 80) / state.width, (box.height - 80) / state.height, 1.4));
}

/* Panels and tools */
document.querySelectorAll(".rail button").forEach(b => b.onclick = () => {
  document.querySelectorAll(".rail button").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll("[data-pane]").forEach(p => p.hidden = p.dataset.pane !== b.dataset.panel);
});
document.querySelectorAll("[data-add-text]").forEach(b => b.onclick = () => {
  const kind = b.dataset.addText;
  addElement(baseEl("text", {
    text: kind === "heading" ? "Add a heading" : kind === "subheading" ? "Add a subheading" : "Add a little body text",
    size: kind === "heading" ? 84 : kind === "subheading" ? 48 : 30,
    bold: kind !== "body", h: kind === "heading" ? 150 : 100,
  }));
});
document.querySelectorAll("[data-shape]").forEach(b => b.onclick = () =>
  addElement(baseEl("shape", { shape: b.dataset.shape, w: 240, h: b.dataset.shape === "line" ? 40 : 240 })));
$("#noteBtn").onclick = () => addElement(baseEl("note", { text: "Write a note", size: 28, align: "left" }));
$("#highlightBtn").onclick = () => addElement(baseEl("highlight", { text: "", w: 420, h: 54 }));
$("#fieldBtn").onclick = () => addElement(baseEl("field", { text: "Type here", size: 28, align: "left", h: 64 }));
$("#blankBtn").onclick = () => {
  snapshot();
  state = { width: +$("#canvasW").value || 1080, height: +$("#canvasH").value || 1080,
    background: $("#bgColor").value, backgroundImage: null, elements: [] };
  selectedId = null; pdfPages = []; $("#pageNav").hidden = true; fitZoom(); render();
};
$("#bgColor").oninput = e => { state.background = e.target.value; render(); };
$("#imageInput").onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => addElement(baseEl("image", { src: reader.result, w: 520, h: 390 }));
  reader.readAsDataURL(file);
};

/* Document open: PDF page is a locked background; additions stay visible. */
$("#docInput").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  if (file.type.startsWith("image/")) {
    const reader = new FileReader();
    reader.onload = () => {
      snapshot();
      state = { width: 1240, height: 1600, background: "#ffffff", backgroundImage: reader.result, elements: [] };
      selectedId = null; fitZoom(); render(); status("Image opened — add visible notes or a signature");
    };
    reader.readAsDataURL(file); return;
  }
  status("Opening PDF…");
  const form = new FormData(); form.append("file", file);
  const res = await fetch("/api/pdf/open", { method: "POST", body: form });
  if (!res.ok) { status("Could not open that PDF"); return; }
  const data = await res.json();
  pdfPages = data.pages; pdfPageIndex = 0; pdfFile = file;
  $("#wordBtn").disabled = false; $("#pageNav").hidden = pdfPages.length < 2;
  showPdfPage(); status(data.notice);
};
function showPdfPage() {
  const page = pdfPages[pdfPageIndex]; if (!page) return;
  snapshot();
  const scale = 1000 / page.width;
  state = { width: 1000, height: Math.round(page.height * scale), background: "#ffffff",
    backgroundImage: page.image, elements: [] };
  selectedId = null;
  $("#pageLabel").textContent = `Page ${page.page} of ${pdfPages.length}`;
  fitZoom(); render();
}
$("#prevPage").onclick = () => { if (pdfPageIndex > 0) { pdfPageIndex--; showPdfPage(); } };
$("#nextPage").onclick = () => { if (pdfPageIndex < pdfPages.length - 1) { pdfPageIndex++; showPdfPage(); } };
$("#wordBtn").onclick = async () => {
  if (!pdfFile) return;
  const form = new FormData(); form.append("file", pdfFile);
  const res = await fetch("/api/pdf/word-copy", { method: "POST", body: form });
  if (!res.ok) { status("Word copy failed"); return; }
  downloadBlob(await res.blob(), "edited-copy.docx"); status("Editable Word copy downloaded");
};

/* Properties */
function bindProp(id, fn) {
  $(id).addEventListener("input", e => { const el = selected(); if (el) { fn(el, e.target.value); render(); } });
  $(id).addEventListener("change", () => snapshot());
}
bindProp("#pText", (el, v) => el.text = v);
bindProp("#pFont", (el, v) => el.font = v);
bindProp("#pSize", (el, v) => el.size = +v || 16);
bindProp("#pColor", (el, v) => el.color = v);
bindProp("#pFill", (el, v) => el.fill = v);
bindProp("#pOpacity", (el, v) => el.opacity = +v / 100);
bindProp("#pW", (el, v) => el.w = Math.max(10, +v || 10));
bindProp("#pH", (el, v) => el.h = Math.max(10, +v || 10));
bindProp("#pRot", (el, v) => el.rotation = +v || 0);
$("#pBold").onclick = () => { const el = selected(); if (el) { snapshot(); el.bold = !el.bold; render(); } };
$("#pItalic").onclick = () => { const el = selected(); if (el) { snapshot(); el.italic = !el.italic; render(); } };
document.querySelectorAll("[data-align]").forEach(b => b.onclick = () => {
  const el = selected(); if (el) { snapshot(); el.align = b.dataset.align; render(); }
});
$("#dupBtn").onclick = () => { const el = selected(); if (el) addElement(Object.assign(clone(el), { id: uid(), x: el.x + 36, y: el.y + 36 })); };
$("#delBtn").onclick = () => { if (selected()) { snapshot(); state.elements = state.elements.filter(e => e.id !== selectedId); selectedId = null; render(); } };
function reorder(dir) {
  const i = state.elements.findIndex(e => e.id === selectedId), j = i + dir;
  if (i < 0 || j < 0 || j >= state.elements.length) return;
  snapshot(); [state.elements[i], state.elements[j]] = [state.elements[j], state.elements[i]]; render();
}
$("#bringBtn").onclick = () => reorder(1);
$("#sendBtn").onclick = () => reorder(-1);
$("#stage").addEventListener("pointerdown", e => { if (e.target.id === "stage") { selectedId = null; render(); } });
addEventListener("keydown", e => {
  if ((e.key === "Delete" || e.key === "Backspace") && selected() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))
    $("#delBtn").click();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") $("#undoBtn").click();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") $("#redoBtn").click();
});
$("#undoBtn").onclick = () => { if (undoStack.length) { redoStack.push(JSON.stringify(state)); restore(undoStack.pop()); } };
$("#redoBtn").onclick = () => { if (redoStack.length) { undoStack.push(JSON.stringify(state)); restore(redoStack.pop()); } };
$("#zoomIn").onclick = () => { zoom = Math.min(2.5, zoom * 1.15); render(); };
$("#zoomOut").onclick = () => { zoom = Math.max(.05, zoom / 1.15); render(); };
$("#fitBtn").onclick = () => { fitZoom(); render(); };

/* Signature pad */
const signCanvas = $("#signCanvas"), sctx = signCanvas.getContext("2d");
sctx.lineWidth = 3; sctx.lineCap = "round"; sctx.strokeStyle = "#17202b";
let signing = false;
signCanvas.addEventListener("pointerdown", e => { signing = true; sctx.beginPath(); sctx.moveTo(e.offsetX, e.offsetY); });
signCanvas.addEventListener("pointermove", e => { if (signing) { sctx.lineTo(e.offsetX, e.offsetY); sctx.stroke(); } });
addEventListener("pointerup", () => signing = false);
$("#signBtn").onclick = () => $("#signDialog").showModal();
$("#signClear").onclick = () => sctx.clearRect(0, 0, signCanvas.width, signCanvas.height);
$("#signCancel").onclick = () => $("#signDialog").close();
$("#signUse").onclick = () => {
  addElement(baseEl("signature", { src: signCanvas.toDataURL("image/png"), w: 420, h: 178 }));
  $("#signDialog").close();
};

/* Save / load through the Python API */
$("#saveBtn").onclick = async () => {
  const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: $("#projectName").value, project: state }) });
  status(res.ok ? "Saved through the Python API" : "Save failed");
};
$("#openBtn").onclick = async () => {
  const data = await (await fetch("/api/projects")).json();
  $("#savedList").innerHTML = data.projects.map(p =>
    `<div class="saved"><span><b>${p.name}</b><br><small>${new Date(p.saved_at).toLocaleString()}</small></span>
     <button data-load="${p.id}">Open</button><button data-delete="${p.id}">Delete</button></div>`).join("")
    || "<p>No saved projects yet.</p>";
  document.querySelectorAll("[data-load]").forEach(b => b.onclick = async () => {
    const rec = await (await fetch("/api/projects/" + b.dataset.load)).json();
    snapshot(); state = rec.project; $("#projectName").value = rec.name;
    selectedId = null; fitZoom(); render(); $("#savedDialog").close(); status("Project opened");
  });
  document.querySelectorAll("[data-delete]").forEach(b => b.onclick = async () => {
    await fetch("/api/projects/" + b.dataset.delete, { method: "DELETE" }); $("#openBtn").click();
  });
  $("#savedDialog").showModal();
};

/* Export: draw the design to a canvas, then PNG directly or PDF via Python. */
function loadImage(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function drawDesign() {
  const canvas = document.createElement("canvas");
  canvas.width = state.width; canvas.height = state.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = state.background; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.backgroundImage) ctx.drawImage(await loadImage(state.backgroundImage), 0, 0, canvas.width, canvas.height);
  for (const el of state.elements) {
    ctx.save(); ctx.globalAlpha = el.opacity;
    ctx.translate(el.x + el.w / 2, el.y + el.h / 2); ctx.rotate(el.rotation * Math.PI / 180);
    ctx.translate(-el.w / 2, -el.h / 2);
    if (el.type === "image" || el.type === "signature") {
      ctx.drawImage(await loadImage(el.src), 0, 0, el.w, el.h);
    } else if (el.type === "shape") {
      ctx.fillStyle = el.fill; ctx.beginPath();
      if (el.shape === "circle") ctx.ellipse(el.w/2, el.h/2, el.w/2, el.h/2, 0, 0, 7);
      else if (el.shape === "triangle") { ctx.moveTo(el.w/2, 0); ctx.lineTo(el.w, el.h); ctx.lineTo(0, el.h); }
      else if (el.shape === "line") ctx.rect(0, el.h/2 - 3, el.w, 6);
      else if (el.shape === "star") {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? .38 : .5, a = i * Math.PI / 5 - Math.PI / 2;
          const x = el.w/2 + Math.cos(a) * el.w * r, y = el.h/2 + Math.sin(a) * el.h * r;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
      } else ctx.rect(0, 0, el.w, el.h);
      ctx.closePath(); ctx.fill();
    } else {
      if (el.type === "note") { ctx.fillStyle = "#fef3c7"; ctx.fillRect(0, 0, el.w, el.h); }
      if (el.type === "field") { ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(0, 0, el.w, el.h);
        ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2; ctx.strokeRect(0, 0, el.w, el.h); }
      if (el.type === "highlight") { ctx.fillStyle = "rgba(250,204,21,.45)"; ctx.fillRect(0, 0, el.w, el.h); }
      ctx.fillStyle = el.color;
      ctx.font = `${el.italic ? "italic " : ""}${el.bold ? "800 " : ""}${el.size}px ${el.font}`;
      ctx.textAlign = el.align; ctx.textBaseline = "top";
      const x = el.align === "left" ? 8 : el.align === "right" ? el.w - 8 : el.w / 2;
      wrapText(ctx, el.text, x, 8, el.w - 16, el.size * 1.15);
    }
    ctx.restore();
  }
  return canvas;
}
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  let line = "", yy = y;
  for (const word of String(text).split(/\s+/)) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, yy); line = word; yy += lineHeight; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}
function downloadBlob(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("#pngBtn").onclick = async () => {
  const canvas = await drawDesign();
  canvas.toBlob(b => downloadBlob(b, "design.png"), "image/png"); status("PNG exported");
};
$("#pdfBtn").onclick = async () => {
  const canvas = await drawDesign();
  const res = await fetch("/api/export/pdf", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ png_data_url: canvas.toDataURL("image/png"), width: state.width, height: state.height }) });
  if (!res.ok) { status("PDF export failed"); return; }
  downloadBlob(await res.blob(), "design.pdf"); status("PDF exported");
};

renderTemplates();
applyTemplate(templates[0]);
undoStack = []; redoStack = [];
