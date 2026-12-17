import { pathX, heightAt } from './layout.js';

/**
 * N2 forest hiding spots (src/systems/Hiding.js builds and runs them): a thick bush and a hollow
 * fallen log beside the road, between the car and the clearing. yaw: the way the hidden player
 * looks out (towards the road).
 */
const at = (z, side) => {
  const x = pathX(z) + side;
  return { x, z, y: heightAt(x, z) };
};
export const FOREST_HIDESPOTS = [
  { kind: 'bush', ...at(-14, 4.6), yaw: -Math.PI / 2 },
  { kind: 'log', ...at(-34, -4.9), yaw: Math.PI / 2 },
  { kind: 'bush', ...at(-45, 4.4), yaw: -Math.PI / 2 },
];
