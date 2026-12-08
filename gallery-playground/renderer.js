export const resolution = 256;
export const textureLayers = 224;

const vertex = `#version 300 es
layout(location=0) in vec2 vertexPosition;
layout(location=1) in vec2 fieldPosition;
out vec2 field;
out vec2 screenPoint;
void main() {
  gl_Position = vec4(vertexPosition.x, -vertexPosition.y, 0.0, 1.0);
  field = fieldPosition;
  screenPoint = vertexPosition;
}`;

const fragment = `#version 300 es
precision highp float;
precision highp usampler2D;
precision highp sampler2DArray;
uniform sampler2DArray pictures;
uniform sampler2D previews;
uniform usampler2D cells;
uniform ivec2 shape;
uniform sampler2D hoveredCells;
uniform vec2 hoverStyle;
uniform vec2 chroma;
uniform sampler2D seedPicture;
uniform ivec2 seedCell;
uniform bool seedVisible;
uniform vec4 reveal;
uniform int frontShape;
uniform vec3 paper;
uniform bool exiting;
uniform ivec2 waveOrigin;
in vec2 field;
in vec2 screenPoint;
out vec4 color;
vec2 mirrorUV(vec2 uv) { return clamp(1.0 - abs(1.0 - uv), 0.0, 1.0); }
vec3 samplePicture(vec2 uv, float layer) {
  uv = mirrorUV(uv);
  if (layer >= ${textureLayers}.0) {
    // The preview sheet follows test-stills.json order, with 16 square tiles per row.
    int index = int(layer) - ${textureLayers};
    vec2 sheetSize = vec2(textureSize(previews, 0));
    float side = sheetSize.x / 16.0;
    vec2 origin = vec2(index % 16, index / 16) * side;
    return texture(previews, (origin + 0.5 + uv * (side - 1.0)) / sheetSize).rgb;
  }
  return texture(pictures, vec3(uv, layer)).rgb;
}
vec4 shadeCell(vec2 position, vec2 dx, vec2 dy, vec2 dispersion, float edge) {
  vec2 size = vec2(shape);
  // Reflect the fractional overscan at the two ends of the finite gallery.
  position = clamp(size - abs(size - abs(position)), vec2(0), size - 0.0001);
  ivec2 cell = ivec2(floor(position));
  bool seed = all(equal(cell, seedCell));
  vec2 difference = abs(vec2(cell - waveOrigin));
  float distance = frontShape == 1 ? length(difference) : frontShape == 2 ? max(difference.x, difference.y) : difference.x + difference.y;
  float visible = seed && !exiting ? float(seedVisible) : reveal.x < -1.5 ? 1.0 : smoothstep(0.0, reveal.y, reveal.x - distance);
  vec2 uv = fract(position);
  float scale = mix(reveal.z, 1.0, visible);
  uv = (uv - 0.5) / max(scale, 0.01) + 0.5;
  if (visible <= 0.0 || any(lessThan(uv,vec2(0))) || any(greaterThan(uv,vec2(1)))) {
    return exiting ? vec4(0.0) : vec4(paper, 1.0);
  }
  float layer = float(texelFetch(cells, cell, 0).r);
  float hover = texelFetch(hoveredCells, cell, 0).r;
  float highlight = hover * hoverStyle.x;
  uv.y += hover * hoverStyle.y;
  vec3 pixel = seed ? textureGrad(seedPicture, mirrorUV(uv), dx, dy).rgb
    : samplePicture(uv, layer);
  if (!seed && edge > 0.0 && chroma.x > 0.0) {
    pixel.r = samplePicture(uv + dispersion, layer).r;
    pixel.b = samplePicture(uv - dispersion, layer).b;
  }
  vec3 picture = mix(pixel, vec3(1), highlight);
  float alpha = visible * mix(reveal.w, 1.0, visible);
  return exiting ? vec4(picture * alpha, alpha) : vec4(mix(paper, picture, alpha), 1.0);
}

void main() {
  vec2 dx = dFdx(field), dy = dFdy(field);
  float edge = smoothstep(0.65, 1.12, length(screenPoint));
  vec2 dispersion = edge * (dx * screenPoint.x * chroma.x - dy * screenPoint.y * chroma.y);
  vec4 current = shadeCell(field, dx, dy, dispersion, edge);
  vec2 offsetFromCenter = fract(field) - 0.5;
  vec2 gap = 0.5 - abs(offsetFromCenter);
  vec2 halfPixel = max((abs(dx) + abs(dy)) * 0.5, vec2(0.00001));
  vec2 coverage = 0.5 * (1.0 - smoothstep(vec2(0), halfPixel, gap));
  if (coverage.x > 0.0 || coverage.y > 0.0) {
    // Sample the neighbouring tile only where its edge passes through this pixel.
    vec2 shift = sign(offsetFromCenter) * max(gap * 2.0 + 0.00001, halfPixel * 0.4);
    vec2 xStep = vec2(shift.x, 0), yStep = vec2(0, shift.y);
    if (coverage.x > 0.0) {
      current = mix(current, shadeCell(field + xStep, dx, dy, dispersion, edge), coverage.x);
    }
    if (coverage.y > 0.0) {
      vec4 adjacent = shadeCell(field + yStep, dx, dy, dispersion, edge);
      if (coverage.x > 0.0) {
        adjacent = mix(adjacent, shadeCell(field + xStep + yStep, dx, dy, dispersion, edge), coverage.x);
      }
      current = mix(current, adjacent, coverage.y);
    }
  }
  color = current;
}`;

