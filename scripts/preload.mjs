// A module names what it imports only once it has arrived, so each step down
// costs a round trip. After the build, list the whole chain in the page. Code
// that is imported on demand, such as the 3D, is left out. The homepage gets
// the names of the 3D modules in a list, and asks for them on a first visit.
import { glob, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export default () => ({
  name: 'preload',
  hooks: {
    async 'astro:build:done'({ dir }) {
      const known = new Map();
      const imports = async (name) => {
        if (!known.has(name)) {
          const code = await readFile(new URL('_astro/' + name, dir), 'utf8');
          known.set(name, [...code.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{][^"'();]*?from\s*)?["']\.\/([^"']+\.js)["']/g)].map(([, file]) => file));
        }
        return known.get(name);
      };
      const follow = async (entries) => {
        const chain = new Set(entries);
        for (const name of chain) for (const next of await imports(name)) chain.add(next);
        return [...chain];
      };
      const paper = await follow((await readdir(new URL('_astro/', dir))).filter((name) => /^(scene|load-leaves)\..*js$/.test(name)));
      for await (const file of glob('**/*.html', { cwd: fileURLToPath(dir) })) {
        const url = new URL(file.split(/[\\/]/).map(encodeURIComponent).join('/'), dir), html = await readFile(url, 'utf8');
        const entries = [...html.matchAll(/<script type="module" src="\/_astro\/([^"]+)"/g)].map(([, name]) => name);
        const chain = await follow(entries);
        const links = chain.filter((name) => !entries.includes(name)).map((name) => `<link rel="modulepreload" href="/_astro/${name}">`);
        const late = paper.filter((name) => !chain.includes(name)).map((name) => `'/_astro/${name}'`);
        if (links.length) await writeFile(url, html.replace('</title>', () => '</title>' + links.join('')).replace('/*paper modules*/', () => late.join()));
      }
    },
  },
});
