import { cultivationView } from "@/renderers/viewport/cultivation-view";
import { viewport } from "@/renderers/viewport/viewport";

let pending = false;

export function scheduleCultivationLayout(): void {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    layoutCultivationLabels();
  });
}

export function layoutCultivationLabels(): void {
  const labels = document.querySelector("#labels");
  if (!labels) return;
  if (!cultivationView(viewport.scale)) {
    for (const text of labels.querySelectorAll("[data-crowded]")) text.removeAttribute("data-crowded");
    return;
  }

  const occupied: DOMRect[] = [];
  for (const el of document.querySelectorAll("#markers > svg > g, #markers > svg > text")) {
    const box = el.getBoundingClientRect();
    if (box.width && box.height) occupied.push(box);
  }

  const texts = [...labels.querySelectorAll<SVGTextElement>("text[data-label-type]")];
  const priority: Record<string, number> = { state: 0, added: 1, burg: 2, province: 3, river: 4, route: 5 };
  texts.sort((a, b) => (priority[a.dataset.labelType!] ?? 6) - (priority[b.dataset.labelType!] ?? 6));
  const decisions = texts.map(text => {
    const box = text.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const blocked = occupied.some(
      other =>
        box.left < other.right + 3 &&
        box.right > other.left - 3 &&
        box.top < other.bottom + 3 &&
        box.bottom > other.top - 3
    );
    if (!blocked) occupied.push(box);
    return blocked;
  });
  for (const [index, text] of texts.entries()) text.toggleAttribute("data-crowded", decisions[index]);
}
