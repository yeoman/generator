/** A render format given by a function, called with the options of the feature. */
export default ({ suffix = '' } = {}) => ({
  render: ({ destinationPath, contents }, data) => ({
    path: destinationPath.replace(/\.upper$/, ''),
    contents: `${contents.toString().toUpperCase()}${data.name ?? ''}${suffix}`,
  }),
});
