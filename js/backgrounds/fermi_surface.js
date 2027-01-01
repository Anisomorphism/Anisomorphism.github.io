// A simulated constant-energy map, like those from photoemission. Two bands on a hexagonal
// lattice mix with copies of themselves, and the intensity is their broadened spectral function.

import { createPass, random } from './gl.js';

export default function create( { gl, width, height } ) {

    const show = createPass( gl, `
        uniform vec2 size, centre;
        uniform float energy, turn;
        ${ random }

        const float rt3 = 1.7320508;

        // Sum of cos( k . R ) over the six neighbours, in units of the lattice constant
        float first( vec2 k ) { return 2.0 * ( cos( k.x ) + 2.0 * cos( 0.5 * k.x ) * cos( 0.5 * rt3 * k.y ) ); }

        float inner( vec2 k ) { return 0.50 * ( 6.0 - first( k ) ) - 0.55; }   // small ring around the centre
        float outer( vec2 k ) { return 0.40 * ( 6.0 - first( k ) ) - 3.08; }   // hexagons, which break into pockets when they touch

        float peak( float e, float width ) { return width * width / ( e * e + width * width ); }

        void main() {
            float view = 10.0 / min( size.x, size.y );
            vec2 k = ( gl_FragCoord.xy - centre * size ) * view;
            k = mat2( cos( turn ), sin( turn ), -sin( turn ), cos( turn ) ) * k;

            // Uneven intensity from the light's polarisation, which breaks the six-fold symmetry
            float angle = atan( k.y, k.x ), far = length( k );
            float uneven = 0.62 + 0.38 * cos( angle + 1.9 ) * cos( 2.0 * angle - 0.6 );

            float a = inner( k ) - energy, b = outer( k ) - energy;
            float total = 1.15 * peak( a, 0.17 ) * ( 0.75 + 0.25 * uneven );

            // The outer band and its copies, shifted by half a reciprocal vector, repel where they cross
            float coupling = 0.17;
            for ( int i = 0; i < 3; i ++ ) {
                float t = 1.0471976 * float( i ) + 0.5235988;
                float copy = outer( k + 3.6275987 * vec2( cos( t ), sin( t ) ) ) - energy;
                float mean = 0.5 * ( b + copy ), half_ = 0.5 * ( b - copy ), split = sqrt( half_ * half_ + coupling * coupling );
                float share = 0.5 + 0.5 * half_ / split;
                total += 0.40 * uneven * ( share * peak( mean + split, 0.13 ) + ( 1.0 - share ) * peak( mean - split, 0.13 ) );
                total += 0.20 * ( ( 1.0 - share ) * peak( mean + split, 0.15 ) + share * peak( mean - split, 0.15 ) );
            }

            total *= mix( 1.0, 0.62, smoothstep( 3.0, 11.0, far ) );
            total += 0.02 + 0.04 * exp( -far * far / 30.0 );

            // Counting noise, fixed in place, on detector pixels two wide
            vec3 r = random( uvec3( gl_FragCoord.xy / 2.0, 3 ) );
            total += 0.085 * sqrt( total ) * ( r.x + r.y - 1.0 );

            float v = clamp( total, 0.0, 1.25 );
            vec3 c = mix( vec3( 0.004, 0.030, 0.050 ), vec3( 0.05, 0.20, 0.52 ), smoothstep( 0.05, 0.62, v ) );
            c = mix( c, vec3( 0.62, 0.84, 0.98 ), smoothstep( 0.45, 1.25, v ) );
            color = vec4( sqrt( c ), 1.0 );
        }` );

    return {
        step( time ) { show( null, { size: [ width, height ], centre: width > height ? [ 0.7, 0.5 ] : [ 0.5, 0.74 ], energy: 0.33 * Math.sin( 0.22 * time ), turn: 0.15 + 0.004 * time } ); }
    };

}
