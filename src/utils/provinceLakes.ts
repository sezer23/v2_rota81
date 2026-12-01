type MapGeometry = {
  viewBox: string;
  pathsByPlate: ReadonlyMap<string, { d: string; transform?: string }[]>;
};

const svgNamespace = 'http://www.w3.org/2000/svg';

// Water connected to an image edge is sea. The remaining inland openings are lakes.
export function colorInlandWater(pixels: Uint8ClampedArray, width: number, height: number) {
  const pixelCount = width * height;
  const open = new Uint8Array(pixelCount);
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    open[pixel] = pixels[pixel * 4 + 3] < 128 ? 1 : 0;
  }
  pixels.fill(0);

  const queue = new Int32Array(pixelCount);
  let size = 0;
  function enqueue(pixel: number) {
    if (!open[pixel]) return;
    open[pixel] = 0;
    queue[size++] = pixel;
  }
  function explore() {
    for (let cursor = 0; cursor < size; cursor++) {
      const pixel = queue[cursor];
      const column = pixel % width;
      if (column > 0) enqueue(pixel - 1);
      if (column < width - 1) enqueue(pixel + 1);
      if (pixel >= width) enqueue(pixel - width);
      if (pixel + width < pixelCount) enqueue(pixel + width);
    }
  }

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  explore();

  for (let pixel = 0; pixel < pixelCount; pixel++) {
    if (!open[pixel]) continue;
    size = 0;
    enqueue(pixel);
    explore();
    if (size < 10) continue;
    for (let cursor = 0; cursor < size; cursor++) {
      const offset = queue[cursor] * 4;
      pixels[offset] = 205;
      pixels[offset + 1] = 235;
      pixels[offset + 2] = 247;
      pixels[offset + 3] = 255;
    }
  }
}

export async function createProvinceLakeLayer(geometry: MapGeometry) {
  const [, , viewWidth, viewHeight] = geometry.viewBox.split(' ').map(Number);
  const scale = 1600 / Math.max(viewWidth, viewHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewWidth * scale));
  canvas.height = Math.max(1, Math.round(viewHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;

  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('viewBox', geometry.viewBox);
  svg.setAttribute('width', String(canvas.width));
  svg.setAttribute('height', String(canvas.height));
  svg.setAttribute('preserveAspectRatio', 'none');
  for (const paths of geometry.pathsByPlate.values()) {
    for (const { d, transform } of paths) {
      const path = document.createElementNS(svgNamespace, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill-rule', 'evenodd');
      if (transform) path.setAttribute('transform', transform);
      // Seal tiny gaps between neighbouring provinces so they don't become lakes.
      path.setAttribute('stroke', 'black');
      path.setAttribute('stroke-width', '1.25');
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(path);
    }
  }

  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    colorInlandWater(pixels.data, pixels.width, pixels.height);
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
