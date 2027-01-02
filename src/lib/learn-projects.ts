import type { SimMaterialId } from "./sim-burn";

export type LaserDesign =
  | { kind: "text"; text: string }
  | { kind: "shape"; shape: "rect" | "circle" | "triangle"; sizeMm: number }
  | { kind: "snowflake" }
  | { kind: "ladder" };

export interface LaserProject {
  id: string;
  group: "laser";
  title: string;
  blurb: string;
  presetId: string;
  design: LaserDesign;
  simMaterial: SimMaterialId;
  icon: string;
  minutes: number;
}

export type AiFeature = "shape" | "color" | "face" | "teach" | "coin";

export interface AiProject {
  id: string;
  group: "ai";
  title: string;
  blurb: string;
  feature: AiFeature;
  labels: string[];
  examplesPerLabel: number;
  icon: string;
  minutes: number;
  color?: string;
}

export const LASER_PROJECTS: LaserProject[] = [
  { id: "laser-name-tag", group: "laser", title: "Softwood name tag", blurb: "HELLO on softwood at the 2.5 W starting point.", presetId: "softwood", design: { kind: "text", text: "HELLO" }, simMaterial: "wood", icon: "text", minutes: 4 },
  { id: "laser-power-ladder", group: "laser", title: "Power test ladder", blurb: "Twenty 1 inch lines from 5% to 100% on wood.", presetId: "softwood", design: { kind: "ladder" }, simMaterial: "wood", icon: "focus", minutes: 2 },
  { id: "laser-snowflake", group: "laser", title: "Paper snowflake", blurb: "A six-fold paper cut with the copy-paper preset.", presetId: "copy-paper-cut", design: { kind: "snowflake" }, simMaterial: "paper", icon: "snowflake", minutes: 6 },
  { id: "laser-leather", group: "laser", title: "Leather mark", blurb: "A short word on vegetable-tanned leather.", presetId: "leather", design: { kind: "text", text: "HUENIT" }, simMaterial: "leather", icon: "text", minutes: 5 },
  { id: "laser-cork", group: "laser", title: "Cork coaster", blurb: "A circle outline on cork.", presetId: "cork", design: { kind: "shape", shape: "circle", sizeMm: 48 }, simMaterial: "wood", icon: "shape", minutes: 5 },
  { id: "laser-plywood", group: "laser", title: "Plywood sign", blurb: "OPEN on birch plywood.", presetId: "plywood", design: { kind: "text", text: "OPEN" }, simMaterial: "wood", icon: "text", minutes: 5 },
  { id: "laser-mdf", group: "laser", title: "MDF triangle", blurb: "A light triangle mark on MDF.", presetId: "mdf", design: { kind: "shape", shape: "triangle", sizeMm: 42 }, simMaterial: "wood", icon: "shape", minutes: 4 },
  { id: "laser-card", group: "laser", title: "Cardboard gift tag", blurb: "FOR YOU on cardboard, low power.", presetId: "cardboard", design: { kind: "text", text: "FOR YOU" }, simMaterial: "cardboard", icon: "text", minutes: 4 },
  { id: "laser-hardwood", group: "laser", title: "Hardwood monogram", blurb: "RD on hardwood, slower and darker.", presetId: "hardwood", design: { kind: "text", text: "RD" }, simMaterial: "wood", icon: "text", minutes: 6 },
  { id: "laser-metal", group: "laser", title: "Anodized tag", blurb: "TAG on dyed aluminum. Bare metal will not mark.", presetId: "anodized-aluminum", design: { kind: "text", text: "TAG" }, simMaterial: "metal", icon: "laser", minutes: 6 },
  { id: "laser-acrylic", group: "laser", title: "Dark acrylic badge", blurb: "BADGE on dark acrylic. Clear acrylic will not mark.", presetId: "acrylic-dark", design: { kind: "text", text: "BADGE" }, simMaterial: "slate", icon: "laser", minutes: 5 },
  { id: "laser-coated", group: "laser", title: "Coated panel", blurb: "MARK through a painted coat.", presetId: "coated", design: { kind: "text", text: "MARK" }, simMaterial: "slate", icon: "laser", minutes: 5 },
  { id: "laser-border", group: "laser", title: "Softwood border", blurb: "A rectangle border on softwood.", presetId: "softwood", design: { kind: "shape", shape: "rect", sizeMm: 50 }, simMaterial: "wood", icon: "shape", minutes: 4 },
];

