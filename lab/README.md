# Shape Lab

Draw two 24 × 24 shadows. Turn the result, cut a row out of it and challenge a friend to repair it in one move.

[Draw in your browser](https://yhq777.github.io/proof-of-merge/lab/) · [Try the one-pixel puzzle](https://yhq777.github.io/proof-of-merge/lab/?puzzle=1) · [中文](https://yhq777.github.io/proof-of-merge/lab/?lang=zh) · [Offline editor](https://github.com/yhq777/proof-of-merge/releases/download/v0.2.0/shape-lab.html)

[<img src="examples/eclipse.gif" width="42%" alt="A solid turns from a moon to a sun.">](https://yhq777.github.io/proof-of-merge/lab/?design=eclipse) [<img src="examples/monogram.gif" width="42%" alt="An orange sculpture projects Y and H from two directions.">](https://yhq777.github.io/proof-of-merge/lab/?design=monogram)

These loops came straight from the editor. Select a GIF above to remix its drawings.

## Make something

- Choose Eclipse, Archway, Y / H or Blank. Start a stroke on white to draw, blue to erase. Focus a grid to use arrow keys and space. A horizontal guide connects the same row on both drawings. Undo restores a whole stroke. Use ⌘/Ctrl + Z to undo or ⌘/Ctrl + Shift + Z to redo.
- Drag the sculpture or use the camera buttons. **Make GIF** renders a 480 × 600 turntable on demand. Preview all 48 frames, then save it. Editing the drawing discards the preview.
- Download a GLB when both views are complete and the blocks form one face-connected piece. The file includes flat normals and an ochre material. Contact shading is preview-only. For rounded contours and higher resolution see the [PNG tool](../shape-lab/).
- **Copy link** shares the current drawing. **Copy puzzle** shares the original question, even after you solve it. Each link contains two bitmaps encoded in its 192-character fragment. Anyone with the link can reconstruct the drawings.

Everything runs locally. No login, upload or server storage. Preview and GIF export need WebGL 2. Drawing, checks and GLB export work without it.

## Why a single pixel matters

At each height, every front column pairs with every occupied side column. Removing one row from the sun erases seven pixels of the moon. Any of the 24 possible placements will bring back the shadow. Only some join the two halves of the model.

<details>
<summary>Reveal the experiment</summary>

Paint row 13, column 12 in the right grid, counting from the top left. You have three pieces. Retry and try column 5. Now all 1,549 blocks are connected. The first repair floats in the hole. The other touches the layers above and below. Both candidates add exactly seven blocks.

The solver checks the columns where the two neighbouring rows overlap and counts connected components across shared faces. This also handles rows with several separate strokes. The tests compare all 24 placements for each example with full mesh generation.
</details>

**Make a puzzle** searches from the middle out for a cut with a one-pixel solution. Some drawings have no suitable cut. The checks do not certify manifold edges, minimum wall thickness or printability.

## Run locally

Serve the repository root with `python3 -m http.server --bind 127.0.0.1 8000` and open [the editor](http://127.0.0.1:8000/lab/). Run `node --test lab/*.test.mjs` from the root. Build the standalone file with `python3 lab/pack.py` and open `out/shape-lab.html`. All three commands use standard libraries. Offline links to the gallery, shared drawings and source point to the website.

Built with OpenAI Codex. [MIT](../LICENSE).
