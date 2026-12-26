# ROVE retail box

A presentation of the ROVE box and an exploded 3D unboxing, built from the box artwork and the box maker's drawing.

Live: https://eyasbzour.github.io/rove-packaging/

## Run

```
npm start
```

Then open http://localhost:5180/. Node 20.11 or later; nothing to install.

## Pages

- `public/scroll.html`: the scroll unboxing, in real 3D (three.js): the lid lifts, the tray comes out with the pod in it, the strap rises from underneath, and the parts are labelled (the site opens here)
- `src/band.js`: the band, modelled from the product photo: curved black pod with the R on its end bar and the sensor, light and charging pins underneath; strap ribbed outside, loop fabric inside; buckle; folded-back end
- `src/cloth.js`: the strap's fabrics as height maps the shader looks into (parallax occlusion mapping), so the weave has real depth and shadows
- `src/boxart.js`: the box's sizes, and its printed faces drawn as vectors, measured from the box artwork (typeface: Figtree, under the SIL Open Font License)
- `src/scene.js`: the box and the scroll timeline. After changing anything in `src/`, run `npm install` once, then `npm run build` to rebuild `public/scroll3d.js`
- `public/index.html`: both views, scaled to fit the window
- `public/presentation.html`: the sheet, 1920 × 1120
- `public/unboxing.html`: the exploded unboxing, 1920 × 1080
- `public/assets/`: the box faces as SVG, renders of the 3D model (`*.webp`; `box-phone.webp` and `box-wide.webp` are the closed box as the landing page's scene first draws it, shown until that scene is ready), the QR code on the base (`qr.svg`), and the icon and share picture for the landing page
