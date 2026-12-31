import {
  alignObjects,
  distributeObjects,
  objectBounds,
  worldLines,
  type AlignEdge,
  type CanvasDoc,
  type CanvasObject,
} from "./canvas-doc";
import { reachable } from "./envelope";
import { matMmToArm, type MatPose } from "./mat-pose";
import { MAT_HEIGHT_MM, MAT_INCH_MM, MAT_WIDTH_MM } from "./mat-synth";

export interface CanvasView {
  pose: MatPose;
  z: number;
  image?: { data: Uint8ClampedArray; width: number; height: number } | null;
}

export interface CanvasPanelHandlers {
  onChange: () => void;
  onCommit: () => void;
  view: () => CanvasView;
}

interface LayoutMap {
  pad: number;
  scale: number;
  originX: number;
  originY: number;
}

/** Fixed mat view so a drag moves the object instead of sliding the view with it. */
export function layoutMap(width: number, height: number): LayoutMap {
  const pad = 18;
  const scale = Math.min((width - pad * 2) / MAT_WIDTH_MM, (height - pad * 2) / MAT_HEIGHT_MM);
  const drawnW = MAT_WIDTH_MM * scale;
  const drawnH = MAT_HEIGHT_MM * scale;
  return {
    pad,
    scale,
    originX: (width - drawnW) / 2,
    originY: (height + drawnH) / 2,
  };
}

export function matToScreen(map: LayoutMap, x: number, y: number): { x: number; y: number } {
  return { x: map.originX + x * map.scale, y: map.originY - y * map.scale };
}

export function screenToMat(map: LayoutMap, x: number, y: number): { x: number; y: number } {
  return { x: (x - map.originX) / map.scale, y: (map.originY - y) / map.scale };
}

