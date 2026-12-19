# Changelog

## [10.6.1](https://github.com/yeoman/generator/compare/v10.6.0...v10.6.1) (2026-12-19)


### Bug Fixes

* pass immediately to every generator composed from an array ([#1938](https://github.com/yeoman/generator/issues/1938)) ([39bfcf9](https://github.com/yeoman/generator/commit/39bfcf9ca91838818de54a4a990233032f21e30b))

## [10.6.0](https://github.com/yeoman/generator/compare/v10.5.1...v10.6.0) (2026-12-12)


### Features

* move the Storage of the generator onto @yeoman/storage ([#1928](https://github.com/yeoman/generator/issues/1928)) ([2d29d10](https://github.com/yeoman/generator/commit/2d29d10921f45afaf6e6cb68c29998778beaf0bb))

## [10.5.1](https://github.com/yeoman/generator/compare/v10.5.0...v10.5.1) (2026-12-12)


### Bug Fixes

* export the FormatEditorFeature type from the package entry ([#1929](https://github.com/yeoman/generator/issues/1929)) ([36a53b2](https://github.com/yeoman/generator/commit/36a53b2ace4b6db7945bf487b660c14c37949f7a))

## [10.5.0](https://github.com/yeoman/generator/compare/v10.4.0...v10.5.0) (2026-12-11)


### Features

* add the experimental formatEditor feature ([#1923](https://github.com/yeoman/generator/issues/1923)) ([54b0ce2](https://github.com/yeoman/generator/commit/54b0ce2f22dd969afd3d5fcc1d457ce3837627d4))

## [10.4.0](https://github.com/yeoman/generator/compare/v10.3.1...v10.4.0) (2026-12-11)


### Features

* add the features file, the `#yeoman-features` import of the package.json ([#1925](https://github.com/yeoman/generator/issues/1925)) ([b398ab4](https://github.com/yeoman/generator/commit/b398ab497b86172e704e74e88f513bbf1540a677))
* read the default features of a generator from yeoman.features of its package.json ([#1907](https://github.com/yeoman/generator/issues/1907)) ([ff564d2](https://github.com/yeoman/generator/commit/ff564d2dac892f321602d1c0cc24222707fd25cd))


### Bug Fixes

* apply the root and config transform features of customFeatures and of the package.json ([#1909](https://github.com/yeoman/generator/issues/1909)) ([e40ca9a](https://github.com/yeoman/generator/commit/e40ca9a7c412848ee9bb2c7b5507fe650d3da553))
* check the source root of the templates of copyTemplate() ([#1917](https://github.com/yeoman/generator/issues/1917)) ([ab8b5c3](https://github.com/yeoman/generator/commit/ab8b5c361d6a9d49316864569dbf66ff57681b8a))
* do not change the questions given to prompt() ([#1912](https://github.com/yeoman/generator/issues/1912)) ([e036a53](https://github.com/yeoman/generator/commit/e036a5395515ed84b049037964a98505d8dde76e))
* keep the dots of the names of storages, generators and instances in their keys ([#1916](https://github.com/yeoman/generator/issues/1916)) ([510ac60](https://github.com/yeoman/generator/commit/510ac60fa432b4ad9587f23dc0b1eefebc3996dc))
* keep the objects read from a storage through merge() and the writes of a sorted storage ([#1915](https://github.com/yeoman/generator/issues/1915)) ([fff7db1](https://github.com/yeoman/generator/commit/fff7db1ce469296c8aaec7e41686e5f3b6ce6fd0))
* parse the storage file at the first read, after the fields of a subclass are set ([#1914](https://github.com/yeoman/generator/issues/1914)) ([a8e8d62](https://github.com/yeoman/generator/commit/a8e8d6276020d079fdbe22f194869f0e2086552a))
* queue a transform stream with undefined options ([#1919](https://github.com/yeoman/generator/issues/1919)) ([5f891e7](https://github.com/yeoman/generator/commit/5f891e784b85fc97cd1a74ca87460132c808ff01))
* resolve a relative destinationRoot and sourceRoot against the cwd of the environment ([#1913](https://github.com/yeoman/generator/issues/1913)) ([f020e91](https://github.com/yeoman/generator/commit/f020e9146d6c37b4cb73e0f2fec9045ef8c8b253))


### Performance Improvements

* check that a joined path is inside the root without resolving it or reading the features ([#1920](https://github.com/yeoman/generator/issues/1920)) ([15db2c0](https://github.com/yeoman/generator/commit/15db2c076a80ced6b5e88c33ca14bf607b102d08))
* create appname and the configs of the generator at their first read, and cache the features ([#1910](https://github.com/yeoman/generator/issues/1910)) ([b54666a](https://github.com/yeoman/generator/commit/b54666af74004440fb788405686b17d1a1d2698f))
* read the task sources once per queueOwnTasks() ([#1911](https://github.com/yeoman/generator/issues/1911)) ([c6750c3](https://github.com/yeoman/generator/commit/c6750c37053f9c2e58713abbeba4d5b33b2f5577))

## [10.3.1](https://github.com/yeoman/generator/compare/v10.3.0...v10.3.1) (2026-11-16)

### Bug Fixes

- pass the namespace and the path of a composed class in the compose options ([#1895](https://github.com/yeoman/generator/issues/1895)) ([a215b16](https://github.com/yeoman/generator/commit/a215b1679446f0b0e30e5940e05bd7a3526a05c5))

## [10.3.0](https://github.com/yeoman/generator/compare/v10.2.1...v10.3.0) (2026-10-28)

### Features

- add the rootGeneratorNameFromNamespace feature ([#1892](https://github.com/yeoman/generator/issues/1892)) ([326687e](https://github.com/yeoman/generator/commit/326687e8ed8fc5a3b9de64b9af157c497eb72314))

## [10.2.1](https://github.com/yeoman/generator/compare/v10.2.0...v10.2.1) (2026-10-20)

### Performance Improvements

- load lodash at the first use of the _ property, and add disableLodashProperty ([#1888](https://github.com/yeoman/generator/issues/1888)) ([830860a](https://github.com/yeoman/generator/commit/830860ae06b3ea356cb264e6ec0619136867d7c7))
- replace lodash-es in the storage with local helpers ([#1886](https://github.com/yeoman/generator/issues/1886)) ([eceae02](https://github.com/yeoman/generator/commit/eceae023aebf5852ec1ce6c4691be7330a182198))

## [10.2.0](https://github.com/yeoman/generator/compare/v10.1.0...v10.2.0) (2026-10-18)

### Features

- add the templateContext feature ([#1883](https://github.com/yeoman/generator/issues/1883)) ([30e6b8a](https://github.com/yeoman/generator/commit/30e6b8a33e6ff4e9861a931b70f5638c6652cc7b))

### Bug Fixes

- a cancelCancellableTasks() in beforeQueue cancels the own tasks queued next ([#1884](https://github.com/yeoman/generator/issues/1884)) ([59cd8f2](https://github.com/yeoman/generator/commit/59cd8f2b6cd456b2224e12af5df4e8a8034d2274))

## [10.1.0](https://github.com/yeoman/generator/compare/v10.0.1...v10.1.0) (2026-10-17)

### Features

- **storage:** add parseContent, serializeContent and defaultContent hooks ([#1882](https://github.com/yeoman/generator/issues/1882)) ([7bcc126](https://github.com/yeoman/generator/commit/7bcc12629eddab82a4d273e297c670569e9fb1f4))
- use the namespaceId option for the instance of the generator ([#1875](https://github.com/yeoman/generator/issues/1875)) ([306aa99](https://github.com/yeoman/generator/commit/306aa99ecf50ac9aaec0f93831354f71401cc730))

### Bug Fixes

- **lifecycle:** register a custom priority after the one it is added before ([#1876](https://github.com/yeoman/generator/issues/1876)) ([c4df879](https://github.com/yeoman/generator/commit/c4df8794febf2a33755fc0665e405b05515d5bbf))
- skip a package.json without name nor version looking the root generator package up ([#1878](https://github.com/yeoman/generator/issues/1878)) ([9e6dd1f](https://github.com/yeoman/generator/commit/9e6dd1f646a509653ed9e6ae4f5197fd8f8c5aca))
- **storage:** check the cache against the file contents instead of a change listener per storage ([#1881](https://github.com/yeoman/generator/issues/1881)) ([9da1688](https://github.com/yeoman/generator/commit/9da1688e814549d4b8188114fe59c9977f1ca642))

## [10.0.1](https://github.com/yeoman/generator/compare/v10.0.0...v10.0.1) (2026-10-07)

### Bug Fixes

- **storage:** drop the cache when the file changes to other contents ([#1870](https://github.com/yeoman/generator/issues/1870)) ([bf56faf](https://github.com/yeoman/generator/commit/bf56fafea46b96a52322ee45050a198cb4d5a847))

## [10.0.0](https://github.com/yeoman/generator/compare/v9.2.0...v10.0.0) (2026-10-06)

### ⚠ BREAKING CHANGES

- **deps:** bump simple-git from 3.36.0 to 4.0.2 ([#1864](https://github.com/yeoman/generator/issues/1864))

### Features

- cancel a spawned command with the signal of the adapter ([#1866](https://github.com/yeoman/generator/issues/1866)) ([b9840f6](https://github.com/yeoman/generator/commit/b9840f686489c412e7178a9a9b441558ffe5e432))
- **deps:** bump simple-git from 3.36.0 to 4.0.2 ([#1864](https://github.com/yeoman/generator/issues/1864)) ([c950cce](https://github.com/yeoman/generator/commit/c950ccef38bd70d20a1dcfa0685fef7cb5bd8246))

### Bug Fixes

- **storage:** keep the objects read before a write ([#1868](https://github.com/yeoman/generator/issues/1868)) ([e9cbb1b](https://github.com/yeoman/generator/commit/e9cbb1bc46ddf46b7f76dd889fda3727a455a3e8))

## [9.2.0](https://github.com/yeoman/generator/compare/v9.1.0...v9.2.0) (2026-09-14)

### Features

- add skipGlobalConfig option to disable the global config storage ([#1858](https://github.com/yeoman/generator/issues/1858)) ([ea9ef51](https://github.com/yeoman/generator/commit/ea9ef510180f61fae9a70b96c3df8e5bbb5902c6))

### Bug Fixes

- store answers of stored questions that follow a non-stored one ([#1859](https://github.com/yeoman/generator/issues/1859)) ([df71470](https://github.com/yeoman/generator/commit/df714709e4820a5da3353461f1c5181da8ef7377))

## [9.1.0](https://github.com/yeoman/generator/compare/v9.0.0...v9.1.0) (2026-09-12)

### Features

- add allowPackageTemplates feature ([#1855](https://github.com/yeoman/generator/issues/1855)) ([a9d69dd](https://github.com/yeoman/generator/commit/a9d69dd2a7357ab26c491930166bc3b5f0183c35))
- create destination root on demand at createSimpleGit ([#1854](https://github.com/yeoman/generator/issues/1854)) ([c1c5425](https://github.com/yeoman/generator/commit/c1c54250361afe8fe1d6fce126a915340e88f31f))

## [9.0.0](https://github.com/yeoman/generator/compare/v8.4.0...v9.0.0) (2026-09-11)

### ⚠ BREAKING CHANGES

- do not eagerly create destinationRoot folder, create on demand at spawn ([#1852](https://github.com/yeoman/generator/issues/1852))
- update execa to v10 ([#1850](https://github.com/yeoman/generator/issues/1850))
- drop node 20 support and update dependencies ([#1849](https://github.com/yeoman/generator/issues/1849))
- `templatePath()` and `destinationPath()` throw when the resolved path is outside the source/destination root.

### Features

- do not eagerly create destinationRoot folder, create on demand at spawn ([#1852](https://github.com/yeoman/generator/issues/1852)) ([0a14c27](https://github.com/yeoman/generator/commit/0a14c271a423c124078f7d71887c5967eaf1b766))
- drop node 20 support and update dependencies ([#1849](https://github.com/yeoman/generator/issues/1849)) ([3cff385](https://github.com/yeoman/generator/commit/3cff3857ab54d6f06fcce6b62d3de0e9216684b3))
- throw when `templatePath()`/`destinationPath()` resolve outsid… ([#1848](https://github.com/yeoman/generator/issues/1848)) ([fb8de1b](https://github.com/yeoman/generator/commit/fb8de1b238ae91a53fc32b2166ac08fe7009f79f))
- update execa to v10 ([#1850](https://github.com/yeoman/generator/issues/1850)) ([6f8320f](https://github.com/yeoman/generator/commit/6f8320fd3d9f224b79dcf772c12ed6f88ebd018a))

### Bug Fixes

- resolve `moveDestination` source against the destination root ([#1846](https://github.com/yeoman/generator/issues/1846)) ([db42587](https://github.com/yeoman/generator/commit/db42587643d1a97c47b29cc30b5de8f5115ceee8))

## [8.4.0](https://github.com/yeoman/generator/compare/v8.3.2...v8.4.0) (2026-09-07)

### Features

- add editorMetadata support to fs helpers ([#1843](https://github.com/yeoman/generator/issues/1843)) ([3696d42](https://github.com/yeoman/generator/commit/3696d42a381c828d94cd43980c6c1e5ed1651776))

## [8.3.2](https://github.com/yeoman/generator/compare/v8.3.1...v8.3.2) (2026-09-07)

### Bug Fixes

- loose mem-fs dependency ([#1841](https://github.com/yeoman/generator/issues/1841)) ([c3f1758](https://github.com/yeoman/generator/commit/c3f17589b692a09b9d7820aafd9fcd86584ebc93))

## [8.3.1](https://github.com/yeoman/generator/compare/v8.3.0...v8.3.1) (2026-09-05)

### Bug Fixes

- support delete in Storage proxy's ([#1838](https://github.com/yeoman/generator/issues/1838)) ([f0372d3](https://github.com/yeoman/generator/commit/f0372d3b421f17c5e718055256c3099b31236645))

## [8.3.0](https://github.com/yeoman/generator/compare/v8.2.2...v8.3.0) (2026-08-24)

### Features

- optionally use meta.getPackageJson for rootGeneratorName and rootGeneratorVersion ([#1834](https://github.com/yeoman/generator/issues/1834)) ([ca58b19](https://github.com/yeoman/generator/commit/ca58b198a9c6e038646107a221722dd074dd2a42))

## [8.2.2](https://github.com/yeoman/generator/compare/v8.2.1...v8.2.2) (2026-04-29)

### Bug Fixes

- try to avoid could be instantiated with a different subtype of constraint issue ([#1798](https://github.com/yeoman/generator/issues/1798)) ([2a83721](https://github.com/yeoman/generator/commit/2a837218858bb5384d3873e5a585f9b5123b882a))

## [8.2.1](https://github.com/yeoman/generator/compare/v8.2.0...v8.2.1) (2026-04-28)

### Bug Fixes

- add return type to avoid complex type generation ([#1795](https://github.com/yeoman/generator/issues/1795)) ([ddb534c](https://github.com/yeoman/generator/commit/ddb534c0c2011223e428014439e5b445e4793e1c))

## [8.2.0](https://github.com/yeoman/generator/compare/v8.1.2...v8.2.0) (2026-04-28)

### Features

- add createSimpleGit ([#1771](https://github.com/yeoman/generator/issues/1771)) ([5426124](https://github.com/yeoman/generator/commit/54261245e5e7e9f53e27f0020abe52f432c5d938))

### Bug Fixes

- add support to @yeoman/types v1.11.0 ([#1785](https://github.com/yeoman/generator/issues/1785)) ([af78c13](https://github.com/yeoman/generator/commit/af78c13df6ec3c2aa6b9fed889406e4d08535f2d))
- pass selected env variables to simple-git ([#1770](https://github.com/yeoman/generator/issues/1770)) ([5338470](https://github.com/yeoman/generator/commit/53384707c8d0388e613b1cb2f75390347eeb586a))
