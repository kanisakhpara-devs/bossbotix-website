// Outreach reach map: tap or press Enter on a dot to see who and when.
const root = document.querySelector(".reach");
if (root) {
  const data = JSON.parse(root.querySelector("#reach-data").textContent);
  const panel = root.querySelector(".rm-detail");
  const places = root.querySelectorAll(".rm-place");
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function show(el) {
    const p = data[el.dataset.place];
    places.forEach((x) => x.classList.toggle("on", x === el));
    panel.innerHTML = `<h3>${esc(p.label)}</h3><ul>` + p.items.map((i) =>
      `<li><span class="rm-chip k-${i.k}" aria-hidden="true"></span><strong>${esc(i.name)}</strong><span class="muted">${esc(i.kind)}${i.date ? ", " + esc(i.date) : ""}</span></li>`).join("") + "</ul>";
    window.BBX?.sound?.click?.();
  }
  places.forEach((el) => {
    el.addEventListener("click", () => show(el));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(el); } });
  });
}
