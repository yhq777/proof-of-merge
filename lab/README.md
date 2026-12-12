# Shape Lab in the browser

[Draw a sculpture](https://yhq777.github.io/proof-of-merge/lab/) · [Can one pixel reconnect the moon?](https://yhq777.github.io/proof-of-merge/lab/?puzzle=1) · [中文](https://yhq777.github.io/proof-of-merge/lab/?lang=zh)

Draw the front view and the view from the left. A copper model updates as you draw. There is no account, upload or build step.

- Start a stroke in white to draw, in blue to erase. Keyboard users can focus each grid and use the arrows and space. Undo restores a whole stroke.
- Drag the model to rotate it, or snap to the two orthographic views. WebGL 2 is needed for the preview. Drawing, checks and export work without it.
- Choose **Copy link** to share a design, including one that fails. The URL fragment encodes both 24 × 24 bitmaps in 192 characters. Anyone with that link can reconstruct them.
- Download a GLB when both silhouettes are complete and all blocks share a path through faces. The file has flat normals and an ochre material. Contact shading is preview-only. For higher resolution and rounded contours, use the [PNG tool](../shape-lab/).

## The missing row

Remove one row from the sun. Row 13 of the front view loses seven pixels because the other view requires empty space at that height. The model splits. Adding a single pixel on the right grid can restore the entire row of the left one. Can you find a spot that also reconnects the pieces?

<details>
<summary>One solution</summary>

Paint row 13, column 5 in the right grid, counting from the top left. Look above and below your pixel. Both neighbouring rows have ink at the same column, so the new layer reaches both halves. A pixel in the central hole would recover the silhouette but leave the pieces separate.
</details>

At each height the volume contains every combination of a front column and a side column. Each occupied cell contributes only faces next to air. A flood fill counts components across shared faces. The test does not certify manifold edges, minimum wall thickness or printability.

## Develop locally

Serve the repository root with `python3 -m http.server --bind 127.0.0.1 8000` and open [the editor](http://127.0.0.1:8000/lab/). Run `node --test lab/*.test.mjs` from the root. The tests use Node's standard library and include GLB decoding, face orientation, the row puzzle and link round trips.

Built with OpenAI Codex. [MIT](../LICENSE).
