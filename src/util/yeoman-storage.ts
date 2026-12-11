import assert from 'node:assert';
import { type Storage as FileStorage, type StorageFormat, createStorage } from '@yeoman/storage';
import sortKeys from 'sort-keys';
import type { Get } from 'type-fest';
import type { MemFsEditor } from 'mem-fs-editor';
import type { StorageTransform, StorageValue } from '../types.js';
import { escapeKey, get, merge, set, defaults as setDefaults, toPath } from './object.js';

export type YeomanStorageOptions = {
  name?: string;
  /**
   * Set true to treat name as a lodash path.
   */
  lodashPath?: boolean;
  /**
   * Set true to write sorted json. Unlike `Storage`, the whole file is sorted, not only the section of the storage.
   */
  sorted?: boolean;
  /**
   * Transform the content of the storage when reading it. This can be used to sanitize or modify the data before it is returned.
   */
  transform?: StorageTransform<Record<string, any>>;
  /**
   * The format of the file, JSON by default: the `parse`, `stringify` and `empty` of a merge format of
   * `@yeoman/format-editor`. `sorted` applies to the JSON format only.
   */
  format?: StorageFormat<Record<string, any>, any>;
};

const parseJson = ({ path, contents }: { path: string; contents: Buffer }): Record<string, any> => {
  let value: unknown;
  try {
    value = JSON.parse(contents.toString());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not parse JSON in file: ${path}. Detail: ${detail}`, { cause: error });
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} is not a valid Storage`);
  }

  return value as Record<string, any>;
};

// One object per format: the storages of a file share its value and its cache only with the same format.
const jsonFormat: StorageFormat<Record<string, any>> = {
  parse: parseJson,
  stringify: value => `${JSON.stringify(value, undefined, 2)}\n`,
};

const sortedJsonFormat: StorageFormat<Record<string, any>> = {
  parse: parseJson,
  stringify: value => `${JSON.stringify(sortKeys(value, { deep: true }), undefined, 2)}\n`,
};

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null;

/**
 * @experimental
 * The API of `Storage` on a storage of `@yeoman/storage`: the file of the mem-fs store is its value, parsed once after
 * each write, whoever writes it, and the objects read from it are proxies, so a change at any depth is written to the
 * file.
 *
 * It differs from `Storage`:
 * - the objects given by `get()` (without a transform), `getPath()` (without a transform), `set()` and `createProxy()`
 *   are proxies of the file: changing them writes the file, and they follow it when someone else writes it;
 * - `sorted` sorts the whole file, not only the section of the storage;
 * - the format is given by the `format` option, not by overriding `parseContent()`, `serializeContent()` and
 *   `defaultContent()`, and the cache options are not taken.
 *
 * @example
 * const config = new YeomanStorage('generator-foo', this.fs, this.destinationPath('.yo-rc.json'));
 * config.set('coffeescript', false);
 */
export class YeomanStorage<StorageRecord extends Record<string, any> = Record<string, any>> {
  readonly path: string;
  readonly name?: string;
  readonly fs: MemFsEditor;
  readonly lodashPath: boolean;
  readonly sorted: boolean;
  readonly #format?: StorageFormat<Record<string, any>, any>;
  readonly #transform?: StorageTransform<Record<string, any>>;
  /** The keys of the section of the storage in the file, none for the whole file. */
  readonly #sectionPath: PropertyKey[];
  /** The storage of the section, created at the first use: a storage of a section reads the file when created. */
  #sectionStorage?: FileStorage<StorageRecord, any>;
  /** The contents of the file when the storage was created, for `existed`. */
  readonly #initialContents: Buffer | null;
  #existed?: boolean;

