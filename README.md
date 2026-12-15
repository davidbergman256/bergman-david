# bergmandavid.com

Static personal site for David Bergman, deployed with GitHub Pages from the root of `main`. Plain HTML, CSS, and ES modules; GitHub Pages runs Jekyll on each push, but only to turn blog posts into pages: files without front matter are copied as they are.

- `/` is a desk in the dark. The picture was path traced in advance. The grain fades over 1.8 seconds as the render's first sample gives way to the finished picture (`assets/js/playback.js`). The counter tracks the diminishing noise during the fade and reads 100% when the finished picture is shown. The things on the desk answer the pointer (see "The desk").
- `/projects/` has one link per project. Each canvas names its drawing with `data-drawing` in `projects/index.html`.
- `/blog/` shows the latest post with links to earlier posts below it. The index and individual post pages share `_includes/essay.html`. The drawing above an essay uses letters from the post itself.

The drawings in `assets/js/drawings.js` move for a few seconds when they come into view and respond to touch, hover and keyboard focus. They stay still with reduced motion enabled.

Everything is set in Mozilla Text (`assets/fonts/mozilla-text.woff2`, OFL, original in `Mozilla_Text/`).

## The desk

What each thing does (`assets/js/touch.js`):

| Thing | Pointed at | Clicked |
|---|---|---|
| Monitor | brightens; the project names show beside it | goes to `/projects/` |
| Laptop | brightens; the same project names show | goes to `/projects/` |
| Notebook | rises a little, its pages fanning open | goes to `/blog/` |
| Lamp | | off, and on again |
| Speakers | their cones move; the label shows beside the one pointed at | plays the song; again stops it |
| Violin | lifts off the desk, and its bow with it | |
| Chips | float up, the stacks opening from the top | |

On a phone the first tap on a thing points at it and a second tap clicks it. A swipe turns the desk further than the cursor does. The first tap anywhere or the first swipe shows “tap the things on the desk” for six seconds, once per visit. Each thing with a click also has a label in `index.html`, a real link or button, so the keyboard reaches it. The project names beside the monitor are that list in `index.html`; keep it in step with `/projects/`.

How the picture is made:

