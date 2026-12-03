import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

type TemplateData = Record<string, unknown>;
type CompiledTemplate = (
  this: unknown,
  locals: TemplateData,
  escapeFn: (value: unknown) => string,
  include: (path: string, data?: TemplateData) => string,
) => string;
export type CompiledTemplateOptions = { context?: unknown; root?: string | string[] };

const require = createRequire(import.meta.url);

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;' };
/** The escape of `<%= %>`, as EJS does it. */
const escapeXML = (value: unknown): string =>
  value === undefined || value === null ? '' : String(value).replaceAll(/[&<>'"]/g, char => ESCAPES[char]!);

/**
 * The compiled file of a template: the CommonJS module next to it, `<template>.cjs`, exporting the function EJS compiles
 * the template to (`new ejs.Template(source, { compileDebug: false }).compile()`, its `source` as the body of
 * `function (locals, escapeFn, include)`).
 */
export const compiledTemplatePath = (templatePath: string): string => `${templatePath}.cjs`;

export const isCompiledTemplate = (templatePath: string): boolean => existsSync(compiledTemplatePath(templatePath));

/**
 * Render a compiled template. Its includes are compiled templates too, looked up like EJS does: relative to the template
 * including them, or in the `root` folders when absolute.
 */
export const renderCompiledTemplate = (
  templatePath: string,
  data: TemplateData,
  options: CompiledTemplateOptions = {},
): string => {
  const include = (includePath: string, includeData?: TemplateData): string => {
    const file = path.extname(includePath) ? includePath : `${includePath}.ejs`;
    const candidates = file.startsWith('/')
      ? [options.root ?? []].flat().map(root => path.join(root, file))
      : [path.resolve(path.dirname(templatePath), file)];
    const included = candidates.find(candidate => isCompiledTemplate(candidate));
    if (!included) {
      throw new Error(`Template ${templatePath} includes ${includePath}, which is not a compiled template`);
    }

    return renderCompiledTemplate(included, { ...data, ...includeData }, options);
  };

  const compiled = require(compiledTemplatePath(templatePath)) as CompiledTemplate;
  return compiled.call(options.context, data, escapeXML, include);
};
