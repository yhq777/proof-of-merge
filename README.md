# Proof of Merge

A Git branch when you look straight at it. A check mark when you walk around the corner.

[![The same blue sculpture at 0, 45 and 90 degrees](out/cover.jpg)](out/proof-of-merge.mp4)

[Rotate it in your browser](https://yhq777.github.io/proof-of-merge/) · [Watch the 8-second loop](https://yhq777.github.io/proof-of-merge/out/proof-of-merge.mp4) · [Download the static GLB](out/proof-of-merge.glb) · [See measurements](out/measurements.json)

## Can one pixel reconnect the moon?

[Open the broken sculpture](https://yhq777.github.io/proof-of-merge/lab/?puzzle=1). One missing row in the sun erased seven pixels of the moon. Put one pixel back in the right grid so that both shadows match and the sculpture holds together.

Draw a pair of shadows in [Shape Lab](https://yhq777.github.io/proof-of-merge/lab/). Create your own one-pixel puzzle, export a GLB or render an animated GIF. The editor runs entirely in your browser.

[<img src="lab/examples/eclipse.gif" alt="A crescent moon turns into a sun" width="37%">](https://yhq777.github.io/proof-of-merge/lab/?design=eclipse) [<img src="lab/examples/monogram.gif" alt="A Y turns into an H" width="37%">](https://yhq777.github.io/proof-of-merge/lab/?design=monogram)

[How the puzzles work](lab/) · [Download the single-file editor](https://github.com/yhq777/proof-of-merge/releases/download/v0.2.0/shape-lab.html) · [中文体验](https://yhq777.github.io/proof-of-merge/lab/?lang=zh)

## Rotate it and cut a slice

The [WebGL viewer](index.html) draws the static GLB itself. The compass follows your viewing angle. The gallery and editor keep your [language selection](https://yhq777.github.io/proof-of-merge/?lang=zh) when you switch between them. Select **Branch** or **Check**, drag to rotate, then move the height slider. The orange band and the top view show where a horizontal plane intersects the triangles. At +0.78 you can see four separate pieces at the same height. The complete surface is connected below them.

For offline viewing, run `python3 build_viewer.py` and open `out/proof-of-merge.html` in a browser with WebGL 2. The packer needs only Python's standard library. The interactive model runs locally. The film and source links lead to GitHub.

## A 3D puzzle you can solve one row at a time

Take one horizontal slice through both drawings. If the branch covers horizontal positions **A** and the check covers positions **B**, put material at every pair in **A × B**. Repeat for each height. Seen straight on, the second coordinate disappears. From the left, the first one disappears.

There is a catch. If either set is empty, their product is empty. A row occupied in just one drawing can never survive both views. Matching the **occupied heights** is enough for the two ideal projections, but it says nothing about whether the sculpture will hold together. Here the rounded diagonal and the trunk meet low enough for their offshoots to form one connected mesh.

The code intersects two extruded fields on a 165³ grid, rounds the seams, and narrows the bevel near the tips to preserve the silhouettes. A 128-direction ambient-occlusion pass puts soft shadows inside the rings. The same static triangles appear in every frame. The camera turns, tilts and reframes the object. The ground shadow is an illustrative ellipse.

## Verify it

Use an orthographic camera with Y up. Look along −Z for the branch and +X for the check. Perspective views introduce parallax, especially in the openings.

The renderer compares the actual mesh masks against both target drawings at 1100 × 1100 pixels. The overlap score is the number of pixels in both masks divided by the number in either. The supplied model scores **99.70%** for the branch and **99.96%** for the check. It has 60,300 vertices, 120,608 triangles, one connected component and three handles. Each edge belongs to two oppositely wound faces. Physical printability has not been tested.

## Turn two PNGs into your own sculpture

[Shape Lab](shape-lab/) takes two black-on-white drawings, builds their intersection, measures both projections and exports a GLB. If the shape splits apart, it shows exactly which rows or regions to revisit.

[![Eclipse, a crescent moon and a ringed sun in one copper mesh](shape-lab/examples/eclipse/proof.png)](https://yhq777.github.io/proof-of-merge/?model=eclipse)

[Rotate Eclipse](https://yhq777.github.io/proof-of-merge/?model=eclipse) · [Try your own drawings](shape-lab/) · [See why six missing rows break the model](shape-lab/examples/broken/proof.png)

## Rebuild Proof of Merge

The reference build uses Python 3.12 on macOS, a C++17 compiler, and OpenCV with H.264 encoding and FFmpeg decoding. No Blender, GPU renderer or remote inference is required. The print uses the system fonts Baskerville, Helvetica Neue and Menlo, with DejaVu fallbacks.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python make.py
```

Replace `fork` and `check` in [geometry.py](geometry.py) with two signed fields, negative inside the shapes. Keep both designs within the square from −1 to +1 on each axis. The program checks occupied heights, connectivity, winding and both projections before rendering. Look in `out/` for the model, cover, measurements and 192-frame silent film.

The included code and artwork were made with Codex. This is an independent procedural art experiment.
