/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, exnode, expect, it } from 'expect-node';
import { simpleGit } from 'simple-git';
import helpers from 'yeoman-test';
import Generator from '../src/index.ts';

describe('Base#user', () => {
  let user: Generator;

  beforeEach(async () => {
    const context = helpers.create(Generator);
    await context.build();
    user = context.generator;
    const git = simpleGit();
    await git.init().addConfig('user.name', 'Yeoman').addConfig('user.email', 'yo@yeoman.io');
  });

  describe('.git', () => {
    it('is the same at every read', () => {
      expect(user.git).toBe(user.git);
    });

    describe('.name()', () => {
      it('is the name used by git', async () => {
        expect(await user.git.name()).toBe('Yeoman');
      });
    });

    describe('.email()', () => {
      it('is the email used by git', async () => {
        expect(await user.git.email()).toBe('yo@yeoman.io');
      });
    });

    describe('without a name and an email configured', () => {
      beforeEach(async () => {
        // A repository of its own, and a home without the global config of git.
        const home = path.resolve('home');
        mkdirSync(home);
        exnode.stubEnv('HOME', home);
        user.destinationRoot('project');
        await user.simpleGit.init();
      });

      it('has no name', async () => {
        expect(await user.git.name()).toBeUndefined();
      });

      it('has no email', async () => {
        expect(await user.git.email()).toBeUndefined();
      });
    });
  });
}, 10_000);
