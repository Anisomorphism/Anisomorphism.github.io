// A small raymarcher for functions from the complex plotter's library

import { createPass } from './gl.js';
import { categories, glslFor } from '../../3d_visualizations/js/function_library.js';

// The names are presets in function_library.js. `peak` is the magnitude that counts as 1,
// and `reach` is the radius of the visible part, in the units of x, y and z.
const choices = [
    { name: 'Rabi: circular states', peak: 0.0241, reach: 15.5 },
    { name: 'Bound state', peak: 0.0048, reach: 42 },
    { name: 'Parabolic (Stark) state', peak: 0.32, reach: 64 },
    { name: 'Torus knot', peak: 0.483, reach: 2.6 },
    { name: 'Laguerre–Gauss', peak: 1.08, reach: 18.5 },
    { name: 'Feynman propagator', peak: 0.28, reach: 16.5 },
    { name: 'Null-vector poles', peak: 2.47, reach: 13 }
];

export default function create( { gl, width, height, options } ) {

    const choice = choices.find( c => c.name === options.name ) ?? choices[ Math.floor( Math.random() * choices.length ) ];
    const preset = categories.flatMap( category => category.presets ).find( entry => entry.name === choice.name );
    if ( ! preset ) throw new Error( `"${ choice.name }" is not in the function library.` );

    const p = { n: 0, l: 0, m: 0, k: 1 };
    for ( const name in preset.params ) p[ name ] = [ preset.params[ name ] ].flat()[ 0 ];
    const extent = typeof preset.extent === 'function' ? preset.extent( p ) : preset.extent ?? 12;

    const show = createPass( gl, `
        uniform vec2 size, centre;
        uniform float time, angle, zoom;

        ${ glslFor( preset.formula ) }

        vec2 field( vec3 R ) {
            float x = R.x, y = R.y, z = R.z, k = float( ${ p.k } );
            vec2 w = R.xy;
            int n = ${ p.n }, l = ${ p.l }, m = ${ p.m };
            float rho = length( w ), r = length( R );
            float theta = acos( z / max( r, 0.0001 ) ), phi = atan( y, x );
            return ${ preset.formula };
        }

        void main() {
            vec2 s = ( gl_FragCoord.xy - centre * size ) / min( size.x, size.y ) * zoom;

            // Orbit around the z axis, looking slightly down
            vec3 back = vec3( cos( angle ) * 0.9, sin( angle ) * 0.9, 0.43589 );
            vec3 right = vec3( -sin( angle ), cos( angle ), 0.0 );
            vec3 up = cross( back, right );
            vec3 origin = 1.9 * back;
            vec3 ray = normalize( 1.15 * ( s.x * right + s.y * up ) - back );

            vec3 a = ( -0.5 - origin ) / ray, b = ( 0.5 - origin ) / ray;
            vec3 near = min( a, b ), far = max( a, b );
            float t0 = max( near.x, max( near.y, near.z ) ), t1 = min( far.x, min( far.y, far.z ) );

            vec3 sum = vec3( 0.0 );
            float cover = 0.0;
            const float h = 0.016;
            float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );

            for ( float t = t0 + h * jitter; t < t1; t += h ) {
                vec2 f = field( ( origin + t * ray ) * ${ ( 2 * extent ).toFixed( 4 ) } ) / float( ${ choice.peak } );
                float d = smoothstep( ${ ( ( preset.threshold ?? 0.3 ) - ( preset.range ?? 0.15 ) ).toFixed( 3 ) }, ${ ( ( preset.threshold ?? 0.3 ) + ( preset.range ?? 0.15 ) ).toFixed( 3 ) }, length( f ) ) * 0.085;
                if ( d > 0.0 ) {
                    float hue = atan( f.y, f.x ) / 6.2831853 + 0.5;
                    vec3 c = 0.5 + 0.5 * cos( 6.2831853 * ( hue - vec3( 0.0, 0.3333, 0.6667 ) ) );
                    sum += ( 1.0 - cover ) * d * c * c;
                    cover += ( 1.0 - cover ) * d;
                    if ( cover > 0.98 ) break;
                }
            }

            vec3 ground = mix( vec3( 0.0, 0.035, 0.045 ), vec3( 0.0, 0.012, 0.018 ), length( s ) );
            color = vec4( sqrt( sum + ( 1.0 - cover ) * ground ), 1.0 );
        }` );

    // Beside the text on a wide window, in the open area at the top on a phone.
    // The camera is 1.9 boxes away, and the zoom makes the radius a fixed share of the window.
    const wide = width > height;
    const radius = choice.reach / ( 2 * extent ) / ( 1.9 * 1.15 );
    const zoom = radius / ( wide ? 0.4 : 0.47 );
    const centre = wide ? [ 0.76, 0.5 ] : [ 0.5, 1 - 0.27 * Math.min( 1, 1.9 * width / height ) ];
    const turn = 6.28 * Math.random();

    return {
        step( time ) { show( null, { size: [ width, height ], centre, zoom, time: 1.5 * time, angle: turn + 0.12 * time } ); }
    };

}
