import * as tf from "@tensorflow/tfjs";
import type { TeachBox, TeachSample } from "./teach-dataset";
import { teachClasses } from "./teach-dataset";
import { zipStore } from "./zip-store";

export const TEACH_INPUT = 224;
const EMBEDDING = 256;

export interface TeachPrediction {
  className: string;
  confidence: number;
  box: TeachBox;
}

export interface TrainProgress {
  epoch: number;
  epochs: number;
  loss: number;
  accuracy: number;
}

let backbone: tf.LayersModel | null = null;
let embedder: tf.LayersModel | null = null;
let head: tf.LayersModel | null = null;
let trainedClasses: string[] = [];

export function taughtModelReady(): boolean {
  return !!head && trainedClasses.length > 0;
}

export function taughtClasses(): string[] {
  return [...trainedClasses];
}

async function ensureBackbone(): Promise<tf.LayersModel> {
  if (embedder) return embedder;
  backbone = await tf.loadLayersModel("/models/mobilenet/model.json");
  const cut = backbone.getLayer("global_average_pooling2d_1");
  embedder = tf.model({ inputs: backbone.inputs, outputs: cut.output });
  return embedder;
}

function normalizeBox(box: TeachBox, width: number, height: number): TeachBox {
  const x = Math.max(0, Math.min(width - 1, box.x));
  const y = Math.max(0, Math.min(height - 1, box.y));
  return {
    className: box.className,
    x,
    y,
    w: Math.max(1, Math.min(width - x, box.w)),
    h: Math.max(1, Math.min(height - y, box.h)),
  };
}

async function bitmapFromJpeg(jpeg: ArrayBuffer): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([jpeg], { type: "image/jpeg" }));
}

function cropTensor(bitmap: ImageBitmap, box: TeachBox): tf.Tensor4D {
  return tf.tidy(() => {
    const canvas = document.createElement("canvas");
    canvas.width = TEACH_INPUT;
    canvas.height = TEACH_INPUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare a training crop.");
    ctx.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, TEACH_INPUT, TEACH_INPUT);
    const pixels = tf.browser.fromPixels(canvas).toFloat();
    return pixels.div(127.5).sub(1).expandDims(0) as tf.Tensor4D;
  });
}

async function embedCrop(bitmap: ImageBitmap, box: TeachBox): Promise<tf.Tensor2D> {
  const model = await ensureBackbone();
  const input = cropTensor(bitmap, normalizeBox(box, bitmap.width, bitmap.height));
  const embedding = model.predict(input) as tf.Tensor;
  input.dispose();
  const flat = embedding.reshape([1, embedding.size]) as tf.Tensor2D;
  embedding.dispose();
  return flat;
}

export async function trainTeachModel(
  samples: readonly TeachSample[],
  onProgress: (progress: TrainProgress) => void,
  epochs = 12,
): Promise<{ accuracy: number; classes: string[]; weights: ArrayBuffer }> {
  const labeled = samples.filter((sample) => sample.boxes.some((box) => box.className.trim()));
  if (labeled.length < 2) throw new Error("Label at least two captures before training.");
  const classes = teachClasses(labeled).filter((name) => labeled.some((sample) => sample.boxes.some((box) => box.className === name)));
  if (classes.length < 2) throw new Error("Use at least two classes so the model can tell them apart.");
  await ensureBackbone();
  const rows: tf.Tensor2D[] = [];
  const labels: number[] = [];
  for (const sample of labeled) {
    const bitmap = await bitmapFromJpeg(sample.jpeg);
    for (const box of sample.boxes) {
      rows.push(await embedCrop(bitmap, box));
      labels.push(Math.max(0, classes.indexOf(box.className)));
    }
    bitmap.close();
  }
  const xs = tf.concat(rows, 0);
  rows.forEach((row) => row.dispose());
  const ys = tf.oneHot(tf.tensor1d(labels, "int32"), classes.length);
  head?.dispose();
  head = tf.sequential({
    layers: [
      tf.layers.dense({ inputShape: [xs.shape[1] || EMBEDDING], units: 64, activation: "relu" }),
      tf.layers.dense({ units: classes.length, activation: "softmax" }),
    ],
  });
  head.compile({ optimizer: tf.train.adam(0.001), loss: "categoricalCrossentropy", metrics: ["accuracy"] });
  let accuracy = 0;
  await head.fit(xs, ys, {
    epochs,
    batchSize: Math.min(8, labels.length),
    shuffle: true,
    callbacks: {
      onEpochEnd: async (epoch, logs) => {
        accuracy = Number(logs?.acc ?? logs?.accuracy ?? 0);
        onProgress({ epoch: epoch + 1, epochs, loss: Number(logs?.loss ?? 0), accuracy });
        await tf.nextFrame();
      },
    },
  });
  xs.dispose();
  ys.dispose();
  trainedClasses = classes;
  const saved = await head.save(tf.io.withSaveHandler(async (artifacts) => ({
    modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: "JSON" },
  })));
  void saved;
  const weights = await serializeHead(head);
  return { accuracy, classes, weights };
}

