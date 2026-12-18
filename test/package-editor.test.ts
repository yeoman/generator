import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'expect-node';
import Environment from 'yeoman-environment';
import helpers from 'yeoman-test';
import { TestAdapter } from '@yeoman/adapter/testing';
import Base from './utils.ts';
import type { BaseFeatures } from '../src/types.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const packagePath = path.join(fixtures, 'generator-format-editor');
const packageJson = JSON.parse(readFileSync(path.join(packagePath, 'package.json'), 'utf8')) as object;
const resolved = path.join(packagePath, 'generators/app/index.js');

describe('package editor', () => {
  let env: Environment;
  const create = (
    namespace: string,
    meta: object = { packagePath, getPackageJson: () => packageJson },
    features?: BaseFeatures,
  ) => new Base([], { namespace, env, resolved, _meta: { namespace, ...meta } } as any, features);

  beforeEach(async () => {
    await helpers.prepareTemporaryDir().run();
    env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
  });

  it('is shared by the generators of a package', () => {
    const app = create('format-editor:app');
    const other = create('format-editor:other');
    expect(other.fs).toBe(app.fs);
    expect(app.fs).toHaveProperty('registerRenderEditor');
  });

  it('is shared by the generators of a package without the formatEditor feature', () => {
    const meta = { packagePath: path.join(fixtures, 'generator-plain') };
    expect(create('plain:other', meta).fs).toBe(create('plain:app', meta).fs);
  });

  it('is not shared by the generators of other package paths', () => {
    const app = create('format-editor:app');
    const copy = create('format-editor:other', {
      packagePath: path.join(fixtures, 'copy'),
      getPackageJson: () => packageJson,
    });
    expect(copy.fs).not.toBe(app.fs);
  });

  it('is not shared without a package path', () => {
    const meta = { getPackageJson: () => packageJson };
    expect(create('format-editor:other', meta).fs).not.toBe(create('format-editor:app', meta).fs);
  });

  it('is shared by the generators of a package given the same formatEditor by their constructor', () => {
    const formatEditor = { renderEditors: {} };
    const app = create('format-editor:app', undefined, { formatEditor });
    const other = create('format-editor:other', undefined, { formatEditor });
    expect(other.fs).toBe(app.fs);
  });

  it('is one by formatEditor given to the constructor', () => {
    const formatEditor = { renderEditors: {} };
    const app = create('format-editor:app');
    const own = create('format-editor:other', undefined, { formatEditor });
    const another = create('format-editor:another', undefined, { formatEditor: { renderEditors: {} } });
    expect(own.fs).not.toBe(app.fs);
    expect(another.fs).not.toBe(own.fs);
    expect(another.fs).not.toBe(app.fs);
    expect(create('format-editor:third').fs).toBe(app.fs);
    expect(create('format-editor:fourth', undefined, { formatEditor }).fs).toBe(own.fs);
  });

  it('is not shared by environments', () => {
    const app = create('format-editor:app');
    env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
    const other = create('format-editor:app');
    expect(other.fs).not.toBe(app.fs);
    expect(other.fs.store).toBe(env.sharedFs);
  });
});
