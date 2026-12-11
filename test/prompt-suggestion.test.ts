/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import path from 'node:path';
import os from 'node:os';
import { beforeEach, describe, expect, it } from 'expect-node';
import { TerminalAdapter } from '@yeoman/adapter';
import { create as createMemFs } from 'mem-fs';
import { create as createMemFsEditor } from 'mem-fs-editor';
import Storage from '../src/util/storage.ts';
import { prefillQuestions, storeAnswers } from '../src/util/prompt-suggestion.ts';

/* eslint max-nested-callbacks: ["warn", 6] */

const adapter = new TerminalAdapter();

describe('PromptSuggestion', () => {
  let store: Storage;

  beforeEach(() => {
    const fs = createMemFsEditor(createMemFs());
    store = new Storage('suggestion', fs, path.join(os.tmpdir(), 'suggestion-config.json'));
    store.set('promptValues', { respuesta: 'foo' });
  });

  describe('.prefillQuestions()', () => {
    it('require a store parameter', () => {
      // @ts-expect-error - testing missing parameter
      expect(() => prefillQuestions()).toThrow('A store parameter is required');
    });

    it('require a questions parameter', () => {
      // @ts-expect-error - testing missing parameter
      expect(() => prefillQuestions(store)).toThrow('A questions parameter is required');
    });

    it('take a questions parameter', () => {
      prefillQuestions(store, []);
    });

    it('take a question object', () => {
      const question = {
        name: 'respuesta',
        type: 'input',
        message: 'Respuesta',
        default: 'bar',
        store: true,
      } as const;
      const [result] = prefillQuestions(store, question);
      expect(result.default).toBe('foo');
    });

    it('take a question array', () => {
      const [result] = prefillQuestions(store, [
        {
          name: 'respuesta',
          type: 'input',
          message: 'Respuesta',
          default: 'bar',
          store: true,
        },
      ]);
      expect(result.default).toBe('foo');
    });

    it("don't override default when store is set to false", () => {
      const question = {
        name: 'respuesta',
        default: 'bar',
        store: false,
      };
      const [result] = prefillQuestions(store, question);
      expect(result.default).toBe('bar');
    });

    it('override default when store is set to true', () => {
      const [result] = prefillQuestions(store, {
        name: 'respuesta',
        type: 'input',
        default: 'bar',
        message: 'Respuesta',
        store: true,
      });
      expect(result.default).toBe('foo');
    });

    it('keep inquirer objects', () => {
      const separator = adapter.separator('spacer');
      const [result] = prefillQuestions(store, {
        type: 'checkbox',
        name: 'respuesta',
        message: 'Respuesta',
        default: ['bar'],
        store: true,
        choices: [separator],
      });
      expect(result.choices[0]).toBe(separator);
    });

    describe('take a checkbox', () => {
      beforeEach(() => {
        store.set('promptValues', {
          respuesta: ['foo'],
        });
      });

      it('override default from an array with objects', () => {
        const question = {
          type: 'checkbox',
          name: 'respuesta',
          default: ['bar'],
          store: true,
          choices: [
            {
              value: 'foo',
              name: 'foo',
            },
            adapter.separator('spacer'),
            {
              value: 'bar',
              name: 'bar',
            },
            {
              value: 'baz',
              name: 'baz',
            },
          ],
        };
        const [result] = prefillQuestions(store, question);

        for (const choice of result.choices) {
          expect(choice.checked).toBe(false);
        }

        expect(result.default).toEqual(['foo']);
      });

      it('override default from an array with strings', () => {
        const [result] = prefillQuestions(store, {
          type: 'checkbox',
          name: 'respuesta',
          message: 'Respuesta',
          default: ['bar'],
          store: true,
          choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
        });
        expect(result.default).toEqual(['foo']);
      });

      describe('with multiple defaults', () => {
        beforeEach(() => {
          store.set('promptValues', {
            respuesta: ['foo', 'bar'],
          });
        });

        it('from an array with objects', () => {
          const [result] = prefillQuestions(store, {
            type: 'checkbox',
            name: 'respuesta',
            message: 'Respuesta',
            default: ['bar'],
            store: true,
            choices: [
              {
                value: 'foo',
                name: 'foo',
              },
              adapter.separator('spacer'),
              {
                value: 'bar',
                name: 'bar',
              },
              {
                value: 'baz',
                name: 'baz',
              },
            ],
          });

          for (const choice of result.choices) {
            expect(choice.checked).toBe(false);
          }

          expect(result.default).toEqual(['foo', 'bar']);
        });

        it('from an array with strings', () => {
          const question = {
            type: 'checkbox',
            name: 'respuesta',
            default: ['bar'],
            store: true,
            choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
          };
          const [result] = prefillQuestions(store, question);
          expect(result.default).toEqual(['foo', 'bar']);
        });
      });
    });

    for (const type of ['list', 'select', 'checkbox', 'expand', 'rawlist']) {
      it(`does not override the default of a ${type} with choices from a function`, () => {
        const question = {
          type,
          name: 'respuesta',
          default: 'bar',
          store: true,
          choices: () => ['foo', adapter.separator('spacer'), 'bar', 'baz'],
        };
        const [result] = prefillQuestions(store, question);
        expect(result.default).toBe('bar');
      });
    }

    for (const type of ['list', 'select']) {
      it(`override the default of a ${type} with the stored value`, () => {
        const [result] = prefillQuestions(store, {
          type,
          name: 'respuesta',
          default: 'bar',
          store: true,
          choices: ['foo', 'bar'],
        });
        expect(result.default).toBe('foo');
      });
    }

    describe.each(['rawlist', 'expand'])('take a %s', type => {
      beforeEach(() => {
        store.set('promptValues', {
          respuesta: 'bar',
        });
      });

      it('override default with the index of the stored value in an array with objects', () => {
        const question = {
          type,
          name: 'respuesta',
          default: 0,
          store: true,
          choices: [
            {
              value: 'foo',
              name: 'foo',
            },
            adapter.separator('spacer'),
            {
              value: 'bar',
              name: 'bar',
            },
            {
              value: 'baz',
              name: 'baz',
            },
          ],
        };
        const [result] = prefillQuestions(store, question);
        expect(result.default).toBe(2);
      });

      it('override default with the index of the stored value in an array with strings', () => {
        const question = {
          type,
          name: 'respuesta',
          default: 0,
          store: true,
          choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
        };
        const [result] = prefillQuestions(store, question);
        expect(result.default).toBe(2);
      });
    });
  });

  describe('.storeAnswers()', () => {
    beforeEach(() => {
      store.set('promptValues', { respuesta: 'foo' });
    });

    it('require a store parameter', () => {
      expect(() => storeAnswers()).toThrow('A store parameter is required');
    });

    it('require a question parameter', () => {
      expect(() => storeAnswers(store, undefined, {})).toThrow('A questions parameter is required');
    });

    it('require a answer parameter', () => {
      expect(() => storeAnswers(store, [])).toThrow('A answers parameter is required');
    });

    it('require an object answer parameter', () => {
      expect(() => storeAnswers(store, [], 'answer')).toThrow('answers must be a object');
    });

    it('take a answer parameter', () => {
      storeAnswers(store, [], {});
    });

    it('take a storeAll parameter', () => {
      storeAnswers(store, [], {}, true);
    });

    it('store answer in global store', () => {
      const question = {
        name: 'respuesta',
        default: 'bar',
        store: true,
      };

      const mockAnswers = {
        respuesta: 'baz',
      };

      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers);
      expect(store.get('promptValues').respuesta).toBe('baz');
    });

    it("don't store default answer in global store", () => {
      const question = {
        name: 'respuesta',
        default: 'bar',
        store: true,
      };

      const mockAnswers = {
        respuesta: 'bar',
      };

      store.delete('promptValues');
      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers, false);
      expect(store.get('promptValues')).toBe(undefined);
    });

    it('force store default answer in global store', () => {
      const question = {
        name: 'respuesta',
        default: 'bar',
        store: true,
      };

      const mockAnswers = {
        respuesta: 'bar',
      };

      store.delete('promptValues');
      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers, true);
      expect(store.get('promptValues').respuesta).toBe('bar');
    });

    it("don't store answer in global store", () => {
      const question = {
        name: 'respuesta',
        default: 'bar',
        store: false,
      };

      const mockAnswers = {
        respuesta: 'baz',
      };

      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers);
      expect(store.get('promptValues').respuesta).toBe('foo');
    });

    it('store answers of stored questions that follow a non stored one', () => {
      const questions = [
        {
          name: 'skipped',
          default: 'bar',
        },
        {
          name: 'respuesta',
          default: 'bar',
          store: true,
        },
      ];

      const mockAnswers = {
        skipped: 'baz',
        respuesta: 'baz',
      };

      store.delete('promptValues');
      prefillQuestions(store, questions);
      storeAnswers(store, questions, mockAnswers);
      expect(store.get('promptValues')).toEqual({ respuesta: 'baz' });
    });

    it('store answer from rawlist type', () => {
      const question = {
        type: 'rawlist',
        name: 'respuesta',
        default: 0,
        store: true,
        choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
      };

      const mockAnswers = {
        respuesta: 'baz',
      };

      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers);
      expect(store.get('promptValues').respuesta).toBe('baz');
    });

    it('store answer from rawlist type with object choices', () => {
      const question = {
        type: 'rawlist',
        name: 'respuesta',
        default: 0,
        store: true,
        choices: [{ value: 'foo' }, adapter.separator('spacer'), { value: 'bar' }],
      };

      storeAnswers(store, question, { respuesta: 'bar' });
      expect(store.get('promptValues').respuesta).toBe('bar');
      storeAnswers(store, question, { respuesta: 'foo' });
      expect(store.get('promptValues').respuesta).toBe('bar');
    });

    describe('empty store', () => {
      beforeEach(() => {
        store.delete('promptValues');
      });
      it("don't store default answer from rawlist type", () => {
        const question = {
          type: 'rawlist',
          name: 'respuesta',
          default: 0,
          store: true,
          choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
        };

        const mockAnswers = {
          respuesta: 'foo',
        };

        prefillQuestions(store, question);
        storeAnswers(store, question, mockAnswers, false);
        expect(store.get('promptValues')).toBe(undefined);
      });

      it('force store default answer from rawlist type', () => {
        const question = {
          type: 'rawlist',
          name: 'respuesta',
          default: 0,
          store: true,
          choices: ['foo', adapter.separator('spacer'), 'bar', 'baz'],
        };

        const mockAnswers = {
          respuesta: 'foo',
        };

        prefillQuestions(store, question);
        storeAnswers(store, question, mockAnswers, true);
        expect(store.get('promptValues').respuesta).toBe('foo');
      });
    });

    it('store falsy answer (but not undefined) in global store', () => {
      const question = {
        name: 'respuesta',
        default: true,
        store: true,
      };

      const mockAnswers = {
        respuesta: false,
      };

      prefillQuestions(store, question);
      storeAnswers(store, question, mockAnswers);
      expect(store.get('promptValues').respuesta).toBe(false);
    });
  });
});
