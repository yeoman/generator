import { createRequire } from 'node:module';
import path from 'node:path';

/** The import of the package.json of a generator package which gives its features file. */
export const FEATURES_IMPORT = '#yeoman-features';

/**
 * @experimental
 * The features of the features file of a generator package: the module its package.json gives as the
 * `#yeoman-features` import, loaded from the generator file with `require()`. Its default export is the features, or a
 * function called with the generator returning them. Undefined when the package.json has no such import.
 * Only the file of the package of the generator is loaded: the one of the package of an intermediate class, a class of
 * another package the generator extends, is not.
 */
export const loadFeaturesFile = <Features extends object>(
  generator: unknown,
  packageJson: { imports?: Record<string, unknown> } | undefined,
  generatorFile: string | undefined,
): Features | undefined => {
  if (packageJson?.imports?.[FEATURES_IMPORT] === undefined) {
    return undefined;
  }

  if (!generatorFile || !path.isAbsolute(generatorFile)) {
    throw new Error(`The ${FEATURES_IMPORT} import needs the file of the generator, got ${generatorFile}`);
  }

  const module = createRequire(generatorFile)(FEATURES_IMPORT) as { default?: unknown };
  const features =
    typeof module.default === 'function'
      ? (module.default as (generator: unknown) => unknown)(generator)
      : module.default;
  if (typeof features !== 'object' || features === null) {
    throw new Error(
      `The default export of ${FEATURES_IMPORT} of ${generatorFile} must be the features, or a function returning them`,
    );
  }

  return features as Features;
};
