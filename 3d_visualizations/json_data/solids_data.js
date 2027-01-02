/* =====================================================================
 * solids_data.js — coordinate tables
 * ---------------------------------------------------------------------
 * Coordinates are ALGEBRAIC STRINGS, parsed by algebra.js. `phi` is the
 * golden ratio, `iphi` is 1/phi; sqrt(), and the usual arithmetic are
 * available. Writing "phi" rather than 1.618033988749894 keeps the data
 * readable as mathematics and removes transcription error as a failure
 * mode.
 *
 * Most entries are GENERATORS rather than explicit vertex lists:
 *
 *   base    one representative coordinate triple
 *   perms   "none" | "cyclic" | "even" | "all"
 *             (for three elements the even permutations are exactly the
 *              cyclic ones, so "even" and "cyclic" coincide here)
 *   signs   "none" | "even" | "all"
 *             "even" keeps only sign patterns with an even number of
 *             minus signs
 *
 * Generators overgenerate on purpose -- sign flips on a zero coordinate
 * collapse, and permutations of a repeated entry collapse -- and the
 * builder dedupes. That is why the octahedron is one line rather than
 * six hand-typed vertices.
 *
 * `expect` is checked at build time. It is cheap insurance: if a
 * coordinate table is wrong, the derived face count will not match the
 * known combinatorics of the solid, and the console says so immediately
 * instead of the page rendering a plausible-looking wrong shape.
 *
 * NOTE: no `faces` arrays here. Faces are derived from the vertices by
 * supporting-plane enumeration (see polyhedra.js). If you do add a
 * `faces` array to an entry it will be validated against the derived
 * hull rather than trusted.
 * ===================================================================== */

var SOLIDS_PHI = (1 + Math.sqrt(5)) / 2;
var SOLIDS_XI = Math.cbrt((SOLIDS_PHI + Math.sqrt(SOLIDS_PHI - 5 / 27)) / 2) +
                Math.cbrt((SOLIDS_PHI - Math.sqrt(SOLIDS_PHI - 5 / 27)) / 2);

