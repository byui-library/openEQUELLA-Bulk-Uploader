// src/core/seriesIndex/files.ts
import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { indexFileNames, type IndexFiles } from './types.js';

/**
 * The web-server copy: the index's files in a chosen folder -- the three page
 * files, and the full-text search data when it was built. NEVER replaces a
 * file of the same name without `replace` -- the folder may be a live site's
 * -- and never touches any other file there.
 */
export type SaveFilesResult = { kind: 'saved'; paths: string[] } | { kind: 'exists'; names: string[] };

export async function saveIndexFiles(dir: string, files: IndexFiles, replace: boolean): Promise<SaveFilesResult> {
  const names = indexFileNames(files);
  if (!replace) {
    const present: string[] = [];
    for (const name of names) {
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
  for (const name of names) {
    const path = join(dir, name);
    const body = files[name as keyof IndexFiles]!;
    if (typeof body === 'string') await writeFile(path, body, 'utf8');
    else await writeFile(path, body);
    paths.push(path);
  }
  return { kind: 'saved', paths };
}
