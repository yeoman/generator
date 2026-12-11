import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, exnode, expect, it } from 'expect-node';
import { TestAdapter } from '@yeoman/adapter/testing';
import type { Data as TemplateData } from 'ejs';
import Environment from 'yeoman-environment';
import { BaseGenerator } from '../src/generator.ts';
import type { BaseFeatures } from '../src/types.js';
import Base from './utils.ts';

const randomString = () => Math.random().toString(36).slice(7);
const createEnv = () => new Environment({ skipInstall: true, adapter: new TestAdapter() });

// Make copyTpl() call argument indices more readable
const ARG_FROM = 0;
const ARG_TO = 1;
const ARG_DATA = 2; // A.k.a. context
const ARG_COPYSETTINGS = 3;

const fsOperations = [
  'read',
  'copy',
  'copyAsync',
  'write',
  'writeJSON',
  'delete',
  'move',
  'exists',
  'copyTpl',
  'copyTplAsync',
] as const;

type FSOpResult = {
  name:
    | 'readTemplate'
    | 'copyTemplate'
    | 'copyTemplateAsync'
    | 'readDestination'
    | 'writeDestination'
    | 'writeDestinationJSON'
    | 'deleteDestination'
    | 'copyDestination'
    | 'moveDestination'
    | 'existsDestination'
    | 'renderTemplate'
    | 'renderTemplateAsync';
  first?: 'templatePath' | 'destinationPath';
  second?: 'templatePath' | 'destinationPath';
  fromBasePath?: 'templatePath' | 'destinationPath';
  dest: (typeof fsOperations)[number];
  returnsUndefined?: boolean;
};

const testResults: FSOpResult[] = [
  { name: 'readTemplate', first: 'templatePath', dest: 'read' },
  {
    name: 'copyTemplate',
    second: 'destinationPath',
    fromBasePath: 'templatePath',
    dest: 'copy',
  },
  {
    name: 'copyTemplateAsync',
    first: 'templatePath',
    second: 'destinationPath',
    dest: 'copyAsync',
  },
  { name: 'readDestination', first: 'destinationPath', dest: 'read' },
  { name: 'writeDestination', first: 'destinationPath', dest: 'write' },
  {
    name: 'writeDestinationJSON',
    first: 'destinationPath',
    dest: 'writeJSON',
  },
  { name: 'deleteDestination', first: 'destinationPath', dest: 'delete' },
  {
    name: 'copyDestination',
    second: 'destinationPath',
    fromBasePath: 'destinationPath',
    dest: 'copy',
  },
  {
    name: 'moveDestination',
    first: 'destinationPath',
    second: 'destinationPath',
    fromBasePath: 'destinationPath',
    dest: 'move',
  },
  { name: 'existsDestination', first: 'destinationPath', dest: 'exists' },
  {
    name: 'renderTemplate',
    first: 'templatePath',
    second: 'destinationPath',
    dest: 'copyTpl',
    returnsUndefined: true,
  },
  {
    name: 'renderTemplateAsync',
    first: 'templatePath',
    second: 'destinationPath',
    dest: 'copyTplAsync',
  },
];

type BaseGenPaths = Record<string, string>;

