/**
 * The single registry of browser suites: name → module. Order here is the
 * order used when no suite names are requested on the command line.
 */
import * as a11y from './a11y.mjs';
import * as clusters from './clusters.mjs';
import * as collections from './collections.mjs';
import * as composer from './composer.mjs';
import * as files from './files.mjs';
import * as limits from './limits.mjs';
import * as links from './links.mjs';
import * as markers from './markers.mjs';
import * as mobile from './mobile.mjs';
import * as sync from './sync.mjs';

export const suites = {
  links,
  a11y,
  composer,
  clusters,
  markers,
  collections,
  files,
  sync,
  limits,
  mobile,
};
