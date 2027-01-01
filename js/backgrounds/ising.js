// The Ising model with heat-bath updates. Spins that do not touch each other are updated
// together: two sublattices on the square lattice, three on the triangular one.
//
// Red holds the spin. Green holds a running average of it, which is what gets drawn, so that
// single flips do not flicker.

import { createPass, createPair, random } from './gl.js';

const square = `
    const int sublattices = 2;
    const float temperature = 2.269185; // 2 / ln( 1 + sqrt( 2 ) )

    int sublattice( ivec2 p ) { return ( p.x + p.y ) & 1; }

    float neighbours( ivec2 p ) {
        return spin( p + ivec2( 1, 0 ) ) + spin( p - ivec2( 1, 0 ) ) + spin( p + ivec2( 0, 1 ) ) + spin( p - ivec2( 0, 1 ) );
    }
`;

const hex = `
    const int sublattices = 3;
    const float temperature = 3.640957; // 4 / ln( 3 )

    // Odd rows are shifted right by half a cell
    int sublattice( ivec2 p ) { int q = p.x - ( p.y >> 1 ); return ( ( q - p.y ) % 3 + 3 ) % 3; }

    float neighbours( ivec2 p ) {
        int s = p.y & 1;
        return spin( p + ivec2( 1, 0 ) ) + spin( p - ivec2( 1, 0 ) )
             + spin( p + ivec2( s, 1 ) ) + spin( p + ivec2( s - 1, 1 ) )
             + spin( p + ivec2( s, -1 ) ) + spin( p + ivec2( s - 1, -1 ) );
    }
`;

export default function create( { gl, width, height, scale, options } ) {

    const isHex = options.lattice === 'hex';
    const cell = isHex ? 11 * scale : 1; // width of a cell in canvas pixels

    // The lattice wraps around, so its size must fit the sublattices
    const columns = Math.ceil( width / cell / 6 + ( isHex ? 1 : 0 ) ) * 6;
    const rows = Math.ceil( height / ( isHex ? cell * 0.8660254 : 1 ) / 2 + ( isHex ? 1 : 0 ) ) * 2;
    const state = createPair( gl, columns, rows, { filter: gl.NEAREST } );

    const update = createPass( gl, `
        uniform sampler2D state;
        uniform int time, turn;
        ${ random }

        float spin( ivec2 p ) {
            ivec2 size = textureSize( state, 0 );
            return texelFetch( state, ( p + size ) % size, 0 ).r * 2.0 - 1.0;
        }
        ${ isHex ? hex : square }

        void main() {
            ivec2 p = ivec2( gl_FragCoord.xy );
            vec4 old = texelFetch( state, p, 0 );
            float s = old.r;

            if ( time == 0 ) {
                s = step( 0.5, random( uvec3( p, 12345 + turn ) ).x );
            } else if ( sublattice( p ) == turn ) {
                float up = 1.0 / ( 1.0 + exp( -2.0 * neighbours( p ) / temperature ) );
                s = step( random( uvec3( p, time ) ).x, up );
            }

            color = vec4( s, time == 0 ? s : mix( old.g, s, 0.06 ), 0.0, 1.0 );
        }` );

    const show = createPass( gl, `
        uniform sampler2D state;
        uniform float cell;

        void main() {
            ivec2 p = ivec2( gl_FragCoord.xy );
            float edge = 1.0;

            if ( ${ isHex } ) {
                // The nearest of the cell centres in the two closest rows
                vec2 q = gl_FragCoord.xy / cell;
                float row = floor( q.y / 0.8660254 );
                float best = 9.0, second = 9.0;
                for ( int j = 0; j < 2; j ++ ) for ( int i = 0; i < 2; i ++ ) {
                    float y = row + float( j );
                    float shift = 0.5 * mod( y, 2.0 );
                    float x = floor( q.x - shift ) + float( i );
                    float d = distance( q, vec2( x + shift, y * 0.8660254 ) );
                    if ( d < best ) { second = best; best = d; p = ivec2( int( x ), int( y ) ); } else second = min( second, d );
                }
                edge = 0.45 + 0.55 * smoothstep( 0.0, 0.22, second - best );
                ivec2 size = textureSize( state, 0 );
                p = ( p + size ) % size;
            }

            float m = smoothstep( 0.05, 0.95, texelFetch( state, p, 0 ).g );
            vec3 low = vec3( 0.0, 0.10, 0.13 ), middle = vec3( 0.09, 0.36, 0.38 ), high = vec3( 0.36, 0.62, 0.58 );
            color = vec4( edge * ( m < 0.5 ? mix( low, middle, 2.0 * m ) : mix( middle, high, 2.0 * m - 1.0 ) ), 1.0 );
        }` );

    let time = Math.floor( Math.random() * 1e6 );
    update( state.write, { state: state.read, time: 0, turn: time } );
    state.swap();

    return {
        step() {
            for ( let sweep = 0; sweep < 4; sweep ++ ) {
                for ( let turn = 0; turn < ( isHex ? 3 : 2 ); turn ++ ) {
                    update( state.write, { state: state.read, time: ++ time, turn } );
                    state.swap();
                }
            }
            show( null, { state: state.read, cell } );
        }
    };

}
