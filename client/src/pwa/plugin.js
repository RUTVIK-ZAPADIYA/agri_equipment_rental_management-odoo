import { createHash } from 'node:crypto';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
const worker = fileURLToPath(new URL('./sw.js', import.meta.url));
const always = [
  '/operator.webmanifest',
  '/agri/mark.svg',
  '/agri/app-192.png',
  '/agri/app-512.png',
];
/** Every file the operator portal and the sign-in page need, and nothing of the office portals. */
function filesFor(bundle) {
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
  const files = new Set();
  const visit = (chunk) => {
    if (!chunk || files.has(chunk.fileName)) return;
    files.add(chunk.fileName);
    for (const f of chunk.viteMetadata?.importedCss || []) files.add(f);
    for (const f of chunk.viteMetadata?.importedAssets || []) files.add(f);
    for (const f of chunk.imports) visit(bundle[f]);
  };
  const roots = chunks.filter(
    (c) =>
      c.isEntry ||
      /(OperatorPortal|LoginPage)\.jsx$/.test(c.facadeModuleId || ''),
  );
  if (roots.length < 3)
    throw new Error('The operator portal was not found in the build.');
  roots.forEach(visit);
  // Fonts are referenced from the style sheet; phones need the Latin set only.
  for (const f of Object.keys(bundle))
    if (/sans-latin-wght-normal[^/]*\.woff2$/.test(f)) files.add(f);
  return [...files].map((f) => '/' + f).sort();
}
async function compile(config, precache) {
  const result = await build({
    configFile: false,
    envDir: config.envDir,
    publicDir: false,
    logLevel: 'warn',
    define: { __PRECACHE__: JSON.stringify(precache) },
    build: {
      write: false,
      rollupOptions: {
        input: worker,
        output: { format: 'iife', entryFileNames: 'sw.js' },
      },
    },
  });
  return result.output[0].code;
}
/** Development: the same worker without stored files, so edits always show. */
const devWorker = {
  name: 'operator-worker-dev',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/sw.js', async (_req, res, next) => {
      try {
        const code = await compile(server.config, {
          version: 'dev',
          files: [],
        });
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Cache-Control', 'no-store');
        res.end(code);
      } catch (error) {
        next(error);
      }
    });
  },
};
export function operatorWorker() {
  let config;
  const buildWorker = {
    name: 'operator-worker',
    apply: 'build',
    enforce: 'post',
    configResolved: (resolved) => (config = resolved),
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const files = [...filesFor(bundle), ...always];
        const html = bundle['index.html']?.source || '';
        const version = createHash('sha256')
          .update(files.join() + html)
          .digest('hex')
          .slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: await compile(config, { version, files }),
        });
      },
    },
  };
  return [buildWorker, devWorker];
}
