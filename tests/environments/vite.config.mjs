// T8/bundle-vite: Vite puts an empty module in place of one of Node and only warns. Here that is an error.
import { isBuiltin } from 'node:module';

const noNodeModules = {
  enforce: 'pre',
  name: 'no-node-modules',
  resolveId(name, importer) {
    if (isBuiltin(name)) throw new Error(`${String(importer)} imports ${name}, which a browser does not have`);
    return null;
  },
};

export default { build: { outDir: 'dist-vite' }, plugins: [noNodeModules] };
