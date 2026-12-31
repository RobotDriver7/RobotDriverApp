import {
  alignObjects,
  canvasBounds,
  distributeObjects,
  flattenCanvas,
  hitObject,
  moveObject,
  objectBounds,
  worldLines,
  type AlignEdge,
  type CanvasDoc,
  type CanvasObject,
} from "./canvas-doc";

export interface CanvasPanelHandlers {
  onChange: () => void;
  onCommit: () => void;
}

/** Draw the layout canvas and handle move, scale, and rotate on a phone. */
export function bindCanvasPanel(canvas: HTMLCanvasElement, doc: () => CanvasDoc, handlers: CanvasPanelHandlers): { draw: () => void } {
  const gridMm = 25.4;
  let drag: { id: string; mode: "move" | "scale" | "rotate"; startX: number; startY: number; origin: CanvasObject } | null = null;

  const toCanvas = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const box = canvasBounds(doc());
    const pad = 16;
    const scale = Math.min((canvas.width - pad * 2) / Math.max(40, box.width + 20), (canvas.height - pad * 2) / Math.max(40, box.height + 20));
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    return {
      x: (x - pad) / scale + box.minX - 4,
      y: box.height + 8 - ((y - pad) / scale) + box.minY,
      scale,
    };
  };

  const draw = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const current = doc();
    const box = canvasBounds(current);
    const pad = 16;
    const scale = Math.min((canvas.width - pad * 2) / Math.max(40, box.width + 20), (canvas.height - pad * 2) / Math.max(40, box.height + 20));
    ctx.fillStyle = "#f4f7f2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(47, 122, 74, 0.28)";
    ctx.lineWidth = 1;
    const originX = pad;
    const originY = canvas.height - pad;
    for (let mm = 0; mm <= Math.max(box.width, box.height) + 30; mm += gridMm) {
      const x = originX + mm * scale;
      const y = originY - mm * scale;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, originY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(originX, y);
      ctx.lineTo(canvas.width - pad, y);
      ctx.stroke();
    }
    if (!current.objects.length) {
      ctx.fillStyle = "#3d4a42";
      ctx.font = "16px sans-serif";
      ctx.fillText("Add a drawing, then drag it on the inch grid.", 24, canvas.height / 2);
      return;
    }
    for (const object of current.objects) {
      ctx.strokeStyle = object.id === current.selectedId ? "#1d4d32" : "#245c38";
      ctx.lineWidth = object.id === current.selectedId ? 2 : 1.2;
      for (const line of worldLines(object)) {
        ctx.beginPath();
        line.points.forEach((point, index) => {
          const x = pad + (point.x - box.minX + 4) * scale;
          const y = canvas.height - pad - (point.y - box.minY + 4) * scale;
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      if (object.id === current.selectedId) {
        const bounds = objectBounds(object);
        const x = pad + (bounds.minX - box.minX + 4) * scale;
        const y = canvas.height - pad - (bounds.maxY - box.minY + 4) * scale;
        const w = (bounds.maxX - bounds.minX) * scale;
        const h = (bounds.maxY - bounds.minY) * scale;
        ctx.strokeStyle = "#c48a12";
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = "#c48a12";
        ctx.fillRect(x + w - 7, y + h - 7, 14, 14);
        ctx.beginPath();
        ctx.arc(x + w / 2, y - 16, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  canvas.addEventListener("pointerdown", (event) => {
    const point = toCanvas(event);
    const current = doc();
    const selected = current.objects.find((object) => object.id === current.selectedId);
    if (selected) {
      const bounds = objectBounds(selected);
      if (Math.hypot(point.x - (bounds.minX + bounds.maxX) / 2, point.y - (bounds.maxY + 6)) < 8) {
        handlers.onCommit();
        drag = { id: selected.id, mode: "rotate", startX: point.x, startY: point.y, origin: { ...selected } };
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      if (Math.hypot(point.x - bounds.maxX, point.y - bounds.minY) < 8) {
        handlers.onCommit();
        drag = { id: selected.id, mode: "scale", startX: point.x, startY: point.y, origin: { ...selected } };
        canvas.setPointerCapture(event.pointerId);
        return;
      }
    }
    const hit = hitObject(current, point);
    current.selectedId = hit?.id ?? null;
    if (hit) {
      handlers.onCommit();
      drag = { id: hit.id, mode: "move", startX: point.x, startY: point.y, origin: { ...hit } };
      canvas.setPointerCapture(event.pointerId);
    }
    handlers.onChange();
    draw();
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const point = toCanvas(event);
    const object = doc().objects.find((item) => item.id === drag!.id);
    if (!object) return;
    if (drag.mode === "move") moveObject(object, drag.origin.x + (point.x - drag.startX), drag.origin.y + (point.y - drag.startY), gridMm);
    if (drag.mode === "scale") {
      const span = Math.max(8, Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y));
      const base = Math.max(8, Math.hypot(drag.origin.width * drag.origin.scale, drag.origin.height * drag.origin.scale));
      object.scale = Math.max(0.2, Math.min(4, drag.origin.scale * (span / base)));
    }
    if (drag.mode === "rotate") {
      const bounds = objectBounds(drag.origin);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      object.rotationDeg = (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI - 90;
    }
    handlers.onChange();
    draw();
  });

  const end = () => {
    drag = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  return { draw };
}

export function alignCanvas(doc: CanvasDoc, edge: AlignEdge): void {
  alignObjects(doc, edge);
}

export function distributeCanvas(doc: CanvasDoc, axis: "x" | "y"): void {
  distributeObjects(doc, axis);
}

export function canvasPreview(doc: CanvasDoc): { lines: ReturnType<typeof flattenCanvas>["lines"]; width: number; height: number } {
  return flattenCanvas(doc);
}
