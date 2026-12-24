// T8/bundle-webpack: webpack brings no polyfills, and an import of a module of Node is an error.
import { join } from 'node:path';

export default {
  entry: './page.mjs',
  mode: 'production',
  output: { filename: 'main.js', path: join(import.meta.dirname, 'dist-webpack') },
  // The check is larger than what webpack likes for a page.
  performance: { hints: false },
};
