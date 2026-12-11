import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, exnode, expect, it } from 'expect-node';
import type Generator from './utils.ts';
import type * as Execa from 'execa';

// Mocked before the generator is imported, and the modules of the project imported again: a worker may have imported
// them for another test file.
const { execa, execaSync } = await exnode.mock(
  'execa',
  async (importOriginal: () => Promise<typeof Execa>) => ({
    ...(await importOriginal()),
    execa: exnode.fn(),
    execaSync: exnode.fn(),
  }),
  { reimport: true },
);
const { default: TestGenerator } = await import('./utils.ts');

describe('generators.Base (actions/spawn-command)', () => {
  let testGenerator: Generator;
  let temporaryDir: string;
  let destinationRoot: string;

  beforeEach(async () => {
    temporaryDir = mkdtempSync(path.join(tmpdir(), 'yeoman-spawn-'));
    destinationRoot = path.join(temporaryDir, 'destination', 'path');
    testGenerator = new TestGenerator({ help: true, namespace: 'foo', resolved: 'unknown' });
    testGenerator.destinationRoot = exnode.fn<() => string>().mockReturnValue(destinationRoot);
  });

  afterEach(() => {
    exnode.restoreAllMocks();
    rmSync(temporaryDir, { recursive: true, force: true });
  });

  describe('the destination root does not exist', () => {
    it('creates it, a command cannot be spawned in a directory that does not exist', () => {
      expect(existsSync(destinationRoot)).toBe(false);
      testGenerator.spawnCommand('foo');
      expect(existsSync(destinationRoot)).toBe(true);
    });

    it('is not created when the cwd is passed', () => {
      testGenerator.spawnCommand('foo', { cwd: temporaryDir });
      expect(existsSync(destinationRoot)).toBe(false);
    });
  });

  describe('#spawnCommand()', () => {
    describe('only the command is required', () => {
      describe('no args and no options are given', () => {
        it('calls execa with the parsed command, {cwd: this.destinationRoot()}', () => {
          testGenerator.spawnCommand('foo');
          expect(execa).toHaveBeenCalledWith('foo', [], {
            cwd: testGenerator.destinationRoot(),
          });
        });
      });
    });

    it('splits the command string into file and arguments', () => {
      testGenerator.spawnCommand('npm run the\\ task --silent');
      expect(execa).toHaveBeenCalledWith('npm', ['run', 'the task', '--silent'], {
        cwd: testGenerator.destinationRoot(),
      });
    });

    it('opts given are passed to spawnCommand', () => {
      const spawnSpy = exnode.spyOn(testGenerator, 'spawnCommand');
      testGenerator.spawnCommand('foo', { verbose: 'short' });
      expect(spawnSpy).toHaveBeenCalledWith('foo', { verbose: 'short' });
    });
  });

  describe('#spawn() calls execa()', () => {
    describe('only the command is required', () => {
      describe('no args and no options are given', () => {
        it('calls execaSync with the command, args, {stdio: "inherit", cwd: this.destinationRoot()}', () => {
          testGenerator.spawn('foo');
          expect(execa).toHaveBeenCalledWith('foo', undefined, {
            cwd: testGenerator.destinationRoot(),
          });
        });
      });
    });

    it('passes any args and opts along to execa()', () => {
      // @ts-expect-error We know that spawn exists on the generator. It is added with applyMixins().
      testGenerator.spawn('foo', ['arg1', 2, 'the third arg'], { verbose: true });
      expect(execa).toHaveBeenCalledWith('foo', ['arg1', 2, 'the third arg'], {
        cwd: testGenerator.destinationRoot(),
        verbose: true,
      });
    });

    describe('the adapter of the environment has a signal', () => {
      let signal: AbortSignal;

      beforeEach(() => {
        ({ signal } = new AbortController());
        Object.assign(testGenerator, {
          env: { ...testGenerator.env, adapter: { ...testGenerator.env?.adapter, signal } },
        });
      });

      it('cancels the command with it', () => {
        testGenerator.spawnCommand('foo');
        expect(execa).toHaveBeenCalledWith('foo', [], { cwd: testGenerator.destinationRoot(), cancelSignal: signal });
      });

      it('cancels the command with the cancelSignal of the options instead', () => {
        const cancelSignal = new AbortController().signal;
        testGenerator.spawn('foo', undefined, { cancelSignal });
        expect(execa).toHaveBeenCalledWith('foo', undefined, { cwd: testGenerator.destinationRoot(), cancelSignal });
      });

      it('is not given to a synchronous command, which execaSync cannot cancel', () => {
        testGenerator.spawnSync('foo');
        expect(execaSync).toHaveBeenCalledWith('foo', undefined, { cwd: testGenerator.destinationRoot() });
      });
    });

    it('can override default stdio option', () => {
      testGenerator.spawn('foo', undefined, { stdio: 'pipe' });
      expect(execa).toHaveBeenCalledWith('foo', undefined, {
        cwd: testGenerator.destinationRoot(),
        stdio: 'pipe',
      });
    });
  });

  describe('#spawnCommandSync()', () => {
    describe('only the command is required', () => {
      describe('no args and no options are given', () => {
        it('calls execaSync with the parsed command, {cwd: this.destinationRoot()}', () => {
          testGenerator.spawnCommandSync('foo');
          expect(execaSync).toHaveBeenCalledWith('foo', [], {
            cwd: testGenerator.destinationRoot(),
          });
        });
      });
    });

    it('splits the command string into file and arguments', () => {
      testGenerator.spawnCommandSync('npm run the\\ task --silent');
      expect(execaSync).toHaveBeenCalledWith('npm', ['run', 'the task', '--silent'], {
        cwd: testGenerator.destinationRoot(),
      });
    });

    it('opts given are passed to spawnCommandSync', () => {
      const spawnSyncSpy = exnode.spyOn(testGenerator, 'spawnCommandSync');
      testGenerator.spawnCommandSync('foo', { verbose: 'short' });
      expect(spawnSyncSpy).toHaveBeenCalledWith('foo', { verbose: 'short' });
    });
  });

  describe('#spawnSync() calls execaSync', () => {
    describe('only the command is required', () => {
      describe('no args and no options are given', () => {
        it('calls execaSync with the command, args, {stdio: "inherit", cwd: this.destinationRoot()}', () => {
          testGenerator.spawnSync('foo');
          expect(execaSync).toHaveBeenCalledWith('foo', undefined, {
            cwd: testGenerator.destinationRoot(),
          });
        });
      });
    });

    it('passes any args and opts along to execaSync()', () => {
      testGenerator.spawnSync('foo', ['arg1', '2', 'the third arg'], { verbose: 'short' });
      expect(execaSync).toHaveBeenCalledWith('foo', ['arg1', '2', 'the third arg'], {
        cwd: testGenerator.destinationRoot(),
        verbose: 'short',
      });
    });

    it('can override default stdio option', () => {
      testGenerator.spawnSync('foo', undefined, { stdio: 'pipe' });
      expect(execaSync).toHaveBeenCalledWith('foo', undefined, {
        cwd: testGenerator.destinationRoot(),
        stdio: 'pipe',
      });
    });
  });
});
