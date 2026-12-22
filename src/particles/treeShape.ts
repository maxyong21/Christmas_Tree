/**
 * Procedural description of the AURORA tree silhouette.
 * All values are in world units; the tree is centred on the Y axis.
 */
export const TREE_SHAPE = {
  height: 6.4,
  baseRadius: 2.55,
  baseY: -3.35,
  /** Number of stacked branch tiers that create the layered silhouette. */
  tiers: 7,
  /** Exponent shaping the overall taper (1 = straight cone). */
  taper: 1.06,
} as const;

/**
 * Tier coordinate for a normalised height t ∈ [0,1].
 * Tiers become slightly shorter towards the top so the crown reads as denser.
 */
export function tierCoordinate(t: number): { index: number; u: number } {
  const warped = 1 - Math.pow(1 - t, 1.18);
  const x = warped * TREE_SHAPE.tiers;
  const index = Math.min(TREE_SHAPE.tiers - 1, Math.floor(x));
  return { index, u: x - index };
}

/** Outer envelope radius (the full skirt width) at normalised height t. */
export function envelopeRadius(t: number): number {
  return TREE_SHAPE.baseRadius * Math.pow(Math.max(0, 1 - t), TREE_SHAPE.taper);
}

/**
 * Silhouette radius at normalised height t: a tapering cone modulated by
 * per-tier skirts — wide at the bottom of each tier, pulled in at its top.
 */
export function treeRadius(t: number): number {
  if (t >= 1) return 0;
  const { u } = tierCoordinate(t);
  const skirt = 0.74 + 0.26 * Math.pow(1 - u, 1.7);
  return envelopeRadius(t) * skirt;
}

export const heightToY = (t: number) => TREE_SHAPE.baseY + t * TREE_SHAPE.height;
export const yToHeight = (y: number) => (y - TREE_SHAPE.baseY) / TREE_SHAPE.height;
export const STAR_Y = TREE_SHAPE.baseY + TREE_SHAPE.height + 0.28;
