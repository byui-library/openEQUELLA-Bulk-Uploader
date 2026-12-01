// src/core/seriesIndex/files.ts
import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { indexFileEntries, type IndexFiles } from './types.js';

/**
 * The web-server copy: the index's files in a chosen folder -- the three page
 * files, and the full-text search data when it was built. NEVER replaces a
 * file of the same name without `replace` -- the folder may be a live site's
 * -- and never touches any other file there.
 */
export type SaveFilesResult = { kind: 'saved'; paths: string[] } | { kind: 'exists'; names: string[] };

export async function saveIndexFiles(dir: string, files: IndexFiles, replace: boolean): Promise<SaveFilesResult> {
  const entries = indexFileEntries(files);
  if (!replace) {
    const present: string[] = [];
    for (const [name] of entries) {
      try {
        await access(join(dir, name));
        present.push(name);
      } catch {
        // absent: fine
      }
    }
    if (present.length > 0) return { kind: 'exists', names: present };
  }
  const paths: string[] = [];
  for (const [name, body] of entries) {
    const path = join(dir, name);
    // Text as UTF-8; the search data as the bytes it is.
    await writeFile(path, body, typeof body === 'string' ? 'utf8' : undefined);
    paths.push(path);
  }
  return { kind: 'saved', paths };
}
