import { reachable } from "./envelope";
import { inchToMatMm, matMmToArm, type MatPose } from "./mat-pose";

export interface TeachPose {
  x: number;
  y: number;
  z: number;
}

/** A short camera sweep over the mat. Unreachable poses are left out. */
export function teachSweepPoses(mat: MatPose | null, captureZ: number): TeachPose[] {
  const heights = [captureZ - 10, captureZ, captureZ + 10].filter((z) => z >= 25 && z <= 110);
  const spots = mat
    ? [[1, 1], [7, 1], [7, 5], [1, 5], [4, 3]].map(([inchX, inchY]) => matMmToArm(mat, inchToMatMm(inchX!, inchY!)))
    : [
      { x: -30, y: 170 },
      { x: 30, y: 170 },
      { x: 30, y: 210 },
      { x: -30, y: 210 },
      { x: 0, y: 190 },
    ];
  const poses: TeachPose[] = [];
  for (const z of heights.length ? heights : [captureZ]) {
    for (const spot of spots) {
      if (reachable(spot.x, spot.y, z)) poses.push({ x: spot.x, y: spot.y, z });
    }
  }
  return poses;
}
