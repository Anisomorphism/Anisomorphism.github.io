// Landscape evolution with the stream-power law. The ground rises at a steady rate, and each
// point is cut down in proportion to its slope and to the square root of the area it drains:
//
//     dh/dt = uplift - K sqrt( A ) |slope| + D laplacian( h )
//
// Water follows the steepest way down. Visiting points from the outlets upwards makes an implicit
// step possible in a single sweep (Braun and Willett, 2013), so the time step can be large.
// This part runs on the CPU, once per frame. The shader only lights the height map.

import { createPass, createDataTexture, smoothTexture } from './gl.js';

const uplift = 0.1, K = 0.11, D = 0.05; // per step, with the grid spacing as the unit of length

export default function create( { gl, width, height } ) {

    const spacing = Math.max( width, height ) / 330; // canvas pixels per grid point
    const margin = 8;                                // grid points outside the window
    const W = Math.ceil( width / spacing ) + 2 * margin, H = Math.ceil( height / spacing ) + 2 * margin, N = W * H;

    const land = new Float32Array( N );
    const area = new Float32Array( N );
    const receiver = new Int32Array( N );  // where the water goes next
    const donors = new Uint8Array( N );
    const order = new Int32Array( N );     // upstream points first
    const both = new Float32Array( 2 * N );
    const outlet = new Uint8Array( N );

    // Rivers leave through one long side and one short side, picked at random
    const left = Math.random() < 0.5, bottom = Math.random() < 0.5;
    for ( let y = 0; y < H; y ++ ) outlet[ y * W + ( left ? 0 : W - 1 ) ] = 1;
    for ( let x = 0; x < W; x ++ ) outlet[ ( bottom ? 0 : H - 1 ) * W + x ] = 1;

    // Low random hills to start from, and rock that is harder in some places than others
    const softness = new Float32Array( N );
    const waves = Array.from( { length: 24 }, () => {
        const k = 0.03 + 0.25 * Math.random() ** 2, angle = 2 * Math.PI * Math.random();
        return [ k * Math.cos( angle ), k * Math.sin( angle ), 2 * Math.PI * Math.random(), 0.02 / k ];
    } );
    for ( let y = 0; y < H; y ++ ) for ( let x = 0; x < W; x ++ ) {
        const i = y * W + x;
        let sum = 1.5 + 1.2 * Math.random(), hard = 0;
        for ( const [ a, b, phase, size ] of waves ) { const s = Math.sin( a * x + b * y + phase ); sum += size * s; hard += s; }
        softness[ i ] = K * Math.exp( 0.13 * hard + 0.9 * ( Math.random() - 0.5 ) );
        land[ i ] = outlet[ i ] ? 0 : Math.max( sum, 0.01 );
    }

    const steps = new Int32Array( [ 1, - 1, W, - W, W + 1, W - 1, 1 - W, - W - 1 ] ); // the last four are diagonal

    function evolve() {

        // Steepest way down from each point. A point in a hollow keeps its water.
        donors.fill( 0 );
        for ( let y = 0; y < H; y ++ ) for ( let x = 0; x < W; x ++ ) {

            const i = y * W + x, h = land[ i ];
            let to = i, best = 0;
            if ( x === 0 || y === 0 || x === W - 1 || y === H - 1 ) {
                // The closed sides pass their water inwards
                if ( ! outlet[ i ] ) to = i + ( x === 0 ? 1 : x === W - 1 ? - 1 : 0 ) + ( y === 0 ? W : y === H - 1 ? - W : 0 );
                if ( land[ to ] >= h ) to = i;
            } else for ( let s = 0; s < 8; s ++ ) {
                const j = i + steps[ s ], slope = ( h - land[ j ] ) * ( s < 4 ? 1 : 0.70710678 );
                if ( slope > best ) { best = slope; to = j; }
            }
            receiver[ i ] = to;
            if ( to !== i ) donors[ to ] ++;

        }

        // Order the points so that each one comes after everything upstream of it, and add up the area
        area.fill( 1 );
        let count = 0;
        for ( let i = 0; i < N; i ++ ) if ( donors[ i ] === 0 ) order[ count ++ ] = i;
        for ( let at = 0; at < count; at ++ ) {
            const i = order[ at ], to = receiver[ i ];
            if ( to === i ) continue;
            area[ to ] += area[ i ];
            if ( -- donors[ to ] === 0 ) order[ count ++ ] = to;
        }

        // Cut, from the outlets upwards
        for ( let at = count - 1; at >= 0; at -- ) {
            const i = order[ at ], to = receiver[ i ];
            if ( outlet[ i ] ) continue;
            if ( to === i ) { land[ i ] += uplift; continue; }
            const diagonal = Math.abs( to - i ) !== 1 && Math.abs( to - i ) !== W;
            const f = softness[ i ] * Math.sqrt( area[ i ] ) * ( diagonal ? 0.70710678 : 1 );
            land[ i ] = ( land[ i ] + uplift + f * land[ to ] ) / ( 1 + f );
        }

        // Soil creep rounds the ridges
        for ( let y = 1; y < H - 1; y ++ ) for ( let i = y * W + 1; i < y * W + W - 1; i ++ ) {
            land[ i ] += D * ( land[ i - 1 ] + land[ i + 1 ] + land[ i - W ] + land[ i + W ] - 4 * land[ i ] );
        }

    }

    const map = createDataTexture( gl, W, H, 2 );

    const show = createPass( gl, `
        uniform sampler2D map;
        uniform float spacing, margin;
        ${ smoothTexture }

        void main() {
            vec2 p = gl_FragCoord.xy / spacing + margin;
            vec2 here = smoothTexture( map, p ).xy; // height, log2( area )
            float e = 0.75;
            vec2 slope = vec2( smoothTexture( map, p + vec2( e, 0 ) ).x - smoothTexture( map, p - vec2( e, 0 ) ).x,
                               smoothTexture( map, p + vec2( 0, e ) ).x - smoothTexture( map, p - vec2( 0, e ) ).x ) / ( 2.0 * e );
            vec3 normal = normalize( vec3( -1.7 * slope, 1.0 ) );
            float light = max( dot( normal, normalize( vec3( -0.6, 0.55, 0.62 ) ) ), 0.0 );

            float h = here.x;
            vec3 rock = mix( vec3( 0.05, 0.17, 0.17 ), vec3( 0.24, 0.30, 0.20 ), smoothstep( 0.0, 3.5, h ) );
            rock = mix( rock, vec3( 0.58, 0.44, 0.27 ), smoothstep( 2.5, 8.0, h ) );
            rock = mix( rock, vec3( 0.66, 0.60, 0.48 ), smoothstep( 8.0, 16.0, h ) );

            vec3 c = rock * ( 1.05 * light + 0.16 );
            float stream = smoothstep( 6.5, 10.5, here.y );
            c = mix( c, vec3( 0.06, 0.34, 0.48 ), 0.85 * stream );
            color = vec4( sqrt( c ) * 0.84, 1.0 );
        }` );

    return {
        step() {
            evolve();
            for ( let i = 0; i < N; i ++ ) { both[ 2 * i ] = land[ i ]; both[ 2 * i + 1 ] = Math.log2( area[ i ] ); }
            map.update( both );
            show( null, { map, spacing, margin } );
        }
    };

}
