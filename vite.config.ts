import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import autoprefixer from 'autoprefixer';
import type { AcceptedPlugin } from 'postcss';
import { page } from './src/stopper/page';

const SITE = 'https://andikaprasetya.site';

/** The words of the page go into index.html itself: they can be read and found before any script has run */
function words(): Plugin {
  const kind = (k: string) => (k === 'A' ? 'avif' : 'webp'), at = '/src/stopper/media';
  const media = (s: string) => s.replace(/__GOO(\d+)([AW])__/g, (_, w, k) => `${at}/goo-${w}.${kind(k)}`)
    .replace(/__TOY([AW]):([\w-]+)__/g, (_, k, n) => `${at}/toy-${n}.${kind(k)}`).replace('__STILL__', `${at}/still.webp`);
  return {
    name: 'words',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { filename }) {
        if (!filename.endsWith('/index.html')) return html;
        const lamps = Array.from({ length: 10 }, (_, i) => `<u style="--k:${i}"></u>`).join('');
        return html.replace('<!--lamps-->', lamps).replace('<!--page-->', () => media(page));
      },
    },
    generateBundle() {
      this.emitFile({
        type: 'asset', fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}/</loc></url>\n</urlset>\n`,
      });
    },
  };
}

/** Phones that stopped getting updates do not know svh and lvh: they read the vh line in front of it */
const oldUnits: AcceptedPlugin = {
  postcssPlugin: 'old-units',
  Once(root) {
    root.walkDecls((d) => {
      if (/\d[sl]vh/.test(d.value)) d.cloneBefore({ value: d.value.replace(/(\d)[sl]vh/g, '$1vh') });
    });
  },
};

export default defineConfig(({ command }) => ({
  // React is only there for the older versions of the site, which open in development
  plugins: [words(), ...(command === 'build' ? [] : [react()])],
  // public/ only holds the pictures and music of the old GTA site (gta.html), which can still be opened with `npm run dev`
  publicDir: command === 'build' ? 'static' : 'public',
  server: { port: 3000, open: false },
  // the pages of the old sites still use Tailwind (postcss.config.js), but they are not part of the build
  css: command === 'build' ? { postcss: { plugins: [autoprefixer, oldUnits] } } : {},
  build: {
    // pictures always stay files of their own
    assetsInlineLimit: 0,
    target: ['es2020', 'safari15'],
  },
}));
