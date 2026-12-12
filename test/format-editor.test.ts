import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'expect-node';
import { MemFsEditor } from 'mem-fs-editor';
import Environment from 'yeoman-environment';
import helpers from 'yeoman-test';
import { TestAdapter } from '@yeoman/adapter/testing';
import Base from './utils.ts';
import type { BaseFeatures } from '../src/types.js';
import type { FormatEditorFeature } from '../src/index.ts';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const readPackage = (name: string) => {
  const resolved = path.join(fixtures, name, 'generators/app/index.js');
  const packageJson = JSON.parse(readFileSync(path.join(fixtures, name, 'package.json'), 'utf8')) as object;
  /** The meta the environment gives, with the package.json of the generator package. */
  return { resolved, _meta: { namespace: 'format-editor:app', getPackageJson: () => packageJson } };
};

const formatEditorPackage = readPackage('generator-format-editor');

type FormatFs = MemFsEditor & { merge(filepath: string, value: unknown): void; parse(filepath: string): unknown };

describe('formatEditor feature', () => {
  let env: Environment;
  const create = (features?: BaseFeatures, options: object = formatEditorPackage) =>
    new Base([], { namespace: 'format-editor:app', env, ...options } as any, features);

  beforeEach(async () => {
    await helpers.prepareTemporaryDir().run();
    env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
  });

  it('gives a mem-fs-editor without the feature', () => {
    const gen = create(undefined, { ...formatEditorPackage, _meta: {} });
    expect(gen.fs).toBeInstanceOf(MemFsEditor);
    expect(gen.fs).not.toHaveProperty('registerRenderEditor');
  });

  it('gives a format editor, which is a mem-fs-editor of the shared store', () => {
    const gen = create();
    expect(gen.fs).toBeInstanceOf(MemFsEditor);
    expect(gen.fs).toHaveProperty('registerRenderEditor');
    expect(gen.fs.store).toBe(env.sharedFs);
  });

  it('renders the templates with the render editors, and the others as mem-fs-editor', async () => {
    const gen = create();
    gen.renderTemplate('*', '', { name: 'world' });
    await gen.renderTemplateAsync('hello.txt.ejs', 'async.txt', { name: 'async' });
    // `*.ejs`: the EJS format, with its options.
    expect(gen.readDestination('hello.txt')).toBe('Hello world <%= name %>\n');
    expect(gen.readDestination('async.txt')).toBe('Hello async <%= name %>\n');
    expect(gen.readDestination('shout.txt')).toBe('SHOUT world');
    // No render editor: mem-fs-editor.
    expect(gen.readDestination('plain.txt')).toBe('Plain world\n');
  });

  it('gives no context to the templates', () => {
    const gen = create({ templateContext: 'generator' });
    gen.renderTemplate('this.txt.ejs', 'this.txt');
    expect(gen.readDestination('this.txt')).toBe('Context undefined\n');
  });

  it('merges with the merge editors, JSON built in', () => {
    const fs = create().fs as FormatFs;
    fs.merge('app.properties', { a: '1' });
    fs.merge('app.properties', { b: '2' });
    fs.merge('config.json', { a: { b: 1 } });
    fs.merge('config.json', { a: { c: 2 } });
    expect(fs.read('app.properties')).toBe('a=1\nb=2\n');
    expect(fs.parse('app.properties')).toEqual({ a: '1', b: '2' });
    expect(fs.readJSON('config.json')).toEqual({ a: { b: 1, c: 2 } });
  });

  it('registers the editors of the constructor, then the ones of the features file over them', async () => {
    const options: unknown[] = [];
    const format = {
      render(_file: unknown, _data: unknown, renderOptions: unknown) {
        options.push(renderOptions);
        return { contents: 'rendered' };
      },
    };
    const merge = { merge: (_file: unknown, value: string) => value };
    const context = {};
    const gen = create({
      formatEditor: {
        renderEditors: { '*.upper': format, 'plain.*': format },
        mergeEditors: { '*.txt': merge, '*.properties': merge },
      },
    });
    gen.renderTemplate('*', '', { name: 'world' });
    await gen.renderTemplateAsync('plain.txt', 'b.txt', {}, { transformOptions: { context } as any });
    (gen.fs as FormatFs).merge('a.txt', 'merged');
    (gen.fs as FormatFs).merge('app.properties', { a: '1' });
    // The editors of the constructor, of the patterns the features file doesn't give.
    expect(gen.readDestination('plain.txt')).toBe('rendered');
    expect(gen.fs.read('a.txt')).toBe('merged');
    // No context, but the one of the transformOptions.
    expect(options).toEqual([{}, { context }]);
    // The editors of the features file, the ones of its patterns over the ones of the constructor.
    expect(gen.readDestination('hello.txt')).toBe('Hello world <%= name %>\n');
    expect(gen.readDestination('shout.txt')).toBe('SHOUT world');
    expect(gen.fs.read('app.properties')).toBe('a=1\n');
  });

  it('is a feature of a type of the package entry', () => {
    // A package declaring features gets a type it can name, as its declarations need.
    const formatEditor: FormatEditorFeature = { renderEditors: {} };
    const features: BaseFeatures = { formatEditor };
    expect(features.formatEditor).toBe(formatEditor);
  });

  it('is created without the file of the generator', () => {
    const gen = create({ formatEditor: {} }, { resolved: 'unknown' });
    expect(gen.fs).toHaveProperty('registerRenderEditor');
  });

  it('is created for a generator of a package without @yeoman/format-editor', () => {
    // A generator of another package extending a class which gives the feature: yeoman-generator loads the package.
    const resolved = path.join(os.tmpdir(), 'generator-without-format-editor/generators/app/index.js');
    const gen = create({ formatEditor: {} }, { resolved });
    expect(gen.fs).toHaveProperty('registerRenderEditor');
  });

  it('throws without the @yeoman/format-editor package', () => {
    const missing = new Error("Cannot find module '@yeoman/format-editor'");
    // The package is required when the editor is created: out of the require cache, its resolution fails.
    const require = createRequire(import.meta.url);
    const filename = require.resolve('@yeoman/format-editor');
    const cached = require.cache[filename];
    delete require.cache[filename];
    const hooks = registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === '@yeoman/format-editor') {
          throw missing;
        }

        return nextResolve(specifier, context);
      },
    });
    try {
      expect(() => create({ formatEditor: {} })).toThrow(
        expect.objectContaining({
          message: 'The formatEditor feature needs the @yeoman/format-editor package',
          cause: missing,
        }),
      );
    } finally {
      hooks.deregister();
      if (cached) {
        require.cache[filename] = cached;
      }
    }
  });
});
