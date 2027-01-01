// A few WebGL 2 helpers for the backgrounds. Every pass draws one triangle that covers the target.

const vertexSource = `#version 300 es
    void main() {
        gl_Position = vec4( vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4.0 - 1.0, 0.0, 1.0 );
    }`;

const header = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    out vec4 color;
`;

function compile( gl, type, source ) {

    const shader = gl.createShader( type );
    gl.shaderSource( shader, source );
    gl.compileShader( shader );
    if ( ! gl.getShaderParameter( shader, gl.COMPILE_STATUS ) ) throw new Error( gl.getShaderInfoLog( shader ) || 'The WebGL context was lost.' );
    return shader;

}

// Returns draw( target, { name: value } ). A target of null is the canvas.
export function createPass( gl, fragmentSource ) {

    const program = gl.createProgram();
    gl.attachShader( program, compile( gl, gl.VERTEX_SHADER, vertexSource ) );
    gl.attachShader( program, compile( gl, gl.FRAGMENT_SHADER, header + fragmentSource ) );
    gl.linkProgram( program );
    if ( ! gl.getProgramParameter( program, gl.LINK_STATUS ) ) throw new Error( gl.getProgramInfoLog( program ) );

    const uniforms = {};
    for ( let i = 0; i < gl.getProgramParameter( program, gl.ACTIVE_UNIFORMS ); i ++ ) {

        const { name, type } = gl.getActiveUniform( program, i );
        uniforms[ name ] = { type, location: gl.getUniformLocation( program, name ) };

    }

    return function draw( target, values = {} ) {

        gl.useProgram( program );
        gl.bindFramebuffer( gl.FRAMEBUFFER, target ? target.framebuffer : null );
        gl.viewport( 0, 0, target ? target.width : gl.drawingBufferWidth, target ? target.height : gl.drawingBufferHeight );

        let unit = 0;
        for ( const name in values ) {

            if ( ! uniforms[ name ] ) continue;
            const { type, location } = uniforms[ name ];
            const value = values[ name ];

            if ( type === gl.SAMPLER_2D ) {

                gl.activeTexture( gl.TEXTURE0 + unit );
                gl.bindTexture( gl.TEXTURE_2D, value.texture );
                gl.uniform1i( location, unit ++ );

            }
            else if ( type === gl.FLOAT ) gl.uniform1f( location, value );
            else if ( type === gl.INT ) gl.uniform1i( location, value );
            else if ( type === gl.FLOAT_VEC2 ) gl.uniform2fv( location, value );
            else if ( type === gl.FLOAT_VEC3 ) gl.uniform3fv( location, value );
            else if ( type === gl.FLOAT_VEC4 ) gl.uniform4fv( location, value );

        }

        gl.drawArrays( gl.TRIANGLES, 0, 3 );

    };

}

// A texture that can be drawn into. `float` stores 16-bit floats instead of bytes.
export function createTarget( gl, width, height, { float = false, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {} ) {

    if ( float && ! gl.getExtension( 'EXT_color_buffer_float' ) && ! gl.getExtension( 'EXT_color_buffer_half_float' ) ) {

        throw new Error( 'Float textures cannot be drawn into here.' );

    }

    const texture = gl.createTexture();
    gl.bindTexture( gl.TEXTURE_2D, texture );
    gl.texImage2D( gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null );
    gl.texParameteri( gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter );
    gl.texParameteri( gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter );
    gl.texParameteri( gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap );
    gl.texParameteri( gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap );

    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer( gl.FRAMEBUFFER, framebuffer );
    gl.framebufferTexture2D( gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0 );
    if ( gl.checkFramebufferStatus( gl.FRAMEBUFFER ) !== gl.FRAMEBUFFER_COMPLETE ) throw new Error( 'The framebuffer is not complete.' );
    gl.clearColor( 0, 0, 0, 0 );
    gl.clear( gl.COLOR_BUFFER_BIT );

    return { texture, framebuffer, width, height };

}

// Two targets: read from one, write to the other, then swap
export function createPair( gl, width, height, options ) {

    const pair = { read: createTarget( gl, width, height, options ), write: createTarget( gl, width, height, options ) };
    pair.swap = () => { [ pair.read, pair.write ] = [ pair.write, pair.read ]; };
    return pair;

}

// A texture of 32-bit floats that is filled from a Float32Array, with 1 or 2 numbers per texel.
// These do not interpolate by themselves, so shaders read them with `smoothTexture` below.
export function createDataTexture( gl, width, height, channels = 1 ) {

    const internal = channels === 1 ? gl.R32F : gl.RG32F;
    const format = channels === 1 ? gl.RED : gl.RG;
    const texture = gl.createTexture();
    gl.bindTexture( gl.TEXTURE_2D, texture );
    gl.texImage2D( gl.TEXTURE_2D, 0, internal, width, height, 0, format, gl.FLOAT, null );
    for ( const name of [ gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER ] ) gl.texParameteri( gl.TEXTURE_2D, name, gl.NEAREST );
    for ( const name of [ gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T ] ) gl.texParameteri( gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE );

    return {
        texture, width, height,
        update( data ) {
            gl.activeTexture( gl.TEXTURE0 );
            gl.bindTexture( gl.TEXTURE_2D, texture );
            gl.texSubImage2D( gl.TEXTURE_2D, 0, 0, 0, width, height, format, gl.FLOAT, data );
        }
    };

}

export const smoothTexture = `
    vec4 smoothTexture( sampler2D map, vec2 p ) { // p in texels
        ivec2 top = textureSize( map, 0 ) - 1;
        p -= 0.5;
        ivec2 i = ivec2( floor( p ) );
        vec2 f = p - floor( p );
        #define AT( x, y ) texelFetch( map, clamp( i + ivec2( x, y ), ivec2( 0 ), top ), 0 )
        return mix( mix( AT( 0, 0 ), AT( 1, 0 ), f.x ), mix( AT( 0, 1 ), AT( 1, 1 ), f.x ), f.y );
    }
`;

// Well mixed random numbers from integer coordinates (PCG)
export const random = `
    uvec3 pcg( uvec3 v ) {
        v = v * 1664525u + 1013904223u;
        v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
        v ^= v >> 16u;
        v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
        return v;
    }
    vec3 random( uvec3 v ) { return vec3( pcg( v ) >> 8u ) / 16777216.0; }
`;
