import path from 'node:path';
import { TestAdapter } from '@yeoman/adapter/testing';
import { afterAll, beforeAll, describe, exnode, expect, it } from 'expect-node';
import Environment from 'yeoman-environment';
import helpers from 'yeoman-test';
import Base from './utils.ts';

describe('Generator with environment version', () => {
  let env: Environment;
  let Dummy: typeof Base;
  let dummy: Base;
  let getVersionStub: ReturnType<typeof exnode.spyOn>;

  beforeAll(async () => {
    await helpers.prepareTemporaryDir().run();
  });

  describe('mocked 3.0.0', () => {
    beforeAll(() => {
      env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
      env.getVersion = env.getVersion || (() => {});
      getVersionStub = exnode.spyOn(env, 'getVersion');

      Dummy = class extends Base {};
      dummy = new Dummy(['bar', 'baz', 'bom'], {
        namespace: 'dummy',
        env: env,
        skipCheckEnv: true,
      });
    }, 100_000);

    afterAll(() => {
      getVersionStub.mockRestore();
    });

    describe('#checkEnvironmentVersion', () => {
      describe('without args', () => {
        it('returns true', () => {
          getVersionStub.mockReturnValue('3.0.0');
          // @ts-expect-error - check deprecated api
          expect(dummy.checkEnvironmentVersion()).toBe(true);
        });
      });

      describe('with required environment', () => {
        beforeAll(() => {
          getVersionStub.mockReturnValue('3.0.1');
        });

        it('returns true', () => {
          expect(dummy.checkEnvironmentVersion('3.0.1')).toBe(true);
        });

        describe('with ignoreVersionCheck', () => {
          beforeAll(() => {
            dummy.options.ignoreVersionCheck = true;
          });

          afterAll(() => {
            dummy.options.ignoreVersionCheck = false;
          });

          it('returns true', () => {
            getVersionStub.mockReturnValue('3.0.1');
            expect(dummy.checkEnvironmentVersion('3.0.1')).toBe(true);
          });
        });
      });

      describe('with greater than required environment', () => {
        it('returns true', () => {
          getVersionStub.mockReturnValue('3.0.2');
          expect(dummy.checkEnvironmentVersion('3.0.1')).toBe(true);
        });
      });

      describe('with less than required environment', () => {
        beforeAll(() => {
          getVersionStub.mockReturnValue('3.0.0');
        });

        it('should throw', () => {
          expect(() => dummy.checkEnvironmentVersion('3.0.1')).toThrow(
            /requires yeoman-environment at least 3.0.1, current version is 3.0.0/,
          );
        });

        describe('with warning', () => {
          it('should return false', () => {
            expect(dummy.checkEnvironmentVersion('3.0.1', true)).toBe(false);
          });
        });

        describe('with ignoreVersionCheck', () => {
          beforeAll(() => {
            dummy.options.ignoreVersionCheck = true;
          });

          afterAll(() => {
            dummy.options.ignoreVersionCheck = false;
          });

          it('returns false', () => {
            expect(dummy.checkEnvironmentVersion('3.0.1')).toBe(false);
          });
        });
      });

      describe('with required inquirer', () => {
        it('returns true', () => {
          getVersionStub.mockReturnValue('7.1.0');
          expect(dummy.checkEnvironmentVersion('inquirer', '7.1.0')).toBe(true);
        });
      });

      describe('with greater than required inquirer', () => {
        it('returns true', () => {
          getVersionStub.mockReturnValue('7.1.1');
          expect(dummy.checkEnvironmentVersion('inquirer', '7.1.0')).toBe(true);
        });
      });

      describe('with less than required inquirer', () => {
        beforeAll(() => {
          getVersionStub.mockReturnValue('7.1.0');
        });

        it('throws exception', () => {
          expect(() => dummy.checkEnvironmentVersion('inquirer', '7.1.1')).toThrow(
            /requires inquirer at least 7.1.1, current version is 7.1.0/,
          );
        });

        describe('with warning', () => {
          it('returns false', () => {
            expect(dummy.checkEnvironmentVersion('inquirer', '7.1.1', true)).toBe(false);
          });
        });

        describe('with ignoreVersionCheck', () => {
          beforeAll(() => {
            dummy.options.ignoreVersionCheck = true;
          });

          afterAll(() => {
            dummy.options.ignoreVersionCheck = false;
          });

          it('returns false', () => {
            expect(dummy.checkEnvironmentVersion('inquirer', '7.1.1')).toBe(false);
          });
        });
      });
    });

    describe('#prompt with storage', () => {
      it('with compatible environment', () => {
        getVersionStub.mockImplementation((arg?: string) => (arg === 'inquirer' ? '7.1.0' : '3.0.0'));
        return dummy.prompt([], dummy.config);
      });
    });
  });

  describe('mocked 2.8.1', () => {
    beforeAll(() => {
      env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
      // @ts-expect-error - check outdated environment
      env.getVersion = undefined;

      Dummy = class extends Base {};
      dummy = new Dummy(['bar', 'baz', 'bom'], {
        namespace: 'dummy',
        env: env,
        skipCheckEnv: true,
      });
    }, 100_000);

    describe('#checkEnvironmentVersion', () => {
      describe('without args', () => {
        it('throws exception', () => {
          expect(
            // @ts-expect-error - check deprecated api
            () => dummy.checkEnvironmentVersion(),
          ).toThrow(/requires yeoman-environment at least 2.9.0, current version is less than 2.9.0/);
        });
      });

      describe('with ignoreVersionCheck', () => {
        beforeAll(() => {
          dummy.options.ignoreVersionCheck = true;
        });

        afterAll(() => {
          dummy.options.ignoreVersionCheck = false;
        });

        describe('without args', () => {
          it('returns false', () => {
            // @ts-expect-error - check deprecated api
            expect(dummy.checkEnvironmentVersion()).toBe(false);
          });
        });

        describe('without less then 3.0.0', () => {
          it('returns undefined', () => {
            expect(dummy.checkEnvironmentVersion('2.9.0')).toBe(false);
          });
        });

        describe('with a range', () => {
          it('returns undefined when 2.8.1 satisfies it, else false', () => {
            expect(dummy.checkEnvironmentVersion('<=2.8.1')).toBeUndefined();
            expect(dummy.checkEnvironmentVersion('>=3.0.0')).toBe(false);
          });
        });
      });
    });
  });

  describe('engines yeoman-environment of the package.json', () => {
    beforeAll(() => {
      env = new Environment({ skipInstall: true, adapter: new TestAdapter() });
      getVersionStub = exnode.spyOn(env, 'getVersion');
      getVersionStub.mockReturnValue('6.1.0');
    });

    afterAll(() => {
      getVersionStub.mockRestore();
    });

    /** The meta the environment gives, with the package.json of the generator package. */
    const metaWith = (packageJson?: unknown) => ({ namespace: 'foo:app', getPackageJson: () => packageJson });
    const create = (options: Record<string, unknown>) => new Base([], { namespace: 'foo:app', env, ...options } as any);

    it('accepts an environment satisfying the range', () => {
      getVersionStub.mockReturnValue('6.2.0-next.0');
      try {
        expect(() => create({ _meta: metaWith({ engines: { 'yeoman-environment': '>=6.2.0-0' } }) })).not.toThrow();
        expect(() => create({ _meta: metaWith({ engines: { 'yeoman-environment': '^6.1.0' } }) })).not.toThrow();
      } finally {
        getVersionStub.mockReturnValue('6.1.0');
      }
    });

    it('refuses an environment out of the range', () => {
      expect(() => create({ _meta: metaWith({ engines: { 'yeoman-environment': '>=6.2.0' } }) })).toThrow(
        "This generator (foo:app) requires yeoman-environment >=6.2.0, current version is 6.1.0, try reinstalling latest version of 'yo' or use '--ignore-version-check' option",
      );
    });

    it('warns with ignoreVersionCheck or skipCheckEnv', () => {
      const warn = exnode.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const _meta = metaWith({ engines: { 'yeoman-environment': '>=6.2.0' } });
        expect(() => create({ _meta, ignoreVersionCheck: true })).not.toThrow();
        expect(() => create({ _meta, skipCheckEnv: true })).not.toThrow();
        expect(warn).toHaveBeenCalledTimes(2);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('required: >=6.2.0 current version: 6.1.0'));
      } finally {
        warn.mockRestore();
      }
    });

    it('does not check without the range or the version of the environment', () => {
      expect(() => create({ _meta: metaWith({ engines: { node: '>=99' } }) })).not.toThrow();
      expect(() => create({ _meta: metaWith() })).not.toThrow();
      getVersionStub.mockReturnValue();
      try {
        expect(() => create({ _meta: metaWith({ engines: { 'yeoman-environment': '>=6.2.0' } }) })).not.toThrow();
      } finally {
        getVersionStub.mockReturnValue('6.1.0');
      }
    });

    it('overrides the required version of yeoman-generator', () => {
      getVersionStub.mockReturnValue('3.0.0');
      try {
        expect(() => create({ _meta: metaWith({ engines: { 'yeoman-environment': '>=3.0.0' } }) })).not.toThrow();
        expect(() => create({ _meta: metaWith({}) })).toThrow('requires yeoman-environment at least 4.0.0-rc.0');
      } finally {
        getVersionStub.mockReturnValue('6.1.0');
      }
    });

    it('checks a range with checkEnvironmentVersion()', () => {
      const generator = create({});
      expect(generator.checkEnvironmentVersion('^6.0.0')).toBe(true);
      expect(generator.checkEnvironmentVersion('yeoman-environment', '6.0.0 - 6.1.0')).toBe(true);
      expect(() => generator.checkEnvironmentVersion('>=6.2.0 <7')).toThrow(
        'requires yeoman-environment >=6.2.0 <7, current version is 6.1.0',
      );
      const warn = exnode.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        expect(generator.checkEnvironmentVersion('>=6.2.0', true)).toBe(false);
      } finally {
        warn.mockRestore();
      }
    });

    it('reads the package.json from the resolved path without the meta', async () => {
      const { cwd } = await helpers
        .prepareTemporaryDir()
        .withFiles({ 'package.json': { name: 'generator-foo', engines: { 'yeoman-environment': '>=6.2.0' } } })
        .commitFiles()
        .run();
      expect(() => create({ resolved: path.join(cwd, 'index.js') })).toThrow('requires yeoman-environment >=6.2.0');
    });

    it('does not look the package.json up without the file of the generator', async () => {
      // The package.json of the current folder, the one of the project being generated.
      await helpers
        .prepareTemporaryDir()
        .withFiles({ 'package.json': { name: 'my-app', engines: { 'yeoman-environment': '>=99' } } })
        .commitFiles()
        .run();
      expect(() => create({ resolved: 'unknown' })).not.toThrow();
      expect(() => create({ resolved: path.resolve('index.js') })).toThrow('requires yeoman-environment >=99');
    });
  });
});
