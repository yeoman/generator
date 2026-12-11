/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import EventEmitter from 'node:events';
import path from 'node:path';
import os from 'node:os';
import { beforeEach, describe, exnode, expect, it } from 'expect-node';
import { TestAdapter } from '@yeoman/adapter/testing';
import Environment from 'yeoman-environment';
import { valid as semverValid } from 'semver';
import Base from './utils.ts';

const NAMESPACE = 'somenamespace';
const createEnv = () => new Environment({ skipInstall: true, adapter: new TestAdapter() });

describe('Generators module', () => {
  let generator: Base;
  let env: Environment;

  beforeEach(() => {
    env = createEnv();
  });

  describe('Base', () => {
    beforeEach(() => {
      const Generator = class extends Base {};
      Generator.prototype.exec = function () {};
      generator = new Generator({
        env: env,
        namespace: NAMESPACE,
        resolved: 'test',
      });
    });

    it('should expose yoGeneratorVersion', () => {
      expect(semverValid(generator.yoGeneratorVersion)).toBeTruthy();
    });

    it('is an EventEmitter', () =>
      new Promise<void>(done => {
        expect(generator instanceof EventEmitter).toBeTruthy();
        expect(typeof generator.on).toBe('function');
        expect(typeof generator.emit).toBe('function');
        generator.on('yay-o-man', done);
        generator.emit('yay-o-man');
      }));

    it('emits done event', () =>
      new Promise<void>(done => {
        env.on(`done$${NAMESPACE}#exec`, data => {
          expect(data.generator === generator).toBeTruthy();
          expect(`done$${NAMESPACE}#exec`.includes(data.namespace)).toBeTruthy();
          expect(data.namespace === NAMESPACE).toBeTruthy();
          expect(data.priorityName === 'default').toBeTruthy();
          expect(data.queueName === 'default').toBeTruthy();
          done();
        });
        generator.run().catch(() => {});
      }));
  });

  it('without localConfigOnly option', () => {
    generator = new Base({
      env: env,
      resolved: 'test',
    });
    expect(generator._globalConfig.path).toBe(path.join(os.homedir(), '.yo-rc-global.json'));
  });

  it('with localConfigOnly option', () => {
    generator = new Base({
      env: env,
      resolved: 'test',
      localConfigOnly: true,
    });
    expect(generator._globalConfig.path).toBe(path.join(env.cwd, '.yo-rc-global.json'));
  });

  it('with skipGlobalConfig option', () => {
    generator = new Base({
      env: env,
      resolved: 'test',
      skipGlobalConfig: true,
    });
    expect(generator._globalConfig).toBe(generator.config);
  });

  it('resets the global config when destinationRoot changes with localConfigOnly', () => {
    generator = new Base({
      env: env,
      resolved: 'test',
      localConfigOnly: true,
    });
    expect(generator._globalConfig.path).toBe(path.join(env.cwd, '.yo-rc-global.json'));

    const newRoot = path.join(env.cwd, 'subdir');
    generator.destinationRoot(newRoot);
    expect(generator._globalConfig.path).toBe(path.join(newRoot, '.yo-rc-global.json'));
  });

  it('follows the local config when destinationRoot changes with skipGlobalConfig', () => {
    generator = new Base({
      env: env,
      resolved: 'test',
      skipGlobalConfig: true,
    });
    expect(generator._globalConfig).toBe(generator.config);

    generator.destinationRoot(path.join(env.cwd, 'subdir'));
    expect(generator._globalConfig).toBe(generator.config);
  });

  describe('#run', () => {
    beforeEach(() => {
      const Generator = class extends Base {};
      Generator.prototype.throwing = () => {
        throw new Error('not thrown');
      };

      generator = new Generator({
        env: env,
        resolved: 'test',
      });
    });

    it('forwards error to environment', () =>
      new Promise<void>(done => {
        env.on('error', () => {
          done();
        });
        generator.run().catch(() => {});
      }));
  });

  describe('#createStorage', () => {
    beforeEach(() => {
      generator = new Base({
        env: env,
        resolved: 'test',
        localConfigOnly: true,
      });
    });

    it('with path and name', () => {
      const global = path.join(env.cwd, '.yo-rc-global.json');
      const customStorage = generator.createStorage(global, '*');
      expect(global).toBe(customStorage.path);
      expect('*').toBe(customStorage.name);
    });

    it('with path', () => {
      const global = path.join(env.cwd, '.yo-rc-global.json');
      const customStorage = generator.createStorage(global);
      expect(global).toBe(customStorage.path);
      expect(customStorage.name).toBeUndefined();
    });

    it('throws with path outside the destination root', () => {
      const outside = path.join(env.cwd, '..', '.yo-rc-outside.json');
      expect(() => generator.createStorage(outside)).toThrow(/outside the destination root/);
    });

    it('with path outside the destination root and allowOutsideRoot option', () => {
      const outside = path.join(env.cwd, '..', '.yo-rc-outside.json');
      const customStorage = generator.createStorage(outside, { name: '*', allowOutsideRoot: true });
      expect(customStorage.path).toBe(outside);
      expect(customStorage.name).toBe('*');
    });
  });

  describe('#getContextData', () => {
    beforeEach(() => {
      generator = new Base({
        env: env,
        resolved: 'test',
        localConfigOnly: true,
      });
    });

    it('non existing key should throw', () => {
      expect(() => generator.getContextData('foo')).toThrow('Context data foo not found and no factory provided');
    });

    it('non existing key should use factory if provided', () => {
      const data = 'bar';
      const factory: () => string = exnode.fn().mockReturnValue(data);
      expect(generator.getContextData('foo', { factory })).toBe(data);
      expect(factory).toHaveBeenCalled();
    });

    it('retrieves the data', () => {
      const data = 'bar';
      generator._contextMap.set('foo', data);
      expect(generator.getContextData('foo')).toBe(data);
    });

    it('supports custon context', () => {
      const context = 'ctx';
      const key = 'foo';
      const data = 'bar';
      const factory: () => string = exnode.fn().mockReturnValue(data);
      expect(generator.getContextData({ context, key }, { factory })).toBe(data);
      expect(factory).toHaveBeenCalled();
      expect(env.getContextMap(context).get(key)).toBe(data);
    });

    it('using replacement option sets new data and retrieves old data', () => {
      const key = 'foo';
      const data = 'bar';
      expect(generator.getContextData(key, { replacement: data })).toBe(undefined);
      expect(generator.getContextData(key, { replacement: 'new' })).toBe(data);
    });

    it('using override option sets new data and retrieves old data', () => {
      const key = 'foo';
      const data = 'bar';
      expect(generator.getContextData(key, { override: data })).toBe(undefined);
      expect(generator.getContextData(key, { override: 'new' })).toBe(data);
      expect(generator._contextMap.get(key)).toBe('new');
    });

    it('throws with an environment without context maps', () => {
      generator.env = {};
      expect(() => generator.getContextData('foo')).toThrow('getContextMap is not implemented in the environment');
    });

    it('supports replacement option with custon context', () => {
      const context = 'ctx';
      const key = 'foo';
      const data = 'bar';
      expect(generator.getContextData({ context, key }, { replacement: data })).toBe(undefined);
      expect(generator.getContextData({ context, key }, { replacement: 'new' })).toBe(data);
      expect(env.getContextMap(context).get(key)).toBe('new');
    });
  });

  it('running standalone', () => {
    expect(() => new Base()).toThrow('This generator requires an environment.');
  });

  it('running with an empty env', () => {
    expect(() => new Base({ env: {} as any })).toThrow(
      "Current environment doesn't provides some necessary feature this generator needs.",
    );
  });

  describe('configTransform', () => {
    describe('with args', () => {
      beforeEach(() => {
        generator = new Base(
          [],
          {
            env: env,
            resolved: 'test',
            localConfigOnly: true,
          },
          {
            configTransform: config => ({ transformed: config }),
          },
        );
        generator.config.set('foo', 'bar');
      });

      it('with path', () => {
        expect(generator.config.getAll()).toEqual({ transformed: { foo: 'bar' } });
      });
    });

    describe('without args', () => {
      beforeEach(() => {
        generator = new Base(
          {
            env: env,
            resolved: 'test',
            localConfigOnly: true,
          },
          {
            configTransform: config => ({ transformed: config }),
          },
        );
        generator.config.set('foo', 'bar');
      });

      it('with path', () => {
        expect(generator.config.getAll()).toEqual({ transformed: { foo: 'bar' } });
      });
    });
  });
});
