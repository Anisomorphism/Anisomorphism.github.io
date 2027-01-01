// Incompressible flow on a grid: carry the velocity along itself, add vorticity confinement,
// then subtract the gradient of a pressure that makes the result divergence free.
// Velocities are in window heights per second.

import { createPass, createPair, createTarget } from './gl.js';

const neighbours = `
    vec4 at( sampler2D map, int x, int y ) {
        ivec2 top = textureSize( map, 0 ) - 1;
        return texelFetch( map, clamp( ivec2( gl_FragCoord.xy ) + ivec2( x, y ), ivec2( 0 ), top ), 0 );
    }
`;

export default function create( { gl, width, height } ) {

    const aspect = width / height;
    const grid = shortSide => aspect > 1 ? [ Math.round( shortSide * aspect ), shortSide ] : [ shortSide, Math.round( shortSide / aspect ) ];

    const velocity = createPair( gl, ...grid( 144 ), { float: true } );
    const pressure = createPair( gl, ...grid( 144 ), { float: true, filter: gl.NEAREST } );
    const scratch = createTarget( gl, ...grid( 144 ), { float: true, filter: gl.NEAREST } );
    const dye = createPair( gl, ...grid( Math.min( width, height, 540 ) ), { float: true } );

    const advect = createPass( gl, `
        uniform sampler2D velocity, field;
        uniform float dt, aspect, fade;
        void main() {
            vec2 uv = gl_FragCoord.xy / vec2( textureSize( field, 0 ) );
            vec2 v = texture( velocity, uv ).xy / vec2( aspect, 1.0 );
            vec2 middle = texture( velocity, uv - 0.5 * dt * v ).xy / vec2( aspect, 1.0 );
            color = texture( field, uv - dt * middle ) * fade;
        }` );

    const curl = createPass( gl, `
        uniform sampler2D velocity;
        ${ neighbours }
        void main() {
            color = vec4( 0.5 * ( at( velocity, 1, 0 ).y - at( velocity, -1, 0 ).y - at( velocity, 0, 1 ).x + at( velocity, 0, -1 ).x ) );
        }` );

    const confine = createPass( gl, `
        uniform sampler2D velocity, curl;
        uniform float strength;
        ${ neighbours }
        void main() {
            vec2 slope = vec2( abs( at( curl, 1, 0 ).x ) - abs( at( curl, -1, 0 ).x ), abs( at( curl, 0, 1 ).x ) - abs( at( curl, 0, -1 ).x ) );
            slope /= length( slope ) + 1e-4;
            vec2 v = at( velocity, 0, 0 ).xy + strength * at( curl, 0, 0 ).x * vec2( slope.y, -slope.x );
            color = vec4( clamp( v, -3.0, 3.0 ), 0.0, 1.0 );
        }` );

    const diverge = createPass( gl, `
        uniform sampler2D velocity;
        ${ neighbours }
        void main() {
            color = vec4( 0.5 * ( at( velocity, 1, 0 ).x - at( velocity, -1, 0 ).x + at( velocity, 0, 1 ).y - at( velocity, 0, -1 ).y ) );
        }` );

    const relax = createPass( gl, `
        uniform sampler2D pressure, divergence;
        ${ neighbours }
        void main() {
            color = 0.25 * ( at( pressure, 1, 0 ) + at( pressure, -1, 0 ) + at( pressure, 0, 1 ) + at( pressure, 0, -1 ) - at( divergence, 0, 0 ) );
        }` );

    const project = createPass( gl, `
        uniform sampler2D velocity, pressure;
        ${ neighbours }
        void main() {
            vec2 slope = vec2( at( pressure, 1, 0 ).x - at( pressure, -1, 0 ).x, at( pressure, 0, 1 ).x - at( pressure, 0, -1 ).x );
            color = vec4( at( velocity, 0, 0 ).xy - 0.5 * slope, 0.0, 1.0 );
        }` );

    const splat = createPass( gl, `
        uniform sampler2D field;
        uniform vec2 centre;
        uniform vec3 amount;
        uniform float radius, aspect;
        void main() {
            vec2 uv = gl_FragCoord.xy / vec2( textureSize( field, 0 ) );
            vec2 d = ( uv - centre ) * vec2( aspect, 1.0 ) / radius;
            color = texture( field, uv ) + vec4( amount * exp( -dot( d, d ) ), 0.0 );
        }` );

    const show = createPass( gl, `
        uniform sampler2D dye;
        uniform vec2 size;
        void main() {
            vec3 c = max( texture( dye, gl_FragCoord.xy / size ).rgb, 0.0 );
            c = 1.0 - exp( -1.3 * c );
            color = vec4( c * sqrt( c ) + vec3( 0.0, 0.012, 0.016 ), 1.0 );
        }` );

    function add( pair, centre, amount, radius ) {
        splat( pair.write, { field: pair.read, centre, amount, radius, aspect } );
        pair.swap();
    }

    // Four wandering jets
    const colours = [ [ 1.0, 0.72, 0.34 ], [ 0.16, 0.38, 0.95 ], [ 0.25, 0.75, 0.80 ], [ 0.62, 0.26, 0.12 ] ];
    const jets = colours.map( colour => ( { colour, a: 0.25 + 0.3 * Math.random(), b: 0.25 + 0.3 * Math.random(), c: 6.28 * Math.random(), d: 6.28 * Math.random() } ) );
    const position = ( jet, t ) => [
        0.5 + 0.36 * Math.sin( jet.a * t + jet.c ) + 0.08 * Math.sin( 2.3 * jet.b * t + jet.d ),
        0.5 + 0.34 * Math.sin( jet.b * t + jet.d ) + 0.08 * Math.sin( 2.9 * jet.a * t + jet.c )
    ];

    const pushes = [];

    return {

        pointer( x, y, dx, dy ) { if ( pushes.length < 8 ) pushes.push( [ x, y, dx, dy ] ); },

        step( time, dt ) {

            advect( velocity.write, { velocity: velocity.read, field: velocity.read, dt, aspect, fade: 0.998 } );
            velocity.swap();

            for ( const jet of jets ) {

                const at = position( jet, time ), before = position( jet, time - 0.05 );
                const wobble = 1.1 * Math.sin( 3.1 * time + jet.c );
                const vx = ( at[ 0 ] - before[ 0 ] ) * aspect / 0.05, vy = ( at[ 1 ] - before[ 1 ] ) / 0.05;
                const turned = [ vx * Math.cos( wobble ) - vy * Math.sin( wobble ), vx * Math.sin( wobble ) + vy * Math.cos( wobble ) ];
                add( velocity, at, [ 0.55 * turned[ 0 ], 0.55 * turned[ 1 ], 0 ], 0.035 );
                add( dye, at, jet.colour.map( c => 0.16 * c ), 0.022 );

            }

            for ( const [ x, y, dx, dy ] of pushes.splice( 0 ) ) {

                add( velocity, [ x, y ], [ 5 * dx * aspect, 5 * dy, 0 ], 0.04 );
                add( dye, [ x, y ], [ 0.10, 0.12, 0.13 ], 0.02 );

            }

            curl( scratch, { velocity: velocity.read } );
            confine( velocity.write, { velocity: velocity.read, curl: scratch, strength: 0.28 } );
            velocity.swap();

            diverge( scratch, { velocity: velocity.read } );
            for ( let i = 0; i < 18; i ++ ) { relax( pressure.write, { pressure: pressure.read, divergence: scratch } ); pressure.swap(); }
            project( velocity.write, { velocity: velocity.read, pressure: pressure.read } );
            velocity.swap();

            advect( dye.write, { velocity: velocity.read, field: dye.read, dt, aspect, fade: 0.9945 } );
            dye.swap();

            show( null, { dye: dye.read, size: [ width, height ] } );

        }

    };

}
