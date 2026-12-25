import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Where art originals live. Small ones are committed in `assets/src`; the
 * multi-megabyte ones sit in `assets/local/raw`, which git ignores, so a
 * fresh clone has the finished sprites but cannot rebuild every one.
 */
const SOURCE_DIRS = ['assets/src', 'assets/local/raw'];

export function artSource(name: string): string {
  for (const dir of SOURCE_DIRS) {
    const file = resolve(dir, name);
    if (existsSync(file)) return file;
  }
  throw new Error(
    `Art original "${name}" is not in ${SOURCE_DIRS.join(' or ')}. ` +
      `Large originals are not in git; copy assets/local from a machine that has it.`,
  );
}
