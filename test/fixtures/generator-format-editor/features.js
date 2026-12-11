import { createEjsFormat } from '@yeoman/ejs-format';
import upperFormat from './upper-format.js';
import { propertiesFormat } from './properties-format.js';

/** The features file of the package: a function, called with the generator. */
export default generator => ({
  allowTemplatesOutsideRoot: false,
  uniqueBy: 'file',
  formatEditor: {
    renderEditors: {
      '*.ejs': createEjsFormat({ renderOptions: { delimiter: '?' } }),
      // A format given the generator as the context of its templates.
      '*.context.ejs': createEjsFormat({ renderOptions: { delimiter: '?', context: generator } }),
      '*.upper': upperFormat(),
    },
    mergeEditors: {
      '*.properties': propertiesFormat,
    },
  },
});
