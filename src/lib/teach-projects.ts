export interface TeachProject {
  id: string;
  title: string;
  blurb: string;
  labels: string[];
  examplesPerLabel: number;
  builtin?: "color" | "face";
  steps: string[];
}

export const TEACH_PROJECTS: TeachProject[] = [
  {
    id: "cars",
    title: "Cars",
    blurb: "Teach the camera to tell a car from other things.",
    labels: ["car", "not a car"],
    examplesPerLabel: 6,
    steps: [
      "Plug the HUENIT camera into the phone.",
      "Show a toy car and capture 6 pictures.",
      "Show something that is not a car and capture 6 pictures.",
      "Train, then test with the camera live.",
      "Save the model. Send it to the camera only after a backup.",
    ],
  },
  {
    id: "shapes",
    title: "Shapes",
    blurb: "Sort circles, squares, and triangles.",
    labels: ["circle", "square", "triangle"],
    examplesPerLabel: 5,
    steps: [
      "Plug in the HUENIT camera.",
      "Capture 5 pictures of each shape.",
      "Train on the phone.",
      "Hold up a shape and test live.",
      "Save the model.",
    ],
  },
  {
    id: "colors",
    title: "Colors",
    blurb: "Track a color right away, or train named colors.",
    labels: ["red", "green", "blue"],
    examplesPerLabel: 4,
    builtin: "color",
    steps: [
      "Plug in the HUENIT camera.",
      "Start color tracking to see the strongest color with no training.",
      "Or capture 4 pictures of each color, then train.",
      "Test live and save.",
    ],
  },
  {
    id: "faces",
    title: "Face detection",
    blurb: "Find a face in the camera picture without training.",
    labels: ["face", "no face"],
    examplesPerLabel: 4,
    builtin: "face",
    steps: [
      "Plug in the HUENIT camera.",
      "Start face detection. No training is required.",
      "Optional: capture faces and train a named model.",
      "Save the model if you trained one.",
    ],
  },
  {
    id: "hands",
    title: "Hand signs",
    blurb: "Teach open hand, fist, and point.",
    labels: ["open hand", "fist", "point"],
    examplesPerLabel: 6,
    steps: [
      "Plug in the HUENIT camera.",
      "Capture 6 pictures of each hand sign.",
      "Train, then test live.",
      "Save the model.",
    ],
  },
  {
    id: "custom",
    title: "Custom objects",
    blurb: "Pick your own names and teach two or more objects.",
    labels: ["object A", "object B"],
    examplesPerLabel: 5,
    steps: [
      "Plug in the HUENIT camera.",
      "Name two objects.",
      "Capture 5 pictures of each.",
      "Train, test live, and save.",
    ],
  },
];

export function teachProject(id: string): TeachProject | undefined {
  return TEACH_PROJECTS.find((project) => project.id === id);
}