function program(gl) {
  function compile(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  const result = gl.createProgram();
  gl.attachShader(result, vs);
  gl.attachShader(result, fs);
  gl.linkProgram(result);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
  return result;
}

export function createRenderer(canvas, mesh, layers) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const pipeline = program(gl);
  gl.useProgram(pipeline);
  const uniform = (name) => gl.getUniformLocation(pipeline, name);
  const shape = uniform('shape');
  const hoverStyle = uniform('hoverStyle');
  const chroma = uniform('chroma');
  const seedCell = uniform('seedCell');
  const seedVisible = uniform('seedVisible');
  const reveal = uniform('reveal');
  const frontShape = uniform('frontShape');
  const exiting = uniform('exiting');
  const waveOrigin = uniform('waveOrigin');
  gl.uniform3f(uniform('paper'), 245 / 255, 245 / 255, 245 / 255);
  const buffer = gl.createBuffer();
  const elements = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.points.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

  const atlas = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, resolution, resolution, layers);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(uniform('pictures'), 0);
  const placeholder = document.createElement('canvas');
  placeholder.width = placeholder.height = resolution;
  const context = placeholder.getContext('2d');
  context.fillStyle = '#e6e5e3';
  context.fillRect(0, 0, resolution, resolution);

  const previews = gl.createTexture();
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, previews);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(uniform('previews'), 4);
  const lookup = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, lookup);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.uniform1i(uniform('cells'), 1);
  let seedPicture, seedWidth, seedHeight;
  function clearSeed() {
    if (seedPicture) gl.deleteTexture(seedPicture);
    seedWidth = seedHeight = 1;
    seedPicture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, seedPicture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([245, 245, 245, 255]));
  }
  clearSeed();
  gl.uniform1i(uniform('seedPicture'), 2);
  const hoverLookup = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, hoverLookup);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.uniform1i(uniform('hoveredCells'), 3);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  upload(0, placeholder);
  let hoverWidth, hoverHeight;

  function upload(layer, image) {
    gl.activeTexture(gl.TEXTURE0);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, resolution, resolution, 1, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }

  return {
    upload,
    setPreview(sheet) {
      gl.activeTexture(gl.TEXTURE4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    },
    clearSeed,
    uploadSeed(video) {
      gl.activeTexture(gl.TEXTURE2);
      if (seedWidth !== video.videoWidth || seedHeight !== video.videoHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        seedWidth = video.videoWidth;
        seedHeight = video.videoHeight;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      }
    },
    setLayout(layout, layers, levels) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, layout.columns, layout.rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, layers);
      gl.uniform2i(shape, layout.columns, layout.rows);
      hoverWidth = layout.columns;
      hoverHeight = layout.rows;
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, hoverWidth, hoverHeight, 0, gl.RED, gl.UNSIGNED_BYTE, levels);
    },
    draw({ levels, changed, brightness, lift, aberration }, bounds, width, height, size, entrance, exit) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.points);
      if (changed) {
        gl.activeTexture(gl.TEXTURE3);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, hoverWidth, hoverHeight, gl.RED, gl.UNSIGNED_BYTE, levels);
      }
      gl.uniform2f(hoverStyle, brightness, lift / size);
      gl.uniform2f(chroma, aberration * canvas.width / width, aberration * canvas.height / height);
      const wave = exit ?? entrance;
      const seed = entrance?.seed ?? [-100, -100];
      gl.uniform2i(seedCell, ...seed);
      gl.uniform2i(waveOrigin, ...(exit ? [exit.x, exit.y] : seed));
      gl.uniform1i(seedVisible, Number(entrance?.seedVisible ?? true));
      gl.uniform4f(reveal, wave?.front ?? -2, wave?.softness ?? 1, wave?.scale ?? 1, wave?.opacity ?? 0);
      gl.uniform1i(frontShape, wave?.shape ?? 0);
      gl.uniform1i(exiting, Number(Boolean(exit)));
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      return 1;
    },
    dispose() {
      gl.deleteTexture(atlas);
      gl.deleteTexture(previews);
      gl.deleteTexture(lookup);
      gl.deleteTexture(hoverLookup);
      gl.deleteTexture(seedPicture);
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(elements);
      gl.deleteProgram(pipeline);
    },
  };
}

