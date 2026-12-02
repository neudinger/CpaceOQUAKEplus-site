import * as THREE from "./vendor/three.module.min.js";

const topology = new WeakMap();
const sunlight = new THREE.Vector3(-6, 11, 4).normalize();
const fillLight = new THREE.Vector3(4, 7, -5).normalize();
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

function packedColor(rgb) {
  if (!littleEndian) return (rgb << 8) | 0xff;
  return 0xff000000 | ((rgb & 255) << 16) | (rgb & 0x00ff00) | (rgb >> 16);
}

function facesFor(geometry) {
  if (topology.has(geometry)) return topology.get(geometry);
  const { position } = geometry.attributes;
  const index = geometry.getIndex();
  const count = index?.count ?? position.count;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const faces = [];

  for (let offset = 0; offset < count; offset += 3) {
    const first = index ? index.getX(offset) : offset;
    const second = index ? index.getX(offset + 1) : offset + 1;
    const third = index ? index.getX(offset + 2) : offset + 2;
    a.fromBufferAttribute(position, first);
    b.fromBufferAttribute(position, second).sub(a);
    c.fromBufferAttribute(position, third).sub(a);
    faces.push({
      a: first * 3, b: second * 3, c: third * 3,
      normal: b.clone().cross(c).normalize(),
    });
  }
  const model = { faces, vertices: new Float32Array(position.count * 3) };
  topology.set(geometry, model);
  return model;
}

