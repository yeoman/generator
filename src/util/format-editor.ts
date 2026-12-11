import { createRequire } from 'node:module';
import type { Store } from 'mem-fs';
import type { MemFsEditor, MemFsEditorFile } from 'mem-fs-editor';

/**
 * @experimental
 * The options of `createFormatEditor()` of `@yeoman/format-editor`: the formats, or the editors, by file name pattern.
 */
export type FormatEditorFeature = {
  /** The render editors by the file name pattern of the template (the source). */
  renderEditors?: Record<string, object>;
  /** The merge editors by the file name pattern of the file (the destination). */
  mergeEditors?: Record<string, object>;
};

type FormatEditor<EditorFile extends MemFsEditorFile> = MemFsEditor<EditorFile> & {
  register(options?: FormatEditorFeature): unknown;
};

/**
 * @experimental
 * Create the editor of a generator with the `formatEditor` feature: a format editor of `@yeoman/format-editor`, which
 * is a mem-fs-editor, with the editors of each feature registered in order, the last one registered for a pattern
 * used. The package, an optional peer dependency of yeoman-generator, is loaded by yeoman-generator at runtime, whatever
 * the package of the generator: a generator extending a class of another package, which gives the feature, works
 * without depending on it.
 */
export const createFormatEditor = <EditorFile extends MemFsEditorFile>(
  store: Store<EditorFile>,
  features: Array<FormatEditorFeature | undefined>,
): MemFsEditor<EditorFile> => {
  const require = createRequire(import.meta.url);
  let formatEditor: { createFormatEditor: (store: Store<EditorFile>) => FormatEditor<EditorFile> };
  try {
    formatEditor = require('@yeoman/format-editor') as typeof formatEditor;
  } catch (error) {
    throw new Error('The formatEditor feature needs the @yeoman/format-editor package', { cause: error });
  }

  const editor = formatEditor.createFormatEditor(store);
  for (const feature of features) {
    editor.register(feature);
  }

  return editor;
};
