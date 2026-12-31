import type { CanvasObject } from "./canvas-doc";

export interface LibraryProject {
  id: string;
  name: string;
  savedAt: number;
  objects: CanvasObject[];
}

const KEY = "robotdriver-projects";

function readAll(store: Storage): LibraryProject[] {
  try {
    const parsed = JSON.parse(store.getItem(KEY) || "[]") as LibraryProject[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && Array.isArray(item.objects)) : [];
  } catch {
    return [];
  }
}

export function listProjects(store: Storage = localStorage): LibraryProject[] {
  return readAll(store).sort((a, b) => b.savedAt - a.savedAt);
}

export function saveLibraryProject(project: LibraryProject, store: Storage = localStorage): void {
  const next = readAll(store).filter((item) => item.id !== project.id);
  next.push(project);
  store.setItem(KEY, JSON.stringify(next));
}

export function loadLibraryProject(id: string, store: Storage = localStorage): LibraryProject | null {
  return readAll(store).find((item) => item.id === id) ?? null;
}

export function duplicateLibraryProject(id: string, store: Storage = localStorage): LibraryProject | null {
  const source = loadLibraryProject(id, store);
  if (!source) return null;
  const copy: LibraryProject = {
    ...source,
    id: `${source.id}-copy-${Date.now()}`,
    name: `${source.name} copy`,
    savedAt: Date.now(),
    objects: source.objects.map((object) => ({ ...object, id: `${object.id}-copy` })),
  };
  saveLibraryProject(copy, store);
  return copy;
}

export function projectFile(project: LibraryProject): string {
  return JSON.stringify({ format: "robotdriver-project", version: 1, ...project });
}

export function parseProjectFile(text: string): LibraryProject | null {
  try {
    const parsed = JSON.parse(text) as LibraryProject & { format?: string };
    if (!parsed || !Array.isArray(parsed.objects) || typeof parsed.name !== "string") return null;
    return {
      id: typeof parsed.id === "string" ? parsed.id : `import-${Date.now()}`,
      name: parsed.name,
      savedAt: Date.now(),
      objects: parsed.objects,
    };
  } catch {
    return null;
  }
}
