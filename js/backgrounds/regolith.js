// A cratered surface. Impacts land in random order, and each one erases part of what was there.
// They are spread over the first few seconds, a few milliseconds per frame, so that the page
// stays responsive. After that only the sun moves.

import { createPass, createDataTexture, smoothTexture } from './gl.js';

export default function create( { gl, width, height } ) {

    const W = width, H = height;
    const land = new Float32Array( W * H );

    // Gentle rolling ground
    const waves = Array.from( { length: 5 }, () => {
        const k = ( 0.6 + 4 * Math.random() ) * 2 * Math.PI / 700, angle = 2 * Math.PI * Math.random();
        return [ k * Math.cos( angle ), k * Math.sin( angle ), 2 * Math.PI * Math.random(), 0.085 / k ];
    } );
    for ( let y = 0; y < H; y ++ ) for ( let x = 0; x < W; x ++ ) {
        let sum = 0.3 * ( Math.random() - 0.5 );
        for ( const [ a, b, phase, size ] of waves ) sum += size * Math.sin( a * x + b * y + phase );
        land[ y * W + x ] = sum;
    }

    function impact( cx, cy, radius, freshness ) {

        const reach = 2.4 * radius;
        const x0 = Math.max( 0, Math.ceil( cx - reach ) ), x1 = Math.min( W - 1, Math.floor( cx + reach ) );
        const y0 = Math.max( 0, Math.ceil( cy - reach ) ), y1 = Math.min( H - 1, Math.floor( cy + reach ) );
        if ( x0 > x1 || y0 > y1 ) return;

        // Mean height of the ground that gets excavated
        let mean = 0, count = 0;
        const stride = Math.max( 1, Math.floor( radius / 4 ) );
        for ( let y = y0; y <= y1; y += stride ) for ( let x = x0; x <= x1; x += stride ) {
            if ( ( x - cx ) ** 2 + ( y - cy ) ** 2 < radius * radius ) { mean += land[ y * W + x ]; count ++; }
        }
        mean = count ? mean / count : 0;

        const depth = 0.34 * radius * freshness, rim = 0.075 * radius * freshness;
        const lumps = [ 3, 5, 8 ].map( n => [ n, 2 * Math.PI * Math.random(), 0.035 * Math.random() ] );

        for ( let y = y0; y <= y1; y ++ ) for ( let x = x0; x <= x1; x ++ ) {

            const dx = x - cx, dy = y - cy;
            let r = Math.hypot( dx, dy ) / radius;
            if ( r > 2.4 ) continue;
            if ( radius > 6 ) { const angle = Math.atan2( dy, dx ); for ( const [ n, phase, size ] of lumps ) r *= 1 + size * Math.sin( n * angle + phase ); }

            const i = y * W + x;
            if ( r < 1 ) {
                const floor = Math.max( r * r * ( depth + rim ) - depth, - 0.86 * depth );
                const keep = 0.25 + 0.75 * r ** 6;
                land[ i ] = land[ i ] * keep + mean * ( 1 - keep ) + floor + 0.2 * ( Math.random() - 0.5 );
            } else {
                land[ i ] += rim * r ** - 3.5 * ( 1 - ( r - 1 ) / 1.4 );
            }

        }

    }

    // Cumulative number proportional to 1 / radius^2, from 1.3 pixels up
    const largest = 0.17 * Math.min( W, H );
    let left = Math.round( W * H / 42 );

    function bombard( milliseconds ) {

        const begin = performance.now();
        while ( left > 0 && performance.now() - begin < milliseconds ) {
            left --;
            const radius = Math.min( 1.3 / Math.sqrt( Math.random() + 1e-5 ), largest );
            impact( Math.random() * W, Math.random() * H, radius, 0.25 + 0.75 * Math.random() ** 1.5 );
        }

    }

    const map = createDataTexture( gl, W, H );

    const show = createPass( gl, `
        uniform sampler2D map;
        uniform vec3 sun;
        ${ smoothTexture }

        void main() {
            vec2 p = gl_FragCoord.xy;
            float h = smoothTexture( map, p ).x;
            vec2 slope = 0.5 * vec2( smoothTexture( map, p + vec2( 1, 0 ) ).x - smoothTexture( map, p - vec2( 1, 0 ) ).x,
                                     smoothTexture( map, p + vec2( 0, 1 ) ).x - smoothTexture( map, p - vec2( 0, 1 ) ).x );
            vec3 normal = normalize( vec3( -slope, 1.0 ) );

            // Walk towards the sun and see how far below the ray the ground stays
            float lit = 1.0, t = 1.5;
            vec2 along = normalize( sun.xy );
            float climb = sun.z / length( sun.xy );
            for ( int i = 0; i < 26; i ++ ) {
                float gap = h + 0.15 + climb * t - texelFetch( map, clamp( ivec2( p + along * t ), ivec2( 0 ), textureSize( map, 0 ) - 1 ), 0 ).x;
                lit = min( lit, 0.5 + 14.0 * gap / t );
                if ( lit <= 0.0 ) break;
                t *= 1.19;
            }
            lit = smoothstep( 0.0, 1.0, lit );

            float in_ = max( dot( normal, sun ), 0.0 ), out_ = max( normal.z, 0.05 );
            float light = 2.0 * in_ / ( in_ + out_ ) * lit;
            vec3 c = light * vec3( 0.66, 0.65, 0.61 ) + vec3( 0.010, 0.020, 0.024 );
            color = vec4( sqrt( c ), 1.0 );
        }` );

    return {
        step( time ) {
            if ( left > 0 ) { bombard( 7 ); map.update( land ); }
            const azimuth = 2.4 + 0.02 * time, elevation = 0.24 + 0.09 * Math.sin( 0.07 * time );
            show( null, { map, sun: [ Math.cos( azimuth ) * Math.cos( elevation ), Math.sin( azimuth ) * Math.cos( elevation ), Math.sin( elevation ) ] } );
        }
    };

}