export function createSoftwareRenderer(context, scene, floor, packetShadow) {
  const { canvas } = context;
  const clip = new THREE.Matrix4();
  const viewProjection = new THREE.Matrix4();
  const instanceWorld = new THREE.Matrix4();
  const transform = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const normal = new THREE.Vector3();
  const shade = new THREE.Color();
  const projected = new THREE.Vector3();
  const background = packedColor(scene.background.getHex());
  let width = 0;
  let height = 0;
  let image;
  let pixels;
  let depth;

  function blend(pixel, color, alpha) {
    const offset = pixel * 4;
    const { data } = image;
    data[offset] += ((color >> 16) - data[offset]) * alpha;
    data[offset + 1] += (((color >> 8) & 255) - data[offset + 1]) * alpha;
    data[offset + 2] += ((color & 255) - data[offset + 2]) * alpha;
  }

  // Rasterize the same camera-space triangles as WebGL. The depth buffer lets
  // small parts like keycaps, rack vents and verifier channels occlude correctly.
  function rasterTriangle(vertices, face, material) {
    const { a, b, c } = face;
    const ax = vertices[a], ay = vertices[a + 1], az = vertices[a + 2];
    const bx = vertices[b], by = vertices[b + 1], bz = vertices[b + 2];
    const cx = vertices[c], cy = vertices[c + 1], cz = vertices[c + 2];
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (area >= -0.0001) return;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
    if (minX > maxX || minY > maxY) return;
    const uStep = (by - cy) / area;
    const vStep = (cy - ay) / area;
    const uSlope = (cx - bx) / area;
    const vSlope = (ax - cx) / area;
    const uDepth = az - cz;
    const vDepth = bz - cz;
    const depthStep = uStep * uDepth + vStep * vDepth;
    const { opacity } = material;
    const solid = opacity === 1;
    const color = faceColor(material, face);
    const packed = packedColor(color);

    for (let y = minY; y <= maxY; y++) {
      let u = (minX + 0.5 - cx) * uStep + (y + 0.5 - cy) * uSlope;
      let v = (minX + 0.5 - cx) * vStep + (y + 0.5 - cy) * vSlope;
      let z = cz + u * uDepth + v * vDepth;
      let pixel = y * width + minX;
      for (let x = minX; x <= maxX; x++, pixel++, u += uStep, v += vStep, z += depthStep) {
        if (u < 0 || v < 0 || u + v > 1 || z >= depth[pixel]) continue;
        if (solid) {
          depth[pixel] = z;
          pixels[pixel] = packed;
        } else {
          blend(pixel, color, opacity);
        }
      }
    }
  }

  function faceColor(material, face) {
    if (material.isMeshBasicMaterial) return material.color.getHex();
    normal.copy(face.normal).applyNormalMatrix(normalMatrix);
    const light = 0.63 + 0.18 * normal.y
      + 0.19 * Math.max(0, normal.dot(sunlight))
      + 0.055 * Math.max(0, normal.dot(fillLight));
    const glow = (material.emissiveIntensity ?? 0) * 0.52;
    shade.copy(material.color).multiplyScalar(light);
    if (glow) {
      shade.r += material.emissive.r * glow;
      shade.g += material.emissive.g * glow;
      shade.b += material.emissive.b * glow;
    }
    return shade.getHex();
  }

  function paintModel(node, world) {
    const { geometry, material } = node;
    const { position } = geometry.attributes;
    const { faces, vertices } = facesFor(geometry);
    clip.multiplyMatrices(viewProjection, world);
    normalMatrix.getNormalMatrix(world);
    for (let i = 0; i < position.count; i++) {
      screen(projected.fromBufferAttribute(position, i).applyMatrix4(clip));
      vertices[i * 3] = projected.x;
      vertices[i * 3 + 1] = projected.y;
      vertices[i * 3 + 2] = projected.z;
    }
    for (const face of faces) {
      rasterTriangle(vertices, face, material);
    }
  }

  function paintMesh(node) {
    if (!node.isInstancedMesh) {
      paintModel(node, node.matrixWorld);
      return;
    }
    for (let i = 0; i < node.count; i++) {
      node.getMatrixAt(i, transform);
      instanceWorld.multiplyMatrices(node.matrixWorld, transform);
      paintModel(node, instanceWorld);
    }
  }

  function screen(vertex) {
    vertex.x = (vertex.x + 1) * width / 2;
    vertex.y = (1 - vertex.y) * height / 2;
    return vertex;
  }

  function worldPoint(x, y, z) {
    return screen(new THREE.Vector3(x, y, z).applyMatrix4(viewProjection));
  }

  function paintShadow(x, y, z, radiusX, radiusZ, opacity) {
    const origin = worldPoint(x, y, z);
    const axisX = worldPoint(x + radiusX, y, z).sub(origin);
    const axisZ = worldPoint(x, y, z + radiusZ).sub(origin);
    const determinant = axisX.x * axisZ.y - axisX.y * axisZ.x;
    const uStep = axisZ.y / determinant;
    const vStep = -axisX.y / determinant;
    const horizontal = Math.hypot(axisX.x, axisZ.x);
    const vertical = Math.hypot(axisX.y, axisZ.y);
    const minX = Math.max(0, Math.floor(origin.x - horizontal));
    const maxX = Math.min(width - 1, Math.ceil(origin.x + horizontal));
    const minY = Math.max(0, Math.floor(origin.y - vertical));
    const maxY = Math.min(height - 1, Math.ceil(origin.y + vertical));

    for (let row = minY; row <= maxY; row++) {
      const dx = minX + 0.5 - origin.x;
      const dy = row + 0.5 - origin.y;
      let u = dx * uStep - dy * axisZ.x / determinant;
      let v = dx * vStep + dy * axisX.x / determinant;
      let pixel = row * width + minX;
      for (let column = minX; column <= maxX; column++, u += uStep, v += vStep, pixel++) {
        const fade = 1 - u * u - v * v;
        if (fade <= 0) continue;
        const surface = origin.z + u * axisX.z + v * axisZ.z;
        if (surface < depth[pixel]) blend(pixel, 0x000000, opacity * fade * fade);
      }
    }
  }

  function paintLine(node) {
    const { position, lineDistance } = node.geometry.attributes;
    const { material } = node;
    clip.multiplyMatrices(viewProjection, node.matrixWorld);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const color = material.color.getHex();
    const stride = node.isLineSegments ? 2 : 1;
    const dashPeriod = material.dashSize + material.gapSize;
    for (let i = 0; i < position.count - 1; i += stride) {
      screen(a.fromBufferAttribute(position, i).applyMatrix4(clip));
      screen(b.fromBufferAttribute(position, i + 1).applyMatrix4(clip));
      const dx = b.x - a.x, dy = b.y - a.y;
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const mainA = horizontal ? a.x : a.y;
      const mainB = horizontal ? b.x : b.y;
      const sideA = horizontal ? a.y : a.x;
      const sideB = horizontal ? b.y : b.x;
      const distance = mainB - mainA;
      if (Math.abs(distance) < 0.0001) continue;
      const start = Math.max(0, Math.floor(Math.min(mainA, mainB)));
      const stop = Math.min(horizontal ? width - 1 : height - 1, Math.floor(Math.max(mainA, mainB)));
      for (let sample = start; sample <= stop; sample++) {
        const t = THREE.MathUtils.clamp((sample + 0.5 - mainA) / distance, 0, 1);
        if (lineDistance) {
          const dash = THREE.MathUtils.lerp(lineDistance.getX(i), lineDistance.getX(i + 1), t);
          if (dash % dashPeriod > material.dashSize) continue;
        }
        const crossing = THREE.MathUtils.lerp(sideA, sideB, t) - 0.5;
        const z = THREE.MathUtils.lerp(a.z, b.z, t);
        const first = Math.floor(crossing);
        for (let neighbor = first; neighbor < first + 2; neighbor++) {
          const x = horizontal ? sample : neighbor;
          const y = horizontal ? neighbor : sample;
          if (x < 0 || x >= width || y < 0 || y >= height) continue;
          const pixel = y * width + x;
          if (z <= depth[pixel]) blend(pixel, color, material.opacity * (1 - Math.abs(neighbor - crossing)));
        }
      }
    }
  }

  return {
    render(camera) {
      if (width !== canvas.width || height !== canvas.height) {
        width = canvas.width;
        height = canvas.height;
        image = context.createImageData(width, height);
        pixels = new Uint32Array(image.data.buffer);
        depth = new Float32Array(width * height);
      }
      pixels.fill(background);
      depth.fill(Infinity);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      scene.updateMatrixWorld(true);

      const overlays = [];
      scene.traverseVisible((node) => {
        // The background fill and soft shadows render the floor.
        if (node === floor || node === packetShadow) return;
        if (node.isLine || node.material?.transparent) overlays.push(node);
        else if (node.isMesh) paintMesh(node);
      });

      // Soft contact shadows lie on the floor and tabletop in world space.
      paintShadow(0.26, -0.372, -0.19, 8.6, 4.8, 0.34);
      paintShadow(-3.23, 0.008, 0.57, 2.43, 1.66, 0.30);
      paintShadow(4.36, 0.008, -1.23, 2.14, 1.31, 0.33);
      paintShadow(4.45, 0.008, 1.56, 1.19, 1.03, 0.28);
      if (packetShadow.visible) {
        const { position, scale } = packetShadow;
        paintShadow(position.x, position.y, position.z, scale.x * 0.75, scale.z * 0.48, 0.28);
      }
      for (const node of overlays) {
        if (node.isLine) paintLine(node);
        else paintMesh(node);
      }
      context.putImageData(image, 0, 0);
    },
  };
}
