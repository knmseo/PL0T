/* The plan format: reading, writing, changing, checking and merging. The app and the page both use it. The format itself is explained in plan/format.js. */
export {
  LIMIT,
  whole,
  VERSION,
  KINDS,
  EMPTY,
  stepsOf,
  actsOf,
  sum,
  aimText,
  read,
  write,
  stepText,
  planIn,
  flat,
  list,
  str,
} from './plan/format.js';
export { HOW } from './plan/how.js';
export { apply, parse, idsOf, nextId } from './plan/change.js';
export { check, problems, found, orderOf } from './plan/check.js';
export { diff, merge, rename, full } from './plan/compare.js';
