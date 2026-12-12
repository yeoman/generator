import assert from 'node:assert';
import { type Storage as FileStorage, type StorageFormat, createStorage } from '@yeoman/storage';
import sortKeys from 'sort-keys';
import type { Get } from 'type-fest';
import type { MemFsEditor } from 'mem-fs-editor';
import type { StorageTransform, StorageValue } from '../types.js';
import { escapeKey, get, merge, set, defaults as setDefaults, toPath } from './object.ts';

/**
 * Proxy handler for Storage
 */
const proxyHandler: ProxyHandler<Storage> = {
  get(storage: Storage, property: string, _receiver: any): StorageValue {
    return storage.get(property, { raw: true });
  },
  set(storage: Storage, property: string, value: any, _receiver: any): boolean {
    if (typeof property === 'string') {
      storage.set(property, value);
      return true;
    }

    return false;
  },
  deleteProperty(storage: Storage, property: string | symbol): boolean {
    if (typeof property === 'string') {
      storage.delete(property);
      return true;
    }

    return false;
  },
  ownKeys(storage: Storage) {
    return Reflect.ownKeys(storage._store);
  },
  has(storage: Storage, prop: string) {
    return storage.get(prop, { raw: true }) !== undefined;
  },
  getOwnPropertyDescriptor(storage: Storage, key: string): PropertyDescriptor {
    return {
      get: () => this.get!(storage, key, null),
      enumerable: true,
      configurable: true,
    };
  },
};

export type StorageOptions = {
  name?: string;
  /**
   * Set true to treat name as a lodash path.
   */
  lodashPath?: boolean;
  /**
   * @deprecated Has no effect: the file is parsed once after each write, whoever writes it.
   */
  disableCache?: boolean;
  /**
   * @deprecated Has no effect: the file is parsed once after each write, whoever writes it.
   */
  disableCacheByFile?: boolean;
  /**
   * Set true to write sorted json: the whole file is sorted.
   */
  sorted?: boolean;
  /**
   * Transform the content of the storage when reading it. This can be used to sanitize or modify the data before it is returned.
   */
  transform?: StorageTransform<Record<string, any>>;
  /**
   * The format of the file, JSON by default: the `parse`, `stringify` and `empty` of a merge format of
   * `@yeoman/format-editor`. Takes the place of `parseContent()`, `serializeContent()` and `defaultContent()`, and of
   * `sorted`.
   */
  format?: StorageFormat<Record<string, any>, any>;
};

const toObject = (value: unknown, path: string): Record<string, any> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} is not a valid Storage`);
  }

  return value as Record<string, any>;
};

const parseJson = (contents: string, path: string): unknown => {
  try {
    return JSON.parse(contents);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not parse JSON in file: ${path}. Detail: ${detail}`, { cause: error });
  }
};

// One object per format: the storages of a file share its value and its cache only with the same format.
const jsonFormat: StorageFormat<Record<string, any>> = {
  parse: ({ path, contents }) => toObject(parseJson(contents.toString(), path), path),
  stringify: value => `${JSON.stringify(value, undefined, 2)}\n`,
};

const sortedJsonFormat: StorageFormat<Record<string, any>> = {
  parse: jsonFormat.parse,
  stringify: value => `${JSON.stringify(sortKeys(value, { deep: true }), undefined, 2)}\n`,
};

/**
 * Storage instances handle a json file where Generator authors can store data, on a storage of `@yeoman/storage`:
 * the file of the mem-fs store is its value, parsed once after each write, whoever writes it.
 *
 * The `Generator` class instantiate the storage named `config` by default.
 *
 * Another format is the `format` option, or a subclass overriding `parseContent()`, `serializeContent()` and
 * `defaultContent()`.
 *
 * @constructor
 * @param name     The name of the new storage (this is a namespace)
 * @param fs  A mem-fs editor instance
 * @param configPath The filepath used as a storage.
 *
 * @example
 * class extend Generator {
 *   writing: function() {
 *     this.config.set('coffeescript', false);
 *   }
 * }
 */
class Storage<StorageRecord extends Record<string, any> = Record<string, any>> {
  path: string;
  name?: string;
  fs: MemFsEditor;
  indent: number;
  lodashPath: boolean;
  /**
   * @deprecated Has no effect: the file is parsed once after each write, whoever writes it.
   */
  disableCache: boolean;
  /**
   * @deprecated Has no effect: the file is parsed once after each write, whoever writes it.
   */
  disableCacheByFile: boolean;
  sorted: boolean;
  /** The contents of the storage file when the storage was created, for `existed`. */
  readonly #initialContents: Buffer | null;
  #existed?: boolean;
  readonly #formatOption?: StorageFormat<Record<string, any>, any>;
  #fileFormat?: StorageFormat<Record<string, any>, any>;
  /** The indent the format was chosen with: another one chooses it again. */
  #fileFormatIndent?: number;
  /**
   * The storage of the section, created at the first use, after the fields of a subclass are set: a storage of a
   * section reads the file when created. The objects read from it are its raw ones, plain objects whose changes are
   * written at the next write, by the methods of this class.
   */
  #sectionStorage?: FileStorage<StorageRecord, any>;
  private transform?: StorageTransform<Record<string, any>>;

