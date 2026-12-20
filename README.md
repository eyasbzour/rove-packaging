# ROVE retail box

A presentation of the ROVE box and an exploded 3D unboxing, built from the original box renders.

Live: https://eyasbzour.github.io/rove-packaging/

## Run

```
npm start
```

Then open http://localhost:5180/. Node 20.11 or later; nothing to install.

## Pages

- `public/scroll.html`: the scroll unboxing, in real 3D (three.js): the lid lifts, the band is pulled out of its cut-out, and the parts are labelled (the site opens here)
- `src/band.js`: the band, modelled from the product photo (curved gunmetal pod with the R on its end bar, strap ribbed on both faces, buckle, folded-back end). Open `scroll.html?closeup=20,18,190` to look at it on its own (angle, height, distance)
- `src/scene.js`: the box and the scroll timeline. After changing it, run `npm install` once, then `npm run build` to rebuild `public/scroll3d.js`
- `public/index.html`: both views, scaled to fit the window
- `public/presentation.html`: the sheet, 1920 × 1120
- `public/unboxing.html`: the exploded unboxing, 1920 × 1080
- `public/explode.js`: the 3D scene, built in CSS from the box's own panels
- `public/assets/`: cut from the original render, unchanged. Swap in higher-resolution files with the same names for sharper output.
