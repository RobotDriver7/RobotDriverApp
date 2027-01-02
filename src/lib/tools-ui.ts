import { readAdvanced } from "./advanced";
import { AI_PROJECTS, LASER_PROJECTS } from "./learn-projects";
import {
  GUIDED_PROJECTS,
  TOOL_CARDS,
  nextToolSuggestion,
  readRecentTools,
  readTriedTools,
  toolById,
  type ToolCard,
} from "./tools-catalog";

const ADVANCED_TOOL_IDS = new Set(["commands", "camera", "report", "teach"]);

function icon(name: string): string {
  const stroke = "fill='none' stroke='#e2c56a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'";
  if (name === "snowflake") {
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="flake-draw" ${stroke} d="M24 6v36M9 15l30 18M9 33l30-18M24 12l-4-4M24 12l4-4M24 36l-4 4M24 36l4 4"/></svg>`;
  }
  if (name === "focus") {
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="10" width="6" height="28" rx="2" fill="#8fd4a8"/><rect class="focus-burn" x="17" y="10" width="6" height="28" rx="2" fill="#e2c56a"/><rect x="26" y="10" width="6" height="28" rx="2" fill="#e7a39c"/><rect x="35" y="10" width="6" height="28" rx="2" fill="#f4f1ea"/></svg>`;
  }
  if (name === "live") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="12" width="32" height="24" rx="6" ${stroke}/><circle cx="24" cy="24" r="6" ${stroke}/></svg>`;
  if (name === "coin") return `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="20" cy="26" r="11" ${stroke}/><circle cx="31" cy="20" r="9" ${stroke}/></svg>`;
  if (name === "teach") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="12" width="28" height="22" rx="4" ${stroke}/><path ${stroke} d="M16 28l6-8 5 5 5-7"/></svg>`;
  if (name === "photo") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="12" width="32" height="24" rx="5" ${stroke}/><circle cx="18" cy="21" r="3" fill="#e2c56a"/><path ${stroke} d="M12 32l8-8 6 6 4-4 6 6"/></svg>`;
  if (name === "text") return `<svg viewBox="0 0 48 48" aria-hidden="true"><path ${stroke} d="M12 34V14h10M12 24h8M28 34V18h8"/></svg>`;
  if (name === "array") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" ${stroke}/><rect x="28" y="8" width="12" height="12" rx="2" ${stroke}/><rect x="8" y="28" width="12" height="12" rx="2" ${stroke}/><rect x="28" y="28" width="12" height="12" rx="2" ${stroke}/></svg>`;
  if (name === "design") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="10" width="32" height="28" rx="6" ${stroke}/><path ${stroke} d="M16 30l8-12 8 12"/></svg>`;
  if (name === "sim-burn") return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="18" width="32" height="18" rx="3" ${stroke}/><path ${stroke} d="M24 8v10"/><circle cx="24" cy="20" r="2.4" fill="#e2c56a"/></svg>`;
  if (name === "make3d") return `<svg viewBox="0 0 48 48" aria-hidden="true"><path ${stroke} d="M10 30l14-8 14 8-14 8z"/><path ${stroke} d="M10 30v-8l14-8 14 8v8"/><path ${stroke} d="M24 22v16"/></svg>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="12" ${stroke}/><path ${stroke} d="M24 16v8l6 3"/></svg>`;
}

function cardButton(card: ToolCard): string {
  return `<button class="rd-tile tool-card" type="button" data-tool-open="${card.id}">
    ${icon(card.icon)}
    <strong>${card.title}</strong>
    <span class="note">${card.blurb}</span>
    <span class="tool-chip">${card.chip}</span>
  </button>`;
}

