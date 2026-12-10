import { BufferGeometry, Float32BufferAttribute, OctahedronGeometry, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandoms } from './planet-visual';

const MAX_SPLIT_FACES = 4;
export const MAX_FRACTURE_CHUNKS = 8 + 2 * MAX_SPLIT_FACES;
export const FRACTURE_DRIFT_DECAY = 0.135;
export const FRACTURE_SWAY = [0.65, 0.59, 0.73] as const;

/** Tessellate each chunk's curved shell and close it with angular fracture faces. */
export function createPlanetFracture(id: string, divisions = 6) {
  const shell = new OctahedronGeometry();
  const corners = shell.getAttribute('position');
  const [xSeed, ySeed, zSeed, countSeed, ...faceSeeds] = seededRandoms(id + ':fracture', 12);
  const bias = new Vector3(xSeed - 0.5, ySeed - 0.5, zSeed - 0.5).normalize().multiplyScalar(0.34);
  const core = bias.clone().multiplyScalar(0.65);
  const chunks = [];
  const splitFaces = new Set(faceSeeds.map((order, face) => ({ order, face }))
    .sort((a, b) => a.order - b.order)
    .slice(0, 1 + Math.floor(countSeed * MAX_SPLIT_FACES)).map(({ face }) => face));
  const faces: [Vector3, Vector3, Vector3][] = [];
  const warp = (point: Vector3) => {
    // Use the same deformation on both sides of every seam.
    const { x, y, z } = point.normalize();
    return point.set(
      x + 0.032 * Math.sin(5 * y + 3 * z + xSeed * 6),
      y + 0.032 * Math.sin(4 * z + 3 * x + ySeed * 6),
      z + 0.032 * Math.sin(5 * x + 4 * y + zSeed * 6),
    ).add(bias).normalize();
  };

  for (let face = 0; face < corners.count; face += 3) {
    const [a, b, c] = [face, face + 1, face + 2].map(index => {
      const corner = new Vector3().fromBufferAttribute(corners, index);
      return corner.set(
        corner.x + 0.24 * corner.y - 0.13 * corner.z,
        corner.y + 0.19 * corner.z,
        corner.z + 0.16 * corner.x,
      ).normalize();
    });
    if (splitFaces.has(face / 3)) {
      // Split from the interior so neighboring patches keep the same boundary vertices.
      const [u, v, w] = seededRandoms(id + ':split:' + face, 3).map(weight => 0.55 + weight);
      const junction = a.clone().multiplyScalar(u).addScaledVector(b, v).addScaledVector(c, w)
        .divideScalar(u + v + w);
      faces.push([a, b, junction], [b, c, junction], [c, a, junction]);
    } else {
      faces.push([a, b, c]);
    }
  }
  shell.dispose();

  for (const [index, [a, b, c]] of faces.entries()) {
    const rows = Array.from({ length: divisions + 1 }, (_, i) =>
      Array.from({ length: divisions - i + 1 }, (_, j) =>
        warp(a.clone().multiplyScalar(divisions - i - j).addScaledVector(b, j).addScaledVector(c, i)),
      ),
    );
    const center = warp(a.clone().add(b).add(c));
    const direction = center.clone().sub(core).normalize();
    const pivot = core.clone().lerp(center, 0.58);
    const positions: number[] = [];
    const normals: number[] = [];
    const cut: number[] = [];
    const barycentric: number[] = [];
    const addTriangle = (first: Vector3, second: Vector3, third: Vector3, normal?: Vector3) => {
      for (const point of [first, second, third]) {
        positions.push(point.x, point.y, point.z);
        const n = normal ?? point;
        normals.push(n.x, n.y, n.z);
        cut.push(normal ? 1 : 0);
      }
      barycentric.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
    };

    for (let i = 0; i < divisions; i++) {
      for (let j = 0; j < divisions - i; j++) {
        addTriangle(rows[i][j], rows[i][j + 1], rows[i + 1][j]);
        if (j + 1 < divisions - i) {
          addTriangle(rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
        }
      }
    }
    for (let i = 0; i < divisions; i++) {
      const edges = [
        [rows[0][i], rows[0][i + 1]],
        [rows[i][divisions - i], rows[i + 1][divisions - i - 1]],
        [rows[i + 1][0], rows[i][0]],
      ];
      for (const [start, end] of edges) {
        const normal = start.clone().sub(end).cross(core.clone().sub(end)).normalize();
        addTriangle(end, start, core, normal);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('aCut', new Float32BufferAttribute(cut, 1));
    geometry.setAttribute('aBary', new Float32BufferAttribute(barycentric, 3));
    const [dx, dy, dz, pace, phase, rx, ry, rz, spread] = seededRandoms(id + ':drift:' + index, 9);
    const driftVelocity = new Vector3(dx - 0.5, dy - 0.5, dz - 0.5);
    // Keep the sideways drift from pulling the piece back through the core.
    driftVelocity.addScaledVector(direction, 0.14 + pace * 0.22 - driftVelocity.dot(direction));
    chunks.push({
      geometry, direction, pivot, meshOffset: pivot.clone().negate(),
      spread: 0.48 + spread * 1.1,
      driftVelocity,
      driftPace: 0.18 + pace * 0.36,
      driftPhase: phase * Math.PI * 2,
      angularVelocity: new Vector3(rx - 0.5, ry - 0.5, rz - 0.5).multiplyScalar(0.62),
    });
  }
  return chunks;
}

export function mergePlanetFragments(chunks: ReturnType<typeof createPlanetFracture>) {
  const geometry = mergeGeometries(chunks.map(({ geometry }, index) => {
    const indices = new Float32Array(geometry.getAttribute('position').count).fill(index);
    geometry.setAttribute('aPiece', new Float32BufferAttribute(indices, 1));
    return geometry;
  }));
  if (geometry) {
    // Include the full range of GPU-transformed positions in frustum culling.
    const sway = Math.hypot(...FRACTURE_SWAY);
    const radius = Math.max(...chunks.map(({ pivot, spread, driftVelocity }) =>
      1 + 2 * pivot.length() + spread + driftVelocity.length() / FRACTURE_DRIFT_DECAY + sway,
    ));
    geometry.boundingSphere = new Sphere(new Vector3(), radius);
  }
  return geometry;
}
