# bergmandavid.com

Static personal site for David Bergman, deployed with GitHub Pages from the root of `main`. Plain HTML, CSS, and ES modules; GitHub Pages runs Jekyll on each push, but only to turn blog posts into pages: files without front matter are copied as they are.

- `/` is a desk in the dark, path traced live in the browser (`assets/js/home.js`, scene in `assets/js/desk.js`). The counter in the corner is the render's own convergence: Monte Carlo noise falls as 1/√n in the samples per pixel n, so it shows 1 − 0.1/√n, which is 90% at one sample, 99% at a hundred, 99.9% at ten thousand. It never reaches 100. Dragging turns the desk and throws the samples away.
- `/projects/` (made), `/photos/` (noticed), `/blog/` (wrote).

Everything is set in Mozilla Text (`assets/fonts/mozilla-text.woff2`, OFL, original in `Mozilla_Text/`).

## The 3D libraries

`assets/vendor/three-pt.js` is one minified bundle of three.js 0.187, three-mesh-bvh 0.9, and three-gpu-pathtracer 0.0.28, the last release with the WebGL path tracer (later releases are WebGPU only). `assets/vendor/three-pt.entry.js` lists what it exports. To rebuild it:

```bash
npm i three@0.187.0 three-gpu-pathtracer@0.0.28 three-mesh-bvh@0.9 esbuild --legacy-peer-deps
npx esbuild assets/vendor/three-pt.entry.js --bundle --format=esm --minify --target=es2022 --legal-comments=eof --outfile=assets/vendor/three-pt.js
```

Browsers without WebGL2 get `assets/desk.jpg`, one frame rendered in advance at 256 samples, with the counter fixed at what that frame reached. Re-render it after changing the scene.

## Writing a post

Add a markdown file to `_posts/` named with its date, like `_posts/2026-11-23-on-koi.md`, and push. About a minute later it is live at `/blog/on-koi/`. Its first `# Heading` is the title; no other setup is needed. Its images go in a folder named the same, `assets/blog/on-koi/`. Don't rename a post once it's live: the filename is the URL. Anything in `_drafts/` is never published; `_drafts/how-to-write-a-post.md` shows every formatting option. Posts also feed `/blog/feed.xml` and the sitemap.

To preview the blog locally you need Jekyll (`gem install github-pages`, then `jekyll serve`); the plain Python server below shows every page except the blog.

## Other upkeep

To add a photo, put it in `assets/photos/` and copy one of the `<figure>` blocks in `photos/index.html`, changing its path, size, alt text, and caption. The resume is `assets/David_Bergman_Resume.pdf`.

CSS and JS are cache-busted with a `?v=N` query in the HTML files. When you change them, bump every `?v=N` to the same new number.

Run locally with `python3 -m http.server 8000` and open http://localhost:8000.
