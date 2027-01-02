import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { categories, glslFor } from './function_library.js';
import { createPanel, createFrameTimer, defaultResolution, fitToWindow } from './volume_ui.js';

let renderer, scene, camera;
let mesh;

const frames = createFrameTimer();

const parameters = {
    formula: '',
    n: 3, l: 3, m: 2, k: 1,
    threshold: 0.1,
    opacity: 0.15,
    range: 0.1,
    steps: 100,
    gain: 1,
    autoLevel: false,
    zoom: 1,
    speed: 1,
    resolution: defaultResolution()
};

init();

function init() {

    renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio( parameters.resolution );
    renderer.setAnimationLoop( animate );
    document.body.appendChild( renderer.domElement );

    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera( 60, window.innerWidth / window.innerHeight, 0.1, 100 );
    // z is up, as in the usual conventions for spherical coordinates, and the view is from an angle
    camera.up.set( 0, 0, 1 );
    camera.position.set( 0.8, - 1.45, 0.8 );

    new OrbitControls( camera, renderer.domElement );

    // Sky

    const canvas = document.createElement( 'canvas' );
    canvas.width = 1;
    canvas.height = 32;

    const context = canvas.getContext( '2d' );
    const gradient = context.createLinearGradient( 0, 0, 0, 32 );
    gradient.addColorStop( 0.0, '#014a84' );
    gradient.addColorStop( 0.5, '#0561a0' );
    gradient.addColorStop( 1.0, '#437ab6' );
    // gradient.addColorStop( 0.0, '#842601' );
    // gradient.addColorStop( 0.5, '#0561a0' );
    // gradient.addColorStop( 1.0, '#43b675' );
    context.fillStyle = gradient;
    context.fillRect( 0, 0, 1, 32 );

    const skyMap = new THREE.CanvasTexture( canvas );
    skyMap.colorSpace = THREE.SRGBColorSpace;

    const sky = new THREE.Mesh(
        new THREE.SphereGeometry( 10 ),
        new THREE.MeshBasicMaterial( { map: skyMap, side: THREE.BackSide } )
    );
    sky.rotation.x = Math.PI / 2;
    scene.add( sky );

    // Material

    const vertexShader = /* glsl */`
        in vec3 position;

        uniform mat4 modelMatrix;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        uniform vec3 cameraPos;

        out vec3 vOrigin;
        out vec3 vDirection;

        void main() {
            vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );

            vOrigin = vec3( inverse( modelMatrix ) * vec4( cameraPos, 1.0 ) ).xyz;
            vDirection = position - vOrigin;

            gl_Position = projectionMatrix * mvPosition;
        }
    `;

    // The user's formula as a function of position, with every helper that it calls.
    // Shared by the raymarcher and by the probe that measures the peak magnitude.

    function generateField( customFormula ) {
        return /* glsl */`
            uniform int pn, pl, pm;
            uniform float pk;

            ${ glslFor( customFormula ) }

            vec2 field( vec3 R, float time ) {
                float x = R.x;
                float y = R.y;
                float z = R.z;
                vec2 w = R.xy;              // x + iy
                int n = pn, l = pl, m = pm;
                float k = pk;

                // Cylindrical and spherical coordinates
                float rho = length( w );
                float r = length( R );
                // We use max(r, 0.0001) to prevent a divide-by-zero error at the exact center
                float theta = acos( z / max( r, 0.0001 ) ); // Polar angle: 0 to PI
                float phi = atan( y, x );                   // Azimuthal angle: -PI to PI

                // INJECT THE USER'S vec2 STRING HERE
                return ${ customFormula };
            }
        `;
    }

    function generateFragmentShader( customFormula ) {
        return /* glsl */`
            precision highp float;
            precision highp int;

            in vec3 vOrigin;
            in vec3 vDirection;

            out vec4 color;

            uniform float threshold;
            uniform float range;
            uniform float opacity;
            uniform float steps;
            uniform float frame;
            uniform float extent; // half-width of the box, in the units of x, y and z
            uniform float gain;

            ${ generateField( customFormula ) }

            // Add the HSV helper
            vec3 hsv2rgb(vec3 c) {
                vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
                vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
                return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
            }

            vec2 hitBox( vec3 orig, vec3 dir ) {
                const vec3 box_min = vec3( - 0.5 );
                const vec3 box_max = vec3( 0.5 );
                vec3 inv_dir = 1.0 / dir;
                vec3 tmin_tmp = ( box_min - orig ) * inv_dir;
                vec3 tmax_tmp = ( box_max - orig ) * inv_dir;
                vec3 tmin = min( tmin_tmp, tmax_tmp );
                vec3 tmax = max( tmin_tmp, tmax_tmp );
                float t0 = max( tmin.x, max( tmin.y, tmin.z ) );
                float t1 = min( tmax.x, min( tmax.y, tmax.z ) );
                return vec2( t0, t1 );
            }

            vec4 linearToSRGB( in vec4 value ) {
                return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
            }

            void main(){
                vec3 rayDir = normalize( vDirection );
                vec2 bounds = hitBox( vOrigin, rayDir );

                if ( bounds.x > bounds.y ) discard;
                bounds.x = max( bounds.x, 0.0 );

                vec3 p = vOrigin + bounds.x * rayDir;
                vec3 inc = 1.0 / abs( rayDir );
                float delta = min( inc.x, min( inc.y, inc.z ) );
                delta /= steps;

                p += rayDir * ( 1.0 / 128.0 );

                float time = frame * 0.05;
                vec4 ac = vec4( 0.0, 0.0, 0.0, 0.0 ); // Start completely transparent

                for ( float t = bounds.x; t < bounds.y; t += delta ) {

                    // Sample the volume. Magnitude becomes density, phase becomes hue.
                    vec2 f = field( p * 2.0 * extent, time );
                    float d = length( f ) * gain;

                    // Smoothstep it using your GUI parameters to create nice cutoffs
                    d = smoothstep( threshold - range, threshold + range, d ) * opacity;

                    if ( d > 0.0 && ! isinf( d ) && ! isnan( f.x + f.y ) ) {

                        float hue = atan( f.y, f.x ) / 6.2831853 + 0.5;
                        vec3 domainColor = hsv2rgb( vec3( hue, 1.0, 1.0 ) );

                        // Accumulate color
                        ac.rgb += ( 1.0 - ac.a ) * d * domainColor;
                        ac.a += ( 1.0 - ac.a ) * d;

                        if ( ac.a >= 0.95 ) break;

                    }

                    p += rayDir * delta;
                }

                color = linearToSRGB( ac );
                if ( color.a == 0.0 ) discard;
            }
        `;
    }

    // Evaluates the formula at random points and times, and stores log2 of the magnitude in two bytes
    function generateProbeShader( customFormula ) {
        return /* glsl */`
            precision highp float;
            precision highp int;

            out vec4 color;
            uniform float baseExtent;

            ${ generateField( customFormula ) }

            void main() {
                uvec3 v = uvec3( gl_FragCoord.xy, 7u ) * 1664525u + 1013904223u;
                v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
                v ^= v >> 16u;
                v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
                vec3 random = vec3( v >> 8u ) / 16777216.0;

                float mag = length( field( ( 2.0 * random - 1.0 ) * baseExtent, 60.0 * fract( 7.0 * random.x + 5.0 * random.y ) ) );
                float e = mag > 0.0 && mag < 1e30 ? clamp( ( log2( mag ) + 64.0 ) / 128.0, 0.0, 1.0 ) * 255.0 : 0.0;
                color = vec4( floor( e ) / 255.0, fract( e ), 0.0, 1.0 );
            }
        `;
    }

    const geometry = new THREE.BoxGeometry( 1, 1, 1 );

    // Every formula gets a new material. They share these uniforms.
    const uniforms = {
        cameraPos: { value: new THREE.Vector3() },
        threshold: { value: 0 },
        opacity: { value: 0 },
        range: { value: 0 },
        steps: { value: 0 },
        frame: { value: 0 },
        extent: { value: 12 },
        baseExtent: { value: 12 },
        gain: { value: 1 },
        pn: { value: 0 },
        pl: { value: 0 },
        pm: { value: 0 },
        pk: { value: 0 }
    };

    mesh = new THREE.Mesh( geometry );
    mesh.visible = false;
    scene.add( mesh );

    // --- PROBE ---
    // Measures how large the formula gets, so that 'auto level' can scale the peak to 1

    const probeSize = 128;
    const probeTarget = new THREE.WebGLRenderTarget( probeSize, probeSize, { depthBuffer: false } );
    const probePixels = new Uint8Array( 4 * probeSize * probeSize );
    const probeMesh = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ) );
    probeMesh.frustumCulled = false;
    const probeScene = new THREE.Scene();
    probeScene.add( probeMesh );

    let shaderError = null;
    let peak = 1;

    renderer.debug.onShaderError = ( gl, program, vertex, fragment ) => {
        shaderError = gl.getShaderInfoLog( fragment ) || gl.getProgramInfoLog( program ) || 'The shader did not compile.';
    };

    function measurePeak() {

        renderer.setRenderTarget( probeTarget );
        renderer.render( probeScene, camera );
        renderer.setRenderTarget( null );
        if ( shaderError ) return;

        renderer.readRenderTargetPixels( probeTarget, 0, 0, probeSize, probeSize, probePixels );

        const levels = new Float32Array( probeSize * probeSize );
        for ( let j = 0; j < levels.length; j ++ ) levels[ j ] = probePixels[ 4 * j ] + probePixels[ 4 * j + 1 ] / 255;
        levels.sort();

        // The 99.5th percentile, so that a pole does not count as the peak
        const level = levels[ Math.floor( 0.995 * levels.length ) ];
        peak = level > 0 ? 2 ** ( level / 255 * 128 - 64 ) : 1;

    }

    // --- LINKS ---
    // ?f=torus-knot&n=2&l=5 opens one function with its settings. Add &embed to start with the panel closed.
    // The address follows the controls, so it can be copied from the address bar at any time.

    const slug = name => name.normalize( 'NFKD' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' );
    const linkedParameters = [ 'n', 'l', 'm', 'k', 'threshold', 'range', 'opacity', 'gain', 'zoom', 'steps', 'speed' ];
    const query = new URLSearchParams( window.location.search );
    let settingsOfPreset = {}; // what the linked parameters were when the preset opened
    let addressTimer;

    function updateAddress() {

        // Wait for a pause, because browsers limit how often the address may change
        clearTimeout( addressTimer );
        addressTimer = setTimeout( () => {

            const address = new URLSearchParams();
            if ( preset ) {

                address.set( 'f', slug( preset.name ) );
                for ( const name of linkedParameters ) if ( parameters[ name ] !== settingsOfPreset[ name ] ) address.set( name, + parameters[ name ].toFixed( 3 ) );

            }
            if ( query.has( 'embed' ) ) address.set( 'embed', '' );
            history.replaceState( null, '', address.size ? '?' + address : window.location.pathname );

        }, 400 );

    }

    function applyAddress() {

        for ( const name of linkedParameters ) {

            const value = parseFloat( query.get( name ) );
            const controller = gui.controllersRecursive().find( other => other.property === name );
            if ( ! controller || ! Number.isFinite( value ) ) continue;
            parameters[ name ] = Math.min( Math.max( value, controller._min ), controller._max );
            applyLimits();

        }

        peakIsStale = true;
        updateUniforms();
        gui.controllersRecursive().forEach( controller => controller.updateDisplay() );

    }

    // --- FORMULAS ---

    const defaultRanges = { n: [ 0, 8 ], l: [ 0, 8 ], m: [ - 8, 8 ], k: [ 0.1, 3 ] };

    let preset = null; // null while a typed formula is showing
    let peakIsStale = false;

    // Compiles a formula and shows it. If it does not compile, the current one stays up.
    function setFormula( formula ) {

        // Compile the probe first: it is the smaller of the two shaders, and holds the same formula
        const probeMaterial = new THREE.RawShaderMaterial( {
            glslVersion: THREE.GLSL3,
            uniforms,
            vertexShader: 'in vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
            fragmentShader: generateProbeShader( formula ),
            depthTest: false
        } );

        const previous = probeMesh.material;
        probeMesh.material = probeMaterial;
        shaderError = null;
        measurePeak();

        if ( shaderError ) {

            probeMesh.material = previous;
            probeMaterial.dispose();
            return shaderError;

        }

        previous.dispose();
        mesh.material.dispose();
        mesh.material = new THREE.RawShaderMaterial( {
            glslVersion: THREE.GLSL3,
            uniforms,
            vertexShader,
            fragmentShader: generateFragmentShader( formula ),
            side: THREE.BackSide,
            transparent: true
        } );
        mesh.visible = true;

        parameters.formula = formula;
        return null;

    }

    function showPreset( next ) {

        preset = next;

        for ( const name in next.params ) parameters[ name ] = [ next.params[ name ] ].flat()[ 0 ];
        parameters.threshold = next.threshold ?? 0.3;
        parameters.range = next.range ?? 0.15;
        parameters.autoLevel = next.autoLevel ?? true;
        parameters.gain = 1;
        parameters.zoom = 1;

        updateUniforms();
        showError( setFormula( next.formula ) );
        updateUniforms();

        formulaInput.value = next.formula;
        gui.title( next.name );
        showInfo( next.name, next.math, next.note );
        buildParameterControls();
        settingsOfPreset = { ...parameters };
        for ( const [ other, controller ] of presetControllers ) controller.domElement.classList.toggle( 'selected', other === next );
        gui.controllersRecursive().forEach( controller => controller.updateDisplay() );

    }

    function showTypedFormula() {

        const formula = formulaInput.value.trim().replace( /;+$/, '' );
        if ( formula === parameters.formula ) { showError( null ); return; }

        const error = setFormula( formula );
        showError( error );
        if ( error ) return;

        preset = null;
        gui.title( 'Custom formula' );
        showInfo( 'Custom formula', '', '' );
        buildParameterControls();
        for ( const [ , controller ] of presetControllers ) controller.domElement.classList.remove( 'selected' );
        updateUniforms();

    }

    // --- GUI SETUP ---

    const gui = createPanel( 'Controls' );

    const info = document.createElement( 'div' );
    info.className = 'info';
    gui.$children.appendChild( info );

    function showInfo( name, math, note ) {
        // The presets contain markup. A typed formula never goes through here.
        info.innerHTML = `<b>${ name }</b><span class="math">${ math }</span><div class="note">${ note }</div>`;
    }

    // Sliders for the parameters that the current formula uses

    const parameterFolder = gui.addFolder( 'Parameters' );
    let parameterControllers = {};

    function buildParameterControls() {

        Object.values( parameterControllers ).forEach( controller => controller.destroy() );
        parameterControllers = {};

        for ( const name of [ 'n', 'l', 'm', 'k' ] ) {

            if ( ! new RegExp( `\\b${ name }\\b` ).test( parameters.formula ) ) continue;

            const [ , min = defaultRanges[ name ][ 0 ], max = defaultRanges[ name ][ 1 ], label = name ] = [ preset?.params?.[ name ] ].flat();
            parameterControllers[ name ] = parameterFolder.add( parameters, name, min, max, name === 'k' ? 0.01 : 1 )
                .name( label )
                .onChange( () => { peakIsStale = true; updateUniforms(); } );

        }

        parameterFolder.show( Object.keys( parameterControllers ).length > 0 );
        applyLimits();

    }

    // For example |m| <= l, and l < n in hydrogen
    function applyLimits() {

        if ( ! preset?.limits ) return;

        // Twice, because the range of m depends on l, which the first pass may have changed
        for ( let pass = 0; pass < 2; pass ++ ) {

            const limits = preset.limits( parameters );
            for ( const name in limits ) {

                const [ min, max ] = limits[ name ];
                parameters[ name ] = Math.min( Math.max( parameters[ name ], min ), max );
                parameterControllers[ name ]?.min( min ).max( max ).updateDisplay();

            }

        }

    }

    // Function library: one folder per category, and opening one closes the others

    const libraryFolder = gui.addFolder( 'Function library' );
    const presetControllers = new Map();

    const categoryFolders = categories.map( category => {

        const folder = libraryFolder.addFolder( category.name ).close();

        for ( const entry of category.presets ) {

            const controller = folder.add( { show: () => showPreset( entry ) }, 'show' );
            controller.domElement.classList.add( 'preset' );
            controller.domElement.classList.toggle( 'sum', entry.sum === true );
            controller.$name.innerHTML = `<span>${ entry.name }</span><span class="math">${ entry.math }</span>`;
            presetControllers.set( entry, controller );

        }

        folder.$title.addEventListener( 'click', () => {
            if ( ! folder._closed ) categoryFolders.forEach( other => { if ( other !== folder ) other.close(); } );
        } );

        return folder;

    } );

    // Formula editor. It recompiles on Apply, on Ctrl/Cmd + Enter and when the field loses focus.
    // Recompiling on every single keystroke would freeze the browser.

    const formulaFolder = gui.addFolder( 'Formula' ).close();
    const editor = document.createElement( 'div' );
    editor.className = 'formula';
    editor.innerHTML = `
        <textarea aria-label="GLSL formula" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>
        <div class="error" role="status"></div>
        <div class="help">A GLSL expression of type vec2 (real, imaginary). Use x, y, z, r, rho, theta, phi, time,
        R = vec3(x, y, z), w = x + iy, integers n, l, m and real k, with any function that the library uses.</div>`;
    formulaFolder.$children.appendChild( editor );

    const formulaInput = editor.querySelector( 'textarea' );
    const errorText = editor.querySelector( '.error' );

    formulaInput.addEventListener( 'change', showTypedFormula );
    formulaInput.addEventListener( 'keydown', event => {
        event.stopPropagation();
        if ( event.key === 'Enter' && ( event.ctrlKey || event.metaKey ) ) showTypedFormula();
    } );
    formulaFolder.add( { apply: showTypedFormula }, 'apply' ).name( 'Apply' );

    function showError( log ) {

        // Keep the messages and drop the line numbers, which refer to the generated shader
        const messages = log ? [ ...log.matchAll( /ERROR: \d+:\d+: (.*)/g ) ].map( match => match[ 1 ] ) : [];
        errorText.textContent = log ? ( messages.join( '\n' ) || log ) : '';

    }

    const appearance = gui.addFolder( 'Appearance' ).close();
    appearance.add( parameters, 'threshold', 0, 1, 0.01 ).onChange( updateUniforms );
    appearance.add( parameters, 'range', 0, 1, 0.01 ).onChange( updateUniforms );
    appearance.add( parameters, 'opacity', 0, 1, 0.01 ).onChange( updateUniforms );
    appearance.add( parameters, 'autoLevel' ).name( 'auto level' ).onChange( updateUniforms );
    appearance.add( parameters, 'gain', 0.05, 5, 0.05 ).onChange( updateUniforms );
    appearance.add( parameters, 'zoom', 0.25, 4, 0.01 ).onChange( updateUniforms );
    appearance.add( parameters, 'speed', 0, 3, 0.05 );
    appearance.add( parameters, 'steps', 1, 200, 1 ).onChange( updateUniforms );
    appearance.add( parameters, 'resolution', 0.5, Math.max( 1, window.devicePixelRatio ), 0.05 )
        .onChange( value => renderer.setPixelRatio( value ) );
    appearance.add( { save: saveImage }, 'save' ).name( 'Save image' );

    function saveImage() {

        // Draw first: the canvas is only readable until the browser shows the frame
        renderer.render( scene, camera );
        renderer.domElement.toBlob( blob => {

            const link = document.createElement( 'a' );
            link.href = URL.createObjectURL( blob );
            link.download = ( preset ? slug( preset.name ) : 'custom-formula' ) + '.png';
            link.click();
            setTimeout( () => URL.revokeObjectURL( link.href ), 1000 );

        } );

    }

    function updateUniforms() {

        applyLimits();

        for ( const name of [ 'threshold', 'opacity', 'range', 'steps' ] ) uniforms[ name ].value = parameters[ name ];
        for ( const name of [ 'n', 'l', 'm', 'k' ] ) uniforms[ 'p' + name ].value = parameters[ name ];

        if ( preset ) uniforms.baseExtent.value = typeof preset.extent === 'function' ? preset.extent( parameters ) : preset.extent ?? 12;
        uniforms.extent.value = uniforms.baseExtent.value / parameters.zoom;

        if ( peakIsStale ) { measurePeak(); peakIsStale = false; }
        uniforms.gain.value = parameters.autoLevel ? parameters.gain / peak : parameters.gain;

        updateAddress();

    }

    fitToWindow( renderer, camera, gui );

    const presets = categories.flatMap( category => category.presets );
    const linked = presets.find( entry => slug( entry.name ) === query.get( 'f' ) );
    showPreset( linked ?? presets.find( entry => entry.name === 'Y₃² with decay' ) );
    if ( linked ) applyAddress();
    if ( query.has( 'embed' ) ) gui.close();

}

function animate() {
    mesh.material.uniforms.cameraPos.value.copy( camera.position );
    //mesh.rotation.y = - performance.now() / 7500;

    // This single line now drives the entire animation in the shader!
    mesh.material.uniforms.frame.value += parameters.speed * frames();

    renderer.render( scene, camera );
}
