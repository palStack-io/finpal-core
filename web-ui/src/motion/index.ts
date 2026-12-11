// finPal Core's motion: the shared palstack-motion-kit (vendored at src/vendor/palstack-motion-kit, AGPL-3.0, never
// edited here; change the kit in the palStack monorepo and vendor it again). Pages import motion from this file only.
export * from '../vendor/palstack-motion-kit';
export { MotionProvider } from './MotionProvider';
// The Motion primitive, for SVG and one-off pieces that read the kit's tokens and useReducedMotion(). Import it from
// here, never from 'motion/react', so every animated element stays inside the kit's LazyMotion provider.
export { m } from 'motion/react';
