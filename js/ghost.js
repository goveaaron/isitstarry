/* Draws the empty "no sky" dial on pages that have no forecast (404). */
import { dial } from './draw.js';

for (const el of document.querySelectorAll('[data-draw="ghost"]')) {
  const w = el.clientWidth || 360;
  el.innerHTML = dial(null, undefined, { k: w / 360 });
}
