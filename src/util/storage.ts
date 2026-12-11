import assert from 'node:assert';
import { cloneDeep, escapeKey, get, merge, set, defaults as setDefaults } from './object.ts';
import sortKeys from 'sort-keys';
import type { Get } from 'type-fest';
import type { MemFsEditor } from 'mem-fs-editor';
import type { StorageTransform, StorageValue } from '../types.js';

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
   * Set true to disable json object cache.
   */
  disableCache?: boolean;
  /**
   * @deprecated Has no effect: the cache is dropped when the contents of the storage file change, whoever changes them.
   */
  disableCacheByFile?: boolean;
  /**
   * Set true to write sorted json.
   */
  sorted?: boolean;
  /**
   * Transform the content of the storage when reading it. This can be used to sanitize or modify the data before it is returned.
   */
  transform?: StorageTransform<Record<string, any>>;
};

/**
 * Storage instances handle a json file where Generator authors can store data.
 *
 * @deprecated Use `YeomanStorage`, on a storage of `@yeoman/storage`, which the generator gives: a subclass of another
 * format gives the `format` option instead of overriding `parseContent()`, `serializeContent()` and `defaultContent()`.
 *
 * The `Generator` class instantiate the storage named `config` by default.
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
  disableCache: boolean;
  /**
   * @deprecated Has no effect: the cache is dropped when the contents of the storage file change, whoever changes them.
   */
  disableCacheByFile: boolean;
  sorted: boolean;
  /** The contents of the storage file when the storage was created, for `existed`. */
  #initialContents?: Buffer | null;
  #existed?: boolean;
  _cachedStore?: StorageRecord;
  /**
   * The contents of the file the cached store was read or written with. mem-fs-editor gives a file new contents on
   * every write, so other contents make the cache outdated, whoever wrote them.
   */
  private _cachedContents?: Buffer | null;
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

    // The file is parsed at the first read, after the fields of a subclass are set: `existed` reads the contents the
    // file has now. The cache is checked against the contents of the file when it is read, without a listener: a
    // storage is created by generator, and a listener each made every change of the store call every storage.
    this.#initialContents = this.fileContents;
  }

  /**
   * Whether the store had values when the storage was created.
   */
  get existed(): boolean {
    if (this.#existed === undefined) {
      const contents = this.#initialContents;
      this.#existed = Object.keys(this.#section(this.#toStore(contents ? contents.toString() : undefined))).length > 0;
    }

    return this.#existed;
  }

  set existed(existed: boolean) {
    this.#existed = existed;
  }

  /**
   * The contents of the storage file in the mem-fs store.
   */
  private get fileContents(): Buffer | null | undefined {
    return (this.fs.store.get(this.path) as { contents?: Buffer | null }).contents;
  }

  private clearCache() {
    delete this._cachedStore;
    this._cachedContents = undefined;
  }

  /**
   * Convert the contents of the storage file to the store, JSON by default.
   * Override with `serializeContent` and `defaultContent` to store another format.
   * @protected
   * @param contents the contents of the storage file
   * @return the store content
   */
  parseContent(contents: string): StorageRecord {
    try {
      return JSON.parse(contents) as StorageRecord;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not parse JSON in file: ${this.path}. Detail: ${detail}`, { cause: error });
    }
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
   * @protected
   * @return the store content
   */
  readContent(): StorageRecord {
    return this.#toStore(this.fs.exists(this.path) ? this.fs.read(this.path)! : undefined);
  }

  /**
   * The store content of contents of the storage file, the default content without a file.
   */
  #toStore(contents: string | undefined): StorageRecord {
    const content = contents === undefined ? this.defaultContent() : this.parseContent(contents);
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      throw new Error(`${this.path} is not a valid Storage`);
    }

    return content;
  }

  /**
   * The values of this storage in the store content: the store content, or its section of `name`.
   */
  #section(store: StorageRecord): StorageRecord {
    if (!this.name) {
      return store;
    }

    return ((this.lodashPath ? get(store, this.name) : store[this.name]) ?? {}) as StorageRecord;
  }

  /**
   * @protected
   * @return the store content
   */
  writeContent(fullStore: StorageValue): string {
    const contents = Buffer.from(this.serializeContent(fullStore));
    // The file keeps this buffer as its contents: the cache is kept for it only, a write nested in the change
    // notification of this one gives the file other contents and makes it outdated.
    this._cachedContents = this.disableCache ? undefined : contents;
    this.fs.write(this.path, contents);
    if (this._cachedContents) {
      // A write of the contents the file already has leaves the file as it is, with its own buffer.
      const { fileContents } = this;
      if (fileContents && fileContents !== contents && fileContents.equals(contents)) {
        this._cachedContents = fileContents;
      }
    }

    return contents.toString();
  }

  /**
   * Return the current store as JSON object
   * @return the store content
   * @private
   */
  get _store(): StorageRecord {
    if (this._cachedStore !== undefined && this.fileContents !== this._cachedContents) {
      this.clearCache();
    }

    let store = this._cachedStore;
    if (store === undefined) {
      const contents = this.fileContents;
      store = this.readContent();
      if (!this.disableCache) {
        this._cachedStore = store;
        this._cachedContents = contents;
      }
    }

    return this.#section(store);
  }

  /**
   * Persist a configuration to disk
   * @param val - current configuration values
   * @private
   */
  _persist(value: StorageRecord) {
    let fullStore: StorageRecord;
    if (this.name) {
      fullStore = this.readContent();
      if (this.lodashPath) {
        set(fullStore, this.name, value);
      } else {
        (fullStore as any)[this.name] = value;
      }
    } else {
      fullStore = value;
    }

    // What is written is the cache, a sorted storage writing a sorted copy of it, so the objects read from this storage
    // before the write, like a nested object of its proxy, are still the stored ones; it is kept for the contents written
    // only.
    if (!this.disableCache) {
      this._cachedStore = fullStore;
    }

    this.writeContent(this.sorted ? this.#sortedStore(fullStore, value) : fullStore);
  }

  /**
   * A copy of the store content with the values of this storage sorted, the store content a sorted storage writes.
   */
  #sortedStore(fullStore: StorageRecord, value: StorageRecord): StorageRecord {
    const sortedValue = sortKeys(value, { deep: true });
    if (!this.name) {
      return sortedValue;
    }

    if (this.lodashPath) {
      return set(cloneDeep(fullStore), this.name, sortedValue);
    }

    return { ...fullStore, [this.name]: sortedValue };
  }

  /**
   * Save a new object of values
   */
  save(): void {
    this._persist(this._store);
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
    return this.transformedStore()[key];
  }

  /**
   * Get a stored value from a lodash path
   * @param path  The path under which the value is stored.
   * @return The stored value. Any JSON valid type could be returned
   */
  getPath<const KeyPath extends string>(path: KeyPath): Get<StorageRecord, KeyPath> {
    return get(this.transformedStore(), path);
  }

  /**
   * Get all the stored values
   * @return key-value object
   */
  getAll(): StorageRecord {
    return this.transformedStore({ forceClone: true });
  }

  /**
   * Assign a key to a value and schedule a save.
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
    const store = this._store;
    let ret: StorageValue | StorageValue | undefined;

    if (typeof key === 'object') {
      ret = Object.assign(store, key);
    } else if (typeof key === 'string' || typeof key === 'number') {
      (store as any)[key] = value;
      ret = value;
    } else {
      throw new TypeError(`key not supported ${typeof key}`);
    }

    this._persist(store);
    return ret;
  }

  /**
   * Assign a lodash path to a value and schedule a save.
   * @param path  The key under which the value is stored
   * @param val  Any valid JSON type value (String, Number, Array, Object).
   * @return val  Whatever was passed in as val.
   */
  setPath<const KeyPath extends string>(path: KeyPath, value: Get<StorageValue, KeyPath>): Get<StorageValue, KeyPath> {
    assert.ok(typeof value !== 'function', "Storage value can't be a function");

    const store = this._store;
    set(store, path, value);
    this._persist(store);
    return value;
  }

  /**
   * Delete a key from the store and schedule a save.
   * @param key  The key under which the value is stored.
   */
  delete(key: keyof StorageRecord): void {
    const store = this._store;

    delete store[key];
    this._persist(store);
  }

  /**
   * Setup the store with defaults value and schedule a save.
   * If keys already exist, the initial value is kept.
   * @param defaults  Key-value object to store.
   * @return val  Returns the merged options.
   */
  defaults(defaults: Partial<StorageRecord>): StorageRecord {
    assert.ok(typeof defaults === 'object', 'Storage `defaults` method only accept objects');
    const store = setDefaults({} as StorageRecord, this._store, defaults);
    this._persist(store);
    return this.getAll();
  }

  /**
   * @param defaults  Key-value object to store.
   * @return val  Returns the merged object.
   */
  merge(source: Partial<StorageRecord>): StorageRecord {
    assert.ok(typeof source === 'object', 'Storage `merge` method only accept objects');
    // Merged into the store, so the objects read from this storage before the merge are still the stored ones.
    const store = this._store;
    merge(store, source);
    this._persist(store);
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
    });
  }

  /**
   * Creates a proxy object.
   * @return proxy.
   */
  createProxy(): StorageRecord {
    return new Proxy(this, proxyHandler as ProxyHandler<Storage<StorageRecord>>) as unknown as StorageRecord;
  }

  private transformedStore({ forceClone = false }: { forceClone?: boolean } = {}): StorageRecord {
    if (this.transform) {
      return this.transform(cloneDeep(this._store), this.name) as StorageRecord;
    }
    if (forceClone) {
      return cloneDeep(this._store);
    }
    return this._store;
  }
}

export default Storage;
