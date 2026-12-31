export interface QualityHints {
  phone: boolean;
  cores: number;
  renderer: string;
}

export function qualityFromHints(input: QualityHints): "high" | "low" {
  if (input.cores <= 4 || /swiftshader|llvmpipe|softpipe|mali-4|adreno \(tm\) [23]/i.test(input.renderer)) return "low";
  if (input.phone && input.cores <= 6) return "low";
  return "high";
}

export function sceneQuality(): "high" | "low" {
  const phone = Math.min(window.innerWidth, window.innerHeight) < 520;
  const cores = navigator.hardwareConcurrency || 8;
  let renderer = "";
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    renderer = info && gl ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  } catch {
    renderer = "";
  }
  return qualityFromHints({ phone, cores, renderer });
}