export const AI_PROJECTS: AiProject[] = [
  { id: "ai-shape", group: "ai", title: "Find the shape", blurb: "The camera matches the design outline.", feature: "shape", labels: [], examplesPerLabel: 0, icon: "shape", minutes: 2 },
  { id: "ai-workpiece", group: "ai", title: "Find the workpiece", blurb: "The camera finds the piece on the mat.", feature: "shape", labels: [], examplesPerLabel: 0, icon: "live", minutes: 2 },
  { id: "ai-red", group: "ai", title: "Find red", blurb: "The camera looks for a red blob.", feature: "color", labels: ["red"], examplesPerLabel: 0, icon: "color", minutes: 2, color: "red" },
  { id: "ai-green", group: "ai", title: "Find green", blurb: "The camera looks for a green blob.", feature: "color", labels: ["green"], examplesPerLabel: 0, icon: "color", minutes: 2, color: "green" },
  { id: "ai-blue", group: "ai", title: "Find blue", blurb: "The camera looks for a blue blob.", feature: "color", labels: ["blue"], examplesPerLabel: 0, icon: "color", minutes: 2, color: "blue" },
  { id: "ai-yellow", group: "ai", title: "Find yellow", blurb: "The camera looks for a yellow blob.", feature: "color", labels: ["yellow"], examplesPerLabel: 0, icon: "color", minutes: 2, color: "yellow" },
  { id: "ai-face", group: "ai", title: "Find a face", blurb: "The camera looks for a face-like region. No training.", feature: "face", labels: ["face"], examplesPerLabel: 0, icon: "face", minutes: 2 },
  { id: "ai-colors-teach", group: "ai", title: "Teach colors", blurb: "Show red, green, and blue. The camera stores the examples and classifies.", feature: "teach", labels: ["red", "green", "blue"], examplesPerLabel: 2, icon: "teach", minutes: 6 },
  { id: "ai-shapes-teach", group: "ai", title: "Teach shapes", blurb: "Show a circle and a square. The camera learns them.", feature: "teach", labels: ["circle", "square"], examplesPerLabel: 2, icon: "teach", minutes: 6 },
  { id: "ai-hands", group: "ai", title: "Teach hand signs", blurb: "Show an open hand and a fist. The camera classifies the next picture.", feature: "teach", labels: ["open_hand", "fist"], examplesPerLabel: 2, icon: "teach", minutes: 7 },
  { id: "ai-pets", group: "ai", title: "Teach two toys", blurb: "Show toy A and toy B. The camera tells them apart.", feature: "teach", labels: ["toy_a", "toy_b"], examplesPerLabel: 2, icon: "teach", minutes: 7 },
  { id: "ai-custom", group: "ai", title: "Teach two objects", blurb: "Show object A and object B, then ask the camera which one it sees.", feature: "teach", labels: ["object_a", "object_b"], examplesPerLabel: 2, icon: "teach", minutes: 7 },
  { id: "ai-coin-sorter", group: "ai", title: "Coin sorter", blurb: "The camera counts coins on the mat and totals their value.", feature: "coin", labels: [], examplesPerLabel: 1, icon: "coin", minutes: 4 },
];

export function laserProject(id: string): LaserProject | undefined {
  return LASER_PROJECTS.find((project) => project.id === id);
}

export function aiProject(id: string): AiProject | undefined {
  return AI_PROJECTS.find((project) => project.id === id);
}

export function learnProject(id: string): LaserProject | AiProject | undefined {
  return laserProject(id) ?? aiProject(id);
}