async function serializeHead(model: tf.LayersModel): Promise<ArrayBuffer> {
  const data = model.getWeights().map((weight) => ({ shape: weight.shape, values: Array.from(weight.dataSync()) }));
  return new TextEncoder().encode(JSON.stringify(data)).buffer;
}

export async function restoreTeachModel(classes: string[], weights: ArrayBuffer): Promise<void> {
  const parsed = JSON.parse(new TextDecoder().decode(weights)) as Array<{ shape: number[]; values: number[] }>;
  head?.dispose();
  const units = classes.length;
  head = tf.sequential({
    layers: [
      tf.layers.dense({ inputShape: [parsed[0]?.shape[0] || EMBEDDING], units: parsed[0]?.shape[1] || 64, activation: "relu" }),
      tf.layers.dense({ units, activation: "softmax" }),
    ],
  });
  head.setWeights(parsed.map((item) => tf.tensor(item.values, item.shape)));
  trainedClasses = classes;
}

async function classifyCrop(bitmap: ImageBitmap, box: TeachBox): Promise<{ className: string; confidence: number }> {
  if (!head || !trainedClasses.length) throw new Error("Train a model first.");
  const embedding = await embedCrop(bitmap, box);
  const scores = head.predict(embedding) as tf.Tensor;
  const values = Array.from(await scores.data());
  embedding.dispose();
  scores.dispose();
  let best = 0;
  for (let i = 1; i < values.length; i++) if ((values[i] ?? 0) > (values[best] ?? 0)) best = i;
  return { className: trainedClasses[best] ?? "custom", confidence: values[best] ?? 0 };
}

function proposalBoxes(width: number, height: number): TeachBox[] {
  const boxes: TeachBox[] = [{ className: "", x: width * 0.2, y: height * 0.2, w: width * 0.6, h: height * 0.6 }];
  const cols = 3;
  const rows = 3;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      boxes.push({
        className: "",
        x: (col * width) / 4,
        y: (row * height) / 4,
        w: width / 2,
        h: height / 2,
      });
    }
  }
  return boxes;
}

export async function detectWithTeachModel(jpeg: ArrayBuffer, width: number, height: number): Promise<TeachPrediction[]> {
  const bitmap = await bitmapFromJpeg(jpeg);
  const found: TeachPrediction[] = [];
  for (const box of proposalBoxes(width || bitmap.width, height || bitmap.height)) {
    const guess = await classifyCrop(bitmap, box);
    if (guess.confidence >= 0.55) found.push({ ...guess, box: { ...box, className: guess.className } });
  }
  bitmap.close();
  found.sort((a, b) => b.confidence - a.confidence);
  return found.slice(0, 6);
}

export function kmodelPackage(options: {
  classes: string[];
  weights: ArrayBuffer;
  calibration224: Uint8Array[];
  calibration320: Uint8Array[];
  readme: string;
}): Blob {
  const files: Array<{ name: string; text?: string; bytes?: Uint8Array }> = [
    { name: "labels.txt", text: `${options.classes.join("\n")}\n` },
    { name: "head-weights.json", bytes: new Uint8Array(options.weights) },
    { name: "README.txt", text: options.readme },
    { name: "convert_tflite.py", text: CONVERT_SCRIPT },
    { name: "input.txt", text: "classifier crop 224x224\ncalibration also includes 320x240 frames\n" },
  ];
  options.calibration224.forEach((bytes, index) => files.push({ name: `calibration/224/${String(index + 1).padStart(3, "0")}.jpg`, bytes }));
  options.calibration320.forEach((bytes, index) => files.push({ name: `calibration/320x240/${String(index + 1).padStart(3, "0")}.jpg`, bytes }));
  return zipStore(files);
}

const CONVERT_SCRIPT = `#!/usr/bin/env python3
"""Prepare a TFLite classifier for later K210 kmodel conversion.
This script does not talk to the camera. Pushing a model to the camera
goes through the RobotDriver camera installer, after a backup.
"""
from pathlib import Path
print("Rebuild the MobileNet backbone plus the trained head, then export TFLite.")
print("Use calibration/224 for int8 calibration.")
print("Convert the TFLite file with nncase to a .kmodel.")
print("Do not copy the result onto the camera from this script.")
print("Files:", sorted(p.name for p in Path('.').iterdir()))
`;
