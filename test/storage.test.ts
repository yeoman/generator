/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import os from 'node:os';
import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type MemFsEditor, create as createMemFsEditor } from 'mem-fs-editor';
import helpers from 'yeoman-test';
import { type Store, create as createMemFs } from 'mem-fs';
import Storage from '../src/util/storage.ts';
import { beforeEach, describe, exnode, expect, it } from 'expect-node';

const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);

const tmpdir: string = path.join(os.tmpdir(), 'yeoman-storage');

describe('Storage', () => {
  let storePath: string;
  let memFsInstance: Store;
  let editor: MemFsEditor;

  beforeEach(async () => {
    await helpers.prepareTemporaryDir();
  });

  beforeEach(() => {
    storePath = path.join(tmpdir, 'new-config.json');
    memFsInstance = createMemFs();
    editor = createMemFsEditor(memFsInstance);
  });

  describe('.constructor()', () => {
    it('require a parameter', () => {
      expect(() => {
        // @ts-expect-error invalid arguments
        new Storage();
      }).toThrow();
    });

    it('require at least 2 parameter', () => {
      expect(() => {
        // @ts-expect-error invalid arguments
        new Storage({});
      }).toThrow();
    });

    it('take a path parameter', () => {
      const store = new Storage('test', editor, path.join(_dirname, './fixtures/config.json'));
      expect(store.get('testFramework')).toBe('mocha');
      expect(store.existed).toBeTruthy();
    });

    it('take a fs and path parameter without name', () => {
      const store = new Storage(editor, path.join(_dirname, './fixtures/config.json'));
      expect(store.get('test')!.testFramework).toBe('mocha');
      expect(store.existed).toBeTruthy();
    });

    it('existed tells whether the store had values when the storage was created', () => {
      const store = new Storage('test', editor, storePath);
      const child = store.createStorage('child');
      store.set('foo', 'bar');
      store.set('child', { foo: 'bar' });
      expect(store.existed).toBe(false);
      expect(child.existed).toBe(false);

      expect(new Storage('test', editor, storePath).existed).toBe(true);
      expect(new Storage('other', editor, storePath).existed).toBe(false);
      expect(store.createStorage('child').existed).toBe(true);
    });

    it('existed can be set', () => {
      const store = new Storage('test', editor, storePath);
      store.existed = true;
      expect(store.existed).toBe(true);
    });
  });

  it('a config path is required', () => {
    // @ts-expect-error invalid arguments
    expect(() => new Storage('yo', editor)).toThrow('A config filepath is required to create a storage');
  });

  describe('#get()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });

    it('namespace each store sharing the same store file', () => {
      const localStore = new Storage('foobar', editor, storePath);
      localStore.set('foo', 'something else');
      expect(store.get('foo')).toBe('bar');
    });

    beforeEach(() => {
      store.set('testFramework', 'mocha');
      store.set('name', 'test');
    });

    it('get values', () => {
      expect(store.get('testFramework')).toBe('mocha');
      expect(store.get('name')).toBe('test');
    });
  });

  describe('#set()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });

    it('set values', () => {
      store.set('name', 'Yeoman!');
      expect(store.get('name')).toBe('Yeoman!');
    });

    it('set multiple values at once', () => {
      store.set({ foo: 'bar', john: 'doe' });
      expect(store.get('foo')).toBe('bar');
      expect(store.get('john')).toBe('doe');
    });

    it('set a value of a number key', () => {
      store.set(1, 'one');
      expect(store.get('1')).toBe('one');
    });

    it('throws on a key that is not a string, a number or an object', () => {
      // @ts-expect-error invalid key
      expect(() => store.set(true, 'value')).toThrow('key not supported boolean');
    });

    it('save on each changes', () => {
      store.set('foo', 'bar');
      expect(editor.readJSON(storePath)?.test.foo).toBe('bar');
      store.set('foo', 'oo');
      expect(editor.readJSON(storePath)?.test.foo).toBe('oo');
    });

    describe('@return', () => {
      beforeEach(() => {
        storePath = path.join(tmpdir, 'setreturn.json');
        store = new Storage('test', editor, storePath);
      });

      it('the saved value (with key)', () => {
        expect(store.set('name', 'Yeoman!')).toBe('Yeoman!');
      });

      it('the saved value (without key)', () => {
        expect(store.set({ foo: 'bar', john: 'doe' })).toEqual({
          foo: 'bar',
          john: 'doe',
        });
      });

      it('the saved value (update values)', () => {
        store.set({ foo: 'bar', john: 'doe' });
        expect(store.set({ foo: 'moo' })).toEqual({
          foo: 'moo',
          john: 'doe',
        });
      });
    });

    describe('when multiples instances share the same file', () => {
      let store: Storage;
      let store2: Storage;

      beforeEach(() => {
        store = new Storage('test', editor, storePath);
        store.set('foo', 'bar');
        store2 = new Storage('test2', editor, storePath);
      });

      it('only update modified namespace', () => {
        store2.set('bar', 'foo');
        store.set('foo', 'bar');

        const json = editor.readJSON(storePath);
        expect(json.test.foo).toBe('bar');
        expect(json.test2.bar).toBe('foo');
      });
    });

    describe('when multiples instances share the same namespace', () => {
      let store: Storage;
      let store2: Storage;

      beforeEach(() => {
        store = new Storage('test', editor, storePath);
        store.set('foo', 'bar');
        store2 = new Storage('test', editor, storePath);
      });

      it('only update modified namespace', () => {
        store2.set('bar', 'foo');
        store.set('foo', 'bar');

        expect(store2.get('foo')).toBe('bar');
        expect(store.get('bar')).toBe('foo');

        const json = editor.readJSON(storePath);
        expect(json.test.foo).toBe('bar');
        expect(json.test.bar).toBe('foo');
      });
    });
  });

  describe('#getAll()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });

    beforeEach(() => {
      store.set({ foo: 'bar', john: 'doe' });
    });

    it('get all values', () => {
      expect(store.getAll().foo).toEqual('bar');
    });

    it('does not return a reference to the inner store', () => {
      store.getAll().foo = 'uhoh';
      expect(store.getAll().foo).toBe('bar');
    });
  });

  describe('#delete()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      store.set('name', 'test');
    });

    it('delete value', () => {
      store.delete('name');
      expect(store.get('name')).toBe(undefined);
    });
  });

  describe('#defaults()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      store.set('val1', 1);
    });

    it('set defaults values if not predefined', () => {
      store.defaults({ val1: 3, val2: 4 });

      expect(store.get('val1')).toBe(1);
      expect(store.get('val2')).toBe(4);
    });

    it('require an Object as argument', () => {
      expect(() => store.defaults('foo')).toThrow();
    });

    describe('@return', () => {
      beforeEach(() => {
        storePath = path.join(tmpdir, 'defaultreturn.json');
        store = new Storage('test', editor, storePath);
        store.set('val1', 1);
        store.set('foo', 'bar');
      });

      it('the saved value when passed an empty object', () => {
        expect(store.defaults({})).toEqual({ foo: 'bar', val1: 1 });
      });

      it('the saved value when passed the same key', () => {
        expect(store.defaults({ foo: 'baz' })).toEqual({
          foo: 'bar',
          val1: 1,
        });
      });

      it('the saved value when passed new key', () => {
        expect(store.defaults({ food: 'pizza' })).toEqual({
          foo: 'bar',
          val1: 1,
          food: 'pizza',
        });
      });
    });
  });

  describe('#merge()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      store.set('val1', 1);
    });

    it('should merge values if not predefined', () => {
      store.merge({ val1: 3, val2: 4 });

      expect(store.get('val1')).toBe(3);
      expect(store.get('val2')).toBe(4);
    });

    it('should require an Object as argument', () => {
      expect(() => store.merge('foo')).toThrow('Storage `merge` method only accept objects');
    });

    describe('@return', () => {
      beforeEach(() => {
        storePath = path.join(tmpdir, 'defaultreturn.json');
        store = new Storage('test', editor, storePath);
        store.set('val1', 1);
        store.set('foo', 'bar');
      });

      it('should return the original object', () => {
        expect(store.merge({})).toStrictEqual({ foo: 'bar', val1: 1 });
      });

      it('should return an object with replaced values', () => {
        expect(store.merge({ foo: 'baz' })).toStrictEqual({
          foo: 'baz',
          val1: 1,
        });
      });

      it('should return an object with new values', () => {
        expect(store.merge({ food: 'pizza' })).toStrictEqual({
          foo: 'bar',
          val1: 1,
          food: 'pizza',
        });
      });
    });
  });

  describe('with namespace', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });

    it('stores sharing the same store file with and without namespace', () => {
      const localstore = new Storage(editor, storePath);
      localstore.set('test', { bar: 'foo' });
      expect(store.get('bar')).toBe('foo');
    });
  });

  describe('#getPath() & #setPath()', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });

    it('#getPath() & #setPath()', () => {
      store.set('name', { name: 'test' });
      expect(store.getPath('name')).toBeTruthy();
      expect(store.getPath('name.name')).toBe('test');
      expect(store.setPath('name.name', 'changed')).toBe('changed');
      expect(store.getPath('name.name')).toBe('changed');
      expect(store.get('name').name).toBe('changed');
    });

    it('#setPath() throws on a function value', () => {
      expect(() => store.setPath('name', () => {})).toThrow("Storage value can't be a function");
    });
  });

  describe('#getStorage()', () => {
    let store: Storage<{ foo: 'bar'; name: string; 'path.key': { name: string }; path: { name: string } }>;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
    });
    describe('with a path safe string', () => {
      let pathStore: Storage;
      beforeEach(() => {
        pathStore = store.createStorage('path');
      });

      it('should get and set value', () => {
        expect(pathStore.setPath('name', 'initial')).toBe('initial');
        expect(store.get('path').name).toBe('initial');
        expect(store.getPath('path').name).toBe('initial');
        store.set('path', { name: 'test' });
        expect(pathStore.get('name')).toBe('test');
        pathStore.set('name', 'changed');
        expect(store.get('path').name).toBe('changed');
      });
    });
    describe('with a path unsafe string', () => {
      const keyName = 'path.key';
      let pathStore: Storage;

      beforeEach(() => {
        pathStore = store.createStorage(`["${keyName}"]`);
      });

      it('should get and set value', () => {
        expect(pathStore.setPath('name', 'initial')).toBe('initial');
        expect(store.get(keyName).name).toBe('initial');
        // @ts-expect-error pattern not supported by types
        expect(store.getPath(`["${keyName}"]`).name).toBe('initial');
        store.set(keyName, { name: 'test' });
        expect(pathStore.get('name')).toBe('test');
        pathStore.set('name', 'changed');
        expect(store.get(keyName).name).toBe('changed');
      });
    });
    describe('of a storage named with a dot', () => {
      it('should store the child under the name of the storage', () => {
        const dottedStore = new Storage('generator-foo:1.2.3', editor, storePath);
        dottedStore.createStorage('child').set('name', 'value');
        expect(dottedStore.get('child')).toEqual({ name: 'value' });
        expect(editor.readJSON(storePath)).toStrictEqual({
          test: { foo: 'bar' },
          'generator-foo:1.2.3': { child: { name: 'value' } },
        });
      });
    });
  });

  describe('.constructor() with lodashPath', () => {
    let store: Storage;
    let pathStore: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      pathStore = new Storage('test.path', editor, storePath, { lodashPath: true });
    });

    it('get and set value', () => {
      expect(pathStore.setPath('name', 'initial')).toBe('initial');
      expect(store.get('path').name).toBe('initial');
      store.set('path', { name: 'test' });
      expect(pathStore.get('name')).toBe('test');
      pathStore.set('name', 'changed');
      expect(store.get('path').name).toBe('changed');
    });

    it('creates children at the path of its name', () => {
      pathStore.createStorage('child').set('name', 'value');
      expect(store.get('path')).toEqual({ child: { name: 'value' } });
    });
  });

  describe('#createProxy()', () => {
    let store: Storage;
    let proxy: Record<string, any>;
    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      proxy = store.createProxy();
    });

    it('sets values', () => {
      proxy.name = 'Yeoman!';
      expect(store.get('name')).toBe('Yeoman!');
    });

    it('sets multiple values at once', () => {
      Object.assign(proxy, { foo: 'bar', john: 'doe' });
      expect(store.get('foo')).toBe('bar');
      expect(store.get('john')).toBe('doe');
    });

    it('gets values', () => {
      store.set('name', 'Yeoman!');
      expect(proxy.name).toBe('Yeoman!');
    });

    it('works with spread operator', () => {
      store.set({ foo: 'bar', john: 'doe' });

      const spread = { ...proxy };
      expect(spread.foo).toBe('bar');
      expect(spread.john).toBe('doe');
    });

    it('works with in operator', () => {
      store.set({ foo: 'bar', john: 'doe' });
      expect('foo' in proxy).toBeTruthy();
      expect('foo2' in proxy).toBeFalsy();
    });

    it('works with deepEquals', () => {
      store.set({ foo: 'bar', john: 'doe' });
      expect({ ...proxy }).toStrictEqual({ foo: 'bar', john: 'doe' });
    });

    describe('a write made by a change listener of another write', () => {
      beforeEach(() => {
        let written = false;
        memFsInstance.on('change', (filename?: string) => {
          if (written || filename !== storePath) return;
          written = true;
          store.set('second', 'second');
        });
      });

      it('keeps both writes', () => {
        store.set('first', 'first');
        expect(store.getAll()).toMatchObject({ first: 'first', second: 'second' });
        expect(editor.readJSON(storePath)).toMatchObject({ test: { first: 'first', second: 'second' } });
      });
    });

    describe('a write made by another storage of the file in a change listener of a write', () => {
      beforeEach(() => {
        const other = new Storage('test', editor, storePath);
        let written = false;
        memFsInstance.on('change', (filename?: string) => {
          if (written || filename !== storePath) return;
          written = true;
          other.set('second', 'second');
        });
      });

      it('reads the file again', () => {
        store.set('first', 'first');
        expect(store.getAll()).toMatchObject({ first: 'first', second: 'second' });
      });
    });

    it('reads the file again after a write of another editor action', () => {
      store.set('first', 'first');
      editor.writeJSON(storePath, { test: { first: 'first', external: 'external' } });
      expect(store.getAll()).toStrictEqual({ first: 'first', external: 'external' });
    });

    describe('a nested object read before a write', () => {
      beforeEach(() => {
        store.set({ flag: true, nested: { a: 'a' } });
      });

      it('keeps its changes after a delete', () => {
        const { nested } = proxy;
        delete proxy.flag;
        nested.b = 'b';
        store.save();
        expect(editor.readJSON(storePath)).toMatchObject({ test: { nested: { a: 'a', b: 'b' } } });
      });

      it('keeps its changes after a set', () => {
        const { nested } = proxy;
        proxy.name = 'Yeoman!';
        nested.b = 'b';
        store.save();
        expect(editor.readJSON(storePath)).toMatchObject({ test: { name: 'Yeoman!', nested: { a: 'a', b: 'b' } } });
      });

      it('keeps its changes after a save', () => {
        const { nested } = proxy;
        store.save();
        nested.b = 'b';
        store.save();
        expect(editor.readJSON(storePath)).toMatchObject({ test: { nested: { a: 'a', b: 'b' } } });
      });

      it('keeps its changes after a merge', () => {
        const { nested } = proxy;
        store.merge({ name: 'Yeoman!', nested: { c: 'c' } });
        nested.b = 'b';
        store.save();
        expect(editor.readJSON(storePath)).toMatchObject({
          test: { name: 'Yeoman!', nested: { a: 'a', b: 'b', c: 'c' } },
        });
      });
    });

    it('does not set nor delete a symbol property', () => {
      const symbol = Symbol('symbol');
      expect(Reflect.set(proxy, symbol, 'value')).toBe(false);
      expect(Reflect.deleteProperty(proxy, symbol)).toBe(false);
      expect(store.getAll()).toStrictEqual({ foo: 'bar' });
    });

    it('gives a property descriptor reading the store', () => {
      const descriptor = Object.getOwnPropertyDescriptor(proxy, 'foo');
      expect(descriptor).toMatchObject({ enumerable: true, configurable: true });
      store.set('foo', 'changed');
      expect(descriptor.get()).toBe('changed');
    });

    it('works with delete operator', () => {
      store.set({ foo: 'bar', john: 'doe' });
      delete proxy.foo;
      expect(store.get('foo')).toBeUndefined();
      expect('foo' in proxy).toBeFalsy();
      expect({ ...proxy }).toStrictEqual({ john: 'doe' });
      expect(JSON.parse(editor.read(storePath))).toStrictEqual({ test: { john: 'doe' } });
    });
  });

  describe('caching', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');

      // Make sure the cache is loaded.
      // on instantiation a change event is emitted when the file loads to mem-fs
      store.get('foo');
    });

    /** The parses of the JSON file during `callback`. */
    const countParses = (callback: () => void): number => {
      const parse = exnode.spyOn(JSON, 'parse');
      try {
        callback();
        return parse.mock.calls.length;
      } finally {
        parse.mockRestore();
      }
    };

    it('parses the file once', () => {
      expect(countParses(() => store.get('foo'))).toBe(0);
    });

    it('reads and writes with the deprecated disableCache', () => {
      const store = new Storage('test', editor, storePath, {
        disableCache: true,
      });
      expect(store.get('foo')).toBe('bar');
      store.set('foo', 'changed');
      expect(editor.readJSON(storePath).test.foo).toBe('changed');
    });

    it('creates children with the cache options', () => {
      const store = new Storage('test', editor, storePath, { disableCache: true, disableCacheByFile: true });
      const child = store.createStorage('child');
      expect(child.disableCache).toBe(true);
      expect(child.disableCacheByFile).toBe(true);
    });

    it('parses the file again when it changes', () => {
      editor.writeJSON(store.path, { test: { foo: 'changed' } });
      expect(countParses(() => expect(store.get('foo')).toBe('changed'))).toBe(1);
    });

    it("doesn't parse the file again when another file changes", () => {
      editor.write('a.txt', 'anything');
      expect(countParses(() => expect(store.get('foo')).toBe('bar'))).toBe(0);
    });

    it("doesn't parse the file again on a write of the contents the file already has", () => {
      editor.write(store.path, editor.read(store.path)!);
      expect(countParses(() => store.get('foo'))).toBe(0);
    });

    it("doesn't listen to the changes of the store with the deprecated disableCacheByFile", () => {
      const listeners = memFsInstance.listenerCount('change');
      const byFileStore = new Storage('test', editor, storePath, { disableCacheByFile: true });
      byFileStore.get('foo');
      editor.write('a.txt', 'anything');
      expect(countParses(() => expect(byFileStore.get('foo')).toBe('bar'))).toBe(0);
      expect(memFsInstance.listenerCount('change')).toBe(listeners);
    });

    it("doesn't listen to the changes of the mem-fs store", () => {
      const listeners = memFsInstance.listenerCount('change');
      const otherStore = new Storage('other', editor, storePath);
      otherStore.createStorage('child').get('foo');
      expect(memFsInstance.listenerCount('change')).toBe(listeners);
    });

    it('sees the writes of a child storage, and the child the writes of its parent', () => {
      const parent = new Storage(editor, storePath);
      const child = parent.createStorage('child');
      parent.get('test');
      child.get('foo');

      child.set('foo', 'from-child');
      expect(parent.get('child')).toEqual({ foo: 'from-child' });

      parent.set('child', { foo: 'from-parent' });
      expect(child.get('foo')).toBe('from-parent');
    });

    it('sees the writes of the storages of other generators, with their own editors on the same mem-fs store', () => {
      const otherGenerator = createMemFsEditor(memFsInstance);
      const otherConfig = new Storage('test', otherGenerator, storePath);
      const otherGeneratorConfig = otherConfig.createStorage(':app');
      expect(otherConfig.get('foo')).toBe('bar');

      store.set('foo', 'from-first');
      expect(otherConfig.get('foo')).toBe('from-first');

      otherGeneratorConfig.set('flag', true);
      otherConfig.set('foo', 'from-second');
      expect(store.get('foo')).toBe('from-second');
      expect(store.get(':app')).toEqual({ flag: true });
    });

    it('sees the writes of another storage of the same file', () => {
      const other = new Storage('test', editor, storePath);
      other.set('foo', 'from-other');
      expect(store.get('foo')).toBe('from-other');
    });
  });

  describe('a subclass storing another format', () => {
    class LinesStorage extends Storage {
      parsed = 0;

      parseContent(contents: string) {
        this.parsed++;
        return Object.fromEntries(
          contents
            .split('\n')
            .filter(Boolean)
            .map(line => line.split('=')),
        );
      }

      serializeContent(fullStore: Record<string, any>) {
        return Object.entries(fullStore)
          .map(([key, value]) => `${key}=${value}\n`)
          .join('');
      }

      defaultContent() {
        return { created: 'default' };
      }
    }

    let linesPath: string;

    beforeEach(() => {
      linesPath = path.join(tmpdir, 'store.lines');
    });

    it('starts with the default content of a missing file', () => {
      const store = new LinesStorage(editor, linesPath);
      expect(store.get('created')).toBe('default');
      expect(editor.exists(linesPath)).toBe(false);
    });

    it('reads and writes its format', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new LinesStorage(editor, linesPath);
      expect(store.get('a')).toBe('1');
      store.set('b', '2');
      expect(editor.read(linesPath)).toBe('a=1\nb=2\n');
    });

    it('caches the parsed content until the file changes', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new LinesStorage(editor, linesPath);
      store.set('b', '2');
      const { parsed } = store;
      store.get('a');
      store.get('b');
      expect(store.parsed).toBe(parsed);

      editor.write(linesPath, 'a=changed\n');
      expect(store.get('a')).toBe('changed');
      expect(store.parsed).toBe(parsed + 1);
    });

    it('creates children of its class', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new LinesStorage(editor, linesPath);
      const child = store.createStorage('child');
      expect(child).toBeInstanceOf(LinesStorage);
    });

    it('reads its file after the fields of the subclass are set', () => {
      class FieldParserStorage extends Storage {
        parser = { parse: (contents: string) => JSON.parse(contents) };

        parseContent(contents: string) {
          return this.parser.parse(contents);
        }
      }

      editor.write(storePath, '{ "a": 1 }');
      const store = new FieldParserStorage(editor, storePath);
      expect(store.existed).toBe(true);
      expect(store.get('a')).toBe(1);
    });
  });

  it('throws on a storage file that is not valid JSON at its first read', () => {
    editor.write(storePath, '{ invalid');
    const store = new Storage(editor, storePath);
    expect(() => store.get('foo')).toThrow(/Could not parse JSON in file: .*Detail:/);
    expect(() => store.existed).toThrow(/Could not parse JSON in file: .*Detail:/);
  });

  it('gives the value thrown by a parse that throws no Error as the detail', () => {
    editor.write(storePath, '{ "a": 1 }');
    const parse = exnode.spyOn(JSON, 'parse').mockImplementation(() => {
      throw 'not an error';
    });
    try {
      expect(() => new Storage(editor, storePath).get('a')).toThrow(/Detail: not an error$/);
    } finally {
      parse.mockRestore();
    }
  });

  for (const contents of ['[]', 'null', '"text"']) {
    it(`throws on a storage file of ${contents}, which is not an object`, () => {
      editor.write(storePath, contents);
      expect(() => new Storage(editor, storePath).get('foo')).toThrow(`${storePath} is not a valid Storage`);
    });
  }

  describe('non sorted store', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
      store.set('foo', 'bar');
      store.set('bar', 'foo');
      store.set('array', [3, 2, 1]);
    });
    it('should write non sorted file', () => {
      expect(editor.read(storePath)).toBe(`{
  "test": {
    "foo": "bar",
    "bar": "foo",
    "array": [
      3,
      2,
      1
    ]
  }
}
`);
    });
  });

  describe('sorted store', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath, {
        sorted: true,
      });
      store.set('foo', 'bar');
      store.set('bar', 'foo');
      store.set('array', [3, 2, 1]);
      store.set('object', { b: 'shouldBeLast', a: 'shouldBeFirst' });
    });
    it('should write sorted file', () => {
      expect(editor.read(storePath)).toBe(`{
  "test": {
    "array": [
      3,
      2,
      1
    ],
    "bar": "foo",
    "foo": "bar",
    "object": {
      "a": "shouldBeFirst",
      "b": "shouldBeLast"
    }
  }
}
`);
    });

    it('keeps the objects read before a write', () => {
      const object = store.get('object');
      store.set('other', 'value');
      expect(store.get('object')).toBe(object);

      object.aa = 'between';
      store.save();
      const written = editor.readJSON(storePath) as any;
      expect(Object.keys(written.test)).toEqual(['array', 'bar', 'foo', 'object', 'other']);
      expect(Object.keys(written.test.object)).toEqual(['a', 'aa', 'b']);
    });

    it('should write a sorted file without a name', () => {
      const store = new Storage(editor, storePath, { sorted: true });
      store.set({ b: 'b', a: { d: 'd', c: 'c' } });
      expect(Object.keys(editor.readJSON(storePath))).toEqual(['a', 'b', 'test']);
      expect(Object.keys(editor.readJSON(storePath).a)).toEqual(['c', 'd']);
    });

    it('creates sorted children', () => {
      const child = store.createStorage('child');
      child.set('z', 'last');
      child.set('a', 'first');
      expect(Object.keys((editor.readJSON(storePath) as any).test.child)).toEqual(['a', 'z']);
    });
  });

  describe('transform', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath, {
        transform: obj => ({ transformed: obj }),
      });
      store.set('foo', 'bar');
      store.set('bar', 'foo');
      store.set('array', [3, 2, 1]);
      store.set('object', { b: 'shouldBeLast', a: 'shouldBeFirst' });
    });

    it('proxy should not be transformed', () => {
      const proxy = store.createProxy();
      expect(proxy).toMatchObject({
        array: [3, 2, 1],
        bar: 'foo',
        foo: 'bar',
        object: {
          a: 'shouldBeFirst',
          b: 'shouldBeLast',
        },
      });
    });

    it('proxy should be edit the store', () => {
      const proxy = store.createProxy();
      proxy.foo = 'changed';
      expect(store.get('transformed').foo).toBe('changed');
    });

    it('should read file', () => {
      expect(store.getAll()).toMatchInlineSnapshot(`
        {
          "transformed": {
            "array": [
              3,
              2,
              1,
            ],
            "bar": "foo",
            "foo": "bar",
            "object": {
              "a": "shouldBeFirst",
              "b": "shouldBeLast",
            },
          },
        }
      `);
    });
  });

  describe('on a storage of @yeoman/storage', () => {
    let store: Storage;

    beforeEach(() => {
      store = new Storage('test', editor, storePath);
    });

    describe('a write made by a change listener of another write', () => {
      beforeEach(() => {
        let written = false;
        memFsInstance.on('change', (filename?: string) => {
          if (written || filename !== storePath) return;
          written = true;
          store.set('second', 'second');
        });
      });

      it('keeps both writes', () => {
        store.set('first', 'first');
        expect(store.getAll()).toMatchObject({ first: 'first', second: 'second' });
        expect(editor.readJSON(storePath)).toMatchObject({ test: { first: 'first', second: 'second' } });
      });
    });

    describe('a write made by another storage of the file in a change listener of a write', () => {
      beforeEach(() => {
        const other = new Storage('test', editor, storePath);
        let written = false;
        memFsInstance.on('change', (filename?: string) => {
          if (written || filename !== storePath) return;
          written = true;
          other.set('second', 'second');
        });
      });

      it('reads the file again', () => {
        store.set('first', 'first');
        expect(store.getAll()).toMatchObject({ first: 'first', second: 'second' });
      });
    });

    it('reads the file again after a write of another editor action', () => {
      store.set('first', 'first');
      editor.writeJSON(storePath, { test: { first: 'first', external: 'external' } });
      expect(store.getAll()).toStrictEqual({ first: 'first', external: 'external' });
    });

    it('gives a proxy following the file written by someone else', () => {
      const proxy = store.createProxy();
      store.set('foo', 'bar');
      editor.writeJSON(storePath, { test: { foo: 'changed' } });
      expect(proxy.foo).toBe('changed');
    });

    it('merges the arrays by index', () => {
      store.set('array', [1, 2, 3]);
      store.merge({ array: [9] });
      expect(store.get('array')).toEqual([9, 2, 3]);
    });

    it('gives plain objects, which can be cloned', () => {
      store.set('object', { nested: { a: 1 } });
      const proxy = store.createProxy();
      for (const value of [store.get('object'), store.get('object', { raw: true }), proxy.object, store._store]) {
        expect(() => structuredClone(value)).not.toThrow();
      }
    });

    it('writes an array of objects sorted in place at the next write', () => {
      store.set('list', [{ id: 'b' }, { id: 'a' }, { id: 'c' }]);
      store.get('list').sort((x: { id: string }, y: { id: string }) => x.id.localeCompare(y.id));
      store.save();
      expect((editor.readJSON(storePath) as any).test.list).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    });

    it('gives an empty object detached from the file for a missing section', () => {
      const missing = new Storage('missing', editor, storePath);
      missing._store.a = 1;
      expect(missing.get('a')).toBeUndefined();
    });

    it('writes a change of an object it gave at the next write', () => {
      store.set('object', { a: 1 });
      store.get('object').b = 2;
      expect((editor.readJSON(storePath) as any).test.object).toEqual({ a: 1 });
      store.save();
      expect((editor.readJSON(storePath) as any).test.object).toEqual({ a: 1, b: 2 });
    });
  });

  describe('with a format', () => {
    let parsed: number;
    const linesFormat = {
      parse: ({ contents }: { contents: Buffer }) => {
        parsed++;
        return Object.fromEntries(
          contents
            .toString()
            .split('\n')
            .filter(Boolean)
            .map(line => line.split('=')),
        );
      },
      stringify: (value: Record<string, any>) =>
        Object.entries(value)
          .map(([key, value]) => `${key}=${value}\n`)
          .join(''),
      empty: () => ({ created: 'default' }),
    };

    let linesPath: string;

    beforeEach(() => {
      parsed = 0;
      linesPath = path.join(tmpdir, 'store.lines');
    });

    it('starts with the empty value of a missing file', () => {
      const store = new Storage(editor, linesPath, { format: linesFormat });
      expect(store.get('created')).toBe('default');
      expect(editor.exists(linesPath)).toBe(false);
    });

    it('existed of a missing file tells whether the empty value of its format has values', () => {
      expect(new Storage(editor, linesPath, { format: linesFormat }).existed).toBe(true);
      expect(new Storage(editor, linesPath, { format: { ...linesFormat, empty: () => ({}) } }).existed).toBe(false);
    });

    it('reads and writes its format', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new Storage(editor, linesPath, { format: linesFormat });
      expect(store.existed).toBe(true);
      expect(store.get('a')).toBe('1');
      store.set('b', '2');
      expect(editor.read(linesPath)).toBe('a=1\nb=2\n');
    });

    it('parses the file once until it changes', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new Storage(editor, linesPath, { format: linesFormat });
      store.set('b', '2');
      const parsedBefore = parsed;
      store.get('a');
      store.get('b');
      expect(parsed).toBe(parsedBefore);

      editor.write(linesPath, 'a=changed\n');
      expect(store.get('a')).toBe('changed');
      expect(parsed).toBe(parsedBefore + 1);
    });

    it('creates children with its format', () => {
      editor.write(linesPath, 'a=1\n');
      const store = new Storage(editor, linesPath, { format: linesFormat });
      store.createStorage('child').set('b', '2');
      expect(editor.read(linesPath)).toBe('a=1\nchild=[object Object]\n');
    });
  });

  describe('the values as they were set', () => {
    it('reads and writes a lodash path name that is a key of the file as that key', () => {
      editor.writeJSON(storePath, { 'a.b': { literal: true }, a: { b: { nested: true } } });
      const store = new Storage('a.b', editor, storePath, { lodashPath: true });
      expect(store.existed).toBe(true);
      expect(store.getAll()).toEqual({ literal: true });
      store.set('changed', true);
      expect(editor.readJSON(storePath)).toEqual({
        'a.b': { literal: true, changed: true },
        a: { b: { nested: true } },
      });
    });

    it('copies the data of the file: an instance of a class as a plain object', () => {
      class Point {
        x = 1;
      }

      const store = new Storage('test', editor, storePath);
      const transformed = new Storage('test', editor, storePath, { transform: value => value });
      store.set('point', new Point());
      expect(store.get('point')).toBeInstanceOf(Point);
      for (const point of [store.getAll().point, transformed.get('point'), transformed.getAll().point]) {
        expect(point).not.toBeInstanceOf(Point);
        expect(point).toEqual({ x: 1 });
      }
    });

    it('throws copying a function, which is no data of the file', () => {
      const store = new Storage('test', editor, storePath);
      store.set('fn', () => 1);
      expect(() => store.getAll()).toThrow();
    });
  });

  describe('the methods of the format of the file', () => {
    it('reads and writes with another indent', () => {
      editor.writeJSON(storePath, { a: 1 });
      const store = new Storage(editor, storePath);
      store.indent = 4;
      expect(store.existed).toBe(true);
      store.set('b', 2);
      expect(editor.read(storePath)).toBe('{\n    "a": 1,\n    "b": 2\n}\n');
    });

    it('writes with an indent changed after the first read', () => {
      const store = new Storage(editor, storePath);
      store.set('a', 1);
      store.indent = 4;
      store.set('b', 2);
      expect(editor.read(storePath)).toBe('{\n    "a": 1,\n    "b": 2\n}\n');
    });

    it('starts a missing file with the default content, with another indent', () => {
      const store = new Storage(editor, storePath);
      store.indent = 4;
      expect(store.existed).toBe(false);
      expect(store.getAll()).toEqual({});
    });

    it('sorts the file of a subclass', () => {
      class CompactStorage extends Storage {
        serializeContent(fullStore: Record<string, any>) {
          return JSON.stringify(fullStore);
        }
      }

      const store = new CompactStorage(editor, storePath, { sorted: true });
      store.set({ b: 1, a: 2 });
      expect(editor.read(storePath)).toBe('{"a":2,"b":1}');
    });

    it('refuses a default content that is no object', () => {
      class ArrayStorage extends Storage {
        defaultContent() {
          return [] as any;
        }
      }

      expect(() => new ArrayStorage(editor, storePath).get('a')).toThrow(`${storePath} is not a valid Storage`);
    });

    it('reads the content of the file again', () => {
      const store = new Storage('test', editor, storePath);
      expect(store.readContent()).toEqual({});
      store.set('a', 1);
      expect(store.readContent()).toEqual({ test: { a: 1 } });
    });

    it('writes the whole content of the file', () => {
      const store = new Storage('test', editor, storePath);
      store.set('a', 1);
      expect(store.writeContent({ test: { b: 2 } })).toBe('{\n  "test": {\n    "b": 2\n  }\n}\n');
      expect(store.getAll()).toEqual({ b: 2 });
    });

    it('replaces its values', () => {
      const store = new Storage('test', editor, storePath);
      store.set({ a: 1, b: 2 });
      store._persist({ b: 3, c: 4 });
      expect(editor.readJSON(storePath)).toEqual({ test: { b: 3, c: 4 } });
      store._persist(store._store);
      expect(editor.readJSON(storePath)).toEqual({ test: { b: 3, c: 4 } });
    });
  });
});
