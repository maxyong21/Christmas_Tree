export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  /** Particles forming the tree body. */
  treeParticles: number;
  /** Floating golden dust in the atmosphere. */
  dustParticles: number;
  /** Distant star field. */
  starParticles: number;
  /** Particles flowing along the spiral light ribbon. */
  ribbonParticles: number;
  /** Max device pixel ratio for the canvas. */
  maxDpr: number;
  /** MSAA samples for the post-processing composer (smooth ornament edges). */
  multisampling: number;
  /** Phase 4 fireworks: GPU particle pool, sparks per full burst, trail samples per spark. */
  fireworks: { pool: number; sparks: number; trail: number };
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: { treeParticles: 5000, dustParticles: 180, starParticles: 700, ribbonParticles: 500, maxDpr: 1, multisampling: 0, fireworks: { pool: 3000, sparks: 70, trail: 2 } },
  medium: { treeParticles: 12000, dustParticles: 320, starParticles: 1200, ribbonParticles: 900, maxDpr: 1.5, multisampling: 0, fireworks: { pool: 6000, sparks: 110, trail: 3 } },
  high: { treeParticles: 25000, dustParticles: 480, starParticles: 1800, ribbonParticles: 1400, maxDpr: 2, multisampling: 4, fireworks: { pool: 10000, sparks: 150, trail: 4 } },
  ultra: { treeParticles: 40000, dustParticles: 640, starParticles: 2400, ribbonParticles: 2000, maxDpr: 2, multisampling: 4, fireworks: { pool: 14000, sparks: 190, trail: 4 } },
};

export const QUALITY_ORDER: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