- The scene is `assets/js/desk.js` and `assets/js/scene/`. It is rendered three times, once per group of lights (lamp, monitor, the rest), and saved twice in linear light: after its first sample (`assets/desk/lamp-0001-m.webp` …) and finished, at 4096 (`lamp-4096-m.webp` …). Each is kept at three sizes, 1440, 1920 and 2880 pixels wide (`-s`, `-m`, `-l`), and so is each clip; the page fetches the one its screen can show (`sizeFor` in `assets/js/light.js`; `index.html` makes the same choice in its head so the files are on their way before any script has loaded). The picture is traced once, at the largest size, and the smaller ones are that averaged down (`tools/render-desk/sizes.js`), which also takes out the fireflies: single pixels far brighter than everything round them. The page adds the three up (`assets/js/light.js`, `view.js`), which is how the lamp can go off and the monitor brighten after the fact.
- The haze in the lamp's beam is the one thing not traced with the rest: at any number of samples worth waiting for it comes out as bright dots. It is traced on its own, small and for much longer, blurred, and added to the lamp's pictures (`tools/render-desk/hazemap.js` says how).
- What moves is a clip (`assets/js/clips.js`): the part of the picture around a thing, rendered with the thing at each step of its motion, and drawn over the picture.
- `assets/desk/objects.png` says what the pointer is over. `depth.webp` is how far each part of the picture is from the camera (black: nothing there); the picture is drawn as a sheet of small squares pushed sideways by it, so the desk turns a little as the pointer moves, and more under a finger (`assets/js/parallax.js`, `view.js`). In a clip of something lifted, the thing itself (wherever the clip differs from the picture at rest) turns in one piece at its own depth, and what is behind it follows the map as usual. A small light in the scene marked `userData.glows` (the power strip's switch) gets one depth for itself and its glow in the map, so it keeps its shape. The red channel holds depth, including a smooth fill in the gap between shade, speaker and monitor. Using that fill to move the light bends the beam on strong swipes. The shader uses the green channel to move the traced haze separately along a straight line between shade and desk. The blue channel masks the correction at the shade and speaker. If the lamp or camera moves, check the anchors in `parallax.js` and the beam crop and clear row in `tools/render-desk/depth.js`.

To render it again after changing the scene or the camera (a Mac with Chrome; about forty minutes for the haze and several hours each for the frames and the clips, with the Mac hard to use meanwhile; see below for doing it on rented machines instead):

```bash
node tools/render-desk/serve.mjs
```

```bash
tools/render-desk/objects.sh
```

```bash
tools/render-desk/render.sh haze.html
```

```bash
tools/render-desk/depth.sh
```

```bash
tools/render-desk/render.sh
```

```bash
tools/render-desk/render.sh clips.html
```

The same on a rented Linux machine with an NVIDIA card (the frames take about twenty minutes on an RTX 4090, the clips about an hour and a half between them). Copy the repo there, without `tools/render-desk/previews`, and in its folder:

```bash
tools/render-desk/linux-setup.sh
```

That installs Node and Chrome and starts the server; then run `render.sh` as above and copy `assets/desk` (and `tools/render-desk/haze.bin`, if the haze was rendered there) back. The clips can be shared out over several machines, one `render.sh clips.html "only=NAME,NAME"` each: copy back each machine's `clip-NAME-*.webp`, then write `clips.json` for all of them with `render.sh clips.html index` (it traces nothing). If the passes were rendered apart too (`render.sh index.html "pass=lamp&nostill"`), open `http://127.0.0.1:4100/tools/render-desk/still.html` afterwards to make the still. Render the frames and the clips on the same kind of machine, so a clip's crop matches the picture round it.

Then bump `VERSION` in `assets/js/light.js`, the same number in `index.html` (the script in its head and the `<noscript>` still; a test checks they agree) and the `?v=` of `objects.png` and `depth.webp`, so nobody is shown the old ones. `http://127.0.0.1:4100/tools/render-desk/model.html` shows the scene live, for working on it; `tools/render-desk/snap.sh` takes pictures of that view.

The notebook's handwriting is a post (`POST` in `assets/js/scene/notebook.js`), drawn into the render: to show another, change it there and render again.

Tests: `node --test tools/test/*.test.mjs`.

## The song

The speakers play David's most played track of the last four weeks, through Spotify's own player. `.github/workflows/song.yml` asks Spotify once a day and commits the answer to `assets/song.json`. Until that has run, the file is a sample marked `"sample": true`, which plays on localhost only; on the live site the speakers then have no label and no click.

To set it up, once:

1. At https://developer.spotify.com/dashboard create an app. Give it the redirect URI `http://127.0.0.1:8888/callback`, and choose "Web API" where it asks which APIs you will use.
2. In a terminal:

   ```bash
   node tools/song/setup.mjs
   ```

   Paste the app's client ID and client secret when it asks, and allow the app on the Spotify page it opens. It stores the three secrets the workflow needs (`SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN`) in the GitHub repository through the `gh` command and starts "Song of the month" once. From then on it runs daily.

If the workflow starts failing with "Spotify refused the refresh token", run step 2 again.

The cones don't follow the song's sound. The player is Spotify's own frame, which gives a page no sound to listen to, and Spotify's terms for developers forbid analysing its recordings or timing pictures to them. So the cones play a bar of kicks of their own (`bass` in `assets/js/speakers.js`), kept in time with the player's clock, at the song's tempo when Deezer's catalogue knows it (the workflow looks it up and writes `bpm` into `assets/song.json`) and at 120 beats a minute when it doesn't.

## The 3D libraries

`assets/vendor/three-pt.js` is one minified bundle of three.js 0.187, three-mesh-bvh 0.9, and three-gpu-pathtracer 0.0.28, the last release with the WebGL path tracer (later releases are WebGPU only). Only the render tools load it; the homepage itself draws a few textured rectangles. `assets/vendor/three-pt.entry.js` lists what it exports. To rebuild it:

```bash
npm i three@0.187.0 three-gpu-pathtracer@0.0.28 three-mesh-bvh@0.9 esbuild --legacy-peer-deps
```

```bash
npx esbuild assets/vendor/three-pt.entry.js --bundle --format=esm --minify --target=es2022 --legal-comments=eof --outfile=assets/vendor/three-pt.js
```

Browsers without WebGL get `assets/desk/still.webp`, the finished picture with every light on, and the counter at its last value.

## Writing a post

Add a markdown file to `_posts/` named with its date, like `_posts/2026-11-23-on-koi.md`, and push. About a minute later it is live at `/blog/on-koi/`. Its first `# Heading` is the title; no other setup is needed. Its images go in a folder named the same, `assets/blog/on-koi/`. Don't rename a post once it's live: the filename is the URL. Anything in `_drafts/` is never published; `_drafts/how-to-write-a-post.md` shows every formatting option. Posts also feed `/blog/feed.xml` and the sitemap.

To preview the blog locally you need Jekyll (`gem install github-pages`, then `jekyll serve`); the plain Python server below shows every page except the blog.

## Other upkeep

The resume is `assets/David_Bergman_Resume.pdf`.

CSS and JS are cache-busted with a `?v=N` query in the HTML files. When you change them, bump every `?v=N` to the same new number.

Run locally with `python3 -m http.server 8000` and open http://localhost:8000.
