import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { easeInOutCubic } from '../utils/math';

export const REVEAL_DURATION = 3.2;

/** Eased 0→1 entrance progress, advanced on the render loop (no React state). */
export function useReveal(duration = REVEAL_DURATION, delay = 0) {
  const elapsed = useRef(0);
  const value = useRef(0);
  useFrame((_, dt) => {
    if (value.current >= 1) return;
    elapsed.current += Math.min(dt, 0.05);
    value.current = easeInOutCubic(Math.min(1, Math.max(0, (elapsed.current - delay) / duration)));
  });
  return value;
}