describe('generators.Base (actions/fs)', () => {
  const baseReturns: BaseGenPaths = {
    templatePath: `templatePath${randomString()}`,
    destinationPath: `destinationPath${randomString()}`,
  };
  const configGetAll = { foo: 'bar' };
  let returns: Record<string, string>;
  let gen: Base;
  let base: BaseGenerator;

  beforeAll(() => {
    gen = new Base({ env: createEnv(), resolved: 'unknown', help: true });
  }, 10_000);

  beforeEach(() => {
    returns = {};
    base = new BaseGenerator([], { namespace: 'foo', help: true, resolved: 'unknown' });

    // Why not use a sinonStub for base.config as is done in #renderTemplate and #renderTemplateAsync below?
    //  base get config is not being tested in any way below.
    // @ts-expect-error Config is a string (not a symbol) and we know it exists on base  https://github.com/DefinitelyTyped/DefinitelyTyped/issues/33173
    exnode.spyOn(base, 'config', 'get').mockReturnValue({
      getAll() {
        return configGetAll;
      },
    });

    Object.assign(base, {
      templatePath: exnode.fn().mockReturnValue(baseReturns.templatePath),
      destinationPath: exnode.fn().mockReturnValue(baseReturns.destinationPath),
      renderTemplate: Base.prototype.renderTemplate,
      renderTemplateAsync: Base.prototype.renderTemplateAsync,
      renderTemplates: Base.prototype.renderTemplates,
      renderTemplatesAsync: Base.prototype.renderTemplatesAsync,
      checkEnvironmentVersion() {},
      fs: {},
    });
    for (const op of fsOperations) {
      const returnValue = randomString();
      base.fs[op] = exnode.fn<(...args: any[]) => any>().mockReturnValue(returnValue);
      returns[op] = returnValue;
    }
  });

  for (const operation of testResults) {
    const passedArg1 = randomString();
    const passedArg2 = randomString();
    // A plain object in writeDestinationJSON's replacer position selects its options form, so pass an array replacer.
    const passedArg3 = operation.name === 'writeDestinationJSON' ? ['key'] : {};
    const passedArg4 = { foo: 'bar' };

    describe(`#${operation.name as string}`, () => {
      let returnValue: string | undefined;
      let expectedReturn: string | undefined;
      let firstArgumentHandler: ReturnType<typeof exnode.fn> | undefined;

      beforeEach(async () => {
        returnValue = await (base[operation.name] as any)(passedArg1, passedArg2, passedArg3, passedArg4);

        expectedReturn = operation.returnsUndefined ? undefined : returns[operation.dest];
        firstArgumentHandler = operation.first ? (base[operation.first] as ReturnType<typeof exnode.fn>) : undefined;
      });

      it('exists on the generator', () => {
        expect(operation.name in Base.prototype).toBeTruthy();
      });

      it('returns the correct value', () => {
        expect(returnValue).toBe(expectedReturn);
      });

      it('handles the first parameter', () => {
        if (firstArgumentHandler) {
          expect(firstArgumentHandler.mock.calls[0][0]).toBe(passedArg1);
        }
      });

      it('calls fs with correct arguments', () => {
        const destCall = base.fs[operation.dest] as ReturnType<typeof exnode.fn>;
        expect(destCall).toHaveBeenCalledTimes(1);
        const [call] = destCall.mock.calls;
        // First argument should be the trated first arguments
        expect(call[0]).toMatch(operation.first ? baseReturns[operation.first] : passedArg1);

        // Second argument should be the trated first arguments
        if (operation.second) {
          expect(call[1]).toMatch(baseReturns[operation.second]);
        } else {
          expect(call[1]).toMatch(passedArg2);
        }

        expect(call[2]).toMatchObject(passedArg3);
        expect(call[3].foo).toMatch(passedArg4.foo);
        if (operation.fromBasePath) {
          expect(call[2].fromBasePath).toMatch(baseReturns[operation.fromBasePath]);
        }
      });
    });
  }

  describe('#editorMetadata', () => {
    const editorMetadata = { foo: 'bar' };
    const metadataArgument: Record<string, number> = {
      copyTemplate: 2,
      copyTemplateAsync: 2,
      copyDestination: 2,
      writeDestination: 2,
      writeDestinationJSON: 4,
      renderTemplate: 3,
      renderTemplateAsync: 3,
    };

    it('is undefined by default', () => {
      expect(
        new BaseGenerator([], { namespace: 'foo', help: true, resolved: 'unknown' }).editorMetadata,
      ).toBeUndefined();
    });

    describe('when not set', () => {
      for (const [name, position] of Object.entries(metadataArgument)) {
        it(`${name} passes no metadata`, async () => {
          const op = testResults.find(result => result.name === name)!;
          await (base[op.name] as any)('from', 'to', {}, {});
          const [call] = (base.fs[op.dest] as ReturnType<typeof exnode.fn>).mock.calls;
          expect(call[position]?.metadata).toBeUndefined();
        });
      }
    });

    describe('when set', () => {
      beforeEach(() => {
        exnode.spyOn(base, 'editorMetadata', 'get').mockReturnValue(editorMetadata);
      });

      for (const [name, position] of Object.entries(metadataArgument)) {
        it(`${name} passes the metadata`, async () => {
          const op = testResults.find(result => result.name === name)!;
          await (base[op.name] as any)('from', 'to', {}, {});
          const [call] = (base.fs[op.dest] as ReturnType<typeof exnode.fn>).mock.calls;
          expect(call[position].metadata).toEqual(editorMetadata);
        });
      }

      it('writeDestination merges explicit metadata over the generator metadata', () => {
        base.writeDestination('file.txt', 'content', { metadata: { foo: 'baz', other: true } });
        const [call] = (base.fs.write as ReturnType<typeof exnode.fn>).mock.calls;
        expect(call[2].metadata).toEqual({ foo: 'baz', other: true });
      });

      it('renderTemplate merges explicit metadata over the generator metadata', () => {
        base.renderTemplate('from', 'to', {}, { metadata: { other: true } });
        const [call] = (base.fs.copyTpl as ReturnType<typeof exnode.fn>).mock.calls;
        expect(call[3].metadata).toEqual({ foo: 'bar', other: true });
        expect(call[3].transformOptions.context).toBe(base);
      });

      it('writeDestination passes the stat of the deprecated signature with the generator metadata', () => {
        const stat = { isFile: () => true };
        base.writeDestination('file', 'content', stat as any);
        const [call] = (base.fs.write as ReturnType<typeof exnode.fn>).mock.calls;
        expect(call[2]).toEqual({ stat, metadata: editorMetadata });
      });
    });
  });

  describe('#allowOutsideRoot', () => {
    // [helper name, argument index of the options object, mem-fs argument index of the forwarded options]
    const optionsArgument: Array<[name: string, position: number, destPosition: number]> = [
      ['copyTemplate', 2, 2],
      ['copyTemplateAsync', 2, 2],
      ['copyDestination', 2, 2],
      ['moveDestination', 2, 2],
      ['writeDestination', 2, 2],
      ['writeDestinationJSON', 4, 4],
      ['deleteDestination', 1, 1],
      ['renderTemplate', 3, 3],
      ['renderTemplateAsync', 3, 3],
    ];

    for (const [name, position, destPosition] of optionsArgument) {
      it(`${name} passes allowOutsideRoot to path methods and strips it from fs options`, async () => {
        const op = testResults.find(result => result.name === name)!;
        // A plain object in writeDestinationJSON's replacer position selects its options form, so pass a null replacer.
        const args: unknown[] = name === 'writeDestinationJSON' ? ['from', 'to', null, 2] : ['from', 'to', {}, {}];
        args[position] = { allowOutsideRoot: true, foo: 'bar' };
        await (base[op.name] as any)(...args);

        for (const pathMethod of new Set([op.first, op.second].filter(Boolean))) {
          const handler = base[pathMethod!] as ReturnType<typeof exnode.fn>;
          const pathCalls = handler.mock.calls.filter(call => call.length > 0);
          expect(pathCalls.length).toBeGreaterThan(0);
          for (const call of pathCalls) {
            expect(call.at(-1)).toEqual({ allowOutsideRoot: true });
          }
        }

        const [call] = (base.fs[op.dest] as ReturnType<typeof exnode.fn>).mock.calls;
        expect(call[destPosition]).not.toHaveProperty('allowOutsideRoot');
        expect(call[destPosition].foo).toBe('bar');
      });
    }

    for (const name of ['readTemplate', 'readDestination'] as const) {
      it(`${name} passes allowOutsideRoot to the path method and strips it from read options`, () => {
        const op = testResults.find(result => result.name === name)!;
        base[name]('file', { allowOutsideRoot: true, defaults: 'x' });
        const [pathCall] = (base[op.first!] as ReturnType<typeof exnode.fn>).mock.calls;
        expect(pathCall).toEqual(['file', { allowOutsideRoot: true }]);
        const [call] = (base.fs.read as ReturnType<typeof exnode.fn>).mock.calls;
        expect(call[1]).toEqual({ defaults: 'x' });
      });
    }

    it('readDestinationJSON passes allowOutsideRoot to destinationPath', () => {
      base.fs.readJSON = exnode.fn<(...args: any[]) => any>();
      base.readDestinationJSON('file', undefined, { allowOutsideRoot: true });
      const [pathCall] = (base.destinationPath as ReturnType<typeof exnode.fn>).mock.calls;
      expect(pathCall).toEqual(['file', { allowOutsideRoot: true }]);
    });

    it('existsDestination passes allowOutsideRoot to destinationPath', () => {
      base.existsDestination('file', { allowOutsideRoot: true });
      const [pathCall] = (base.destinationPath as ReturnType<typeof exnode.fn>).mock.calls;
      expect(pathCall).toEqual(['file', { allowOutsideRoot: true }]);
    });

    it('writeDestinationJSON accepts replacer and space inside options', () => {
      const replacer = ['a'];
      base.writeDestinationJSON(
        'file',
        { a: 1 },
        { replacer, space: 4, allowOutsideRoot: true, metadata: { foo: 'bar' } },
      );
      const [pathCall] = (base.destinationPath as ReturnType<typeof exnode.fn>).mock.calls;
      expect(pathCall).toEqual(['file', { allowOutsideRoot: true }]);
      const [call] = (base.fs.writeJSON as ReturnType<typeof exnode.fn>).mock.calls;
      expect(call.slice(1)).toEqual([{ a: 1 }, replacer, 4, { metadata: { foo: 'bar' } }]);
    });

    it('writeDestinationJSON keeps null, array and function replacers positional', () => {
      const fn = (_key: string, value: unknown) => value;
      for (const replacer of [null, ['a'], fn]) {
        base.writeDestinationJSON('file', { a: 1 }, replacer as any, 2, { allowOutsideRoot: true });
        const call = (base.fs.writeJSON as ReturnType<typeof exnode.fn>).mock.calls.at(-1)!;
        expect(call.slice(2)).toEqual([replacer, 2, {}]);
      }
    });

    it('writeDestination keeps the deprecated stat argument untouched', () => {
      const stat = { isFile: () => true };
      base.writeDestination('file', 'content', stat as any);
      const [call] = (base.fs.write as ReturnType<typeof exnode.fn>).mock.calls;
      expect(call[2]).toBe(stat);
    });

    it('renderTemplates forwards allowOutsideRoot from template copyOptions', () => {
      base.renderTemplates([{ source: 'from', destination: 'to', copyOptions: { allowOutsideRoot: true } }], {});
      const templateCalls = (base.templatePath as ReturnType<typeof exnode.fn>).mock.calls.filter(
        call => call.length > 0,
      );
      expect(templateCalls).toEqual([['from', { allowOutsideRoot: true }]]);
      const [call] = (base.fs.copyTpl as ReturnType<typeof exnode.fn>).mock.calls;
      expect(call[3]).not.toHaveProperty('allowOutsideRoot');
    });
  });

  describe('templateContext feature', () => {
    let root: string;
    const createGenerator = (features?: BaseFeatures) => {
      const generator = new Base({ env: createEnv(), namespace: 'dummy:app' }, features);
      generator.sourceRoot(path.join(root, 'templates'));
      generator.destinationRoot(path.join(root, 'destination'));
      (generator as any).foo = 'from-generator';
      return generator;
    };

    beforeAll(() => {
      root = mkdtempSync(path.join(os.tmpdir(), 'yeoman-template-context-'));
      mkdirSync(path.join(root, 'templates'), { recursive: true });
      writeFileSync(path.join(root, 'templates', 'data.txt'), '<%= name %>');
      writeFileSync(path.join(root, 'templates', 'context.txt'), '<%= this.foo %>');
      writeFileSync(path.join(root, 'templates', 'method.txt'), "<%= this.destinationPath('file') %>");
      writeFileSync(path.join(root, 'templates', 'tag.txt'), '<%= Object.prototype.toString.call(this) %>');
      writeFileSync(path.join(root, 'templates', 'configs.txt'), '<%= name %> <%= generator %> <%= instance %>');
    });

    afterAll(() => {
      rmSync(root, { recursive: true, force: true });
    });

    it("renders with the generator as the context, without a warning, with 'generator'", async () => {
      const generator = createGenerator({ templateContext: 'generator' });
      const log = exnode.fn();
      (generator as any).log = log;
      generator.renderTemplate('context.txt', 'sync.txt', {});
      await generator.renderTemplateAsync('context.txt', 'async.txt', {});
      expect(generator.readDestination('sync.txt')).toBe('from-generator');
      expect(generator.readDestination('async.txt')).toBe('from-generator');
      expect(log).not.toHaveBeenCalled();
    });

    it("renders with the generator as the context, warning once by template and property, with 'warn'", async () => {
      const generator = createGenerator({ templateContext: 'warn' });
      const log = exnode.fn();
      (generator as any).log = log;
      generator.renderTemplate('context.txt', 'sync.txt', {});
      await generator.renderTemplateAsync('context.txt', 'async.txt', {});
      generator.renderTemplate('context.txt', 'again.txt', {});
      expect(generator.readDestination('sync.txt')).toBe('from-generator');
      expect(generator.readDestination('async.txt')).toBe('from-generator');
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][0]).toMatch(
        /Template .*context\.txt reads this\.foo: the generator will not be the context/,
      );
    });

    it("calls a method of the generator with the generator as this with 'warn'", () => {
      const generator = createGenerator({ templateContext: 'warn' });
      (generator as any).log = exnode.fn();
      generator.renderTemplate('method.txt', 'method.txt', {});
      expect(generator.readDestination('method.txt')).toBe(generator.destinationPath('file'));
    });

    it('renders with the generator as the context, without a warning, by default', async () => {
      const generator = createGenerator();
      const log = exnode.fn();
      (generator as any).log = log;
      generator.renderTemplate('context.txt', 'sync.txt', {});
      await generator.renderTemplateAsync('context.txt', 'async.txt', {});
      expect(generator.readDestination('sync.txt')).toBe('from-generator');
      expect(generator.readDestination('async.txt')).toBe('from-generator');
      expect(log).not.toHaveBeenCalled();
    });

    it("passes no context with 'none'", async () => {
      const generator = createGenerator({ templateContext: 'none' });
      const log = exnode.fn();
      (generator as any).log = log;
      generator.renderTemplate('data.txt', 'data.txt', { name: 'data' });
      generator.renderTemplate('context.txt', 'sync.txt', {});
      await generator.renderTemplateAsync('context.txt', 'async.txt', {});
      expect(generator.readDestination('data.txt')).toBe('data');
      expect(generator.readDestination('sync.txt')).toBe('');
      expect(generator.readDestination('async.txt')).toBe('');
      expect(log).not.toHaveBeenCalled();
    });

    it("renders the data of a template with 'throw'", async () => {
      const generator = createGenerator({ templateContext: 'throw' });
      generator.renderTemplate('data.txt', 'sync.txt', { name: 'sync' });
      await generator.renderTemplateAsync('data.txt', 'async.txt', { name: 'async' });
      generator.renderTemplates([{ source: 'data.txt', destination: 'many.txt' }], { name: 'many' });
      expect(generator.readDestination('sync.txt')).toBe('sync');
      expect(generator.readDestination('async.txt')).toBe('async');
      expect(generator.readDestination('many.txt')).toBe('many');
    });

    it("throws naming the template and the property read from this with 'throw'", async () => {
      const generator = createGenerator({ templateContext: 'throw' });
      const message = /Template .*context\.txt reads this\.foo: the generator is not the context of its templates/;
      expect(() => generator.renderTemplate('context.txt', 'sync.txt', {})).toThrow(message);
      await expect(generator.renderTemplateAsync('context.txt', 'async.txt', {})).rejects.toThrow(message);
    });

    it("lets a template read a symbol of this with 'throw'", () => {
      const generator = createGenerator({ templateContext: 'throw' });
      generator.renderTemplate('tag.txt', 'tag.txt', {});
      expect(generator.readDestination('tag.txt')).toBe('[object Object]');
    });

    it("warns on the console with 'warn' when the generator has no log", () => {
      const generator = createGenerator({ templateContext: 'warn' });
      (generator as any).log = undefined;
      const warn = exnode.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        generator.renderTemplate('context.txt', 'sync.txt', {});
        expect(generator.readDestination('sync.txt')).toBe('from-generator');
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toMatch(/Template .*context\.txt reads this\.foo/);
      } finally {
        warn.mockRestore();
      }
    });

    it('uses a context passed in transformOptions', () => {
      const generator = createGenerator({ templateContext: 'throw' });
      generator.renderTemplate('context.txt', 'sync.txt', {}, { transformOptions: { context: { foo: 'explicit' } } });
      expect(generator.readDestination('sync.txt')).toBe('explicit');
    });

    it('takes the ejs options then the copy options of the deprecated signature', async () => {
      const generator = createGenerator({ templateContext: 'throw' });
      const ejsOptions = { context: { foo: 'explicit' } };
      generator.renderTemplate('context.txt', 'sync.txt', {}, ejsOptions as any);
      await generator.renderTemplateAsync('context.txt', 'async.txt', {}, ejsOptions as any);
      const renderTemplate = generator.renderTemplate as (...args: unknown[]) => void;
      const renderTemplateAsync = generator.renderTemplateAsync as (...args: unknown[]) => Promise<void>;
      const copyOptions = { metadata: { foo: 'bar' } };
      renderTemplate.call(generator, 'data.txt', 'compat-sync.txt', { name: 'sync' }, {}, copyOptions);
      await renderTemplateAsync.call(generator, 'data.txt', 'compat-async.txt', { name: 'async' }, {}, copyOptions);
      expect(generator.readDestination('sync.txt')).toBe('explicit');
      expect(generator.readDestination('async.txt')).toBe('explicit');
      expect(generator.readDestination('compat-sync.txt')).toBe('sync');
      expect(generator.readDestination('compat-async.txt')).toBe('async');
    });

    describe('without template data', () => {
      it('renders the config, the generator config and the instance config', async () => {
        const generator = new Base({ env: createEnv(), namespace: 'dummy:app', namespaceId: 'dummy:app#one' });
        generator.sourceRoot(path.join(root, 'templates'));
        generator.destinationRoot(path.join(root, 'destination'));
        generator.config.set({ name: 'config', generator: 'config', instance: 'config' });
        generator.generatorConfig!.set({ generator: 'generator', instance: 'generator' });
        generator.instanceConfig!.set({ instance: 'instance' });
        generator.renderTemplate('configs.txt', 'sync.txt');
        await generator.renderTemplateAsync('configs.txt', 'async.txt');
        generator.renderTemplates([{ source: 'configs.txt', destination: 'many.txt' }]);
        await generator.renderTemplatesAsync([{ source: 'configs.txt', destination: 'many-async.txt' }]);
        for (const file of ['sync.txt', 'async.txt', 'many.txt', 'many-async.txt']) {
          expect(generator.readDestination(file)).toBe('config generator instance');
        }
      });

      it('renders the config at a path given as the template data', async () => {
        const generator = createGenerator();
        generator.config.set({ name: 'root', nested: { name: 'nested' } });
        generator.renderTemplates([{ source: 'data.txt', destination: 'many.txt' }], 'nested');
        await generator.renderTemplatesAsync([{ source: 'data.txt', destination: 'many-async.txt' }], 'nested');
        expect(generator.readDestination('many.txt')).toBe('nested');
        expect(generator.readDestination('many-async.txt')).toBe('nested');
      });
    });
  });

  describe('#copyTemplate source root', () => {
    let root: string;
    const createGenerator = () => {
      const generator = new Base({ env: createEnv(), namespace: 'dummy:app' });
      generator.sourceRoot(path.join(root, 'templates'));
      generator.destinationRoot(path.join(root, 'destination'));
      return generator;
    };

    beforeAll(() => {
      root = mkdtempSync(path.join(os.tmpdir(), 'yeoman-copy-template-'));
      mkdirSync(path.join(root, 'templates'), { recursive: true });
      writeFileSync(path.join(root, 'templates', 'inside.txt'), 'inside');
      writeFileSync(path.join(root, 'templates', 'second.txt'), 'second');
      writeFileSync(path.join(root, 'outside.txt'), 'outside');
    });

    afterAll(() => {
      rmSync(root, { recursive: true, force: true });
    });

    it('copies the templates inside the source root', () => {
      const generator = createGenerator();
      generator.copyTemplate('inside.txt', 'inside.txt');
      generator.copyTemplate('*.txt', 'globbed');
      expect(generator.readDestination('inside.txt')).toBe('inside');
      expect(generator.readDestination('globbed/inside.txt')).toBe('inside');
    });

    it('throws on a template outside the source root, like copyTemplateAsync', async () => {
      const generator = createGenerator();
      const message = /outside the source root/;
      expect(() => generator.copyTemplate('../outside.txt', 'outside.txt')).toThrow(message);
      expect(() => generator.copyTemplate(['inside.txt', path.join(root, 'outside.txt')], 'files')).toThrow(message);
      await expect(generator.copyTemplateAsync('../outside.txt', 'outside.txt')).rejects.toThrow(message);
      expect(generator.existsDestination('outside.txt')).toBe(false);
    });

    it('copies a list of templates inside the source root with copyTemplateAsync', async () => {
      const generator = createGenerator();
      await generator.copyTemplateAsync(['inside.txt', 'second.txt'], 'files');
      expect(generator.readDestination('files/inside.txt')).toBe('inside');
      expect(generator.readDestination('files/second.txt')).toBe('second');
    });

    it('copies a template outside the source root with allowOutsideRoot', () => {
      const generator = createGenerator();
      generator.copyTemplate('../outside.txt', 'outside.txt', { allowOutsideRoot: true });
      expect(generator.readDestination('outside.txt')).toBe('outside');
    });
  });

  for (const [name, dest] of [
    ['renderTemplate', 'copyTpl'],
    ['renderTemplateAsync', 'copyTplAsync'],
  ] as const) {
    describe(`#${name}`, () => {
      const getAllReturn = {};
      const getPathReturn = { foo: 'bar' };
      let copyTpl: ReturnType<typeof exnode.fn>;

      beforeEach(() => {
        exnode.spyOn(gen, 'sourceRoot').mockReturnValue('');
        exnode.spyOn(gen, 'destinationRoot').mockReturnValue('');
        exnode.spyOn(gen.config, 'getAll').mockReturnValue(getAllReturn);
        exnode.spyOn(gen.config, 'getPath').mockReturnValue(getPathReturn);
        copyTpl = exnode.spyOn(gen.fs, dest).mockReturnValue(undefined as any) as ReturnType<typeof exnode.fn>;
      });

      afterEach(() => {
        exnode.restoreAllMocks();
      });

      it('gets default data from config', async () => {
        await gen[name]('a', 'b');
        expect(copyTpl).toHaveBeenCalledTimes(1);
        expect(copyTpl.mock.calls[0][ARG_DATA]).toBe(getAllReturn);
      });

      it('gets data with path from config', async () => {
        await gen[name]('a', 'b', 'test');
        expect(copyTpl).toHaveBeenCalledTimes(1);
        expect(copyTpl.mock.calls[0][ARG_DATA]).toBe(getPathReturn);
      });

      it('concatenates source and destination', async () => {
        const source = ['a', 'b'];
        const destination = ['b', 'a'];
        const data = {};

        await gen[name](source, destination, data);

        expect(copyTpl).toHaveBeenCalledTimes(1);
        const [firstCall] = copyTpl.mock.calls;
        expect(firstCall[ARG_FROM]).toBe(path.join(...source));
        expect(firstCall[ARG_TO]).toBe(path.join(...destination));
        expect(firstCall[ARG_DATA]).toBe(data);
      });
    });
  }

  for (const [name, dest] of [
    ['renderTemplates', 'copyTpl'],
    ['renderTemplatesAsync', 'copyTplAsync'],
  ] as const) {
    describe(`#${name}`, () => {
      let copyTpl: ReturnType<typeof exnode.fn>;

      beforeEach(() => {
        exnode.spyOn(gen, 'sourceRoot').mockReturnValue('');
        exnode.spyOn(gen, 'destinationRoot').mockReturnValue('');
        copyTpl = exnode.spyOn(gen.fs, dest).mockReturnValue(undefined as any) as ReturnType<typeof exnode.fn>;
      });

      afterEach(() => {
        exnode.restoreAllMocks();
      });

      it('handles more than 1 template', async () => {
        const data = {};
        const copyOptions = {};

        await gen[name]([{ source: 'foo' }, { source: 'bar', destination: 'bar2', copyOptions }], data);

        expect(copyTpl).toHaveBeenCalledTimes(2);
        const [firstCall, secondCall] = copyTpl.mock.calls;
        expect(firstCall[ARG_FROM]).toBe('foo');
        expect(firstCall[ARG_TO]).toBe('foo');
        expect(firstCall[ARG_DATA]).toBe(data);
        expect(secondCall[ARG_FROM]).toBe('bar');
        expect(secondCall[ARG_TO]).toBe('bar2');
        expect(secondCall[ARG_DATA]).toBe(data);
        expect(secondCall[ARG_COPYSETTINGS]).toMatchObject({ ...copyOptions, fromBasePath: expect.any(String) });
      });

      it('skips templates based on when callback', async () => {
        const data = {};

        await gen[name]([{ source: 'foo' }, { source: 'bar', when: () => false, destination: 'bar2' }], data);

        expect(copyTpl).toHaveBeenCalledTimes(1);
        const [firstCall] = copyTpl.mock.calls;
        expect(firstCall[ARG_FROM]).toBe('foo');
        expect(firstCall[ARG_TO]).toBe('foo');
        expect(firstCall[ARG_DATA]).toBe(data);
      });

      it('passes the data to when callback', async () => {
        const templateData: TemplateData = {};
        let receivedData: TemplateData | undefined;

        await gen[name](
          [
            {
              source: 'foo',
              when(data: TemplateData) {
                receivedData = data;
                return false;
              },
            },
          ],
          templateData,
        );

        expect(copyTpl).not.toHaveBeenCalled();
        expect(receivedData).toBe(templateData);
      });
    });
  }

  describe('#moveDestination (source deletion)', () => {
    it('deletes the source relative to the destination root', () => {
      const generator = new Base({ env: createEnv(), resolved: 'unknown', help: true });
      const destinationRoot = path.join(process.cwd(), `move-destination-${randomString()}`);
      const destinationRootStub = exnode.spyOn(generator, 'destinationRoot').mockReturnValue(destinationRoot);

      try {
        generator.writeDestination('a.txt', 'foo');
        generator.moveDestination('a.txt', 'b.txt');

        expect(generator.readDestination('b.txt')).toBe('foo');
        expect(generator.existsDestination('a.txt')).toBe(false);
      } finally {
        destinationRootStub.mockRestore();
      }
    });
  });

  describe('destination files', () => {
    const createGenerator = () => {
      const generator = new Base({ env: createEnv(), resolved: 'unknown', help: true });
      generator.destinationRoot(path.join(os.tmpdir(), `yeoman-destination-${randomString()}`));
      return generator;
    };

    it('deletes a list of files relative to the destination root', () => {
      const generator = createGenerator();
      generator.writeDestination('a.txt', 'a');
      generator.writeDestination('b.txt', 'b');
      generator.writeDestination('c.txt', 'c');
      generator.deleteDestination(['a.txt', 'b.txt']);
      expect(generator.existsDestination('a.txt')).toBe(false);
      expect(generator.existsDestination('b.txt')).toBe(false);
      expect(generator.existsDestination('c.txt')).toBe(true);
    });

    it('reads a JSON file relative to the destination root, else the defaults', () => {
      const generator = createGenerator();
      generator.writeDestinationJSON('file.json', { a: 1 });
      expect(generator.readDestinationJSON('file.json')).toEqual({ a: 1 });
      expect(generator.readDestinationJSON('missing.json', { b: 2 })).toEqual({ b: 2 });
    });
  });
});
