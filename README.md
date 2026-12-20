# ROVE retail box

A presentation of the ROVE box and an exploded 3D unboxing, built from the original box renders.

Live: https://eyasbzour.github.io/rove-packaging/

## Run

```
npm start
```

Then open http://localhost:5180/. Node 20.11 or later; nothing to install.

## Pages

- `public/scroll.html`: the scroll unboxing; the box opens as you scroll (the site opens here)
- `public/index.html`: both views, scaled to fit the window
- `public/presentation.html`: the sheet, 1920 × 1120
- `public/unboxing.html`: the exploded unboxing, 1920 × 1080
- `public/explode.js`: the 3D scene, built in CSS from the box's own panels
- `public/assets/`: cut from the original render, unchanged. Swap in higher-resolution files with the same names for sharper output.
