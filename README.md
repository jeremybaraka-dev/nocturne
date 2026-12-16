# Nocturne

A night gallery of masterpieces you can walk through in the browser. Fifty-one public-domain paintings, from the *Mona Lisa* to *The Starry Night*, hang along both walls of a curving, lamp-lit hall. Step up to any painting to read its story, then inspect every brushstroke in a zoomable high-resolution view.

## Run it

It is a static site with no build step. Serve the folder with any web server, for example:

```bash
python -m http.server 5190
```

Then open http://localhost:5190.

## Getting around

- **Walk:** scroll, swipe, drag, or use ← → (one painting per gesture, at a calm pace)
- **Step closer:** click or tap a painting; click it again to inspect it full screen
- **Jump:** use the wings in the header, the timeline at the bottom, or the Index
- **Link to a painting:** add its id to the address, e.g. `#starry` or `#mona`

## On phones

A narrow screen cannot hold both walls, so phones get their own hall:

- every painting hangs on one wall, in a lower, more intimate hall, and the camera looks along it at three-quarters, so the current painting sits just right of centre and the next ones recede to the left
- the camera steps back for wide works, and the close-up lens widens just enough for large paintings to fit above the card
- a full-width header with an index button and a menu of the five wings; a centred caption with "Step closer", round arrows and the timeline
- swipe left or up to walk on, tap a painting to step closer, drag the card down to step back
- a lighter renderer (fewer pixels, less multisampling, a smaller reflection) for phone graphics chips

To preview the phone hall on a desktop browser, add `?mobile` to the address and make the window tall and narrow.

## How it is built

- [three.js](https://threejs.org) (loaded from jsDelivr) renders the hall: custom shaders for the walls, lamps, skylight and marble floor, a planar reflection, bloom and a light colour grade
- Paintings load in two passes: a light 500px image first, then sharper versions streamed in nearest-first while you walk
- All sound is synthesised in the browser (light-switch clicks only, no music)

| File | What it holds |
| --- | --- |
| `index.html` | Page structure: loader, header, painting card, index, zoom viewer |
| `style.css` | All styling, including the phone layout |
| `js/main.js` | The hall, camera, input, loader and interface |
| `js/works.js` | The collection: titles, artists, dates, stories and image sources |
| `js/audio.js` | The synthesised light-switch sounds |

## Credits

All paintings are public-domain reproductions hosted on [Wikimedia Commons](https://commons.wikimedia.org); each painting card links to its source file. Fonts: Cormorant Garamond and Inter from Google Fonts.
