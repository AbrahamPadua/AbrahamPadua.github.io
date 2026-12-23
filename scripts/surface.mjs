// Offline only. A hierarchy on the actual quads submitted to WebGL
// lets us test all pairs of folded pages without sampling a few rows.
export function surface(sheets, positions) {
  const nodes = [];
  function node(left, right, tri, at) {
    const slot = nodes.length;
    nodes.push({ left, right, tri, at });
    return slot;
  }
  function cells(list, start, length) {
    if (length === 6) return node(-1, -1, list, start);
    const step = 6 * Math.floor(length / 12);
    const a = cells(list, start, step),
      b = cells(list, start + step, length - step);
    return node(a, b, null, 0);
  }
  const indices = sheets.map((s) => cells(s.folded, 0, s.folded.length));
  const bounds = new Float32Array(nodes.length * 6);
  // The section walls slope outwards on either side of the fissure.
  // Test slabs parallel to these slopes as well as the principal axes.
  // At the same y,z the shear cancels on both sides of the inequality.
  const slabs = new Float32Array(nodes.length * 4);
  const tilted = (i, t) => positions[i] + t * positions[i + 2];

  // Children precede their parents. Refit without sorting or allocating.
  function refit(sheet) {
    const p = positions;
    const start = sheet ? indices[sheet - 1] + 1 : 0;
    const end = sheet === undefined ? nodes.length : indices[sheet] + 1;
    for (let i = start; i < end; i++) {
      const { left, right, tri, at } = nodes[i];
      const dest = 6 * i;
      if (tri) {
        const a = tri[at] * 3,
          b = tri[at + 1] * 3,
          c = tri[at + 2] * 3,
          d = tri[at + 4] * 3;
        for (let k = 0; k < 3; k++) {
          bounds[dest + k] = Math.min(p[a + k], p[b + k], p[c + k], p[d + k]);
          bounds[dest + k + 3] = Math.max(p[a + k], p[b + k], p[c + k], p[d + k]);
        }
        for (let k = 0; k < 2; k++) {
          const t = k === 0 ? -0.253 : 0.253;
          let g = tilted(a, t),
            h = tilted(b, t),
            l = tilted(c, t),
            m = tilted(d, t);
          slabs[i * 4 + k] = Math.min(g, h, l, m);
          slabs[i * 4 + k + 2] = Math.max(g, h, l, m);
        }
      } else {
        for (let k = 0; k < 3; k++) {
          bounds[dest + k] = Math.min(bounds[left * 6 + k], bounds[right * 6 + k]);
          bounds[dest + k + 3] = Math.max(bounds[left * 6 + k + 3], bounds[right * 6 + k + 3]);
        }
        for (let k = 0; k < 2; k++) {
          slabs[i * 4 + k] = Math.min(slabs[left * 4 + k], slabs[right * 4 + k]);
          slabs[i * 4 + k + 2] = Math.max(slabs[left * 4 + k + 2], slabs[right * 4 + k + 2]);
        }
      }
    }
  }

  // Two projected triangles overlap in a convex polygon. The signed
  // distance between their planes is linear there, so its minimum is
  // at a projected corner or at the intersection of two edges.
  function projector(axis, sign, contact) {
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3;
    const x = (n) => positions[3 * n + u],
      y = (n) => positions[3 * n + v],
      z = (n) => positions[3 * n + axis] * sign;
    let space = 0;
    function corner(p, r, s, t, side) {
      const sx = x(s) - x(r),
        sy = y(s) - y(r),
        tx = x(t) - x(r),
        ty = y(t) - y(r);
      const det = sx * ty - sy * tx;
      if (Math.abs(det) < 1e-9) return;
      const dx = x(p) - x(r),
        dy = y(p) - y(r);
      const fs = (dx * ty - dy * tx) / det,
        ft = (sx * dy - sy * dx) / det,
        fr = 1 - fs - ft;
      if (fs < -1e-8 || ft < -1e-8 || fr < -1e-8) return;
      const gap = side * (fr * z(r) + fs * z(s) + ft * z(t) - z(p));
      if (gap < space) contact(gap, space, p, r, s, t, -side, side * fr, side * fs, side * ft);
    }
    function edge(p, q, r, s) {
      const dx = x(q) - x(p),
        dy = y(q) - y(p),
        sx = x(s) - x(r),
        sy = y(s) - y(r);
      const det = dx * sy - dy * sx;
      if (Math.abs(det) < 1e-9) return;
      const tx = x(r) - x(p),
        ty = y(r) - y(p);
      const f = (tx * sy - ty * sx) / det,
        g = (tx * dy - ty * dx) / det;
      if (f <= 0 || f >= 1 || g <= 0 || g >= 1) return;
      const gap = z(r) * (1 - g) + z(s) * g - z(p) * (1 - f) - z(q) * f;
      if (gap < space) contact(gap, space, p, q, r, s, f - 1, -f, 1 - g, g);
    }
    function overlap(p, q, r, l, m, n) {
      corner(p, l, m, n, 1);
      corner(q, l, m, n, 1);
      corner(r, l, m, n, 1);
      corner(l, p, q, r, -1);
      corner(m, p, q, r, -1);
      corner(n, p, q, r, -1);
      edge(p, q, l, m);
      edge(p, q, m, n);
      edge(p, q, n, l);
      edge(q, r, l, m);
      edge(q, r, m, n);
      edge(q, r, n, l);
      edge(r, p, l, m);
      edge(r, p, m, n);
      edge(r, p, n, l);
    }
    const low = sign > 0 ? axis : axis + 3,
      high = sign > 0 ? axis + 3 : axis;
    function pair(a, b) {
      const A = a * 6,
        B = b * 6;
      if (sign * (bounds[B + low] - bounds[A + high]) >= space) return;
      if (
        axis === 0 &&
        (slabs[b * 4] - slabs[a * 4 + 2] > space + 0.001 ||
          slabs[b * 4 + 1] - slabs[a * 4 + 3] > space + 0.001)
      )
        return;
      if (
        bounds[A + u] > bounds[B + u + 3] ||
        bounds[B + u] > bounds[A + u + 3] ||
        bounds[A + v] > bounds[B + v + 3] ||
        bounds[B + v] > bounds[A + v + 3]
      )
        return;
      const first = nodes[a],
        second = nodes[b];
      if (first.tri && second.tri) {
        const f = first.tri,
          s = second.tri,
          i = first.at,
          j = second.at;
        const p = f[i],
          q = f[i + 1],
          r = f[i + 2],
          t = f[i + 4];
        const l = s[j],
          m = s[j + 1],
          n = s[j + 2],
          o = s[j + 4];
        overlap(p, q, r, l, m, n);
        overlap(p, q, r, n, o, l);
        overlap(r, t, p, l, m, n);
        overlap(r, t, p, n, o, l);
      } else if (
        !first.tri &&
        (second.tri ||
          bounds[A + u + 3] - bounds[A + u] + bounds[A + v + 3] - bounds[A + v] >
            bounds[B + u + 3] - bounds[B + u] + bounds[B + v + 3] - bounds[B + v])
      ) {
        pair(first.left, b);
        pair(first.right, b);
      } else {
        pair(a, second.left);
        pair(a, second.right);
      }
    }
    return (first, second, clearance) => {
      space = clearance;
      pair(indices[first], indices[second]);
    };
  }
  refit();
  return { refit, projector };
}