export function createFlatRenderer(canvas, mesh) {
  const context = canvas.getContext('2d');
  const images = new Map();
  let layout;
  let layers;
  return {
    flat: true,
    setPreview(sheet) {
      const side = sheet.width / 16;
      for (let i = 0; i < 16 * sheet.height / side; i++) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = side;
        tile.getContext('2d').drawImage(sheet, (i % 16) * side, Math.floor(i / 16) * side, side, side, 0, 0, side, side);
        images.set(textureLayers + i, tile);
      }
    },
    upload(layer, image) { images.set(layer, image); },
    setLayout(next, nextLayers) { layout = next; layers = nextLayers; },
    draw({ levels, brightness, lift }, bounds, width, height, size, entrance, exit) {
      const { points } = mesh;
      const left = points[2];
      const top = points[3];
      const ratio = canvas.width / width;
      context.setTransform(ratio, 0, 0, canvas.height / height, 0, 0);
      context.fillStyle = '#e6e5e3';
      if (exit) context.clearRect(0, 0, width, height);
      else context.fillRect(0, 0, width, height);
      let drawn = 0;
      for (let y = bounds.firstRow; y <= bounds.lastRow; y++) {
        for (let x = bounds.firstColumn; x <= bounds.lastColumn; x++) {
          const distance = exit ? Math.abs(x - exit.x) + y - exit.y : 0;
          const alpha = exit ? Math.min(1, Math.max(0, (exit.front - distance) / exit.softness)) : 1;
          if (!alpha) continue;
          const picture = images.get(layers[y * layout.columns + x]);
          if (!picture) continue;
          const visible = alpha * alpha * (3 - 2 * alpha);
          const scale = exit ? exit.scale + (1 - exit.scale) * visible : 1;
          const side = size * scale;
          const inset = (size - side) / 2;
          const sx = (x - left) * size + inset;
          const sy = (y - top) * size + inset;
          context.globalAlpha = exit ? visible * (exit.opacity + (1 - exit.opacity) * visible) : 1;
          const hover = levels[y * layout.columns + x] / 255;
          const shift = hover * lift * scale;
          if (shift) {
            const hidden = shift * picture.height / side;
            context.drawImage(picture, 0, hidden, picture.width, picture.height - hidden, sx, sy, side, side - shift);
            context.drawImage(picture, 0, picture.height - 1, picture.width, 1, sx, sy + side - shift, side, shift);
          } else context.drawImage(picture, sx, sy, side, side);
          const glow = hover * brightness;
          if (glow) {
            context.fillStyle = 'rgba(255,255,255,' + glow + ')';
            context.fillRect(sx, sy, side, side);
          }
          drawn++;
        }
      }
      context.globalAlpha = 1;
      return drawn;
    },
    dispose() { images.clear(); },
  };
}

export async function makeTexture(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d');
  const size = Math.min(image.naturalWidth, image.naturalHeight);
  context.fillStyle = '#e6e5e3';
  context.fillRect(0, 0, resolution, resolution);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size,
    0, 0, resolution, resolution);
  return canvas;
}
