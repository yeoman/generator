import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path, { dirname, join as pathJoin, resolve as pathResolve } from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import type * as Lodash from 'lodash-es';
import { satisfies as semverSatisfies, valid as semverValid } from 'semver';
import chalk from 'chalk';
import minimist from 'minimist';
import createDebug from 'debug';
import { type MemFsEditor, create as createMemFsEditor } from 'mem-fs-editor';
import { type YeomanNamespace, requireNamespace, toNamespace } from '@yeoman/namespace';
import type {
  BaseEnvironment,
  BaseGenerator as GeneratorApi,
  GeneratorMeta,
  Logger,
  QueuedAdapter,
} from '@yeoman/types';
import type { ArgumentSpec, BaseFeatures, BaseOptions, CliOptionSpec, PathOptions } from './types.js';
import type { PromptAnswers, PromptQuestion, PromptQuestions, QuestionRegistrationOptions } from './questions.js';
import Storage, { type StorageOptions } from './util/storage.ts';
import { escapeKey } from './util/object.ts';
import { prefillQuestions, storeAnswers } from './util/prompt-suggestion.ts';
import { DESTINATION_ROOT_CHANGE_EVENT, requiredEnvironmentVersion } from './constants.ts';
import { splitPathOptions } from './util/path-options.ts';
import { createFormatEditor } from './util/format-editor.ts';
import { loadFeaturesFile } from './util/features-file.ts';
import { GitGenerator } from './actions/user.ts';
import type { PackageJson } from 'type-fest';

type Environment = BaseEnvironment<QueuedAdapter>;

const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);
const require = createRequire(import.meta.url);

const EMPTY = '@@_YEOMAN_EMPTY_MARKER_@@';
/** The context of the environment with the editors of the packages, by package path, then by the formatEditor of the constructor. */
const PACKAGE_EDITORS_CONTEXT = 'yeoman-generator:package-editors';

type PathArguments = string[] | [...dest: string[], options: PathOptions];

/**
 * Split the trailing `PathOptions` object, when present, from the path parts.
 */
const splitPathArguments = (args: PathArguments): [dest: string[], options: PathOptions | undefined] => {
  const last = args.at(-1);
  if (last !== undefined && typeof last !== 'string') {
    return [args.slice(0, -1) as string[], last];
  }

  return [args as string[], undefined];
};

/**
 * Join path parts, resolving relative paths against the root and keeping absolute paths as is.
 */
const joinToRoot = (root: string, dest: string[]): string => {
  const filepath = path.join(...dest);
  return path.isAbsolute(filepath) ? filepath : path.join(root, filepath);
};

/**
 * Whether `filepath`, a path joined by `joinToRoot()`, is the root or starts with the root and a separator. A joined path
 * is normalized, so it is then inside the root, found without resolving both. An empty root is the cwd, which a path
 * starting with a separator is not always inside.
 */
