# Jeremy's Gallery

A night gallery you can walk through in the browser, for paintings that mean more than they show. Sixty public-domain works, from *Stańczyk* and the *Allegory of Satan* to *The Last Supper*, hang along the outer wall of a curving, lamp-lit hall; opposite them, tall arched windows look out on a moonlit sea. They are grouped by idea: Good & Evil, Faith & Doubt, Death & Time, and Power & Ruin. The art is always on your left as you walk, so the next painting is always to the right. Step up to any painting to read what it means and find the detail that gives it away, then inspect every brushstroke in a zoomable high-resolution view.

## Run it

It is a static site with no build step. Serve the folder with any web server, for example:

```bash
python -m http.server 5190
```

Then open http://localhost:5190.

## Deploy to Vercel

The folder is ready to deploy as it is: import the GitHub repository at [vercel.com/new](https://vercel.com/new), leave the framework preset on **Other** with no build command and no output directory, and deploy. `vercel.json` sets:

- caching: the page is always fresh, while the styles and scripts are cached for a year (each release changes their `?v=` number, so visitors never get a stale mix)
- security headers: no MIME sniffing, no framing by other sites, a strict referrer policy, HTTPS only, and no camera, microphone or location access
- clean URLs and a styled 404 page

It holds up under a crowd because there is no server code at all. The page, styles and scripts come from Vercel's global network, three.js from jsDelivr's, and the paintings straight from Wikimedia's, each served from near the visitor.

## Speed on every device

- every module is preloaded in parallel, and three.js is the minified build
- the loader waits only for light 500px images of the paintings near the entrance
- sharper images stream in nearest-first, and only for the closest paintings (8 on a phone, 16 on a computer), so graphics memory stays small; the one you step up to gets the sharpest version of all
- standing still, the picture is drawn in full resolution and refined over many frames, so edges and carving are perfectly smooth; while you move, each frame draws only part of the pixels and works them into the sharp picture already on screen, following every point as you pass it, so walking stays as crisp as standing still. How many pixels are drawn anew adapts to the device; if drawing fewer does not help (a battery saver, say), the clarity is given back. In a close-up the graphics chip then rests completely
- the night sky is painted once when the page opens, and only the water is live

## Getting around

- **Walk:** scroll, swipe, drag, or use ← → (one painting per gesture, at a calm pace)
- **Step closer:** click or tap a painting; click it again to inspect it full screen
- **Jump:** use the rooms in the header, the timeline at the bottom, or the Index
- **About:** a short welcome greets first-time visitors, and the About page explains the idea behind the gallery
- **Link to a painting:** add its id to the address, e.g. `#satan` or `#mona`

## On phones

Phones get the same walk down the hall, composed for a tall screen:

- the curved wall sweeps across the screen: the painting you are at is near and whole, the next ones follow it round the bend, with the ceiling above and their reflections in the marble below. The paintings hang closer together than on a computer, so three or four are in view at once, and the lens adapts to the shape of the screen
- the visit opens exactly as on a computer: a dark hall, then the lamps come on one painting after another
- close-ups are straight on and fill the space above a slim sheet, whose height never changes; date, size and museum sit in their own Details tab
- a full-width header with an index button and a menu of the four rooms
- a panel along the bottom edge, the header's twin: room, title and artist, "Step closer", previous and next, and the four rooms as one fine line. Slide a finger along the line and the caption names each painting as you pass it; let go and you are there. Its height never changes, so the art never shifts
- the view gives under your finger and one swipe is one painting: swipe left or up to walk on, tap a painting to step closer, drag the card down to step back
- a lighter renderer (fewer new pixels per frame, a smaller reflection) for phone graphics chips; the part of the hall hidden behind the two solid bars is not drawn at all

To preview the phone hall on a desktop browser, add `?mobile` to the address and make the window tall and narrow.

## How it is built

- [three.js](https://threejs.org) (loaded from jsDelivr) renders the hall: custom shaders for the walls, lamps, skylight and marble floor, a planar reflection, bloom and a light colour grade
- The lighting works like a museum's: while the hall is dark each lamp draws its own bright pool, and once the house lights are up they join into one even wash along both walls. Dark paintings get a little more light than bright ones, so all of them are equally easy to see
- Every material has real texture: veined black marble laid in single slabs with brass joints, white marble doorways and skirting, woven silk damask, gilded and slightly worn frames, brass, velvet, and a canvas weave on the paintings. They all come from one 310 KB sheet of grey tiles (`assets/surfaces.webp`), unpacked on the graphics chip while the page loads
- Paintings load in two passes: a light 500px image first, then sharper versions streamed in nearest-first while you walk
- All sound is synthesised in the browser (light-switch clicks only, no music)

| File | What it holds |
| --- | --- |
| `index.html` | Page structure: loader, header, painting card, index, zoom viewer |
| `style.css` | All styling, including the phone layout |
| `js/main.js` | The hall, camera, input, loader and interface |
| `js/works.js` | The collection: titles, artists, dates, meanings and image sources |
| `js/windows.js` | The window wall: arched surrounds, glazing bars and glass |
| `js/night.js` | The world outside: terrace, cypresses, sea, coast, moon and clouds |
| `js/weld.js` | Stores shared corners of the 3D shapes once, which makes them much quicker to draw |
| `js/furniture.js` | Marble urns with roses, and the velvet benches |
| `js/surface.js` | The materials: marble, silk, plaster, gold leaf, brass, linen, velvet, and the light they reflect |
| `assets/surfaces.webp` | The sheet of texture tiles used by `js/surface.js` |
| `tools/surfaces.html` | The page that painted that sheet; the site itself does not use it |
| `js/ornament.js` | The damask, frieze, coffers and frame carving, all drawn in code |
| `js/audio.js` | The synthesised light-switch sounds |

## Credits

All paintings are public-domain reproductions hosted on [Wikimedia Commons](https://commons.wikimedia.org); each painting card links to its source file. Fonts: Cormorant Garamond and Inter from Google Fonts.