function fitCanvas(canvas: HTMLCanvasElement): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(320, Math.round((rect.width || 360) * dpr));
  const height = Math.max(280, Math.round((rect.height || 320) * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function hitLayoutObject(doc: CanvasDoc, point: { x: number; y: number }, padMm: number): CanvasObject | null {
  for (let i = doc.objects.length - 1; i >= 0; i--) {
    const object = doc.objects[i]!;
    const box = objectBounds(object);
    if (point.x >= box.minX - padMm && point.x <= box.maxX + padMm && point.y >= box.minY - padMm && point.y <= box.maxY + padMm) return object;
  }
  return null;
}

function handlePoints(object: CanvasObject, map: LayoutMap): { scale: { x: number; y: number }; rotate: { x: number; y: number } } {
  const bounds = objectBounds(object);
  const topRight = matToScreen(map, bounds.maxX, bounds.maxY);
  const top = matToScreen(map, (bounds.minX + bounds.maxX) / 2, bounds.maxY);
  return { scale: topRight, rotate: { x: top.x, y: top.y - 22 } };
}

/** Draw the layout canvas and handle move, scale, rotate, and pinch on a phone. */
export function bindCanvasPanel(canvas: HTMLCanvasElement, doc: () => CanvasDoc, handlers: CanvasPanelHandlers): { draw: () => void } {
  let drag: { id: string; mode: "move" | "scale" | "rotate"; startX: number; startY: number; origin: CanvasObject } | null = null;
  let pinch: { id: string; distance: number; scale: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();

  const localPoint = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const draw = () => {
    fitCanvas(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const current = doc();
    const map = layoutMap(canvas.width, canvas.height);
    const view = handlers.view();
    ctx.fillStyle = "#e7efe4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const topLeft = matToScreen(map, 0, MAT_HEIGHT_MM);
    ctx.fillStyle = "#f7faf4";
    ctx.fillRect(topLeft.x, topLeft.y, MAT_WIDTH_MM * map.scale, MAT_HEIGHT_MM * map.scale);

    ctx.fillStyle = "rgba(180, 70, 60, 0.16)";
    const step = 6;
    for (let y = 0; y < MAT_HEIGHT_MM; y += step) {
      for (let x = 0; x < MAT_WIDTH_MM; x += step) {
        const arm = matMmToArm(view.pose, { x: x + step / 2, y: y + step / 2 });
        if (reachable(arm.x, arm.y, view.z)) continue;
        const corner = matToScreen(map, x, y + step);
        ctx.fillRect(corner.x, corner.y, step * map.scale + 0.5, step * map.scale + 0.5);
      }
    }

    ctx.strokeStyle = "rgba(47, 122, 74, 0.28)";
    ctx.lineWidth = 1;
    for (let mm = 0; mm <= MAT_WIDTH_MM + 0.1; mm += MAT_INCH_MM) {
      const a = matToScreen(map, mm, 0);
      const b = matToScreen(map, mm, MAT_HEIGHT_MM);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let mm = 0; mm <= MAT_HEIGHT_MM + 0.1; mm += MAT_INCH_MM) {
      const a = matToScreen(map, 0, mm);
      const b = matToScreen(map, MAT_WIDTH_MM, mm);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.strokeStyle = "#2f7a4a";
    ctx.lineWidth = 2;
    ctx.strokeRect(topLeft.x, topLeft.y, MAT_WIDTH_MM * map.scale, MAT_HEIGHT_MM * map.scale);

    if (!current.objects.length) {
      ctx.fillStyle = "#3d4a42";
      ctx.font = "16px sans-serif";
      ctx.fillText("Add a drawing, then drag it on the inch grid.", 24, canvas.height / 2);
      return;
    }

    for (const object of current.objects) {
      const bounds = objectBounds(object);
      if (object.mode === "image" && view.image && current.objects.length === 1) {
        const buffer = document.createElement("canvas");
        buffer.width = view.image.width;
        buffer.height = view.image.height;
        const image = buffer.getContext("2d")!.createImageData(view.image.width, view.image.height);
        image.data.set(view.image.data);
        buffer.getContext("2d")!.putImageData(image, 0, 0);
        const corner = matToScreen(map, bounds.minX, bounds.maxY);
        ctx.drawImage(buffer, corner.x, corner.y, (bounds.maxX - bounds.minX) * map.scale, (bounds.maxY - bounds.minY) * map.scale);
      }
      ctx.strokeStyle = object.id === current.selectedId ? "#1d4d32" : "#245c38";
      ctx.lineWidth = object.id === current.selectedId ? 2 : 1.2;
      for (const line of worldLines(object)) {
        ctx.beginPath();
        line.points.forEach((point, index) => {
          const screen = matToScreen(map, point.x, point.y);
          if (index === 0) ctx.moveTo(screen.x, screen.y);
          else ctx.lineTo(screen.x, screen.y);
        });
        ctx.stroke();
      }
      if (object.id === current.selectedId) {
        const corner = matToScreen(map, bounds.minX, bounds.maxY);
        const w = (bounds.maxX - bounds.minX) * map.scale;
        const h = (bounds.maxY - bounds.minY) * map.scale;
        const handles = handlePoints(object, map);
        ctx.strokeStyle = "#c48a12";
        ctx.lineWidth = 2;
        ctx.strokeRect(corner.x, corner.y, w, h);
        ctx.fillStyle = "#c48a12";
        ctx.fillRect(handles.scale.x - 9, handles.scale.y - 9, 18, 18);
        ctx.beginPath();
        ctx.arc(handles.rotate.x, handles.rotate.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    const screen = localPoint(event);
    pointers.set(event.pointerId, screen);
    const current = doc();
    const map = layoutMap(canvas.width, canvas.height);
    const rect = canvas.getBoundingClientRect();
    const cssPx = canvas.width / Math.max(1, rect.width);
    const handleRadius = 18 * cssPx;
    if (pointers.size === 2 && current.selectedId) {
      const selected = current.objects.find((object) => object.id === current.selectedId);
      const points = [...pointers.values()];
      if (selected && points[0] && points[1]) {
        handlers.onCommit();
        pinch = { id: selected.id, distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y), scale: selected.scale };
        drag = null;
      }
      return;
    }
    const selected = current.objects.find((object) => object.id === current.selectedId);
    if (selected) {
      const handles = handlePoints(selected, map);
      const bounds = objectBounds(selected);
      const center = matToScreen(map, (bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2);
      const distCenter = Math.hypot(screen.x - center.x, screen.y - center.y);
      const distRotate = Math.hypot(screen.x - handles.rotate.x, screen.y - handles.rotate.y);
      const distScale = Math.hypot(screen.x - handles.scale.x, screen.y - handles.scale.y);
      if (distRotate <= handleRadius && distRotate < distCenter) {
        handlers.onCommit();
        drag = { id: selected.id, mode: "rotate", startX: screen.x, startY: screen.y, origin: { ...selected } };
        return;
      }
      if (distScale <= handleRadius && distScale < distCenter) {
        handlers.onCommit();
        drag = { id: selected.id, mode: "scale", startX: screen.x, startY: screen.y, origin: { ...selected } };
        return;
      }
    }
    const point = screenToMat(map, screen.x, screen.y);
    const padMm = (12 * cssPx) / Math.max(0.2, map.scale);
    const hit = hitLayoutObject(current, point, padMm);
    current.selectedId = hit?.id ?? null;
    if (hit) {
      handlers.onCommit();
      drag = { id: hit.id, mode: "move", startX: point.x, startY: point.y, origin: { ...hit } };
    }
    handlers.onChange();
    draw();
  });

  let layoutFrame = 0;
  const scheduleDraw = () => {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      handlers.onChange();
      draw();
    });
  };

  canvas.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    const screen = localPoint(event);
    pointers.set(event.pointerId, screen);
    if (pinch && pointers.size >= 2) {
      const points = [...pointers.values()];
      const object = doc().objects.find((item) => item.id === pinch!.id);
      if (object && points[0] && points[1] && pinch.distance > 8) {
        const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        object.scale = Math.max(0.2, Math.min(4, pinch.scale * (distance / pinch.distance)));
        scheduleDraw();
      }
      return;
    }
    if (!drag) return;
    const map = layoutMap(canvas.width, canvas.height);
    const point = screenToMat(map, screen.x, screen.y);
    const object = doc().objects.find((item) => item.id === drag!.id);
    if (!object) return;
    if (drag.mode === "move") {
      object.x = drag.origin.x + (point.x - drag.startX);
      object.y = drag.origin.y + (point.y - drag.startY);
    }
    if (drag.mode === "scale") {
      const bounds = objectBounds(drag.origin);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      const span = Math.max(8, Math.hypot(point.x - cx, point.y - cy));
      const base = Math.max(8, Math.hypot(bounds.maxX - cx, bounds.maxY - cy));
      object.scale = Math.max(0.2, Math.min(4, drag.origin.scale * (span / base)));
    }
    if (drag.mode === "rotate") {
      const bounds = objectBounds(drag.origin);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      object.rotationDeg = (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI - 90;
    }
    scheduleDraw();
  });

  const end = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) drag = null;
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

export function canvasPreview(doc: CanvasDoc): { lines: ReturnType<typeof worldLines>; width: number; height: number } {
  const lines = doc.objects.flatMap((object) => worldLines(object));
  return { lines, width: MAT_WIDTH_MM, height: MAT_HEIGHT_MM };
}
