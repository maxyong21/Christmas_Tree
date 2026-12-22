import { particleEngine } from '../particles/ParticleEngine';
import { CelebrationController } from './CelebrationController';

/** Shared celebration instance, observing the shared particle engine. */
export const celebration = new CelebrationController(particleEngine);
