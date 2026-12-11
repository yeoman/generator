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
const readPackage = (name: string) => {
  const resolved = path.join(fixtures, name, 'generators/app/index.js');
  const packageJson = JSON.parse(readFileSync(path.join(fixtures, name, 'package.json'), 'utf8')) as object;
  /** The meta the environment gives, with the package.json of the generator package. */
  return { resolved, _meta: { namespace: 'features-file:app', getPackageJson: () => packageJson } };
};

const featuresFilePackage = readPackage('generator-features-file');

describe('features file', () => {
  let env: Environment;
  const create = (features?: BaseFeatures, options: object = featuresFilePackage) =>
    new Base([], { namespace: 'features-file:app', env, ...options } as any, features);

  beforeEach(async () => {
    await helpers.prepareTemporaryDir().run();
    env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
  });

  it('gives the features of a function, called with the generator, and not the ones of the package.json', () => {
    const gen = create();
    expect(gen.features.allowTemplatesOutsideRoot).toBe(false);
    expect(gen.features.allowPackageTemplates).toBeUndefined();
    // `uniqueBy` identifies a generator, not a package.
    expect(gen.features.uniqueBy).toBeUndefined();
    // A feature which is not JSON, given the generator.
    expect((gen.features.customCommitTask as () => unknown)()).toBe(gen);
  });

  it('gives the features of an object', () => {
    expect(create(undefined, readPackage('generator-features-object')).features.unique).toBe('namespace');
  });

  it('is overridden by the features of the constructor', () => {
    expect(create({ allowTemplatesOutsideRoot: true }).features.allowTemplatesOutsideRoot).toBe(true);
  });

  it('is not loaded without the import of the package.json', () => {
    const gen = create(undefined, { ...featuresFilePackage, _meta: { getPackageJson: () => ({ imports: {} }) } });
    expect(gen.features.customCommitTask).toBeUndefined();
    expect(create(undefined, { ...featuresFilePackage, _meta: {} }).features.customCommitTask).toBeUndefined();
  });

  it('throws without the file of the generator', () => {
    expect(() => create(undefined, { ...featuresFilePackage, resolved: 'unknown' })).toThrow(
      'The #yeoman-features import needs the file of the generator, got unknown',
    );
  });

  it('throws for a default export which is not the features', () => {
    const _meta = { getPackageJson: () => ({ imports: { '#yeoman-features': './unknown.js' } }) };
    // The import is resolved by Node.js, with the package.json of the file: the features file of the package.
    expect(() => create(undefined, { ...featuresFilePackage, _meta })).not.toThrow();
    const resolved = path.join(fixtures, 'generator-features-invalid/generators/app/index.js');
    expect(() => create(undefined, { resolved, _meta })).toThrow(
      `The default export of #yeoman-features of ${resolved} must be the features, or a function returning them`,
    );
  });
});
