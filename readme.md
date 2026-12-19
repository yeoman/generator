# Generator [![npm](https://badge.fury.io/js/yeoman-generator.svg)](http://badge.fury.io/js/yeoman-generator) [![Integration Build](https://github.com/yeoman/generator/actions/workflows/integration.yml/badge.svg)](https://github.com/yeoman/generator/actions/workflows/integration.yml) [![Coverage Status](https://coveralls.io/repos/yeoman/generator/badge.svg)](https://coveralls.io/r/yeoman/generator) [![Gitter](https://img.shields.io/badge/Gitter-Join_the_Yeoman_chat_%E2%86%92-00d06f.svg)](https://gitter.im/yeoman/yeoman)

> Rails-inspired generator system that provides scaffolding for your apps

![](https://raw.githubusercontent.com/yeoman/media/master/optimized/yeoman-masthead.png)

## Getting Started

If you're interested in writing your own Yeoman generator we recommend reading [the official getting started guide](http://yeoman.io/authoring/). The guide covers all the basics you need to get started.

A generator can be as complex as you want it to be. It can simply copy a bunch of boilerplate files, or it can be more advanced asking the user's preferences to scaffold a tailor made project. This decision is up to you.

The fastest way to get started is to use [generator-generator](https://github.com/yeoman/generator-generator), a Yeoman generator to generate a Yeoman generator.

After reading the getting started guide, you might want to read the code source or visit our [API documentation](http://yeoman.io/generator/) for a list of all methods available.

[API documentation for v4.x](https://yeoman.github.io/generator/4.x).

### Features

Features configure the behavior of a generator. They are given to the constructor, or declared by the class with `customFeatures`:

```js
import Generator from 'yeoman-generator';

export default class extends Generator {
  constructor(args, options) {
    super(args, options, { unique: 'namespace' });
  }
}
```

The default features of every generator of a package can be declared in its `package.json`, under `yeoman.features`, without a parent class shared by the generators of the package:

```json
{
  "name": "generator-foo",
  "yeoman": {
    "features": { "unique": "namespace", "disableLodashProperty": true }
  }
}
```

The `package.json` is read with the `getPackageJson()` of the generator meta, given by the environment, so these defaults apply to generators instantiated by an environment from a package. Each feature given to the constructor or to `setFeatures()` overrides the same feature of `customFeatures`, which overrides the same feature of `yeoman.features`. `customFeatures`, a field of the class, is set after the constructor, so the features the constructor reads (`unique`, `disableInGeneratorOptionsSupport`, `customPriorities`) are overridden only by the features given to the constructor. Only features with JSON values can be declared in the `package.json`, and `uniqueBy`, which identifies a generator, is ignored there.

The features are the ones of the package of the generator run, the one the environment registered it from. The package of an intermediate class is not read: when the generator extends a class of another package, the `yeoman.features` that package declares don't apply, and the generator package declares them itself.

yeoman-environment gives the meta with `getPackageJson()` to the generators since 6.2.0. An older environment does not, and the generators run without the features of the `package.json`. A package using `yeoman.features` should require that version in `engines`.

### Features file (experimental)

A feature which is not JSON, as a function or an object with methods, is given by the features file of the package: the module its `package.json` declares as the `#yeoman-features` import.

```json
{
  "imports": { "#yeoman-features": "./features.js" }
}
```

```js
export default generator => ({
  unique: 'namespace',
});
```

- The default export is the features, or a function called with the generator being constructed, returning them.
- With a features file, `yeoman.features` of the `package.json` is ignored: the package declares its features in one place. The features of the file are overridden as the ones of `yeoman.features` are, and `uniqueBy` is ignored there too.
- The file is loaded from the generator file with `require()` by the constructor: an ES module is loaded as Node.js requires one, so without top-level await.
- The `package.json` is the one of the generator meta, as for `yeoman.features`: without it the file is not loaded.
- Only the features file of the package of the generator run is loaded, as for `yeoman.features`: the one of the package of an intermediate class, a class of another package the generator extends, is not imported. The generator package imports it in its own features file to reuse it.

The features file is experimental and may change in a minor version.

### Format editor (experimental)

With the `formatEditor` feature, the editor of the generator (`this.fs`) is a format editor of [`@yeoman/format-editor`](https://github.com/yeoman/yeoman-api/tree/main/workspaces/format-editor) instead of a plain mem-fs-editor. It is a mem-fs-editor too, so nothing else changes: `renderTemplate()` and `copyTpl()` render each template with the render editor of its file name, and as mem-fs-editor does without one.

The feature is the options of its `createFormatEditor()`: the formats, or the editors, by file name pattern. They are objects, so the feature is given by the features file of the package, or to the constructor:

```js
import { createEjsFormat } from '@yeoman/ejs-format';

export default {
  formatEditor: {
    renderEditors: { '*.ejs': createEjsFormat() },
  },
};
```

- `@yeoman/format-editor` is an optional peer dependency of yeoman-generator, which loads it at runtime: the package that gives the feature installs it, and a generator of another package extending its class works without depending on it.
- The templates get no context (`this`), whatever the `templateContext` feature: a template reads only its data. A format which takes a context is given one in its options, as `createEjsFormat({ renderOptions: { context: generator } })` in a features file exporting a function, and a `context` given in the `transformOptions` is still passed.
- The editors of every `formatEditor` feature are registered, where any other feature is replaced: the ones given to the constructor first, then the ones of the features file, and the last editor registered for a pattern is used. So a class adds its editors in the features it gives to `super()`, and a package extending it declares more in its features file, and replaces the ones of the patterns it declares again: here the package comes over the constructor, unlike any other feature.
- The editor is created by the constructor: the feature is the one given to it and of the features file, not of `customFeatures`.
- The generators of a package share an editor: see [Shared editor](#shared-editor-experimental).

The feature is experimental and may change in a minor version.

### Shared editor (experimental)

The generators of a package, by the `packagePath` of the meta the environment gives, share one editor (`this.fs`) in the environment, created by the first one, when their constructor gives them the same `formatEditor` feature: the same object, as a constant of a class, or none.

- A generator given another `formatEditor` object by its constructor has another editor, as a class building a new object for each generator, which gives each one its own.
- A generator without a `packagePath` in its meta, or in an environment without `getContextMap`, has its own editor.
- A method replaced on `this.fs` is replaced for every generator sharing it.

The shared editor is experimental and may change in a minor version.

### Environment version

A package can declare the range of yeoman-environment versions its generators support in `engines['yeoman-environment']` of its `package.json`:

```json
{
  "name": "generator-foo",
  "engines": {
    "node": ">=20",
    "yeoman-environment": ">=6.2.0"
  }
}
```

The range overrides the minimum version of yeoman-environment that yeoman-generator requires: every generator of the package checks the running environment against it when it is created, as `checkEnvironmentVersion()` does, and throws when it does not satisfy it (prereleases included), or warns with the `ignoreVersionCheck` or `skipCheckEnv` option. A version alone is a minimum version, not an exact one: `"6.2.0"` is `">=6.2.0"`. The `package.json` is read with the `getPackageJson()` of the generator meta or, with an environment which does not give it, looked up from the generator file; a generator without a file, like a class composed directly, is not checked against a range. npm checks only `node` and `npm` of `engines`, so the range does not change the install.

`checkEnvironmentVersion()` accepts a range as well as a minimum version.

The environment is usually the one of `yo`, not of the package: `yo` depends on yeoman-environment with a caret range (`yo` 7 with `^6.0.1`), so the version running is the one installed with `yo`, and reinstalling `yo` updates it within that range only. The range should accept a version that a published `yo` installs: `>=6.2.0` asks the users of an older `yo` 7 to reinstall it, while a range above the versions any `yo` installs, like `>=8.0.0` today, fails for every user of `yo`.

### Debugging

See the [debugging guide](http://yeoman.io/authoring/debugging.html).

## Contributing

We love contributors! See our [contribution guideline](http://yeoman.io/contributing/) to get started.

## Sponsors

Love Yeoman work and community? Help us keep it alive by donating funds to cover project expenses! <br />
[[Become a sponsor](https://opencollective.com/yeoman#support)]

  <a href="https://opencollective.com/yeoman/backers/0/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/0/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/1/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/1/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/2/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/2/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/3/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/3/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/4/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/4/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/5/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/5/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/6/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/6/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/7/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/7/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/8/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/8/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/9/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/9/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/10/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/10/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/11/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/11/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/12/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/12/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/13/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/13/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/14/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/14/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/15/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/15/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/16/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/16/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/17/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/17/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/18/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/18/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/19/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/19/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/20/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/20/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/21/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/21/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/22/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/22/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/23/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/23/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/24/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/24/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/25/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/25/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/26/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/26/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/27/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/27/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/28/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/28/avatar">
  </a>
  <a href="https://opencollective.com/yeoman/backers/29/website" target="_blank">
    <img src="https://opencollective.com/yeoman/backers/29/avatar">
  </a>

## License

[BSD license](http://opensource.org/licenses/bsd-license.php)
Copyright (c) Google
