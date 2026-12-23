import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Buffer } from 'node:buffer';
import createDebug from 'debug';
import { afterAll, beforeAll, beforeEach, describe, exnode, expect, it } from 'expect-node';
import { passthrough } from '@yeoman/transform';
import Environment from 'yeoman-environment';
import helpers from 'yeoman-test';
import { TestAdapter } from '@yeoman/adapter/testing';
import Base from './utils.ts';

const srcIndexUrl = pathToFileURL(fileURLToPath(new URL('../src/index.ts', import.meta.url))).href;

const createEnv = (options: ConstructorParameters<typeof Environment>[0] = {}) =>
  new Environment({ skipInstall: true, adapter: new TestAdapter(), ...options });

describe('TasksGenerator', () => {
  let env: Environment;
  let generatorDir: string;

  beforeAll(() => {
    // Generator modules outside of the package: a factory export, a file, and a templates folder.
    generatorDir = mkdtempSync(path.join(os.tmpdir(), 'yeoman-lifecycle-'));
    writeFileSync(
      path.join(generatorDir, 'factory.js'),
      `export const createGenerator = async env => {
  const { default: Base } = await import(${JSON.stringify(srcIndexUrl)});
  return class extends Base {
    writing() {
      env.factoryRan = true;
    }
  };
};
`,
    );
    writeFileSync(
      path.join(generatorDir, 'file.js'),
      `import Base from ${JSON.stringify(srcIndexUrl)};
export default class extends Base {
  writing() {
    this.env.fileRan = true;
  }
}
`,
    );
    writeFileSync(
      path.join(generatorDir, 'default-factory.js'),
      `export default {
  async createGenerator(env) {
    const { default: Base } = await import(${JSON.stringify(srcIndexUrl)});
    return class extends Base {
      writing() {
        env.defaultFactoryRan = true;
      }
    };
  },
};
`,
    );
    writeFileSync(
      path.join(generatorDir, 'transpiled-factory.cjs'),
      `exports.default = {
  async createGenerator(env) {
    const { default: Base } = await import(${JSON.stringify(srcIndexUrl)});
    return class extends Base {
      writing() {
        env.transpiledFactoryRan = true;
      }
    };
  },
};
`,
    );
    writeFileSync(path.join(generatorDir, 'no-generator.js'), 'export const notAGenerator = true;\n');
    mkdirSync(path.join(generatorDir, 'templates'));
    writeFileSync(path.join(generatorDir, 'templates', 'greeting.txt'), 'Hello <%= name %>');
  });

  afterAll(() => {
    rmSync(generatorDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await helpers.prepareTemporaryDir().run();
    env = createEnv();
  });

  const createGenerator = <G extends typeof Base>(Generator: G, options: Record<string, any> = {}) =>
    new Generator([], { namespace: 'lifecycle:app', env, ...options }) as InstanceType<G>;

  describe('class fields', () => {
    it('declares its fields without initializing them on the generator', () => {
      const generator = createGenerator(class extends Base {});
      expect(Object.hasOwn(generator, 'customLifecycle')).toBe(false);
      expect(Object.hasOwn(generator, 'runningState')).toBe(false);
    });
  });

  describe('#registerPriorities()', () => {
    it('edits an existing priority', () => {
      const generator = createGenerator(class extends Base {});
      generator.registerPriorities([{ priorityName: 'writing', edit: true, args: ['edited'] }]);
      expect(generator._queues.writing).toEqual({
        priorityName: 'writing',
        queueName: 'writing',
        args: ['edited'],
        edit: undefined,
      });
    });

    it('throws editing an unknown priority', () => {
      const generator = createGenerator(class extends Base {});
      expect(() => generator.registerPriorities([{ priorityName: 'unknown', edit: true }])).toThrow(
        'Error editing priority unknown, not found',
      );
    });

    it('does not queue the tasks of a skipped priority', async () => {
      const calls: string[] = [];
      const generator = createGenerator(
        class extends Base {
          initializing() {
            calls.push('initializing');
          }

          writing() {
            calls.push('writing');
          }
        },
      );
      generator.registerPriorities([{ priorityName: 'writing', edit: true, skip: true }]);
      await env.runGenerator(generator);
      expect(calls).toEqual(['initializing']);
    });
  });

  describe('#queueOwnTasks()', () => {
    it('prompts the registered questions before the tasks, storing the answers in the config', async () => {
      env = createEnv({ adapter: new TestAdapter({ mockedAnswers: { name: 'world' } }) });
      let nameInWriting: string | undefined;
      const generator = createGenerator(
        class extends Base {
          writing() {
            nameInWriting = this.config.get('name');
          }
        },
      );
      generator.registerConfigPrompts([{ type: 'input', name: 'name', message: 'Name?' }]);
      await env.runGenerator(generator);
      expect(nameInWriting).toBe('world');
    });

    it('copies the templates of a generator without tasks but with registered questions', async () => {
      env = createEnv({ adapter: new TestAdapter({ mockedAnswers: { name: 'world' } }) });
      const generator = createGenerator(class extends Base {}, { resolved: path.join(generatorDir, 'index.js') });
      generator.registerConfigPrompts([{ type: 'input', name: 'name', message: 'Name?' }]);
      await env.runGenerator(generator);
      expect(readFileSync(generator.destinationPath('greeting.txt'), 'utf8')).toBe('Hello world');
    });
  });

  describe('#queueTask()', () => {
    it('logs the queued task when debugging', () => {
      const namespaces = createDebug.disable();
      const { log } = createDebug;
      const debugLog = exnode.fn();
      createDebug.log = debugLog;
      createDebug.enable('yeoman:generator');
      try {
        const generator = createGenerator(class extends Base {});
        generator.queueTask({ method() {}, taskName: 'debugged', queueName: 'writing' });
      } finally {
        createDebug.log = log;
        createDebug.disable();
        if (namespaces) createDebug.enable(namespaces);
      }

      expect(debugLog).toHaveBeenCalledWith(
        expect.stringMatching(/Queueing lifecycle:app#debugged with options .*taskName: 'debugged'/),
      );
    });
  });

  describe('#extractTasksFromPriority()', () => {
    it('extracts the task from the task origin', () => {
      const generator = createGenerator(
        class extends Base {
          writing() {}
        },
      );
      const origin = { writing() {} };
      expect(generator.extractTasksFromPriority('writing', { taskOrigin: origin })).toEqual([
        expect.objectContaining({ taskName: 'writing', method: origin.writing }),
      ]);
    });

    it('extracts no task from a task origin without the priority', () => {
      const generator = createGenerator(
        class extends Base {
          writing() {}
        },
      );
      expect(generator.extractTasksFromPriority('writing', { taskOrigin: {} })).toEqual([]);
    });
  });

  describe('#executeTask()', () => {
    it('passes the generator arguments to a task out of the priorities', async () => {
      const generator = new Base(['arg'], { namespace: 'lifecycle:app', env });
      const method = exnode.fn();
      await generator.executeTask({ method, taskName: 'task', queueName: 'not-a-priority' });
      expect(method).toHaveBeenCalledWith('arg');
    });

    it('emits the done event of a generator without namespace', async () => {
      const generator = createGenerator(class extends Base {}, { namespace: '' });
      const done = exnode.fn();
      env.on('done$unknownnamespace#task', done);
      await generator.executeTask({ method() {}, taskName: 'task' });
      expect(done).toHaveBeenCalledWith(expect.objectContaining({ generator, namespace: '' }));
    });

    it('throws when building the arguments throws', async () => {
      const generator = createGenerator(class extends Base {});
      const method = exnode.fn();
      await expect(
        generator.executeTask({
          method,
          taskName: 'failing',
          args() {
            throw new Error('no arguments');
          },
        }),
      ).rejects.toThrow('Error while building arguments for lifecycle:app#failing: no arguments');
      expect(method).not.toHaveBeenCalled();
    });

    it('logs the error of a failing task', async () => {
      const generator = createGenerator(class extends Base {});
      const error = exnode.fn();
      (generator as any).log = { error };
      await expect(
        generator.executeTask({
          method() {
            throw new Error('failed');
          },
          taskName: 'failing',
        }),
      ).rejects.toThrow('failed');
      expect(error).toHaveBeenCalledWith('An error occured while running lifecycle:app#failing');
    });

    it('logs the error of a failing task to the debug log of a generator without log', async () => {
      const namespaces = createDebug.disable();
      const { log } = createDebug;
      const debugLog = exnode.fn();
      createDebug.log = debugLog;
      createDebug.enable('yeoman:generator');
      try {
        const generator = createGenerator(class extends Base {});
        (generator as any).log = undefined;
        await expect(
          generator.executeTask({
            method() {
              throw new Error('failed');
            },
            taskName: 'failing',
          }),
        ).rejects.toThrow('failed');
      } finally {
        createDebug.log = log;
        createDebug.disable();
        if (namespaces) createDebug.enable(namespaces);
      }

      expect(debugLog).toHaveBeenCalledWith(
        expect.stringMatching(/An error occured while running lifecycle:app#failing/),
      );
    });
  });

  describe('#composeWith()', () => {
    let generator: Base;
    let composeWith: ReturnType<typeof exnode.spyOn>;
    const Composed = class extends Base {
      writing() {}
    };

    beforeEach(() => {
      env.register(Composed, { namespace: 'composed:gen' });
      generator = createGenerator(Composed, { foo: 'bar', skipCache: true });
      composeWith = exnode.spyOn(env, 'composeWith');
    });

    it('forwards every option with forwardOptions', async () => {
      await generator.composeWith('composed:gen', { forwardOptions: true });
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorOptions: expect.objectContaining({ foo: 'bar', skipCache: true }) }),
      );
    });

    it('forwards only the skip options without forwardOptions', async () => {
      await generator.composeWith('composed:gen', { generatorOptions: { bar: 'baz' } as any });
      const [[, { generatorOptions }]] = composeWith.mock.calls;
      expect(generatorOptions).toMatchObject({ bar: 'baz', skipCache: true });
      expect(generatorOptions).not.toHaveProperty('foo');
    });

    it('composes immediately when passed true', async () => {
      await generator.composeWith('composed:gen', true);
      expect(composeWith).toHaveBeenCalledWith('composed:gen', expect.objectContaining({ schedule: false }));
    });

    it('schedules when passed false', async () => {
      await generator.composeWith('composed:gen', false);
      expect(composeWith).toHaveBeenCalledWith('composed:gen', expect.objectContaining({ schedule: true }));
    });

    it('passes the arguments and the options', async () => {
      await generator.composeWith('composed:gen', ['arg'], { bar: 'baz' } as any);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({
          generatorArgs: ['arg'],
          generatorOptions: expect.objectContaining({ bar: 'baz' }),
          schedule: true,
        }),
      );
    });

    it('passes the arguments and the options, composing immediately', async () => {
      await generator.composeWith('composed:gen', ['arg'], {}, true);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
      );
    });

    it('passes the arguments, composing immediately', async () => {
      await generator.composeWith('composed:gen', ['arg'], true as any);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
      );
    });

    it('passes the arguments alone', async () => {
      await generator.composeWith('composed:gen', ['arg']);
      const [[, options]] = composeWith.mock.calls;
      expect(options.generatorArgs).toEqual(['arg']);
      expect(options).not.toHaveProperty('schedule');
    });

    it('takes the arguments from the arguments option', async () => {
      await generator.composeWith('composed:gen', { arguments: ['arg'] } as any);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorArgs: ['arg'], schedule: true }),
      );
    });

    it('takes the arguments from the args option, composing immediately', async () => {
      await generator.composeWith('composed:gen', { args: ['arg'] } as any, true);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
      );
    });

    it('composes immediately without options', async () => {
      await generator.composeWith('composed:gen', ['arg'], undefined, true);
      expect(composeWith).toHaveBeenCalledWith(
        'composed:gen',
        expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
      );
    });

    it('composes every generator of an array immediately without options', async () => {
      env.register(Composed, { namespace: 'other:gen' });
      await generator.composeWith(['composed:gen', 'other:gen'], ['arg'], undefined, true);
      for (const namespace of ['composed:gen', 'other:gen']) {
        expect(composeWith).toHaveBeenCalledWith(
          namespace,
          expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
        );
      }
    });

    it('composes every generator of an array', async () => {
      env.register(Composed, { namespace: 'other:gen' });
      const generators = await generator.composeWith(['composed:gen', 'other:gen'], ['arg']);
      expect(generators).toHaveLength(2);
      expect(composeWith.mock.calls.map(([namespace]) => namespace)).toEqual(['composed:gen', 'other:gen']);
    });

    it('composes every generator of an array immediately', async () => {
      env.register(Composed, { namespace: 'other:gen' });
      await generator.composeWith(['composed:gen', 'other:gen'], ['arg'], {}, true);
      for (const namespace of ['composed:gen', 'other:gen']) {
        expect(composeWith).toHaveBeenCalledWith(
          namespace,
          expect.objectContaining({ generatorArgs: ['arg'], schedule: false }),
        );
      }
    });

    it('composes with the namespace when forceResolve does not resolve it to a file', async () => {
      await generator.composeWith('composed:gen', { forceResolve: true });
      expect(composeWith).toHaveBeenCalledWith('composed:gen', expect.any(Object));
    });

    it('composes with the file the generator resolves to with forceResolve', async () => {
      generator = createGenerator(Composed, { resolved: path.join(generatorDir, 'index.js') });
      await generator.composeWith('file.js', { forceResolve: true });
      expect(composeWith).toHaveBeenCalledWith(path.join(generatorDir, 'file.js'), expect.any(Object));
    });

    it('composes with a generator file', async () => {
      const composed = await generator.composeWith(path.join(generatorDir, 'file.js'));
      expect(composed.options.resolved).toBe(path.join(generatorDir, 'file.js'));
      await env.runGenerator(generator);
      expect((env as any).fileRan).toBe(true);
    });

    it('composes with a generator created by the factory export of the module', async () => {
      const composed = await generator.composeWith(path.join(generatorDir, 'factory.js'));
      expect(composed.options.resolved).toBe(path.join(generatorDir, 'factory.js'));
      await env.runGenerator(generator);
      expect((env as any).factoryRan).toBe(true);
    });

    it('composes with a generator created by the factory of the default export of the module', async () => {
      await generator.composeWith(path.join(generatorDir, 'default-factory.js'));
      await env.runGenerator(generator);
      expect((env as any).defaultFactoryRan).toBe(true);
    });

    it('composes with a generator created by the factory of a transpiled default export', async () => {
      await generator.composeWith(path.join(generatorDir, 'transpiled-factory.cjs'));
      await env.runGenerator(generator);
      expect((env as any).transpiledFactoryRan).toBe(true);
    });

    it('fails for a module exporting no generator', async () => {
      await expect(generator.composeWith(path.join(generatorDir, 'no-generator.js'))).rejects.toThrow(
        'Missing Generator property',
      );
    });

    it('composes with a Generator class whose path does not resolve', async () => {
      const Generator = class extends Composed {};
      await generator.composeWith({ Generator, path: 'not-found' });
      expect(composeWith).toHaveBeenCalledWith(Generator, expect.objectContaining({ resolved: 'not-found' }));
    });

    it('composes with a Generator class at its resolved path', async () => {
      const Generator = class extends Composed {
        static resolved = path.join(generatorDir, 'file.js');
      };
      await generator.composeWith({ Generator } as any);
      expect(composeWith).toHaveBeenCalledWith(
        Generator,
        expect.objectContaining({ resolved: path.join(generatorDir, 'file.js') }),
      );
    });
  });

  describe('#pipeline()', () => {
    let generator: Base;
    let piped: string[];
    const record = () =>
      passthrough(file => {
        piped.push(path.basename(file.path));
      });

    beforeEach(() => {
      generator = createGenerator(class extends Base {});
      piped = [];
      writeFileSync(generator.destinationPath('existing.txt'), 'existing');
      generator.fs.read(generator.destinationPath('existing.txt'));
      generator.fs.write(generator.destinationPath('a.txt'), 'a');
      generator.fs.write(generator.destinationPath('b.txt'), 'b');
    });

    it('takes a file transform in place of the options', async () => {
      // The typings take no file transform in place of the options, the runtime does.
      const transform: any = passthrough(file => {
        file.contents = Buffer.from(`${file.contents!.toString()} transformed`);
      });
      await generator.pipeline(transform, record());
      expect(piped).toEqual(['a.txt', 'b.txt']);
      expect(generator.fs.read(generator.destinationPath('a.txt'))).toBe('a transformed');
    });

    it('pipes the pending files without options', async () => {
      await generator.pipeline(undefined, record());
      expect(piped).toEqual(['a.txt', 'b.txt']);
    });

    it('pipes the pending files passing the filter', async () => {
      await generator.pipeline({ filter: file => !file.path.endsWith('b.txt') }, record());
      expect(piped).toEqual(['a.txt']);
    });

    it('pipes every file passing the filter without pendingFiles', async () => {
      await generator.pipeline({ pendingFiles: false, filter: file => !file.path.endsWith('b.txt') }, record());
      expect(piped).toEqual(['existing.txt', 'a.txt']);
    });
  });

  describe('#queueTransformStream()', () => {
    it('throws for an unknown priority', () => {
      const generator = createGenerator(class extends Base {});
      expect(() => generator.queueTransformStream({ priorityToQueue: 'unknown' }, passthrough())).toThrow(
        "Could not find priority 'unknown'",
      );
    });

    it('queues the transform on the priority name of a priority without queue name', () => {
      const generator = createGenerator(class extends Base {});
      generator._queues.custom = { priorityName: 'custom' };
      const queueTask = exnode.spyOn(generator, 'queueTask').mockImplementation(() => {});
      generator.queueTransformStream({ priorityToQueue: 'custom' }, passthrough());
      expect(queueTask).toHaveBeenCalledWith(expect.objectContaining({ queueName: 'custom' }));
    });
  });
});
