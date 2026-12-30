import { bootstrap } from './app.ts';
import { loadGame } from './savedGame.ts';

/**
 * URL params:
 *   ?seed=<string>      world seed (default "mode7")
 *   ?distance=<number>  initial distance along the road (default 0)
 *   ?headless=1         disable rAF; advance only via window.__MODE7__.tick()
 *   With a seed or a distance the ride starts just there, and is not saved.
 *   ?noTopdown=1        skip inset top-down pass (debug chase-only viewport).
 *   ?noDebug=1          hide axes, centre line, and aim marker.
 *
 * Headless mode is what the snapshot/introspect/perf scripts use to drive
 * the demo deterministically from Playwright.
 */
function readParams(): {
  seed: string;
  distance: number;
  headless: boolean;
  skipTopdown: boolean;
  hideDebug: boolean;
  keeps: boolean;
} {
  const url = new URL(window.location.href);
  const seed = url.searchParams.get('seed') ?? 'mode7';
  const distanceRaw = url.searchParams.get('distance');
  const distance = distanceRaw === null ? 0 : Number(distanceRaw);
  const headless = url.searchParams.get('headless') === '1';
  const skipTopdown = url.searchParams.get('noTopdown') === '1';
  const hideDebug = url.searchParams.get('noDebug') === '1';
  return {
    seed,
    distance: Number.isFinite(distance) ? distance : 0,
    headless,
    skipTopdown,
    hideDebug,
    keeps: !headless && !url.searchParams.has('seed') && distanceRaw === null,
  };
}

const container = document.getElementById('app');
if (!container) {
  throw new Error('mode7b: missing #app container in index.html');
}

const params = readParams();
const saved = params.keeps ? loadGame() : null;
bootstrap({
  container,
  seed: params.seed,
  initialDistance: params.distance,
  headless: params.headless,
  skipTopdown: params.skipTopdown,
  hideDebug: params.hideDebug,
  saved,
  keeps: params.keeps,
});
