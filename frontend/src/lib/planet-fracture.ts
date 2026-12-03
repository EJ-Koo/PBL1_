import { BufferGeometry, Float32BufferAttribute, OctahedronGeometry, Vector3 } from 'three';

/** Tessellate each chunk's curved shell and close it with angular fracture faces. */
export function createPlanetFracture() {
  const shell = new OctahedronGeometry();
  const corners = shell.getAttribute('position');
  const core = new Vector3(0.08, -0.12, 0.06);
  const divisions = 6;
  const chunks = [];

  for (let face = 0; face < corners.count; face += 3) {
    const [a, b, c] = [face, face + 1, face + 2].map(index => {
      const corner = new Vector3().fromBufferAttribute(corners, index);
      return corner.set(
        corner.x + 0.24 * corner.y - 0.13 * corner.z,
        corner.y + 0.19 * corner.z,
        corner.z + 0.16 * corner.x,
      ).normalize();
    });
    const direction = a.clone().add(b).add(c).normalize();
    const pivot = direction.clone().multiplyScalar(0.54).addScaledVector(core, 0.16);
    const rows = Array.from({ length: divisions + 1 }, (_, i) =>
      Array.from({ length: divisions - i + 1 }, (_, j) =>
        a.clone().multiplyScalar(divisions - i - j).addScaledVector(b, j).addScaledVector(c, i).normalize(),
      ),
    );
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
    chunks.push({ geometry, direction, pivot, meshOffset: pivot.clone().negate() });
  }
  shell.dispose();
  return chunks;
}