  constructor(name: string | undefined, fs: MemFsEditor, configPath: string, options?: StorageOptions);
  constructor(fs: MemFsEditor, configPath: string, options?: StorageOptions);
  constructor(
    name: string | MemFsEditor | undefined,
    fs: MemFsEditor | string,
    configPath?: string | StorageOptions,
    options: StorageOptions = {},
  ) {
    let editor: MemFsEditor | undefined;
    let actualName: string | undefined;
    let actualConfigPath: string | undefined;
    let actualOptions: StorageOptions = options;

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
    this.indent = 2;
    this.lodashPath = actualOptions.lodashPath ?? false;
    this.disableCache = actualOptions.disableCache ?? false;
    this.disableCacheByFile = actualOptions.disableCacheByFile ?? false;
    this.sorted = actualOptions.sorted ?? false;
    this.transform = actualOptions.transform;
    this.#formatOption = actualOptions.format;

    this.#initialContents = (editor.store.get(this.path) as { contents?: Buffer | null }).contents ?? null;
  }

  /**
   * The format of the file: the `format` option, the JSON format, or the methods of a subclass of another format.
   */
  get #format(): StorageFormat<Record<string, any>, any> {
    if (!this.#fileFormat || this.#fileFormatIndent !== this.indent) {
      this.#fileFormatIndent = this.indent;
      this.#sectionStorage = undefined;
      const proto = Storage.prototype;
      if (this.#formatOption) {
        this.#fileFormat = this.#formatOption;
      } else if (
        this.parseContent === proto.parseContent &&
        this.serializeContent === proto.serializeContent &&
        this.defaultContent === proto.defaultContent &&
        this.indent === 2
      ) {
        this.#fileFormat = this.sorted ? sortedJsonFormat : jsonFormat;
      } else {
        // The format of this storage only: its storages share the file, and see the writes of each other.
        this.#fileFormat = {
          parse: ({ contents }) => toObject(this.parseContent(contents.toString()), this.path),
          stringify: value => this.serializeContent(this.sorted ? sortKeys(value, { deep: true }) : value),
          empty: () => toObject(this.defaultContent(), this.path),
        };
      }
    }

    return this.#fileFormat;
  }

  /**
   * The keys of the section of the storage in the value of the file: a lodash path name is a key of the file when the
   * file has it.
   */
  #sectionPath(file: unknown): PropertyKey[] {
    if (!this.name) {
      return [];
    }

    return this.lodashPath ? toPath(this.name, file) : [this.name];
  }

  get #storage(): FileStorage<StorageRecord, any> {
    // The format parses any object: the type of the values is the one the storage is given.
    const format = this.#format as StorageFormat<StorageRecord, any>;
    if (!this.#sectionStorage) {
      const file = createStorage<StorageRecord, any>(this.fs, this.path, { format, persist: 'manual' });
      const sectionPath = this.#sectionPath(file.raw());
      this.#sectionStorage = sectionPath.length > 0 ? file.child<StorageRecord>(sectionPath) : file;
    }

    return this.#sectionStorage;
  }

  /**
   * Whether the store had values when the storage was created.
   */
  get existed(): boolean {
    if (this.#existed === undefined) {
      const file = this.#toStore(this.#initialContents);
      const sectionPath = this.#sectionPath(file);
      const section: unknown = sectionPath.length > 0 ? get(file, sectionPath) : file;
      this.#existed = typeof section === 'object' && section !== null && Object.keys(section).length > 0;
    }

    return this.#existed;
  }

  set existed(existed: boolean) {
    this.#existed = existed;
  }

  /**
   * Convert the contents of the storage file to the store, JSON by default.
   * Override with `serializeContent` and `defaultContent` to store another format.
   * @protected
   * @param contents the contents of the storage file
   * @return the store content
   */
  parseContent(contents: string): StorageRecord {
    return parseJson(contents, this.path) as StorageRecord;
  }

  /**
   * Convert the store to the contents of the storage file, JSON by default.
   * @protected
   * @param fullStore the store content
   * @return the contents of the storage file
   */
  serializeContent(fullStore: StorageValue): string {
    return `${JSON.stringify(fullStore, undefined, this.indent)}\n`;
  }

  /**
   * The store content of a storage file that does not exist, an empty object by default.
   * @protected
   * @return the store content
   */
  defaultContent(): StorageRecord {
    return {} as StorageRecord;
  }

  /**
   * The content of the storage file, parsed again.
   * @protected
   * @return the store content
   */
  readContent(): StorageRecord {
    return this.#toStore(this.fs.exists(this.path) ? Buffer.from(this.fs.read(this.path)!) : null) as StorageRecord;
  }

  /**
   * The store content of contents of the storage file, the empty value of the format without a file.
   */
  #toStore(contents: Buffer | null): Record<string, any> {
    const format = this.#format;
    if (contents) {
      return format.parse!({ path: this.path, contents });
    }

    return format.empty?.() ?? {};
  }

  /**
   * Write the whole content of the storage file.
   * @protected
   * @return the contents written
   */
  writeContent(fullStore: StorageValue): string {
    const contents = this.#format.stringify!(fullStore as Record<string, any>);
    this.fs.write(this.path, contents);
    return contents.toString();
  }

  /**
   * The values of the storage, as plain objects whose changes are written at the next write of the storage, or an
   * empty object detached from the file when its section is missing.
   * @return the store content
   * @private
   */
  get _store(): StorageRecord {
    return this.#storage.raw() ?? ({} as StorageRecord);
  }

  /**
   * Replace the values of the storage, and write the file.
   * @param val - current configuration values
   * @private
   */
  _persist(value: StorageRecord) {
    this.#change(store => {
      if (value === this.#storage.raw()) {
        return;
      }

      for (const key of Object.keys(store)) {
        if (!Object.hasOwn(value, key)) {
          delete store[key];
        }
      }

      Object.assign(store, value);
    });
  }

  /**
   * Write the values of the storage, creating the file or the section when missing.
   */
  save(): void {
    this.#change(() => {});
  }

  /**
   * Get a stored value
   * @param key  The key under which the value is stored.
   * @return The stored value. Any JSON valid type could be returned
   */
  get<const Key extends keyof StorageRecord>(key: Key, { raw }: { raw?: boolean } = {}): StorageRecord[Key] {
    if (raw) {
      return this._store[key];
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
   * @return key-value object, a deep copy of the data of the file: an instance of a class is a plain object, and a
   * function throws
   */
  getAll(): StorageRecord {
    const snapshot = this.#storage.snapshot();
    return this.transform ? (this.transform(snapshot, this.name) as StorageRecord) : snapshot;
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
      return this._store;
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
    // The arrays merged by index, and not replaced as `merge()` of `@yeoman/storage` does.
    this.#change(store => merge(store, source));
    return this.getAll();
  }

  /**
   * Create a child storage.
   * @param path - relative path of the key to create a new storage.
   *                         Some paths need to be escaped. Eg: ["dotted.path"]
   * @return Returns a new Storage.
   */
  createStorage<StoredType extends Record<any, any>>(path: string): Storage<StoredType>;
  createStorage<const KeyPath extends string>(path: KeyPath): Storage<Get<StorageRecord, KeyPath>>;
  createStorage(path: string): Storage<any> {
    // The name of a storage without lodashPath is a key, escaped in the path of its child.
    const childName = this.name ? `${this.lodashPath ? this.name : escapeKey(this.name)}.${path}` : path;
    // A child of a subclass, like a storage of another format, is of the same class: a subclass keeps the
    // `(name, fs, configPath, options)` constructor or overrides createStorage.
    const StorageClass = this.constructor as new (
      name: string,
      fs: MemFsEditor,
      configPath: string,
      options: StorageOptions,
    ) => Storage<any>;
    return new StorageClass(childName, this.fs, this.path, {
      lodashPath: true,
      transform: this.transform,
      sorted: this.sorted,
      disableCache: this.disableCache,
      disableCacheByFile: this.disableCacheByFile,
      ...(this.#formatOption && { format: this.#formatOption }),
    });
  }

  /**
   * Creates a proxy object.
   * @return proxy.
   */
  createProxy(): StorageRecord {
    return new Proxy(this, proxyHandler as ProxyHandler<Storage<StorageRecord>>) as unknown as StorageRecord;
  }

  /**
   * Run a change of the values and write the file, creating the file or the section when missing: every change writes
   * the file, with the changes of the objects read from the storage before it.
   */
  #change(callback: (store: StorageRecord) => void): void {
    const storage = this.#storage;
    storage.batch(store => {
      callback(store);
      storage.merge({});
    });
    storage.flush();
  }

  #transformed(): StorageRecord {
    if (this.transform) {
      return this.transform(this.#storage.snapshot(), this.name) as StorageRecord;
    }

    return this._store;
  }
}

export default Storage;
