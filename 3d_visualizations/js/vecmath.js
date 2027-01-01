/* =====================================================================
 * vecmath.js — 3-vectors and 3x3 matrices
 * ---------------------------------------------------------------------
 * CONVENTIONS, stated once so the rest of the codebase can stop worrying:
 *
 *  * A matrix M is a row-major array of rows: M[row][col].
 *  * A matrix acts on column vectors: p' = M p.
 *  * Everything here is plain algebra on the CSS coordinate
 *    representation. CSS screen space is X-right, Y-DOWN, Z-toward-viewer,
 *    which is a left-handed frame physically -- but since we never mix in
 *    a second frame, the algebra is just the algebra. The one place the
 *    handedness surfaces is face orientation, and polyhedra.js settles
 *    that against the centroid rather than against a winding rule.
 *
 *  * CSS `matrix3d()` is COLUMN-MAJOR. This is the single most common
 *    way to get a transform silently transposed, so the conversion lives
 *    in exactly one function -- cssMatrix3d() -- and nowhere else.
 * ===================================================================== */

(function (global) {
  'use strict';

  /* ---------------------------------------------------------------- */
  /* Vectors                                                          */
  /* ---------------------------------------------------------------- */

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function subtract(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function scale(s, v) {
    return [s * v[0], s * v[1], s * v[2]];
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function norm(v) {
    return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  }

  function normalize(v) {
    var m = norm(v);
    if (m === 0) {
      throw new Error('vecmath: cannot normalize the zero vector');
    }
    return [v[0] / m, v[1] / m, v[2] / m];
  }

  function distance(a, b) {
    return norm(subtract(a, b));
  }

  function average(vectors) {
    var acc = [0, 0, 0];
    for (var i = 0; i < vectors.length; i++) {
      acc = add(acc, vectors[i]);
    }
    return scale(1 / vectors.length, acc);
  }

  /* ---------------------------------------------------------------- */
  /* Matrices                                                         */
  /* ---------------------------------------------------------------- */

  function identity() {
    return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  }

  function matmul(A, B) {
    var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var i = 0; i < 3; i++) {
      for (var k = 0; k < 3; k++) {
        var sum = 0;
        for (var j = 0; j < 3; j++) {
          sum += A[i][j] * B[j][k];
        }
        C[i][k] = sum;
      }
    }
    return C;
  }

  function transpose(M) {
    return [
      [M[0][0], M[1][0], M[2][0]],
      [M[0][1], M[1][1], M[2][1]],
      [M[0][2], M[1][2], M[2][2]]
    ];
  }

  function applyMatrix(M, v) {
    return [
      M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
      M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
      M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]
    ];
  }

  /**
   * Rodrigues' rotation formula.
   *
   *   R = I + sin(t) K + (1 - cos(t)) K^2,    K = skew(axis)
   *
   * `axisAngle` is a 3-vector whose direction is the rotation axis and
   * whose magnitude is the angle in radians. A zero vector yields the
   * identity -- this is the degenerate case v1 divided through, producing
   * NaN axis components that then had to be caught downstream.
   */
  function rotationFromAxisAngle(axisAngle) {
    var theta = norm(axisAngle);
    if (theta < 1e-12) {
      return identity();
    }

    var x = axisAngle[0] / theta;
    var y = axisAngle[1] / theta;
    var z = axisAngle[2] / theta;

    var c = Math.cos(theta);
    var s = Math.sin(theta);
    var t = 1 - c;

    return [
      [t * x * x + c,     t * x * y - s * z, t * x * z + s * y],
      [t * x * y + s * z, t * y * y + c,     t * y * z - s * x],
      [t * x * z - s * y, t * y * z + s * x, t * z * z + c]
    ];
  }

  /**
   * Re-orthonormalize a rotation matrix by modified Gram-Schmidt on its
   * ROWS, pushing back the drift that accumulates over thousands of
   * incremental multiplications.
   *
   * Pure: returns a new matrix and leaves the argument alone. (v1's
   * version mutated in place *and* returned a value, and the call site
   * discarded the return -- it worked only because of the mutation.)
   */
  function orthonormalize(M) {
    var r0 = normalize(M[0]);

    var r1 = subtract(M[1], scale(dot(r0, M[1]), r0));
    r1 = normalize(r1);

    var r2 = subtract(M[2], scale(dot(r0, M[2]), r0));
    r2 = subtract(r2, scale(dot(r1, r2), r1));
    r2 = normalize(r2);

    return [r0, r1, r2];
  }

  /* ---------------------------------------------------------------- */
  /* CSS bridge                                                       */
  /* ---------------------------------------------------------------- */

  /**
   * Build a CSS `matrix3d(...)` string from three basis column vectors
   * and a translation.
   *
   * The emitted 4x4, written as CSS consumes it, is:
   *
   *     | ux  vx  nx  tx |
   *     | uy  vy  ny  ty |
   *     | uz  vz  nz  tz |
   *     |  0   0   0   1 |
   *
   * so an element's local +X maps to u, local +Y maps to v, local +Z maps
   * to n, and its local origin lands at t.
   *
   * matrix3d() takes its arguments COLUMN by COLUMN: the first four
   * numbers are the first column, not the first row. Writing the rows
   * instead produces the transpose, which for a pure rotation is the
   * inverse rotation -- it still looks plausible on screen, which is
   * exactly what makes the mistake survive review.
   */
  function cssMatrix3d(u, v, n, t) {
    return 'matrix3d(' + [
      u[0], u[1], u[2], 0,
      v[0], v[1], v[2], 0,
      n[0], n[1], n[2], 0,
      t[0], t[1], t[2], 1
    ].map(function (x) {
      // trim float noise; CSS does not need 17 significant digits
      return Math.abs(x) < 1e-12 ? 0 : +x.toFixed(9);
    }).join(',') + ')';
  }

  /** Emit a row-major 3x3 rotation as a CSS matrix3d with no translation. */
  function cssRotation(M) {
    // columns of M are the images of the basis vectors
    return cssMatrix3d(
      [M[0][0], M[1][0], M[2][0]],
      [M[0][1], M[1][1], M[2][1]],
      [M[0][2], M[1][2], M[2][2]],
      [0, 0, 0]
    );
  }

  global.VecMath = {
    add:                   add,
    subtract:              subtract,
    scale:                 scale,
    dot:                   dot,
    cross:                 cross,
    norm:                  norm,
    normalize:             normalize,
    distance:              distance,
    average:               average,
    identity:              identity,
    matmul:                matmul,
    transpose:             transpose,
    applyMatrix:           applyMatrix,
    rotationFromAxisAngle: rotationFromAxisAngle,
    orthonormalize:        orthonormalize,
    cssMatrix3d:           cssMatrix3d,
    cssRotation:           cssRotation
  };

}(typeof globalThis !== 'undefined' ? globalThis : this));
