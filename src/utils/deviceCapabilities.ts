import type { QualityLevel } from '../particles/ParticlePresets';

export type GpuTier = 'software' | 'integrated' | 'discrete' | 'unknown';

export interface DeviceCapabilities {
  webgl2: boolean;
  renderer: string;
  vendor: string;
  tier: GpuTier;
  recommendedQuality: QualityLevel;
}

const SOFTWARE = /swiftshader|llvmpipe|software|microsoft basic render/i;
const DISCRETE = /nvidia|geforce|rtx|gtx|quadro|radeon\s*(rx|pro)|\barc\s*a\d/i;

export function classifyRenderer(renderer: string): GpuTier {
  if (!renderer) return 'unknown';
  if (SOFTWARE.test(renderer)) return 'software';
  if (DISCRETE.test(renderer)) return 'discrete';
  return 'integrated';
}

export function qualityForTier(tier: GpuTier): QualityLevel {
  switch (tier) {
    case 'discrete':
      return 'high';
    case 'integrated':
    case 'unknown':
      return 'medium';
    case 'software':
      return 'low';
  }
}

/** Reads the unmasked renderer string from a live WebGL context, when exposed. */
export function readRendererInfo(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const vendor = String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR));
  return { renderer, vendor };
}

/** Probes WebGL2 support with a throw-away context, then releases it. */
export function detectCapabilities(): DeviceCapabilities {
  const canvas = document.createElement('canvas');
  let gl: WebGL2RenderingContext | null;
  try {
    gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
  } catch {
    gl = null;
  }
  if (!gl) {
    return { webgl2: false, renderer: '', vendor: '', tier: 'unknown', recommendedQuality: 'low' };
  }
  const { renderer, vendor } = readRendererInfo(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const tier = classifyRenderer(renderer);
  return { webgl2: true, renderer, vendor, tier, recommendedQuality: qualityForTier(tier) };
}
