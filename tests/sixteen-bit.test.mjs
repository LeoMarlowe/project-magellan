import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelGrid, ROWS, SHADES, BAYER } from '../sixteen-bit.mjs';

// 16-bit mode draws at a console's resolution (sixteen-bit.mjs): the canvas
// is pixelGrid's columns × rows, each pixel shown a whole number of screen
// pixels square.
test('the canvas is about 224 rows, whatever the window', () => {
  for (const [width, height] of [[2880, 1800], [2560, 1440], [1920, 1080], [1280, 800], [1334, 750], [960, 600], [3840, 2160]]) {
    const { pixel, columns, rows } = pixelGrid(width, height);
    assert.ok(Number.isInteger(pixel) && pixel >= 1, `${width}×${height}: ${pixel} px`);
    assert.ok(Math.abs(rows - ROWS) <= ROWS * .15, `${width}×${height}: ${rows} rows`);
    // It covers the window, and reaches less than one of its pixels past each edge.
    assert.ok(columns * pixel >= width && columns * pixel < width + pixel, `${width}×${height}: ${columns} columns of ${pixel}`);
    assert.ok(rows * pixel >= height && rows * pixel < height + pixel, `${width}×${height}: ${rows} rows of ${pixel}`);
    // Its pixels are square on screen: the picture keeps the window's shape.
    assert.ok(Math.abs(columns / rows - width / height) < .02, `${width}×${height}: ${columns}×${rows}`);
  }
});

test('a frame is a small fraction of the screen’s pixels', () => {
  const { columns, rows } = pixelGrid(2880, 1800);
  assert.deepEqual([columns, rows], [360, 225]);
  assert.ok(columns * rows < 2880 * 1800 / 60);
});

test('a window already smaller than a console’s screen keeps its own pixels, and none is empty', () => {
  assert.deepEqual(pixelGrid(480, 300), { pixel: 1, columns: 480, rows: 300 });
  assert.deepEqual(pixelGrid(300, 100), { pixel: 1, columns: 300, rows: 100 });
  assert.deepEqual(pixelGrid(0, 0), { pixel: 1, columns: 1, rows: 1 });
});

test('32 shades of each colour, dithered by a 4 × 4 pattern that uses every level once', () => {
  assert.equal(SHADES, 32);
  assert.deepEqual([...BAYER].sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i));
  // Evenly spread: each 2 × 2 corner of the pattern holds one level from each quarter of the range.
  for (const [x, y] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
    const quarters = [0, 1, 4, 5].map(i => BAYER[(y + (i >> 2)) * 4 + x + (i & 3)] >> 2);
    assert.deepEqual(quarters.sort(), [0, 1, 2, 3]);
  }
});