  constructor(name: string | undefined, fs: MemFsEditor, configPath: string, options?: YeomanStorageOptions);
  constructor(fs: MemFsEditor, configPath: string, options?: YeomanStorageOptions);
  constructor(
    name: string | MemFsEditor | undefined,
    fs: MemFsEditor | string,
    configPath?: string | YeomanStorageOptions,
    options: YeomanStorageOptions = {},
  ) {
    let editor: MemFsEditor | undefined;
    let actualName: string | undefined;
    let actualConfigPath: string | undefined;
    let actualOptions: YeomanStorageOptions = options;

    if (typeof name === 'string') {
      actualName = name;
    } else if (typeof name === 'object') {
      editor = name;
    }

    if (typeof fs === 'string') {
      actualConfigPath = fs;
    } else {
      editor = fs;
    }

    if (typeof configPath === 'string') {
      actualConfigPath = configPath;
    } else if (typeof configPath === 'object') {
      actualOptions = configPath;
    }

    if (!editor) {
      throw new Error(`Check parameters`);
    }

    assert.ok(actualConfigPath, 'A config filepath is required to create a storage');

    this.path = actualConfigPath;
    this.name = actualName ?? actualOptions.name;
    this.fs = editor;
    this.lodashPath = actualOptions.lodashPath ?? false;
    this.sorted = actualOptions.sorted ?? false;
    this.#format = actualOptions.format;
    this.#transform = actualOptions.transform;

    this.#sectionPath = this.name ? (this.lodashPath ? toPath(this.name) : [this.name]) : [];
    this.#initialContents = (editor.store.get(this.path) as { contents?: Buffer | null }).contents ?? null;
  }

  get #storage(): FileStorage<StorageRecord, any> {
    if (!this.#sectionStorage) {
      // The format parses any object: the type of the values is the one the storage is given.
      const format = (this.#format ?? (this.sorted ? sortedJsonFormat : jsonFormat)) as StorageFormat<
        StorageRecord,
        any
      >;
      const file = createStorage<StorageRecord, any>(this.fs, this.path, { format });
      this.#sectionStorage = this.#sectionPath.length > 0 ? file.child<StorageRecord>(this.#sectionPath) : file;
    }

    return this.#sectionStorage;
  }

  /**
   * Whether the store had values when the storage was created.
   */
  get existed(): boolean {
    if (this.#existed === undefined) {
      const contents = this.#initialContents;
      const format = this.#format ?? jsonFormat;
      const file = contents ? format.parse!({ path: this.path, contents }) : (format.empty?.() ?? {});
      const section: unknown = this.#sectionPath.length > 0 ? get(file, this.#sectionPath) : file;
      this.#existed = isObject(section) && Object.keys(section).length > 0;
    }

    return this.#existed;
  }

  set existed(existed: boolean) {
    this.#existed = existed;
  }

  /**
   * Write the values of the storage, creating the file or the section when missing.
   */
  save(): void {
    this.#storage.merge({});
  }

  /**
   * Get a stored value
   * @param key  The key under which the value is stored.
   * @return The stored value. Any JSON valid type could be returned
   */
  get<const Key extends keyof StorageRecord>(key: Key, { raw }: { raw?: boolean } = {}): StorageRecord[Key] {
    if (raw) {
      return this.#storage.value[key];
    }

    return this.#transformed()[key];
  }

  /**
   * Get a stored value from a lodash path
   * @param path  The path under which the value is stored.
   * @return The stored value. Any JSON valid type could be returned
   */
  getPath<const KeyPath extends string>(path: KeyPath): Get<StorageRecord, KeyPath> {
    return get(this.#transformed(), path);
  }

  /**
   * Get all the stored values
   * @return key-value object, a copy
   */
  getAll(): StorageRecord {
    const snapshot = this.#storage.snapshot();
    return this.#transform ? (this.#transform(snapshot, this.name) as StorageRecord) : snapshot;
  }

  /**
   * Assign a key to a value and save.
   * @param key  The key under which the value is stored
   * @param val  Any valid JSON type value (String, Number, Array, Object).
   * @return val  Whatever was passed in as val.
   */
  set(value: Partial<StorageRecord>): StorageRecord;
  set<const Key extends keyof StorageRecord, const Value extends StorageRecord[Key]>(
    key: Key,
    value?: Value,
  ): Value | undefined;
  set(key: string | number | Partial<StorageRecord>, value?: StorageValue): StorageRecord | StorageValue | undefined {
    if (typeof key === 'object') {
      this.#change(store => Object.assign(store, key));
      return this.#storage.value;
    }

    if (typeof key === 'string' || typeof key === 'number') {
      this.#change(store => {
        (store as any)[key] = value;
      });
      return value;
    }

