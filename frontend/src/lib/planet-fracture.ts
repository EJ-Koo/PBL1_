import { BufferGeometry, Float32BufferAttribute, OctahedronGeometry, Vector3 } from 'three';
import { seededRandoms } from './planet-visual';

/** Tessellate each chunk's curved shell and close it with angular fracture faces. */
export function createPlanetFracture(id: string) {
  const shell = new OctahedronGeometry();
  const corners = shell.getAttribute('position');
  const [xSeed, ySeed, zSeed, ...speeds] = seededRandoms(id + ':fracture', 19);
  const bias = new Vector3(xSeed - 0.5, ySeed - 0.5, zSeed - 0.5).normalize().multiplyScalar(0.34);
  const core = bias.clone().multiplyScalar(0.65);
  const divisions = 6;
  const chunks = [];
  const warp = (point: Vector3) => {
    // Use the same deformation on both sides of every seam.
    const { x, y, z } = point.normalize();
    return point.set(
      x + 0.047 * Math.sin(13 * y + 6 * z + xSeed * 6),
      y + 0.047 * Math.sin(11 * z + 8 * x + ySeed * 6),
      z + 0.047 * Math.sin(12 * x + 7 * y + zSeed * 6),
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
    const rows = Array.from({ length: divisions + 1 }, (_, i) =>
      Array.from({ length: divisions - i + 1 }, (_, j) =>
        warp(a.clone().multiplyScalar(divisions - i - j).addScaledVector(b, j).addScaledVector(c, i)),
      ),
    );
    const direction = rows[2][2].clone().sub(core).normalize();
    const pivot = core.clone().lerp(rows[2][2], 0.58);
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
    const index = face / 3;
    const [dx, dy, dz, pace, phase, rx, ry, rz] = seededRandoms(id + ':drift:' + index, 8);
    const driftVelocity = new Vector3(dx - 0.5, dy - 0.5, dz - 0.5);
    // Keep the sideways drift from pulling the piece back through the core.
    driftVelocity.addScaledVector(direction, 0.14 + pace * 0.22 - driftVelocity.dot(direction));
    chunks.push({
      geometry, direction, pivot, meshOffset: pivot.clone().negate(),
      spread: 0.48 + speeds[index] * 1.1,
      driftVelocity,
      driftPace: 0.18 + pace * 0.36,
      driftPhase: phase * Math.PI * 2,
      angularVelocity: new Vector3(rx - 0.5, ry - 0.5, rz - 0.5).multiplyScalar(0.62),
    });
  }
  shell.dispose();
  return chunks;
}
