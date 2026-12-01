// src/desktop/ui/seriesIndex/controller.ts
import type { IndexPreview, IndexSourceArgs, OeqApi } from '../../ipc.js';
import { errorMessage } from '../errors.js';
import { linkLine } from '../../../core/seriesIndex/links.js';
import { indexLinkLabel, plural } from '../../../core/seriesIndex/words.js';
import { canBuild, canLinkVolumes, initialIndexState, type IndexFlowState } from './state.js';

/**
 * The "Build an index" flow. Owns its state and render loop, as the extract
 * flow does; app.ts hands over the root element and gets it back on exit.
 *
 * Three confirmations, each naming what will happen: replacing files that are
 * already in the folder, PUBLISHING a new item (the collection may have no
 * moderation queue), and editing every listed volume to add the index link.
 * An update keeps the item's state and asks nothing more.
 */
export interface IndexControllerOptions {
  api: OeqApi;
  instanceId: string;
  /** A search of one collection, or the batch records a run kept. Fixed for the flow. */
  source: IndexSourceArgs;
  confirm?: (text: string) => boolean;
  onExit(): void;
  render(state: IndexFlowState): void;
}

export function createIndexController(options: IndexControllerOptions) {
  let state = initialIndexState(options.source);
  const confirm = options.confirm ?? ((text: string) => window.confirm(text));
  // Once the operator has left, nothing in flight may draw over what app.ts drew.
  let exited = false;
  // Only the newest preview request may apply its result.
  let previewRequest = 0;
  const set = (patch: Partial<IndexFlowState>) => {
    state = { ...state, ...patch };
    if (!exited) options.render(state);
  };

  /** Build the preview for `id`, with the search folder when one is chosen. Only the newest request applies. */
  const previewWith = async (id: string): Promise<void> => {
    const mine = ++previewRequest;
    set({ templateId: id, loading: true, preview: null, done: [], error: null });
    try {
      const preview = await options.api.indexPreview({
        instanceId: options.instanceId,
        templateId: id,
        ...(state.searchFolder !== null ? { searchPdfs: state.searchFolder } : {}),
        ...options.source,
      });
      if (mine !== previewRequest) return;
      set({ preview, loading: false });
    } catch (err) {
      if (mine !== previewRequest) return;
      set({ loading: false, error: errorMessage(err) });
    }
  };

  return {
    state: () => state,

    async start(): Promise<void> {
      try {
        set({ templates: await options.api.indexTemplates() });
      } catch (err) {
        set({ templates: [], error: errorMessage(err) });
      }
    },

    async setTemplate(id: string): Promise<void> {
      await previewWith(id);
    },

    /**
     * "Choose the folder of PDFs…": the full-text search reads the listed
     * issues from it. The preview is built again with it, since the search
     * file is part of the build that will be saved or uploaded.
     */
    async chooseSearchFolder(): Promise<void> {
      const folder = await options.api.chooseFolder();
      if (folder === null) return;
      set({ searchFolder: folder });
      if (state.templateId !== null) await previewWith(state.templateId);
    },

    /** No full-text search after all: preview again without it. */
    async clearSearchFolder(): Promise<void> {
      set({ searchFolder: null });
      if (state.templateId !== null) await previewWith(state.templateId);
    },

    setSaveFiles(on: boolean): void {
      set({ saveFiles: on });
    },
    setUpload(on: boolean): void {
      set({ upload: on });
    },
    setDraft(draft: boolean): void {
      set({ draft });
    },
    setLinkVolumes(on: boolean): void {
      set({ linkVolumes: on });
    },

    async chooseFolder(): Promise<void> {
      const folder = await options.api.chooseFolder();
      if (folder !== null) set({ folder });
    },

    async build(): Promise<void> {
      if (!canBuild(state) || state.preview === null) return;
      const { buildId } = state.preview;
      const done: string[] = [];

      const saveFiles = async (folder: string): Promise<void> => {
        let saved = await options.api.indexSaveFiles({ buildId, dir: folder, replace: false });
        if (saved.kind === 'exists') {
          const ok = confirm(`${saved.names.join(', ')} already exist in ${folder}. Replace them?`);
          saved = ok ? await options.api.indexSaveFiles({ buildId, dir: folder, replace: true }) : saved;
        }
        done.push(saved.kind === 'saved' ? `Saved ${saved.paths.join(', ')}` : 'Files not saved: you kept the ones already there.');
      };

      let preview: IndexPreview = state.preview;

      /** Whether it uploaded. If it did, `preview` now says the item exists, in the state the main side reports. */
      const upload = async (): Promise<boolean> => {
        const publishing = preview.existing.kind === 'none' && !state.draft;
        if (publishing && !confirm('Publish the new index item? It will be live in the collection straight away.')) {
          done.push('Not uploaded: you chose not to publish.');
          return false;
        }
        const up = await options.api.indexUpload({ buildId, draft: state.draft });
        done.push(`${up.kind === 'created' ? 'Created' : 'Updated'} the index item: ${up.url}`);
        // The screen must say the item exists, or a second click would offer Draft/Publish for it.
        preview = { ...preview, existing: { kind: 'one', status: up.status } };
        return true;
      };

      /**
       * Asked here, naming how many items it edits, because it changes records
       * other than the index. It says first what this Build has ALREADY done:
       * asked straight after an upload, "add a link?" read to the operator as
       * a report that the links were there (live run, 2026-11-18). Returns the
       * error to show, or null.
       */
      const link = async (uploadedNow: boolean): Promise<string | null> => {
        const L = preview.labels;
        const Groups = L.groups.charAt(0).toUpperCase() + L.groups.slice(1);
        if (preview.existing.kind !== 'one') {
          done.push(`${Groups} not linked: the index item was not uploaded.`);
          return null;
        }
        // Every edit linkVolumes can make is named: a confirm that understates
        // what it confirms collects consent for something other than what happens.
        const label = indexLinkLabel(L);
        const question =
          (uploadedNow ? 'The index item is uploaded. Now add' : 'Add') +
          ` a link to it on ${plural(preview.volumes.length, L.group, L.groups)} in openEQUELLA? ` +
          `Each ${L.group} gets one link, "${label}", listed first, above its files. ` +
          `Nothing else on them changes. A ${L.group} that already has the link is not given a second: ` +
          `its link is moved first if it is not, pointed at this index if it points elsewhere, ` +
          `and renamed "${label}" if it is named otherwise.`;
        if (!confirm(question)) {
          done.push(`${Groups} not linked: you chose not to edit them.`);
          return null;
        }
        const linked = await options.api.indexLinkVolumes({ buildId });
        done.push(linkLine(linked, { ...L, heldBack: preview.heldBack.length }));
        // As visible as the CLI's exit 1: a line in the list is easy to miss.
        return linked.failed.length > 0 ? `Some ${L.groups} were not linked -- see below.` : null;
      };

      set({ working: true, error: null, done });
      try {
        if (state.saveFiles && state.folder !== null) await saveFiles(state.folder);
        const uploaded = state.upload ? await upload() : false;
        // After the upload, so a new item exists to point at.
        const linkError = state.linkVolumes && canLinkVolumes(state) ? await link(uploaded) : null;
        set({ working: false, done: [...done], preview, error: linkError });
      } catch (err) {
        set({ working: false, done: [...done], error: errorMessage(err) });
      }
    },

    exit(): void {
      exited = true;
      options.onExit();
    },
  };
}

export type IndexController = ReturnType<typeof createIndexController>;