    throw new TypeError(`key not supported ${typeof key}`);
  }

  /**
   * Assign a lodash path to a value and save.
   * @param path  The key under which the value is stored
   * @param val  Any valid JSON type value (String, Number, Array, Object).
   * @return val  Whatever was passed in as val.
   */
  setPath<const KeyPath extends string>(path: KeyPath, value: Get<StorageValue, KeyPath>): Get<StorageValue, KeyPath> {
    assert.ok(typeof value !== 'function', "Storage value can't be a function");

    this.#change(store => set(store, path, value));
    return value;
  }

  /**
   * Delete a key from the store and save.
   * @param key  The key under which the value is stored.
   */
  delete(key: keyof StorageRecord): void {
    this.#change(store => {
      delete store[key];
    });
  }

  /**
   * Setup the store with defaults value and save.
   * If keys already exist, the initial value is kept.
   * @param defaults  Key-value object to store.
   * @return val  Returns the merged options.
   */
  defaults(defaults: Partial<StorageRecord>): StorageRecord {
    assert.ok(typeof defaults === 'object', 'Storage `defaults` method only accept objects');
    this.#change(store => setDefaults(store, defaults));
    return this.getAll();
  }

  /**
   * @param defaults  Key-value object to store.
   * @return val  Returns the merged object.
   */
  merge(source: Partial<StorageRecord>): StorageRecord {
    assert.ok(typeof source === 'object', 'Storage `merge` method only accept objects');
    // Merged like `Storage` does, the arrays by index, and not as `merge()` of `@yeoman/storage`, which replaces them.
    this.#change(store => merge(store, source));
    return this.getAll();
  }

  /**
   * Create a child storage.
   * @param path - relative path of the key to create a new storage.
   *                         Some paths need to be escaped. Eg: ["dotted.path"]
   * @return Returns a new storage.
   */
  createStorage<StoredType extends Record<any, any>>(path: string): YeomanStorage<StoredType>;
  createStorage<const KeyPath extends string>(path: KeyPath): YeomanStorage<Get<StorageRecord, KeyPath>>;
  createStorage(path: string): YeomanStorage<any> {
    // The name of a storage without lodashPath is a key, escaped in the path of its child.
    const childName = this.name ? `${this.lodashPath ? this.name : escapeKey(this.name)}.${path}` : path;
    const StorageClass = this.constructor as new (
      name: string,
      fs: MemFsEditor,
      configPath: string,
      options: YeomanStorageOptions,
    ) => YeomanStorage<any>;
    return new StorageClass(childName, this.fs, this.path, {
      lodashPath: true,
      transform: this.#transform,
      sorted: this.sorted,
      format: this.#format,
    });
  }

  /**
   * The values of the storage, as a proxy: a change at any depth is written to the file.
   * @return proxy.
   */
  createProxy(): StorageRecord {
    return this.#storage.value;
  }

  /**
   * Run a change of the values and write the file once, creating the file or the section when missing, as `Storage`
   * writes it on every change.
   */
  #change(callback: (store: StorageRecord) => void): void {
    this.#storage.batch(store => {
      callback(store);
      this.#storage.merge({});
    });
  }

  #transformed(): StorageRecord {
    if (this.#transform) {
      return this.#transform(this.#storage.snapshot(), this.name) as StorageRecord;
    }

    return this.#storage.value;
  }
}

export default YeomanStorage;
