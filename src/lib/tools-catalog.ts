export interface ToolCard {
  id: string;
  section: "Create" | "Dial in" | "Camera" | "Machine" | "More";
  title: string;
  blurb: string;
  chip: string;
  icon: string;
}

export interface GuidedProject {
  id: string;
  title: string;
  blurb: string;
  tools: string[];
}

export const TOOL_CARDS: ToolCard[] = [
  { id: "sim-burn", section: "Create", title: "Sim Burn", blurb: "Watch your design burn into wood, stone, leather, or paper.", chip: "New · 3 min", icon: "sim-burn" },
  { id: "make3d", section: "Create", title: "Make 3D", blurb: "Turn the design into a printable STL.", chip: "New · 3 min", icon: "make3d" },
  { id: "design", section: "Create", title: "Design editor", blurb: "Arrange drawings, text, and shapes on one canvas.", chip: "Easy · 3 min", icon: "design" },
  { id: "photo", section: "Create", title: "Photo to laser", blurb: "Turn a photo into a burn with tone and trace.", chip: "Easy · 4 min", icon: "photo" },
  { id: "text", section: "Create", title: "Text", blurb: "Outline or filled letters, including arc text.", chip: "Easy · 2 min", icon: "text" },
  { id: "snowflake", section: "Create", title: "Snowflake maker", blurb: "A six-fold paper cut from one seed.", chip: "Easy · 3 min", icon: "snowflake" },
  { id: "array", section: "Create", title: "Array", blurb: "Repeat the current drawing in rows and columns.", chip: "Easy · 2 min", icon: "array" },
  { id: "focus", section: "Dial in", title: "Focus test strip", blurb: "Burn a strip and pick the sharpest height.", chip: "Careful · 8 min", icon: "focus" },
  { id: "materials", section: "Dial in", title: "Material library", blurb: "Start from a saved power and speed.", chip: "Easy · 2 min", icon: "materials" },
  { id: "live", section: "Camera", title: "Live view", blurb: "Watch the HUENIT camera and place the design on it.", chip: "Easy · 3 min", icon: "live" },
  { id: "coin", section: "Camera", title: "Size with a coin", blurb: "Measure the workpiece from a known coin when there is no mat.", chip: "Easy · 4 min", icon: "coin" },
  { id: "teach", section: "Camera", title: "Teach (AI)", blurb: "Phone trainer for labeled HUENIT frames. AI Models teach runs on the camera.", chip: "New · 10 min", icon: "teach" },
  { id: "camera", section: "Camera", title: "Camera installer", blurb: "Back up the camera, then install the bridge.", chip: "Careful · 6 min", icon: "installer" },
  { id: "report", section: "Camera", title: "Camera report", blurb: "Share USB details, boot text, and test frames.", chip: "Easy · 4 min", icon: "report" },
  { id: "diagnostics", section: "Machine", title: "Diagnostics", blurb: "Test the link and copy a report.", chip: "Easy · 2 min", icon: "diagnostics" },
  { id: "setup", section: "Machine", title: "Move setup", blurb: "Carry calibration and settings to another phone.", chip: "Easy · 3 min", icon: "setup" },
  { id: "assistant", section: "Machine", title: "Setup assistant", blurb: "Plug in the camera or arm and follow the setup steps.", chip: "Easy · 5 min", icon: "setup" },
  { id: "mat", section: "More", title: "Mat setup", blurb: "Teach the four ruler corners.", chip: "Careful · 5 min", icon: "mat" },
  { id: "lineup", section: "More", title: "Line up", blurb: "Find the workpiece and fit the design.", chip: "Easy · 3 min", icon: "lineup" },
  { id: "placement", section: "More", title: "Placement", blurb: "Frame the job before the burn.", chip: "Easy · 2 min", icon: "placement" },
  { id: "grid", section: "More", title: "Test grid", blurb: "Burn a small power and speed grid.", chip: "Careful · 6 min", icon: "grid" },
  { id: "jobs", section: "More", title: "Jobs", blurb: "Open a saved job.", chip: "Easy · 1 min", icon: "jobs" },
  { id: "path", section: "More", title: "3D path", blurb: "Watch the planned arm path.", chip: "Easy · 2 min", icon: "path" },
  { id: "commands", section: "More", title: "Commands", blurb: "Send a manual command.", chip: "Careful · 2 min", icon: "commands" },
  { id: "stop", section: "More", title: "Corner stop", blurb: "Print or place a corner stop.", chip: "Easy · 4 min", icon: "stop" },
];

