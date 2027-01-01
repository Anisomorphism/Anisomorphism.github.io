// Chromatic aberration. Each wavelength has its own refractive index (Cauchy's formula), so each
// one sees the lattice behind the glass spheres shifted by a different amount.

import { createPass } from './gl.js';

export default function create( { gl, width, height, scale } ) {

    const show = createPass( gl, `
        uniform vec2 size;
        uniform float time, unit;

        // Rough colour response of the eye, l from 0 (violet) to 1 (red)
        vec3 response( float l ) {
            vec3 d = ( vec3( l ) - vec3( 0.80, 0.50, 0.18 ) ) / vec3( 0.20, 0.18, 0.16 );
            return exp( -d * d ) + vec3( 0.22, 0.0, 0.0 ) * exp( -pow( ( l - 0.02 ) / 0.09, 2.0 ) );
        }

        float line( float x, float w ) { x = abs( fract( x ) - 0.5 ); return smoothstep( w, 0.0, 0.5 - x ); }

        // Three families of lines, and a dot where they cross
        float pattern( vec2 p ) {
            p = mat2( 0.966, 0.259, -0.259, 0.966 ) * p;
            float a = p.x, b = dot( p, vec2( -0.5, 0.8660254 ) ), c = dot( p, vec2( -0.5, -0.8660254 ) );
            float lines = line( a, 0.035 ) + line( b, 0.035 ) + line( c, 0.035 );
            float dots = smoothstep( 2.72, 2.95, cos( 6.2831853 * a ) + cos( 6.2831853 * b ) + cos( 6.2831853 * c ) );
            return 0.45 * lines + 1.6 * dots;
        }

        void main() {
            vec2 p = ( gl_FragCoord.xy - 0.5 * size ) / unit;
            vec2 corner = 0.5 * size / unit;

            // Which sphere covers this pixel, if any
            vec3 lens = vec3( 0.0 );
            vec2 offset = vec2( 0.0 );
            for ( int i = 0; i < 6; i ++ ) {
                float k = float( i );
                float radius = 1.1 + 0.9 * fract( 0.618 * k + 0.35 );
                vec2 centre = corner * vec2( sin( 1.9 * k + 0.05 * time * ( 1.0 + 0.3 * k ) + 0.6 ), cos( 2.7 * k + 0.043 * time * ( 1.5 - 0.15 * k ) ) ) * 0.92;
                vec2 d = ( p - centre ) / radius;
                if ( dot( d, d ) < 1.0 && radius > lens.z ) { lens = vec3( centre, radius ); offset = d; }
            }

            vec3 sum = vec3( 0.0 ), weight = vec3( 0.0 );
            float rim = 0.0;
            float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );

            for ( int i = 0; i < 16; i ++ ) {
                float l = ( float( i ) + jitter ) / 16.0;
                float wavelength = mix( 0.40, 0.68, l );                          // micrometres
                float index = 1.38 + 0.045 / ( wavelength * wavelength );         // several times more dispersion than glass
                vec2 q = p * ( 1.0 + 0.012 * ( l - 0.5 ) * dot( p, p ) / 6.0 );   // a little lateral colour everywhere

                if ( lens.z > 0.0 ) {
                    // Refract at the front surface, cross the sphere, refract at the back, and land on the plane behind it
                    vec3 n = vec3( offset, sqrt( max( 1.0 - dot( offset, offset ), 0.0 ) ) );
                    vec3 inside = refract( vec3( 0, 0, -1 ), n, 1.0 / index );
                    vec3 exit = n - 2.0 * dot( n, inside ) * inside;
                    vec3 outside = refract( inside, -exit, index );
                    rim = 1.0 - n.z;
                    float travel = ( exit.z + 1.5 ) / max( -outside.z, 0.15 );
                    q = lens.xy + lens.z * ( exit.xy + outside.xy * travel );
                }

                vec3 r = response( l );
                sum += r * pattern( 1.9 * q + vec2( 0.02 * time, 0.0 ) );
                weight += r;
            }

            vec3 c = sum / weight;
            if ( lens.z > 0.0 ) c = c * ( 1.15 - 0.8 * pow( rim, 3.0 ) ) + vec3( 0.25, 0.42, 0.46 ) * pow( rim, 4.0 );
            else c *= 0.34;
            c += vec3( 0.0, 0.035, 0.045 );
            color = vec4( pow( min( c, 1.0 ), vec3( 0.62 ) ), 1.0 );
        }` );

    const unit = scale * Math.max( 95, Math.min( width, height ) / scale / 7 );
    const start = 100 * Math.random();

    return { step( time ) { show( null, { size: [ width, height ], time: start + time, unit } ); } };

}
