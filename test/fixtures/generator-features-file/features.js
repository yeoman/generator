/** The features file of the package: a function, called with the generator. */
export default generator => ({
  allowTemplatesOutsideRoot: false,
  uniqueBy: 'file',
  // A feature which is not JSON, given the generator.
  customCommitTask: () => generator,
});