var SOLIDS_DATA = {

  constants: {
    // Extra named constants visible to the expression parser, on top of
    // the built-ins. Handy for Archimedean coordinates that are easier
    // to read with a name attached. Values are numbers.

    // Snub cube: the tribonacci constant, the real root of t^3 = t^2 + t + 1
    trib: (1 + Math.cbrt(19 + 3 * Math.sqrt(33)) + Math.cbrt(19 - 3 * Math.sqrt(33))) / 3,

    // Snub dodecahedron: both come from xi, the real root of xi^3 = 2 xi + phi
    alpha: SOLIDS_XI - 1 / SOLIDS_XI,
    beta:  SOLIDS_XI * SOLIDS_PHI + SOLIDS_PHI * SOLIDS_PHI + SOLIDS_PHI / SOLIDS_XI
  },

  /* ---------------------------------------------------------------- */
  /* The five Platonic solids                                         */
  /* ---------------------------------------------------------------- */

  polyhedra: [
    {
      name:  'tetrahedron',
      schlafli: '{3,3}',
      label: 'Tetrahedron',
      group: 'platonic',
      generators: [
        // alternate vertices of the cube
        { base: ['1', '1', '1'], perms: 'none', signs: 'even' }
      ],
      expect: { vertices: 4, edges: 6, faces: 4 }
    },

    {
      name:  'cube',
      schlafli: '{4,3}',
      label: 'Cube',
      group: 'platonic',
      generators: [
        { base: ['1', '1', '1'], perms: 'none', signs: 'all' }
      ],
      expect: { vertices: 8, edges: 12, faces: 6 }
    },

    {
      name:  'octahedron',
      schlafli: '{3,4}',
      label: 'Octahedron',
      group: 'platonic',
      generators: [
        { base: ['1', '0', '0'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 6, edges: 12, faces: 8 }
    },

    {
      name:  'dodecahedron',
      schlafli: '{5,3}',
      label: 'Dodecahedron',
      group: 'platonic',
      generators: [
        // a cube, plus a "roof" rectangle on each of its three axes
        { base: ['1', '1', '1'],      perms: 'none',   signs: 'all' },
        { base: ['0', 'iphi', 'phi'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 20, edges: 30, faces: 12 }
    },

    {
      name:  'icosahedron',
      schlafli: '{3,5}',
      label: 'Icosahedron',
      group: 'platonic',
      generators: [
        // three mutually perpendicular golden rectangles
        { base: ['0', '1', 'phi'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 12, edges: 30, faces: 20 }
    },

    /* -------------------------------------------------------------- */
    /* Archimedean solids                                             */
    /* -------------------------------------------------------------- */

    {
      name:  'truncated-tetrahedron',
      schlafli: 't{3,3}',
      label: 'Truncated tetrahedron',
      group: 'archimedean',
      generators: [
        { base: ['1', '1', '3'], perms: 'all', signs: 'even' }
      ],
      expect: { vertices: 12, edges: 18, faces: 8 }
    },

    {
      name:  'cuboctahedron',
      schlafli: 'r{3,4}',
      label: 'Cuboctahedron',
      group: 'archimedean',
      generators: [
        { base: ['1', '1', '0'], perms: 'all', signs: 'all' }
      ],
      expect: { vertices: 12, edges: 24, faces: 14 }
    },

    {
      name:  'truncated-cube',
      schlafli: 't{4,3}',
      label: 'Truncated cube',
      group: 'archimedean',
      generators: [
        { base: ['sqrt(2)-1', '1', '1'], perms: 'all', signs: 'all' }
      ],
      expect: { vertices: 24, edges: 36, faces: 14 }
    },

    {
      name:  'truncated-octahedron',
      schlafli: 't{3,4}',
      label: 'Truncated octahedron',
      group: 'archimedean',
      generators: [
        { base: ['0', '1', '2'], perms: 'all', signs: 'all' }
      ],
      expect: { vertices: 24, edges: 36, faces: 14 }
    },

    {
      name:  'rhombicuboctahedron',
      schlafli: 'rr{4,3}',
      label: 'Rhombicuboctahedron',
      group: 'archimedean',
      generators: [
        { base: ['1', '1', '1+sqrt(2)'], perms: 'all', signs: 'all' }
      ],
      expect: { vertices: 24, edges: 48, faces: 26 }
    },

    {
      name:  'truncated-cuboctahedron',
      schlafli: 'tr{4,3}',
      label: 'Truncated cuboctahedron',
      group: 'archimedean',
      generators: [
        { base: ['1', '1+sqrt(2)', '1+2*sqrt(2)'], perms: 'all', signs: 'all' }
      ],
      expect: { vertices: 48, edges: 72, faces: 26 }
    },

    {
      name:  'icosidodecahedron',
      schlafli: 'r{3,5}',
      label: 'Icosidodecahedron',
      group: 'archimedean',
      generators: [
        { base: ['0', '0', 'phi'],             perms: 'cyclic', signs: 'all' },
        { base: ['1/2', 'phi/2', 'phi^2/2'],   perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 30, edges: 60, faces: 32 }
    },

    {
      name:  'truncated-icosahedron',
      schlafli: 't{3,5}',
      label: 'Truncated icosahedron',
      group: 'archimedean',
      generators: [
        { base: ['0', '1', '3*phi'],         perms: 'cyclic', signs: 'all' },
        { base: ['1', '2+phi', '2*phi'],     perms: 'cyclic', signs: 'all' },
        { base: ['phi', '2', '2*phi+1'],     perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 60, edges: 90, faces: 32 }
    },

    {
      name:  'truncated-dodecahedron',
      schlafli: 't{5,3}',
      label: 'Truncated dodecahedron',
      group: 'archimedean',
      generators: [
        { base: ['0', 'iphi', '2+phi'], perms: 'cyclic', signs: 'all' },
        { base: ['iphi', 'phi', '2*phi'], perms: 'cyclic', signs: 'all' },
        { base: ['phi', '2', 'phi+1'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 60, edges: 90, faces: 32 }
    },

    {
      name:  'rhombicosidodecahedron',
      schlafli: 'rr{3,5}',
      label: 'Rhombicosidodecahedron',
      group: 'archimedean',
      generators: [
        { base: ['1', '1', 'phi^3'], perms: 'cyclic', signs: 'all' },
        { base: ['phi^2', 'phi', '2*phi'], perms: 'cyclic', signs: 'all' },
        { base: ['2+phi', '0', 'phi^2'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 60, edges: 120, faces: 62 }
    },

    {
      name:  'truncated-icosidodecahedron',
      schlafli: 'tr{3,5}',
      label: 'Truncated icosidodecahedron',
      group: 'archimedean',
      generators: [
        { base: ['iphi', 'iphi', '3+phi'], perms: 'cyclic', signs: 'all' },
        { base: ['2*iphi', 'phi', '1+2*phi'], perms: 'cyclic', signs: 'all' },
        { base: ['iphi', 'phi^2', '3*phi-1'], perms: 'cyclic', signs: 'all' },
        { base: ['2*phi-1', '2', '2+phi'], perms: 'cyclic', signs: 'all' },
        { base: ['phi', '3', '2*phi'], perms: 'cyclic', signs: 'all' }
      ],
      expect: { vertices: 120, edges: 180, faces: 62 }
    },

    {
      name:  'snub-cube',
      schlafli: 'sr{3,4}',
      label: 'Snub cube',
      group: 'archimedean',
      generators: [
        // The mirror image comes from swapping which line carries the minus sign.
        // With signs 'even', a negative entry in the base selects an odd number of minus signs.
        { base: ['1', '1/trib', 'trib'], perms: 'cyclic', signs: 'even' },
        { base: ['-1', 'trib', '1/trib'], perms: 'cyclic', signs: 'even' }
      ],
      expect: { vertices: 24, edges: 60, faces: 38 }
    },

    {
      name:  'snub-dodecahedron',
      schlafli: 'sr{3,5}',
      label: 'Snub dodecahedron',
      group: 'archimedean',
      generators: [
        // An odd number of minus signs in every row, and only even permutations
        { base: ['-2*alpha', '2', '2*beta'], perms: 'cyclic', signs: 'even' },
        { base: ['-(alpha+beta/phi+phi)', '-alpha*phi+beta+1/phi', 'alpha/phi+beta*phi-1'], perms: 'cyclic', signs: 'even' },
        { base: ['-(alpha+beta/phi-phi)', 'alpha*phi-beta+1/phi', 'alpha/phi+beta*phi+1'], perms: 'cyclic', signs: 'even' },
        { base: ['-(-alpha/phi+beta*phi+1)', '-alpha+beta/phi-phi', 'alpha*phi+beta-1/phi'], perms: 'cyclic', signs: 'even' },
        { base: ['-(-alpha/phi+beta*phi-1)', 'alpha-beta/phi-phi', 'alpha*phi+beta+1/phi'], perms: 'cyclic', signs: 'even' }
      ],
      expect: { vertices: 60, edges: 150, faces: 92 }
    }
  ]
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SOLIDS_DATA;
}
