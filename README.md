# Andika Prasetya

The source of [andikaprasetya.site](https://andikaprasetya.site): a yellow machine with one red button that stops slop. Ten projects are its cartridges, four stations of work and study come out of it as a printed slip.

![A yellow machine with a STOP button, a pink blob hanging over its screen, and the words "Stopping human slop with automation."](static/og.jpg)

## Run it

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # type check, then the finished site in dist/
npm run preview   # look at the finished site
```

## Where the pictures come from

Nothing here was downloaded or sculpted by hand. The machine, Slop, the ten toys and the ten films are Python scripts in [`blender/stopper/`](blender/stopper), and Blender works them out on the command line:

```bash
npm run render              # everything that is missing
npm run render -- machine   # one part again: toys, films, goo, machine or share
```

You need Blender 5.2 or newer, Google Chrome and Node 24. The finished pictures are part of the repository, so the site builds without any of this.

| Script | What it makes |
| --- | --- |
| `machine.py`, `slop.py` | the machine and the pink one |
| `export.py` | the machine for the browser: its light painted on, its points packed |
| `toys.py` | one toy for each project, and a three second film in which it stops Slop |
| `goo.py` | the melting word on the first page |
| `decals.mjs`, `labels.mjs` | prints, stickers and the ten cartridge labels |
| `share.mjs`, `icon.py` | the picture for shared links and the icon in the browser tab |
| `pack.py` | AVIF and WebP in the sizes the site asks for |

## Why it runs on an old phone

- The light was worked out in Blender. The phone only moves about 20,000 triangles and looks up what the shiny parts reflect.
- The first visit loads about half a megabyte. Films (50 to 120 KB each) come one at a time, and only for the project you stop at.
- When a device cannot keep up, the machine is drawn with fewer pixels, not with fewer frames.
- Without WebGL, or when the browser takes the graphics away, pictures stand in the same places. Without JavaScript the page is still there to read.
- Whoever asked their device for less motion gets a page that stands still.
- Sound is off until you switch it on. It is made while it plays, so there is no file to load.
- No framework and no 3D library: about 20 KB of script.

## Folders

```
src/stopper/       the site: texts (content.ts), page (page.ts), machine (stage.ts), its screen (led.ts), sounds, pictures (media/)
blender/stopper/   the scripts that make the pictures
static/            files that are published as they are
```

Older versions of the site are still in the repository, but they are not published.

## Publishing

Every push to `main` is built and published by Cloudflare Workers Builds (`wrangler.jsonc`).

## Typefaces

Gasoek One, Caveat Brush, Golos Text and Sometype Mono, all under the [SIL Open Font License](src/stopper/fonts/OFL.txt).

## Contact

[Email](mailto:andikaprasetyaa@gmail.com) · [LinkedIn](https://www.linkedin.com/in/andikaprasetya28) · [GitHub](https://github.com/andikaprasetyaaa)
