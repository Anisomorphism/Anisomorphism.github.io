// A delidded chip. A floorplan is generated once, as a picture of material properties:
//
//     red     thickness of the oxide on top, which sets the interference colour
//     green   how much metal shows
//     blue    direction and strength of fine regular lines, which diffract light
//     alpha   brightness
//
// The shader then lights it from a direction that slowly changes.

import { createPass } from './gl.js';

const between = ( a, b ) => a + Math.floor( Math.random() * ( b - a + 1 ) );

export default function create( { gl, width: W, height: H } ) {

    const data = new Uint8Array( 4 * W * H );

    function rect( x, y, w, h, thickness, metal, lines, light ) {
        const x0 = Math.max( 0, Math.round( x ) ), x1 = Math.min( W, Math.round( x + w ) );
        const y0 = Math.max( 0, Math.round( y ) ), y1 = Math.min( H, Math.round( y + h ) );
        for ( let j = y0; j < y1; j ++ ) for ( let i = x0; i < x1; i ++ ) {
            const at = 4 * ( j * W + i );
            data[ at ] = thickness; data[ at + 1 ] = metal; data[ at + 2 ] = lines; data[ at + 3 ] = light;
        }
    }

    // --- Blocks ---

    const house = between( 110, 190 ); // the same process gives the whole die a common colour
    const around = spread => Math.max( 20, Math.min( 250, house + between( - spread, spread ) ) );
    const upright = 110, level = 220; // values of `lines`

    function memory( x, y, w, h ) {

        const base = around( 40 ), tall = h > w, lines = Math.random() < 0.5 ? upright : level;
        rect( x, y, w, h, base - 50, 30, 0, 70 );
        const a = between( 22, 46 ), b = between( 14, 30 );
        const columns = Math.max( 1, Math.round( w / ( tall ? b : a ) ) ), rows = Math.max( 1, Math.round( h / ( tall ? a : b ) ) );
        const cw = w / columns, ch = h / rows;
        for ( let j = 0; j < rows; j ++ ) for ( let i = 0; i < columns; i ++ ) {
            const u = x + i * cw + 1, v = y + j * ch + 1;
            rect( u, v, cw - 2, ch - 2, base + between( - 4, 4 ), 24, lines, 150 );
            for ( let s = 4; s < ( lines === upright ? cw : ch ) - 3; s += 4 ) {
                if ( lines === upright ) rect( u + s, v, 1, ch - 2, base + 16, 50, lines, 190 ); else rect( u, v + s, cw - 2, 1, base + 16, 50, lines, 190 );
            }
        }
        if ( tall ) rect( x + w / 2 - 2, y, 4, h, base + 50, 110, 0, 130 ); else rect( x, y + h / 2 - 2, w, 4, base + 50, 110, 0, 130 );

    }

    function logic( x, y, w, h ) {

        // Modules placed together by the tools show up as patches with ragged edges
        const base = around( 30 );
        const seeds = Array.from( { length: Math.max( 3, Math.round( w * h / 4200 ) ) }, () => [ x + w * Math.random(), y + h * Math.random(), base + between( - 15, 15 ), between( 70, 150 ) ] );
        for ( let j = Math.floor( y ); j < y + h; j += 2 ) {

            for ( let i = Math.floor( x ); i < x + w; ) {
                const run = between( 1, 5 );
                let best = 1e9, seed = seeds[ 0 ];
                const jx = i + 26 * ( Math.random() - 0.5 ), jy = j + 26 * ( Math.random() - 0.5 );
                for ( const s of seeds ) { const d = ( s[ 0 ] - jx ) ** 2 + ( s[ 1 ] - jy ) ** 2; if ( d < best ) { best = d; seed = s; } }
                rect( i, j, Math.min( run, x + w - i ), 2, seed[ 2 ] + between( - 9, 9 ), Math.random() < 0.12 ? 140 : 34, 0, seed[ 3 ] + between( - 44, 44 ) );
                i += run;
            }

        }

    }

    function datapath( x, y, w, h ) {

        const base = around( 30 ), slice = between( 5, 9 );
        for ( let i = 0; i < w; i += slice ) for ( let j = 0; j < h; j += 3 ) {
            const k = Math.sin( 12.9898 * j + 7.1 * base ) * 43758.5453 % 1;
            rect( x + i, y + j, Math.min( slice - 1, w - i ), 3, base + 26 * k, 40 + 60 * ( Math.abs( k ) > 0.7 ), 0, 110 + 50 * k );
        }

    }

    let spirals = 2;

    function analogue( x, y, w, h ) {

        const base = around( 36 );
        rect( x, y, w, h, base, 26, 0, 90 );
        for ( let n = w * h / 320; n > 0; n -- ) {
            const a = between( 4, 18 ), b = between( 4, 18 );
            const u = x + 2 + Math.random() * Math.max( w - a - 4, 1 ), v = y + 2 + Math.random() * Math.max( h - b - 4, 1 );
            rect( u, v, a, b, base + between( - 60, 40 ), between( 20, 160 ), 0, between( 90, 190 ) );
            if ( Math.random() < 0.5 ) for ( let s = 1; s < b; s += 2 ) rect( u + 1, v + s, a - 2, 1, base - 40, 40, 0, 80 );
        }
        // A square spiral inductor
        const size = Math.min( w, h ) * 0.7;
        if ( size > 34 && spirals -- > 0 ) for ( let s = 0; s < size / 2 - 9; s += 5 ) {
            const u = x + w / 2 - size / 2 + s, v = y + h / 2 - size / 2 + s, d = size - 2 * s;
            for ( const r of [ [ u, v, d, 3 ], [ u, v + d - 3, d, 3 ], [ u, v, 3, d ], [ u + d - 3, v + 5, 3, d - 5 ] ] ) rect( ...r, 200, 230, 0, 210 );
        }

    }

    function block( x, y, w, h ) {
        const kind = Math.random(), slim = Math.max( w / h, h / w );
        if ( kind < 0.38 ) memory( x, y, w, h );
        else if ( kind < 0.80 || slim > 3 ) logic( x, y, w, h );
        else if ( kind < 0.92 ) datapath( x, y, w, h );
        else analogue( x, y, w, h );
    }

    // Cut the die into blocks, with channels full of parallel wires in between
    function divide( x, y, w, h, depth ) {

        const small = Math.min( W, H ) * 0.13;
        if ( depth > 7 || ( w < 2 * small && h < 2 * small ) || ( depth > 2 && Math.random() < 0.10 && w * h < W * H / 14 ) ) { block( x, y, w, h ); return; }
        const gap = depth < 2 ? between( 8, 14 ) : between( 3, 6 ), share = 0.32 + 0.36 * Math.random(), tint = around( 30 );
        const wide = w > h * ( 0.8 + 0.4 * Math.random() );
        const at = Math.round( ( wide ? w : h ) * share );
        if ( wide ) {
            divide( x, y, at, h, depth + 1 ); divide( x + at + gap, y, w - at - gap, h, depth + 1 );
            for ( let s = 0; s < gap; s ++ ) rect( x + at + s, y, 1, h, tint, s % 2 ? 190 : 20, 0, s % 2 ? 170 : 60 );
        } else {
            divide( x, y, w, at, depth + 1 ); divide( x, y + at + gap, w, h - at - gap, depth + 1 );
            for ( let s = 0; s < gap; s ++ ) rect( x, y + at + s, w, 1, tint, s % 2 ? 190 : 20, 0, s % 2 ? 170 : 60 );
        }

    }

    // --- Package, pad ring and core ---

    const edge = Math.round( 0.035 * Math.min( W, H ) ), pad = Math.max( 7, Math.round( 0.013 * Math.min( W, H ) ) ), ring = edge + 2 * pad + 8;
    rect( 0, 0, W, H, 0, 0, 0, 12 );
    rect( edge, edge, W - 2 * edge, H - 2 * edge, 40, 20, 0, 70 );
    rect( edge + 2, edge + 2, W - 2 * edge - 4, H - 2 * edge - 4, 150, 40, 0, 60 );
    divide( ring, ring, W - 2 * ring, H - 2 * ring, 0 );

    for ( const horizontal of [ true, false ] ) {
        const long = horizontal ? W : H, short = horizontal ? H : W;
        for ( let s = ring; s < long - ring - pad; s += Math.round( 1.75 * pad ) ) for ( const far of [ false, true ] ) {
            const t = far ? short - edge - pad - 4 : edge + 4, lead = far ? short - edge + 3 : 0;
            const place = ( a, b, u, v, ...rest ) => horizontal ? rect( a, b, u, v, ...rest ) : rect( b, a, v, u, ...rest );
            place( s, t, pad, pad, 130, 245, 0, 215 );                                                 // the pad
            place( s + 1, far ? t - pad - 1 : t + pad + 1, pad - 2, pad, 90, 90, 0, 120 );             // its driver
            place( s + pad / 2 - 1, lead, 2, edge - 3, 130, 235, 0, 150 );                             // the wire to the package
        }
    }

    // The supply grid on the top metal layer
    const pitch = Math.round( 0.052 * Math.min( W, H ) );
    const shade = ( i, j ) => { const at = 4 * ( j * W + i ); data[ at + 1 ] = Math.max( data[ at + 1 ], 150 ); data[ at + 3 ] = Math.min( 255, data[ at + 3 ] + 30 ); };
    for ( let x = ring + pitch; x < W - ring; x += pitch ) for ( let j = ring; j < H - ring; j ++ ) shade( x, j );
    for ( let y = ring + pitch; y < H - ring; y += pitch ) for ( let i = ring; i < W - ring; i ++ ) shade( i, y );

    const texture = gl.createTexture();
    gl.bindTexture( gl.TEXTURE_2D, texture );
    gl.texImage2D( gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data );
    for ( const name of [ gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER ] ) gl.texParameteri( gl.TEXTURE_2D, name, gl.NEAREST );

    const show = createPass( gl, `
        uniform sampler2D map;
        uniform vec2 size;
        uniform float time;

        // Colour of one wavelength in nanometres, roughly
        vec3 spectrum( float l ) {
            vec3 d = ( vec3( l ) - vec3( 610.0, 545.0, 455.0 ) ) / vec3( 42.0, 38.0, 30.0 );
            return exp( -d * d );
        }

        void main() {
            vec4 m = texelFetch( map, ivec2( gl_FragCoord.xy ), 0 );
            vec2 p = ( gl_FragCoord.xy - 0.5 * size ) / min( size.x, size.y );

            // Sum of the slopes of the incoming and outgoing rays. It varies across the die because the lamp is close.
            vec2 tilt = 0.42 * vec2( sin( 0.23 * time ), cos( 0.17 * time ) ) + 0.30 * p;
            float tilted = dot( tilt, tilt );
            float facing = 1.0 / sqrt( 1.0 + 0.5 * tilted );

            // Two reflections, from the top and the bottom of the oxide
            float path = 2.0 * 1.46 * mix( 130.0, 620.0, m.r ) * facing;
            vec3 film = 0.5 - 0.5 * cos( 6.2831853 * path / vec3( 610.0, 545.0, 455.0 ) );
            film = mix( vec3( dot( film, vec3( 0.35, 0.5, 0.15 ) ) ), film, 0.72 );
            float glare = exp( -5.0 * dot( tilt - 0.25, tilt - 0.25 ) ); // the lamp seen in the surface
            vec3 c = m.a * ( 0.11 + 0.58 * film * film + 0.24 * glare );

            // Aluminium and copper reflect the lamp directly
            vec3 metal = mix( vec3( 0.72, 0.74, 0.78 ), vec3( 0.95, 0.70, 0.36 ), smoothstep( 0.80, 0.95, m.g ) );
            float shine = exp( -2.2 * tilted );
            c = mix( c, metal * m.a * ( 0.22 + 0.85 * shine ), smoothstep( 0.12, 0.95, m.g ) );

            // Fine lines act as a grating: order n sends the wavelength pitch * slope / n towards the viewer
            if ( m.b > 0.1 ) {
                float slope = abs( m.b < 0.65 ? tilt.x : tilt.y );
                float length_ = 1900.0 * slope;
                vec3 rainbow = spectrum( length_ ) + 0.7 * spectrum( length_ / 2.0 ) + 0.5 * spectrum( length_ / 3.0 );
                c += 0.38 * m.a * rainbow;
            }

            color = vec4( pow( min( 0.95 * c, 1.0 ), vec3( 0.58 ) ), 1.0 );
        }` );

    const start = 30 * Math.random();

    return { step( time ) { show( null, { map: { texture }, size: [ W, H ], time: start + time } ); } };

}
