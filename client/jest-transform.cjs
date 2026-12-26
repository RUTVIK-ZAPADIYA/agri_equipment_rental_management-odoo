const { transformSync } = require('esbuild');
module.exports = {
  process(source, filename) {
    return transformSync(source, {
      sourcefile: filename,
      format: 'esm',
      loader: 'jsx',
      jsx: 'automatic',
      define: { 'import.meta.env': '{}' },
    });
  },
};
