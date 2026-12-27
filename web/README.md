# ISS Mimic 3D (web)

A browser version of the ISS Mimic dashboard built with three.js. It reads the same
public ISS telemetry the Pi app uses (NASA's ISSLIVE feed on Lightstreamer) and shows it
on a live 3D station, an orbit globe and per-system pages.

## Run it

```bash
cd web
npm install
npm run dev      # http://localhost:5173
```

Add `?sim` to the URL to force simulated telemetry (handy offline). If the live feed
doesn't answer within a few seconds the app switches to simulated data on its own and the
top bar says so.

`npm run build` writes a static site to `web/dist/` that can be hosted anywhere,
including GitHub Pages.

## Layout

- `src/telemetry/` – Lightstreamer client, telemetry names (generated from
  `Pi/database_initialize.py`), system groupings, orbit propagation from CelesTrak TLEs
- `src/scene/` – shared renderer, procedural ISS with SARJ / BGA / TRRJ joints, Earth
- `src/views.js` – every station page as a camera shot, the readouts pinned to hardware, and a headline
- `src/pages/` – the station view (shared 3D world + data drawer) and the orbit globe
- `src/ui/` – styles and small widgets (dials, sparklines)

Earth and sky textures are NASA imagery as packaged by
[three-globe](https://github.com/vasturiano/three-globe) (MIT).

## Station model

`public/models/iss.glb` is built from the print parts in `3D_Printing/`. Each part
is in its own print orientation, so `tools/build_model.py` places them by hand in the
viewer's frame (+X starboard, +Y zenith, +Z aft, metres at 1:100 of the print), decimates
them, and splits out one solar wing that the viewer clones onto all eight beta gimbals.
To rebuild it:

```bash
pip install trimesh fast-simplification numpy scipy networkx pillow
npm run model   # runs the script, then gltfpack (meshopt) -> public/models/iss.glb
```

The truss, radiators, joints and Canadarm2 are still drawn in code (`src/scene/iss.js`),
and so is a simple fallback station that shows if the glTF can't load.
