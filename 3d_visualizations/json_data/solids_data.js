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

var SOLIDS_DATA = {

  constants: {
    // Extra named constants visible to the expression parser, on top of
    // the built-ins. Handy for Archimedean coordinates that are easier
    // to read with a name attached.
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
    }
  ]
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SOLIDS_DATA;
}
