import { CROP_RATIO, CROP_SIZE, MODEL_URL, WASM_URL } from "./config.js";
import { normalizeVector } from "./matcher.js";

let embedderPromise = null;
let embedder = null;

async function createEmbedder() {
  const { FilesetResolver, ImageEmbedder } = await import(
    "@mediapipe/tasks-vision"
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "IMAGE",
    l2Normalize: true,
  });
  try {
    return await ImageEmbedder.createFromOptions(vision, options("GPU"));
  } catch {
    return await ImageEmbedder.createFromOptions(vision, options("CPU"));
  }
}

export function loadEmbedder() {
  if (!embedderPromise) {
    embedderPromise = createEmbedder()
      .then((instance) => {
        embedder = instance;
        return instance;
      })
      .catch((error) => {
        embedderPromise = null;
        throw error;
      });
  }
  return embedderPromise;
}

export function isEmbedderReady() {
  return Boolean(embedder);
}

export function embedImage(source) {
  if (!embedder) throw new Error("Model pengenal belum siap.");
  const result = embedder.embed(source);
  const vector = result?.embeddings?.[0]?.floatEmbedding;
  if (!vector || vector.length === 0)
    throw new Error("Gambar tidak menghasilkan ciri.");
  return normalizeVector(vector);
}

export function captureFrame(video, canvas, ratio = CROP_RATIO) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const side = Math.max(1, Math.floor(Math.min(width, height) * ratio));
  const left = Math.floor((width - side) / 2);
  const top = Math.floor((height - side) / 2);
  canvas.width = CROP_SIZE;
  canvas.height = CROP_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(video, left, top, side, side, 0, 0, CROP_SIZE, CROP_SIZE);
  return canvas;
}

export async function fileToCanvas(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = CROP_SIZE;
  canvas.height = CROP_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(
    bitmap,
    0,
    0,
    bitmap.width,
    bitmap.height,
    0,
    0,
    CROP_SIZE,
    CROP_SIZE,
  );
  bitmap.close();
  return canvas;
}