export function renderToolsHome(root: HTMLElement = document.getElementById("tools-index")!): void {
  const tried = readTriedTools();
  const hero = nextToolSuggestion(tried);
  const heroButton = root.querySelector<HTMLButtonElement>("#tools-hero");
  if (heroButton) {
    heroButton.dataset.toolOpen = hero.id;
    root.querySelector("#tools-hero-title")!.textContent = hero.title;
    root.querySelector("#tools-hero-blurb")!.textContent = hero.blurb;
    root.querySelector("#tools-hero-chip")!.textContent = hero.chip;
  }
  const recent = readRecentTools().map((id) => toolById(id)).filter((card): card is ToolCard => !!card);
  const recentRoot = root.querySelector("#tools-recent");
  if (recentRoot) {
    recentRoot.innerHTML = recent.length
      ? recent.map((card) => `<button class="rd-tile" type="button" data-tool-open="${card.id}">${card.title}</button>`).join("")
      : `<p class="empty-state" id="tools-recent-empty">Tools you open will show up here.</p>`;
  }
  const sections = root.querySelector("#tools-sections");
  if (sections) {
    const names = ["Create", "Dial in", "Camera", "Machine", "More"] as const;
    const learnOnly = new Set(["teach", "camera", "report", "assistant"]);
    sections.innerHTML = names.map((section) => {
      const cards = TOOL_CARDS.filter((card) => card.section === section && !learnOnly.has(card.id) && (readAdvanced() || !ADVANCED_TOOL_IDS.has(card.id)));
      if (!cards.length) return "";
      return `<h3 class="tools-heading">${section}</h3><div class="tools-grid rd-tile-grid">${cards.map(cardButton).join("")}</div>`;
    }).join("");
  }
}

const LEARN_HOWTO_IDS = ["teach", "camera", "report", "assistant"] as const;

function projectTile(id: string, title: string, blurb: string): string {
  return `<button class="rd-tile tools-project" type="button" data-learn-project="${id}">
      <strong>${title}</strong>
      <span class="note">${blurb}</span>
    </button>`;
}

export function renderAiHome(selectedId = ""): void {
  const grid = document.getElementById("ai-project-grid");
  if (!grid) return;
  grid.innerHTML = AI_PROJECTS.map((project) => `<button class="rd-tile tools-project${project.id === selectedId ? " active" : ""}" type="button" data-ai-project="${project.id}">
      <strong>${project.title}</strong>
      <span class="note">${project.blurb}</span>
    </button>`).join("");
}

export function renderLearnHome(): void {
  const laser = document.getElementById("learn-laser-projects");
  if (laser) laser.innerHTML = LASER_PROJECTS.map((project) => projectTile(project.id, project.title, project.blurb)).join("");
  const ai = document.getElementById("learn-ai-projects");
  if (ai) ai.innerHTML = AI_PROJECTS.map((project) => projectTile(project.id, project.title, project.blurb)).join("");
  const hero = LASER_PROJECTS[0];
  const heroButton = document.getElementById("learn-hero");
  if (hero && heroButton) {
    heroButton.dataset.learnProject = hero.id;
    const title = document.getElementById("learn-hero-title");
    const blurb = document.getElementById("learn-hero-blurb");
    if (title) title.textContent = hero.title;
    if (blurb) blurb.textContent = hero.blurb;
  }
  const projects = document.getElementById("tools-projects");
  if (projects) {
    projects.innerHTML = GUIDED_PROJECTS.map((project) => `<button class="rd-tile tools-project" type="button" data-project="${project.id}">
      <strong>${project.title}</strong>
      <span class="note">${project.blurb}</span>
    </button>`).join("");
  }
  const howtos = document.getElementById("learn-howtos");
  if (howtos) {
    howtos.innerHTML = LEARN_HOWTO_IDS.map((id) => toolById(id)).filter((card): card is ToolCard => !!card && (readAdvanced() || !ADVANCED_TOOL_IDS.has(card.id))).map(cardButton).join("");
  }
  const tours = document.getElementById("learn-tours");
  if (tours) {
    tours.innerHTML = TOOL_CARDS.filter((card) => readAdvanced() || !ADVANCED_TOOL_IDS.has(card.id)).map((card) => `<button class="rd-tile tools-project" type="button" data-learn-tour="${card.id}">
      <strong>${card.title}</strong>
      <span class="note">Replay the ${card.title} mini-tour.</span>
    </button>`).join("");
  }
}
