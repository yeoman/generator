/** A merge format given as it is. */
export const propertiesFormat = {
  parse: ({ contents }) =>
    Object.fromEntries(
      contents
        .toString()
        .split('\n')
        .filter(Boolean)
        .map(line => line.split('=')),
    ),
  stringify: value =>
    Object.entries(value)
      .map(entry => `${entry.join('=')}\n`)
      .join(''),
};