export const GUIDED_PROJECTS: GuidedProject[] = [
  { id: "snowflake", title: "Your first snowflake", blurb: "Make a snowflake, check the size, then preview it.", tools: ["snowflake", "design", "placement"] },
  { id: "paper", title: "Dial in copy paper", blurb: "Pick paper in the library, then run a focus strip.", tools: ["materials", "focus"] },
  { id: "photo-wood", title: "Engrave a photo on wood", blurb: "Load a photo, choose wood, then place it on the mat.", tools: ["photo", "materials", "live"] },
  { id: "ai-setup", title: "Set up the AI camera", blurb: "Install the camera once on the phone, then put it back on the arm for placement.", tools: ["report", "camera", "live"] },
  { id: "ai-place", title: "Auto-position the design", blurb: "Keep the camera on the arm. USB or Bluetooth carries the shape result, then you review and trace.", tools: ["placement", "live"] },
  { id: "ai-teach", title: "Teach the camera your workpiece", blurb: "Show examples on the HUENIT camera. AI Models teach runs on the camera.", tools: ["teach", "live"] },
  { id: "coin-size", title: "Size it with a coin", blurb: "Place a known coin by the workpiece, measure it, then place the design.", tools: ["coin", "live", "placement"] },
  { id: "plug-and-go", title: "Plug and go", blurb: "Plug in the camera or the arm. The assistant sets it up and stops before any camera write until you tap Install update.", tools: ["assistant"] },
  { id: "practice-burn", title: "Practice a burn", blurb: "Watch Sim Burn on this phone, then make a printable STL.", tools: ["sim-burn", "make3d"] },
];

const RECENT_KEY = "robotdriver-tools-recent";
const TRIED_KEY = "robotdriver-tools-tried";

export function toolById(id: string): ToolCard | undefined {
  return TOOL_CARDS.find((card) => card.id === id);
}

export function readRecentTools(storage: Pick<Storage, "getItem"> = localStorage): string[] {
  try {
    const parsed = JSON.parse(storage.getItem(RECENT_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberTool(id: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): string[] {
  const recent = [id, ...readRecentTools(storage).filter((item) => item !== id)].slice(0, 6);
  const tried = new Set(readTriedTools(storage));
  tried.add(id);
  storage.setItem(RECENT_KEY, JSON.stringify(recent));
  storage.setItem(TRIED_KEY, JSON.stringify([...tried]));
  return recent;
}

export function readTriedTools(storage: Pick<Storage, "getItem"> = localStorage): string[] {
  try {
    const parsed = JSON.parse(storage.getItem(TRIED_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Suggest a tool the person has not opened yet. */
export function nextToolSuggestion(tried: readonly string[], featured = ["sim-burn", "make3d", "snowflake", "focus", "photo", "live", "teach", "materials"]): ToolCard {
  const id = featured.find((item) => !tried.includes(item)) ?? featured[tried.length % featured.length]!;
  return toolById(id) ?? TOOL_CARDS[0]!;
}

export function toolTourSeen(id: string, storage: Pick<Storage, "getItem"> = localStorage): boolean {
  return storage.getItem(`robotdriver-tool-tour-${id}`) === "1";
}

export function markToolTourSeen(id: string, storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(`robotdriver-tool-tour-${id}`, "1");
}