const startsWithRoot = (root: string, filepath: string): boolean =>
  filepath === root || (root !== '' && filepath.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`));

/**
 * Whether `filepath`, a path joined by `joinToRoot()`, is the root itself or a descendant of it.
 */
const isInsideRoot = (root: string, filepath: string): boolean => {
  if (startsWithRoot(root, filepath)) {
    return true;
  }

  const relative = path.relative(path.resolve(root), path.resolve(filepath));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

const ENV_VER_WITH_VER_API = '2.9.0';

const packageJson: PackageJson = JSON.parse(readFileSync(pathJoin(_dirname, '../package.json'), 'utf8'));

export class BaseGenerator<
  ConfigType extends Record<any, any> = Record<any, any>,
  O extends BaseOptions = BaseOptions,
  F extends BaseFeatures = BaseFeatures,
  GeneratorConfigType extends Record<any, any> = Record<any, any>,
  InstanceConfigType extends Record<any, any> = Record<any, any>,
  GlobalConfigType extends Record<any, any> = Record<any, any>,
>
  extends GitGenerator
  implements Omit<GeneratorApi<O, F>, 'features'>
{
  readonly options: O;
  readonly _initOptions: O;
  readonly _args: string[];
  readonly _options!: Record<string, CliOptionSpec>;
  readonly _arguments!: ArgumentSpec[];
  readonly _prompts?: QuestionRegistrationOptions[];

  readonly _namespace: string;
  readonly _namespaceId?: YeomanNamespace;
  readonly resolved: string;
  description: string;
  contextRoot!: string;

  readonly _debug: createDebug.Debugger;

  readonly env: Environment;
  /**
   * The editor of the generator, on the shared store of the environment.
   *
   * @experimental The generators of a package, by the `packagePath` of their meta, share one editor in the environment
   * when their constructor gives them the same `formatEditor` object, or none: a method replaced on it is replaced for
   * every generator sharing it.
   */
  readonly fs!: MemFsEditor;
  readonly log!: Logger;
  /**
   * lodash, loaded at the first use: the lodash-es index imports every lodash-es module.
   * Throws with the `disableLodashProperty` feature.
   */
  get _(): typeof Lodash {
    if (this.features.disableLodashProperty) {
      throw new Error(
        `The generator ${this._namespace} does not provide lodash as _: the disableLodashProperty feature is set`,
      );
    }

    return require('lodash-es') as typeof Lodash;
  }

  #appname?: string;
  /**
   * The name of the application, the `determineAppname()` value at its first read.
   */
  get appname(): string {
    this.#appname ??= this.determineAppname();
    return this.#appname;
  }

  set appname(appname: string) {
    this.#appname = appname;
  }

  args!: string[];
  /** Generator metadata, provided by the environment. */
  _meta!: GeneratorMeta;
  /** @deprecated */
  arguments!: string[];
  _destinationRoot!: string;
  _contextMap?: Map<string, any>;
  _sourceRoot!: string;

  #generatorConfig?: Storage<GeneratorConfigType>;
  #instanceConfig?: Storage<InstanceConfigType>;
  /** The instance of the generator: the one of the namespace, else the argument with `unique: 'argument'`. */
  #instanceId?: string;

  /**
   * The storage of the generator in the config, created at its first read. Its key, `:<generator>`, keeps its dots.
   */
  get generatorConfig(): Storage<GeneratorConfigType> | undefined {
    if (!this.#generatorConfig && this._namespaceId?.generator) {
      this.#generatorConfig = this.config.createStorage(escapeKey(`:${this._namespaceId.generator}`));
    }

    return this.#generatorConfig;
  }

  set generatorConfig(generatorConfig: Storage<GeneratorConfigType> | undefined) {
    this.#generatorConfig = generatorConfig;
  }

  /**
   * The storage of the instance in the storage of the generator, created at its first read. Its key, `#<instance>`,
   * keeps its dots.
   */
  get instanceConfig(): Storage<InstanceConfigType> | undefined {
    if (!this.#instanceConfig && this.#instanceId) {
      this.#instanceConfig = this.generatorConfig?.createStorage(escapeKey(`#${this.#instanceId}`));
    }

    return this.#instanceConfig;
  }

  set instanceConfig(instanceConfig: Storage<InstanceConfigType> | undefined) {
    this.#instanceConfig = instanceConfig;
  }

  _config?: Storage<ConfigType>;
  _packageJson?: Storage<PackageJson>;

  #globalConfigStorage?: Storage<GlobalConfigType>;

  // If for some reason environment adds more queues, we should use or own for stability.
  static get queues() {
    return [
      'initializing',
      'prompting',
      'configuring',
      'default',
      'writing',
      'transform',
      'conflicts',
      'install',
      'end',
    ];
  }

  _running = false;
  /**
   * Custom features provided at initialization
   * @example
   * import Generator from 'yeoman-generator';
   *
   * export default class extends Generator {
   *   customFeatures = { foo: true };
   * };
   */
  readonly customFeatures!: F;
  /**
   * The features of the generator package: the ones of its features file (the `#yeoman-features` import of its
   * package.json), or without one `yeoman.features` of its package.json, given by the environment meta, without
   * `uniqueBy`, which identifies a generator, not a package.
   */
  readonly #packageFeatures!: F;
  readonly #features!: F;
  /** The features given by the `features` getter, until they change. */
  #featuresCache?: F;
  /** The `customFeatures` the cached features were merged with. */
  #featuresCacheCustomFeatures?: F;
  readonly yoGeneratorVersion: string = packageJson.version!;

  /**
   * @classdesc The `Generator` class provides the common API shared by all generators.
   * It define options, arguments, file, prompt, log, API, etc.
   *
   * It extends the classes of the `actions/` folder: the tasks, the file system, the help, the package.json, the
   * commands and the git user.
   *
   * Every generator should extend this base class.
   *
   * @param args           - Provide arguments at initialization
   * @param options          - Provide options at initialization
   * @param features         - Provide Generator features information
   *
   * @example
   * import Generator from 'yeoman-generator';
   * module.exports = class extends Generator {
   *   writing() {
   *     this.fs.write(this.destinationPath('index.js'), 'const foo = 1;');
   *   }
   * };
   */
  constructor(args?: string[], options?: BaseOptions, features?: BaseFeatures);
  constructor(args?: string | string[] | BaseOptions, options?: BaseOptions | BaseFeatures, features?: BaseFeatures) {
    super();

    args = typeof args === 'string' ? [args] : args;

    // Handle backward Compatibility
    let actualArgs: string[];
    let actualOptions: BaseOptions;
    let actualFeatures: BaseFeatures | undefined;
    if (typeof features === 'object') {
      actualArgs = args as string[];
      actualOptions = options as BaseOptions;
      actualFeatures = features as BaseFeatures;
    } else if (typeof args === 'object' && !Array.isArray(args)) {
      actualArgs = [];
      actualOptions = args as BaseOptions;
      actualFeatures = options as BaseFeatures;
    } else {
      actualArgs = args ?? [];
      actualOptions = options as BaseOptions;
    }

    const { env, ...generatorOptions } = actualOptions;

    // Load parameters
    this._meta = ((actualOptions as any)._meta ?? {}) as GeneratorMeta;
    this._args = actualArgs;
    this.options = generatorOptions as any;

    this.#features = { ...actualFeatures } as F;
    const generatorPackageJson = this._meta.getPackageJson?.<{
      imports?: Record<string, unknown>;
      yeoman?: { features?: BaseFeatures };
    }>();
    // With a features file, `yeoman.features` of the package.json is ignored: the package declares them in one place.
    const { uniqueBy: _uniqueBy, ...packageFeatures } =
      loadFeaturesFile<BaseFeatures>(this, generatorPackageJson, actualOptions.resolved) ??
      generatorPackageJson?.yeoman?.features ??
      {};
    this.#packageFeatures = packageFeatures as F;

    // Initialize properties
    if (!this.features.disableInGeneratorOptionsSupport) {
      this._options = {};
      this._arguments = [];
      this._prompts = [];
    }

    // Parse parameters
    this._initOptions = { ...actualOptions } as O;
    this._namespace = actualOptions.namespace;
    this._namespaceId = toNamespace(actualOptions.namespaceId ?? actualOptions.namespace);

    if (!this.features.disableInGeneratorOptionsSupport) {
      this.option('help', {
        type: Boolean,
        alias: 'h',
        description: "Print the generator's options and usage",
      });

      this.option('skip-cache', {
        type: Boolean,
        description: 'Do not remember prompt answers',
        default: false,
      });

      this.option('skip-install', {
        type: Boolean,
        description: 'Do not automatically install dependencies',
        default: false,
      });

      this.option('force-install', {
        type: Boolean,
        description: 'Fail on install dependencies error',
        default: false,
      });

      this.option('ask-answered', {
        type: Boolean,
        description: 'Show prompts for already configured options',
        default: false,
      });
    }

    this.env = env as any;

    this.resolved = actualOptions.resolved!;
    this.description = actualOptions.description ?? '';

    if (this.env) {
      // Determine the app root
      this.contextRoot = this.env.cwd;
      this.destinationRoot(this.options.destinationRoot ?? this.env.cwd);
      // Clear destionationRoot, _destinationRoot will take priority when composing, but not override passed options.
      delete this.options.destinationRoot;

      // The editors given to the constructor, as the ones of a class extended, then the ones of the generator package,
      // which replace them: the last one registered for a pattern is used.
      const formatEditors = [this.#features.formatEditor, this.#packageFeatures.formatEditor];
      const createEditor = () =>
        formatEditors.some(Boolean)
          ? (createFormatEditor(this.env.sharedFs, formatEditors) as MemFsEditor)
          : createMemFsEditor(this.env.sharedFs);
      // The generators of a package, by its path, share its editor in the environment when given the same formatEditor
      // by their constructor, the same object or none: the editor is the one of the package and of that feature.
      const { packagePath } = this._meta;
      if (packagePath && 'getContextMap' in this.env) {
        const packagesEditors: Map<string, Map<unknown, MemFsEditor>> = (this.env as any).getContextMap(
          PACKAGE_EDITORS_CONTEXT,
        );
        let packageEditors = packagesEditors.get(packagePath);
        if (!packageEditors) {
          packageEditors = new Map();
          packagesEditors.set(packagePath, packageEditors);
        }

        let editor = packageEditors.get(this.#features.formatEditor);
        if (!editor) {
          editor = createEditor();
          packageEditors.set(this.#features.formatEditor, editor);
        }

        this.fs = editor;
      } else {
        this.fs = createEditor();
      }
    }

    // Add convenience debug object
    this._debug = createDebug(this._namespace);

    // Ensure source/destination path, can be configured from subclasses
    // Used by help()
    this.sourceRoot(path.join(path.dirname(this.resolved), 'templates'));

    if (actualOptions.help) {
      return;
    }

    // The instance of the generator: the one of the namespace, else the argument with `unique: 'argument'`.
    const instanceId =
      this._namespaceId?.instanceId ??
      (this.features.unique === 'argument' && this._args.length === 1 ? this._args[0] : undefined);
    this.#instanceId = instanceId;

    const { unique, uniqueBy: givenUniqueBy } = this.features;
    if (unique && !givenUniqueBy) {
      let uniqueBy: string;
      if (unique === true || unique === 'namespace') {
        uniqueBy = this._namespace;
      } else if (unique === 'argument' && instanceId !== undefined) {
        const namespaceId = requireNamespace(this._namespace).with({ instanceId });
        uniqueBy = namespaceId.id;
      } else {
        throw new Error(
          `Error generating a uniqueBy value. Uniqueness '${unique}' not supported by '${this._namespace}'`,
        );
      }

      this.#features.uniqueBy = uniqueBy;
      this.#featuresCache = undefined;
    }

    if (!this.env) {
      throw new Error('This generator requires an environment.');
    }

    // Ensure the environment support features this yeoman-generator version require.
    if (!this.env.adapter || !this.env.sharedFs) {
      throw new Error("Current environment doesn't provides some necessary feature this generator needs.");
    }

    // Mirror the adapter log method on the generator.
    //
    // example:
    // this.log('foo');
    // this.log.error('bar');
    this.log = this.env.adapter.log;

    // The range of `engines['yeoman-environment']` of the package.json of the generator package overrides the required
    // version. Without the file of the generator, the lookup would find the package.json of the current folder.
    const packageJson = this.#rootGeneratorPackageJson(path.isAbsolute(this.resolved));
    this.checkEnvironmentVersion(
      packageJson?.engines?.['yeoman-environment'] ?? requiredEnvironmentVersion,
      this.options.skipCheckEnv ?? false,
    );
  }

  /**
   * Configure Generator behaviours.
   *
   * @param features
   * @param features.unique - Generates a uniqueBy id for the environment
   *                                    Accepts 'namespace' or 'true' for one instance by namespace
   *                                    Accepts 'argument' for one instance by namespace and 1 argument
   *
   */
  setFeatures(features: F) {
    Object.assign(this.#features, features);
    this.#featuresCache = undefined;
  }

  /**
   * The features of the generator: the ones given to the constructor or by `setFeatures()`, over `customFeatures`, over
   * the features file of the generator package (the `#yeoman-features` import of its package.json), or without one
   * `yeoman.features` of that package.json (read with the `getPackageJson()` of the meta given by the environment),
   * feature by feature.
   * `customFeatures`, a field of the class, is set after the constructor: the features read by the constructor
   * (`unique`, `disableInGeneratorOptionsSupport`, `customPriorities`) are the ones of the constructor over the ones of
   * the package: its features file and its package.json.
   * The same frozen object is given until `setFeatures()` or another `customFeatures` object changes the features.
   */
  get features(): F {
    const { customFeatures } = this;
    if (!this.#featuresCache || this.#featuresCacheCustomFeatures !== customFeatures) {
      this.#featuresCacheCustomFeatures = customFeatures;
      this.#featuresCache = Object.freeze({ ...this.#packageFeatures, ...customFeatures, ...this.#features });
    }

    return this.#featuresCache;
  }

  /**
   * Check the version of a package of the running environment, yeoman-environment by default.
   * @param version - the minimum version, or a semver range (prereleases included)
   * @param warning - warn instead of throwing when the version is not satisfied
   */
  checkEnvironmentVersion(version: string, warning?: boolean): boolean | undefined;
  checkEnvironmentVersion(packageDependency: string, version: string, warning?: boolean): boolean | undefined;
  checkEnvironmentVersion(packageDependency: string, version?: string | boolean, warning = false): boolean | undefined {
    let versionToCheck: string;
    if (typeof version === 'boolean' || version === undefined) {
      warning = version ?? false;
      versionToCheck = packageDependency ?? ENV_VER_WITH_VER_API;
      packageDependency = 'yeoman-environment';
    } else {
      versionToCheck = version;
    }

    // A version is the minimum version: `>=version`.
    const isVersion = semverValid(versionToCheck) !== null;
    const range = isVersion ? `>=${versionToCheck}` : versionToCheck;
    const satisfies = (currentVersion: string) => semverSatisfies(currentVersion, range, { includePrerelease: true });
    const required = isVersion ? `at least ${versionToCheck}` : versionToCheck;

    const returnError = (currentVersion: string) => {
      return new Error(
        `This generator (${this._namespace}) requires ${packageDependency} ${required}, current version is ${currentVersion}, try reinstalling latest version of 'yo' or use '--ignore-version-check' option`,
      );
    };

    if (!this.env.getVersion) {
      if (!this.options.ignoreVersionCheck && !warning) {
        throw returnError(`less than ${ENV_VER_WITH_VER_API}`);
      }

      console.warn(`It's not possible to check version with running Environment less than ${ENV_VER_WITH_VER_API}`);
      console.warn('Some features may be missing');
      if (satisfies('2.8.1')) {
        return undefined;
      }

      return false;
    }

    const runningVersion = this.env.getVersion(packageDependency);
    if (runningVersion !== undefined && satisfies(runningVersion)) {
      return true;
    }

    // Version cannot be checked
    if (runningVersion === undefined) {
      return true;
    }

    if (this.options.ignoreVersionCheck || warning) {
      console.warn(
        `Current ${packageDependency} is not compatible with current generator, ${isVersion ? 'min ' : ''}required: ${versionToCheck} current version: ${runningVersion}. Some features may be missing, try updating reinstalling 'yo'.`,
      );
      return false;
    }

    throw returnError(runningVersion);
  }

  /**
   * Convenience debug method
   *
   * @param parameters to be passed to debug
   */
  debug(formater: any, ...args: any[]) {
    this._debug(formater, ...args);
  }

  /**
   * Register stored config prompts and optional option alternative.
   *
   * @param questions - Inquirer question or questions.
   * @param questions.exportOption - Additional data to export this question as an option.
   * @param question.storage - Storage to store the answers.
   */
  registerConfigPrompts(questions: QuestionRegistrationOptions[]) {
    if (this.features.disableInGeneratorOptionsSupport) {
      throw new Error('Options are disabled in this generator by disableInGeneratorOptionsSupport feature.');
    }
    questions = Array.isArray(questions) ? questions : [questions];
    const getOptionTypeFromInquirerType = (type?: string) => {
      if (type === 'number') {
        return Number;
      }

      if (type === 'confirm') {
        return Boolean;
      }

      if (type === 'checkbox') {
        return Array;
      }

      return String;
    };

    for (const q of questions) {
      const question = { ...q };
      if (q.exportOption) {
        const option = typeof q.exportOption === 'boolean' ? {} : q.exportOption;
        this.option({
          name: q.name,
          type: getOptionTypeFromInquirerType(q.type),
          description: q.message as string,
          ...option,
          storage: q.storage ?? this.config,
        });
      }

      this._prompts!.push(question);
    }
  }

  /**
   * Prompt user to answer questions. The signature of this method is the same as {@link https://github.com/SBoudrias/Inquirer.js Inquirer.js}
   *
   * On top of the Inquirer.js API, you can provide a `{store: true}` property for
   * every question descriptor. When set to true, Yeoman will store/fetch the
   * user's answers as defaults.
   *
   * @param questions  Array of question descriptor objects. See {@link https://github.com/SBoudrias/Inquirer.js/blob/master/README.md Documentation}
   * @param questions.storage Storage object or name (generator property) to be used by the question to store/fetch the response.
   * @param storage Storage object or name (generator property) to be used by default to store/fetch responses.
   * @return prompt promise
   */
  async prompt<A extends PromptAnswers = PromptAnswers>(
    questions: PromptQuestions<A>,
    storage?: string | Storage<any>,
  ): Promise<A> {
    const storageForQuestion: Record<string, Storage> = {};

    // Copies of the questions and of their choices: their defaults, their askAnswered and their checked choices are set
    // for this prompt only.
    const arrayQuestions = (Array.isArray(questions) ? questions : [questions]).map(question => {
      const { choices } = question as { choices?: unknown };
      return {
        ...question,
        ...(Array.isArray(choices) && {
          choices: choices.map(choice => (typeof choice === 'object' && choice !== null ? { ...choice } : choice)),
        }),
      } as PromptQuestion<A>;
    });

    const getAnswerFromStorage = (question: PromptQuestion<A>): undefined | [string, any] => {
      const questionRef = question.storage ?? storage;
      const questionStorage: Storage | undefined =
        typeof questionRef === 'string' ? ((this as any)[questionRef] as Storage) : questionRef;

      if (questionStorage) {
        const { name } = question;
        storageForQuestion[name] = questionStorage;
        const value = questionStorage.getPath(name);
        if (value !== undefined) {
          question.default = (answers: Record<string, any>) => answers[name];
          return [name, value as any];
        }
      }

      return undefined;
    };

    // Shows the prompt even if the answer already exists.
    for (const question of arrayQuestions) {
      if (question.askAnswered === undefined) {
        question.askAnswered = this.options.askAnswered === true;
      }
    }

    // Local config defaults take precedence over the global ones.
    const globalConfig = this.#globalConfig;
    questions = prefillQuestions(
      this.config,
      globalConfig ? prefillQuestions(globalConfig, arrayQuestions) : arrayQuestions,
    );

    const initialAnswers: A = Object.fromEntries(
      questions.map(question => getAnswerFromStorage(question)).filter(Boolean) as Array<[string, any]>,
    ) as A;
    const answers = await this.env.adapter.prompt(questions, initialAnswers);

    for (const [name, questionStorage] of Object.entries(storageForQuestion)) {
      const answer: any = answers[name] === undefined ? null : answers[name];
      questionStorage.setPath(name, answer);
    }

    if (!this.options.skipCache) {
      if (globalConfig) {
        storeAnswers(globalConfig, questions, answers, false);
      }
      if (!this.options.skipLocalCache) {
        storeAnswers(this.config, questions, answers, true);
      }
    }

    return answers;
  }

  /**
   * Adds an option to the set of generator expected options, only used to
   * generate generator usage. By default, generators get all the cli options
   * parsed by nopt as a `this.options` hash object.
   *
   * @param name - Option name
   * @param config - Option options
   * @param config.type - Either Boolean, String or Number
   * @param config.description - Description for the option
   * @param config.default - Default value
   * @param config.alias - Option name alias (example `-h` and --help`)
   * @param config.hide - Boolean whether to hide from help
   * @param config.storage - Storage to persist the option
   * @return This generator
   */
  option(name: string | CliOptionSpec | CliOptionSpec[], config?: Partial<Omit<CliOptionSpec, 'name'>>) {
    if (this.features.disableInGeneratorOptionsSupport) {
      throw new Error('Options are disabled in this generator by disableInGeneratorOptionsSupport feature.');
    }
    if (Array.isArray(name)) {
      for (const option of name) {
        this.option(option);
      }

      return;
    }

    const spec: CliOptionSpec =
      typeof name === 'object'
        ? name
        : { hide: false, type: Boolean, description: `Description for ${name}`, ...config, name };
    const specName = spec.name;

    // Check whether boolean option is invalid (starts with no-)
    const boolOptionRegex = /^no-/;
    if (spec.type === Boolean && specName.startsWith('no-')) {
      const simpleName = specName.replace(boolOptionRegex, '');
      throw new Error(
        [
          `Option name ${chalk.yellow(specName)} cannot start with ${chalk.red('no-')}\n`,
          `Option name prefixed by ${chalk.yellow('--no')} are parsed as implicit`,
          ` boolean. To use ${chalk.yellow(`--${specName}`)} as an option, use\n`,
          chalk.cyan(`  this.option('${simpleName}', {type: Boolean})`),
        ].join(''),
      );
    }

    if (!this._options[specName]) {
      this._options[specName] = spec;
    }

    if (!this.features.skipParseOptions) {
      this.parseOptions();
    }

    const { storage } = spec;
    if (storage && (this.options as Record<string, any>)[specName] !== undefined) {
      const storageObject: Storage = typeof storage === 'string' ? (this as Record<string, any>)[storage] : storage;
      storageObject.set(specName, (this.options as Record<string, any>)[specName]);
    }

    return this;
  }

  /**
   * Adds an argument to the class and creates an attribute getter for it.
   *
   * Arguments are different from options in several aspects. The first one
   * is how they are parsed from the command line, arguments are retrieved
   * based on their position.
   *
   * Besides, arguments are used inside your code as a property (`this.argument`),
   * while options are all kept in a hash (`this.options`).
   *
   *
   * @param name - Argument name
   * @param config - Argument options
   * @return This generator
   */
  argument(name: string, config: Partial<ArgumentSpec> = {}) {
    if (this.features.disableInGeneratorOptionsSupport) {
      throw new Error('Options are disabled in this generator by disableInGeneratorOptionsSupport feature.');
    }
    // Alias default to defaults for backward compatibility.
    if ('defaults' in config) {
      config.default = config.defaults;
    }

    this._arguments!.push({
      name,
      required: config.default === null || config.default === undefined,
      type: String,
      ...config,
    });

    if (!this.features.skipParseOptions) {
      this.parseOptions();
    }

    return this;
  }

  parseOptions() {
    if (this.features.disableInGeneratorOptionsSupport) {
      throw new Error('Options are disabled in this generator by disableInGeneratorOptionsSupport feature.');
    }
    const booleans: string[] = [];
    const strings: string[] = [];
    const alias: Record<string, string> = {};
    const defaults: Record<string, any> = {};

    for (const option of Object.values(this._options)) {
      if (option.type === Boolean) {
        booleans.push(option.name);
        if (!('default' in option) && !option.required) {
          defaults[option.name] = EMPTY;
        }
      } else {
        strings.push(option.name);
      }

      if (option.alias) {
        alias[option.alias] = option.name;
      }

      // Only apply default values if we don't already have a value injected from
      // the runner
      if (option.name in this._initOptions) {
        defaults[option.name] = (this._initOptions as any)[option.name];
      } else if (option.alias && option.alias in this._initOptions) {
        defaults[option.name] = (this._initOptions as any)[option.alias];
      } else if ('default' in option) {
        defaults[option.name] = option.default;
      }
    }

    const parsedOptions = minimist(this._args, { boolean: booleans, string: strings, alias, default: defaults });

    // Parse options to the desired type
    for (const [name, option] of Object.entries(parsedOptions)) {
      // Manually set value as undefined if it should be.
      if (option === EMPTY) {
        delete parsedOptions[name];
      } else if (this._options[name] && option !== undefined) {
        parsedOptions[name] = this._options[name].type(option);
      }
    }

    // Parse positional arguments to valid options
    for (const [index, config] of this._arguments.entries()) {
      let value: any;
      if (index >= parsedOptions._.length) {
        if (config.name in this._initOptions) {
          value = (this._initOptions as any)[config.name];
        } else if ('default' in config) {
          value = config.default;
        } else {
          continue;
        }
      } else if (config.type === Array) {
        value = parsedOptions._.slice(index);
      } else {
        value = config.type(parsedOptions._[index] as any);
      }

      parsedOptions[config.name] = value;
    }

    // Make the parsed options available to the instance
    Object.assign(this.options, parsedOptions);
    this.args = parsedOptions._;
    this.arguments = parsedOptions._;

    // Make sure required args are all present
    this.checkRequiredArgs();
  }

  checkRequiredArgs() {
    if (this.features.disableInGeneratorOptionsSupport) {
      throw new Error('Options are disabled in this generator by disableInGeneratorOptionsSupport feature.');
    }
    // If the help option was provided, we don't want to check for required
    // arguments, since we're only going to print the help message anyway.
    if (this.options.help) {
      return;
    }

    // Bail early if it's not possible to have a missing required arg
    if (this.args.length > this._arguments.length) {
      return;
    }

    for (const [position, config] of this._arguments.entries()) {
      // If the help option was not provided, check whether the argument was
      // required, and whether a value was provided.
      if (config.required && position >= this.args.length) {
        throw new Error(`Did not provide required argument ${chalk.bold(config.name)}!`);
      }
    }
  }

  /**
   * Metadata attached to the files written through the fs helpers (`writeDestination`, `writeDestinationJSON`,
   * `copyTemplate`, `copyTemplateAsync`, `copyDestination`, `renderTemplate`, `renderTemplateAsync`, ...).
   * It is stored as `file.editorMetadata` by mem-fs-editor and stays available to commit transforms.
   * Override to attach metadata, a `metadata` option passed to the helper takes precedence over it.
   */
  get editorMetadata(): Record<string, unknown> | undefined {
    return undefined;
  }

  /**
   * Generator config Storage.
   */
  get config(): Storage<ConfigType> {
    if (!this._config) {
      this._config = this._getStorage<ConfigType>();
    }

    return this._config;
  }

  /**
   * Global config Storage resolved to `~/.yo-rc-global.json`, undefined when the `skipGlobalConfig` option is set.
   */
  get #globalConfig(): Storage<GlobalConfigType> | undefined {
    if (this.options.skipGlobalConfig) {
      return undefined;
    }

    if (!this.#globalConfigStorage) {
      this.#globalConfigStorage = this._getGlobalStorage();
    }

    return this.#globalConfigStorage;
  }

  /**
   * Global config Storage resolved to `~/.yo-rc-global.json`.
   * Falls back to the local config when the `skipGlobalConfig` option is set.
   *
   * @todo Next major, return undefined instead of falling back to the local config when the `skipGlobalConfig` option is set.
   */
  get _globalConfig(): Storage<GlobalConfigType> {
    // The global config is rarely used, fall back to the local config instead of touching the global file.
    return this.#globalConfig ?? (this.config as unknown as Storage<GlobalConfigType>);
  }

  /**
   * Package.json Storage resolved to `this.destinationPath('package.json')`.
   *
   * Environment watches for package.json changes at `this.env.cwd`, and triggers an package manager install if it has been committed to disk.
   * If package.json is at a different folder, like a changed generator root, propagate it to the Environment like `this.env.cwd = this.destinationPath()`.
   *
   * @example
   * this.packageJson.merge({
   *   scripts: {
   *     start: 'webpack --serve',
   *   },
   *   dependencies: {
   *     ...
   *   },
   *   peerDependencies: {
   *     ...
   *   },
   * });
   */
  get packageJson(): Storage<PackageJson> {
    if (!this._packageJson) {
      this._packageJson = this.createStorage('package.json');
    }

    return this._packageJson;
  }

  /**
   * Runs the generator, scheduling prototype methods on a run queue. Method names
   * will determine the order each method is run. Methods without special names
   * will run in the default queue.
   *
   * Any method named `constructor` and any methods prefixed by a `_` won't be scheduled.
   *
   * @return Resolved once the process finish
   */
  async run() {
    return this.env.runGenerator(this);
  }

  /**
   * Determine the root generator name (the one who's extending Generator).
   * @return The name of the root generator
   */
  rootGeneratorName() {
    if (this.features.rootGeneratorNameFromNamespace && this._namespaceId) {
      return this._namespaceId.generatorHint;
    }

    return this.#rootGeneratorPackageJson()?.name ?? '*';
  }

  /**
   * Determine the root generator version (the one who's extending Generator).
   * @return The version of the root generator
   */
  rootGeneratorVersion() {
    return this.#rootGeneratorPackageJson()?.version ?? '0.0.0';
  }

  /**
   * The root generator's package.json.
   *
   * Uses `meta.getPackageJson` when provided by the environment (parsed once per package and cached by the environment).
   * Otherwise, when the generator package's path is provided through meta, read its package.json directly.
   * Otherwise (legacy environments, stubs, direct instantiation) look the package.json up from the resolved path,
   * keeping only `name`, `version` and `engines`. A package.json of a folder inside the package, like
   * `{ "type": "module" }` of a `dist` folder, has neither name nor version and is skipped.
   * @param lookup - look the package.json up from the resolved path without the meta
   */
  #rootGeneratorPackageJson(lookup = true): Pick<PackageJson, 'name' | 'version' | 'engines'> | undefined {
    const packageJson = (this as any)._meta?.getPackageJson?.();
    if (packageJson || !lookup) {
      return packageJson as PackageJson | undefined;
    }

    // Each folder from the resolved path up to the root, the root included.
    let parent = path.resolve(this.resolved);
    let folder: string;
    do {
      folder = parent;
      const filePath = pathJoin(folder, 'package.json');
      if (statSync(filePath, { throwIfNoEntry: false })?.isFile()) {
        const { name, version, engines } = JSON.parse(readFileSync(filePath, 'utf8')) as PackageJson;
        if (name || version) {
          return { name, version, engines };
        }
      }

      parent = dirname(folder);
    } while (parent !== folder);

    return undefined;
  }

  /**
   * Return a storage instance.
   * @param storePath  The path of the json file, relative to the destination root
   * @param options storage options or the storage name, `allowOutsideRoot` allows a store path outside the destination root
   */
  createStorage<StoredType extends Record<any, any> = Record<any, any>>(
    storePath: string,
    options?: string | (StorageOptions & PathOptions),
  ): Storage<StoredType>;
  createStorage(storePath: string, options?: string | (StorageOptions & PathOptions)): Storage<Record<string, any>> {
    if (typeof options === 'string') {
      options = { name: options };
    }

    const [pathOptions, storageOptions] = splitPathOptions(options);
    return new Storage(this.fs, this.destinationPath(storePath, pathOptions), storageOptions);
  }

  /**
   * Return a storage instance.
   * @param rootName The rootName in which is stored inside .yo-rc.json
   * @param options Storage options
   * @return Generator storage
   */
  _getStorage<StoredType extends Record<any, any> = Record<any, any>>(
    rootName: string | StorageOptions = this.rootGeneratorName(),
    options: StorageOptions = {},
  ): Storage<StoredType> {
    if (typeof rootName === 'object') {
      options = rootName;
      rootName = this.rootGeneratorName();
    }

    return this.createStorage<StoredType>('.yo-rc.json', {
      // The features of the generator, customFeatures included once the constructor has returned.
      transform: this.features.configTransform,
      ...options,
      name: rootName,
    });
  }

  /**
   * Setup a globalConfig storage instance.
   * @return Global config storage
   */
  _getGlobalStorage(): Storage<GlobalConfigType> {
    // When localConfigOnly === true simulate a globalConfig at local dir
    const globalStorageDir = this.options.localConfigOnly ? this.destinationRoot() : os.homedir();
    const storePath = path.join(globalStorageDir, '.yo-rc-global.json');
    const storeName = `${this.rootGeneratorName()}:${this.rootGeneratorVersion()}`;
    // The global storage lives outside the destination root by design.
    return this.createStorage(storePath, {
      transform: this.features.configTransform,
      name: storeName,
      allowOutsideRoot: true,
    });
  }

  /**
   * Change the generator destination root directory.
   * This path is used to find storage, when using a file system helper method (like
   * `this.write` and `this.copy`)
   * @param rootPath new destination root path, a relative one is resolved against the cwd of the environment
   * @return destination root path
   */
  destinationRoot(rootPath?: string) {
    if (typeof rootPath === 'string') {
      this._destinationRoot = pathResolve(this.env.cwd, rootPath);
      if ('getContextMap' in this.env) {
        this._contextMap = (this.env as any).getContextMap(this._destinationRoot);
      }

      this.emit(DESTINATION_ROOT_CHANGE_EVENT, this._destinationRoot);
      // Reset the storage
      this._config = undefined;
      // Reset packageJson
      this._packageJson = undefined;
      // Reset globalConfig, its path depends on destinationRoot when localConfigOnly is set
      this.#globalConfigStorage = undefined;
      // Reset the storages of the generator and of the instance, children of the config
      this.#generatorConfig = undefined;
      this.#instanceConfig = undefined;
    }

    return this._destinationRoot || this.env.cwd;
  }

  /**
   * Get or change the generator source root directory.
   * This path is used by multiples file system methods like (`this.read` and `this.copy`)
   * @param rootPath new source root path, a relative one is resolved against the cwd of the environment
   */
  sourceRoot(rootPath?: string): string {
    if (typeof rootPath === 'string') {
      // A generator created for its help may have no environment.
      this._sourceRoot = pathResolve(this.env?.cwd ?? '', rootPath);
    }

    return this._sourceRoot;
  }

  /**
   * Whether `filepath` is inside the generator package, when the `allowPackageTemplates` feature is enabled.
   * The package root is the `packagePath` from the meta provided by the environment, when not provided the feature is ignored.
   */
  #isPackageTemplate(filepath: string): boolean {
    if (!this.features.allowPackageTemplates) {
      return false;
    }

    const packageRoot = this._meta?.packagePath;
    return packageRoot ? isInsideRoot(packageRoot, filepath) : false;
  }

  /**
   * Join a path to the source root.
   * Throws if the resulting path is not inside the source root, unless the `allowTemplatesOutsideRoot` feature,
   * the `allowPackageTemplates` feature (for paths inside the generator package) or the `allowOutsideRoot` option is enabled.
   * @param dest - path parts, optionally followed by a `PathOptions` object
   * @return joined path
   */
  templatePath(...dest: string[]): string;
  templatePath(...args: [...dest: string[], options: PathOptions]): string;
  templatePath(...args: PathArguments): string {
    const [dest, options] = splitPathArguments(args);
    const root = this.sourceRoot();
    const filepath = joinToRoot(root, dest);
    // A path that starts with the root is inside it: the option and the features, which allow a path outside the root,
    // are read only for the other paths.
    if (startsWithRoot(root, filepath)) {
      return filepath;
    }

    // The per call option takes precedence over the features.
    const allowOutsideRoot = options?.allowOutsideRoot ?? this.features.allowTemplatesOutsideRoot;
    if (!allowOutsideRoot && !isInsideRoot(root, filepath)) {
      const allowed = options?.allowOutsideRoot ?? this.#isPackageTemplate(filepath);
      if (!allowed) {
        throw new Error(
          `templatePath() resolved '${filepath}' outside the source root '${root}'. Pass a path inside the root, enable the 'allowTemplatesOutsideRoot' feature, enable the 'allowPackageTemplates' feature for a path inside the generator package, or pass the '{ allowOutsideRoot: true }' option.`,
        );
      }
    }

    return filepath;
  }

  /**
   * Join a path to the destination root.
   * Throws if the resulting path is not inside the destination root, unless the `allowDestinationOutsideRoot` feature or the `allowOutsideRoot` option is enabled.
   * @param dest - path parts, optionally followed by a `PathOptions` object
   * @return joined path
   */
  destinationPath(...dest: string[]): string;
  destinationPath(...args: [...dest: string[], options: PathOptions]): string;
  destinationPath(...args: PathArguments): string {
    const [dest, options] = splitPathArguments(args);
    const root = this.destinationRoot();
    const filepath = joinToRoot(root, dest);
    // A path that starts with the root is inside it: the option and the feature are read only for the other paths.
    if (startsWithRoot(root, filepath)) {
      return filepath;
    }

    if (!(options?.allowOutsideRoot ?? this.features.allowDestinationOutsideRoot) && !isInsideRoot(root, filepath)) {
      throw new Error(
        `destinationPath() resolved '${filepath}' outside the destination root '${root}'. Pass a path inside the root, enable the 'allowDestinationOutsideRoot' feature, or pass the '{ allowOutsideRoot: true }' option.`,
      );
    }

    return filepath;
  }

  /**
   * Determines the name of the application.
   *
   * First checks for name in bower.json.
   * Then checks for name in package.json.
   * Finally defaults to the name of the current directory.
   * @return The name of the application
   */
  determineAppname(): string {
    const appName: string = this.packageJson.get('name') ?? path.basename(this.destinationRoot());
    return appName.replaceAll(/[^\s\w]+?/g, ' ');
  }

  /**
   * @experimental
   * Get a value from the context map.
   * Fallback to factory function if the value is not set.
   */
  getContextData<const T = any>(
    context: string | { context: string; key: string },
    opts: { replacement?: T } | { override?: T } | { factory?: () => T } = {},
  ): T {
    if (!('getContextMap' in this.env)) {
      throw new Error('getContextMap is not implemented in the environment');
    }

    const key = typeof context === 'string' ? context : context.key;
    const map: Map<string, any> =
      typeof context === 'object' ? (this.env as any).getContextMap(context.context) : this._contextMap;

    const value = map.get(key);
    if ('replacement' in opts) {
      map.set(key, opts.replacement);
      return value;
    }
    if ('override' in opts) {
      map.set(key, opts.override);
      return value;
    }

    if (map.has(key)) {
      return value;
    }

    if ('factory' in opts && opts.factory) {
      const value = opts.factory();
      map.set(key, value);
      return value;
    }

    throw new Error(`Context data ${key} not found and no factory provided`);
  }
}

export default BaseGenerator;
