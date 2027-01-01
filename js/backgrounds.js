// Home page backgrounds.
//
// One is picked at random on each visit and its file is the only one downloaded. It runs at
// low resolution and 30 frames per second for `seconds`, then stops. The last frame stays up
// and costs nothing. It also pauses whenever the tab is hidden.
//
// To add one: write js/backgrounds/<file>.js and add an entry to the list below. The file
// exports a function that receives { gl, width, height, scale, options } and returns
// { step( time, dt ) }, which advances the simulation and draws it. See ising.js for a short one.

const backgrounds = [
    {
        id: 'fluid', name: 'Fluid simulation', file: 'fluid', scale: 0.6, warmup: 90, seconds: 60,
        about: 'Incompressible flow on a grid, with vorticity confinement. Move the pointer to stir it.'
    },
    {
        id: 'ising-square', name: 'Ising model, square lattice', file: 'ising', scale: 1 / 3, warmup: 40, seconds: 45, pixelated: true,
        options: { lattice: 'square' },
        about: 'Spins at the critical temperature T = 2/ln(1 + √2), started from a random state.'
    },
    {
        id: 'ising-hex', name: 'Ising model, hexagonal cells', file: 'ising', scale: 1, warmup: 30, seconds: 45,
        options: { lattice: 'hex' },
        about: 'The same model with six neighbours per spin (the triangular lattice), at T = 4/ln 3.'
    },
    {
        id: 'erosion', name: 'Erosion', file: 'erosion', scale: 0.75, warmup: 30, seconds: 45,
        about: 'Land rises steadily while rivers cut into it, faster where they are steeper and drain a larger area.'
    },
    {
        id: 'regolith', name: 'Lunar regolith', file: 'regolith', scale: 0.75, warmup: 25, seconds: 45,
        about: 'Impacts in random order with a power-law size distribution, lit by a low sun with the Lommel-Seeliger law.'
    },
    {
        id: 'chip-layout', name: 'Chip layout', file: 'chip_layout', context: '2d', scale: 1.5, warmup: 1, seconds: 90,
        about: 'Standard cells and memories, wired by Lee’s maze router on two metal layers. For each net the search spreads from the marked pins until it reaches the next one.'
    },
    {
        id: 'die', name: 'Delidded chip', file: 'die', scale: 1, warmup: 1, seconds: 45,
        about: 'A generated floorplan in reflected light. The colours come from interference in the oxide layers and from diffraction by the memory arrays.'
    },
    {
        id: 'fermi-surface', name: 'Fermi surface', file: 'fermi_surface', scale: 0.6, warmup: 1, seconds: 45,
        about: 'A simulated photoemission map of a tight-binding model on a hexagonal lattice, swept in energy through the point where the bands touch.'
    },
    {
        id: 'aberration', name: 'Chromatic aberration', file: 'aberration', scale: 0.8, warmup: 1, seconds: 45,
        about: 'Glass spheres over a lattice, traced at 16 wavelengths with an exaggerated dispersion.'
    },
    {
        id: 'wavefunctions', name: 'Wavefunctions', file: 'wavefunctions', scale: 0.45, warmup: 1, seconds: 45,
        about: 'Functions from the complex plotter. Hue is the phase.'
    }
];

const frameTime = 1000 / 30;
const reducedMotion = window.matchMedia( '(prefers-reduced-motion: reduce)' );

const nameText = document.querySelector( '#background-name' );
const playButton = document.querySelector( '#background-play' );
const nextButton = document.querySelector( '#background-next' );
const list = document.querySelector( '#background-list' );
const listSection = document.querySelector( '#backgrounds' );

let current = null;
let attempt = 0; // counts calls to show(), so that a slow download cannot replace a newer choice

// --- Running one background ---

async function show( entry, failed = [] ) {

    const id = ++ attempt;

    try {

        const { default: create } = await import( `./backgrounds/${ entry.file }.js` );
        if ( id !== attempt ) return;
        stop();
        start( entry, create );

    } catch ( error ) {

        // For example WebGL 2 is missing. Try another, and after that keep the plain colour.
        console.warn( `Background "${ entry.name }" could not start.`, error );
        if ( id !== attempt ) return;
        failed = [ ...failed, entry ];
        const rest = backgrounds.filter( other => ! failed.includes( other ) );
        if ( rest.length ) show( pick( rest ), failed );

    }

}

function start( entry, create ) {

    const canvas = document.createElement( 'canvas' );
    canvas.className = 'background';
    canvas.setAttribute( 'aria-hidden', 'true' );
    canvas.style.imageRendering = entry.pixelated ? 'pixelated' : 'auto';

    // Capped, so that a very large window does not cost more than a laptop screen
    const longest = Math.max( window.innerWidth, window.innerHeight );
    const scale = Math.min( entry.scale, 2200 * Math.min( entry.scale, 1 ) / longest );
    const width = canvas.width = Math.ceil( window.innerWidth * scale );
    const height = canvas.height = Math.ceil( window.innerHeight * scale );

    const shared = { width, height, scale, options: entry.options ?? {} };

    if ( entry.context === '2d' ) {

        shared.context = canvas.getContext( '2d' );

    } else {

        shared.gl = canvas.getContext( 'webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' } );
        if ( ! shared.gl ) throw new Error( 'WebGL 2 is not available.' );

    }

    current = {
        entry, create, canvas, gl: shared.gl, scene: create( shared ),
        time: 0, until: 0, last: 0, request: 0, warmup: entry.warmup,
        size: [ window.innerWidth, window.innerHeight ]
    };

    document.body.prepend( canvas );
    canvas.addEventListener( 'webglcontextlost', () => { if ( current?.canvas === canvas ) show( entry ); } );

    nameText.textContent = entry.name;
    for ( const link of list.querySelectorAll( 'a' ) ) link.toggleAttribute( 'aria-current', link.hash === '#' + entry.id );
    remember( entry.id );

    // With reduced motion, prepare one still picture
    if ( reducedMotion.matches ) { current.warmup = Math.max( entry.warmup, 150 ); current.until = 0; }
    else current.until = entry.seconds;

    play();

}

function stop() {

    if ( ! current ) return;
    cancelAnimationFrame( current.request );
    current.canvas.remove();
    const gl = current.gl;
    current = null;
    gl?.getExtension( 'WEBGL_lose_context' )?.loseContext();

}

// Some backgrounds say what they are doing, such as "net 12/90"
function describe() {

    const status = current.scene.status?.();
    const text = current.entry.name + ( status ? ': ' + status : '' );
    if ( nameText.textContent !== text ) nameText.textContent = text;

}

function running() { return current.warmup > 0 || current.time < current.until; }

function play() {

    cancelAnimationFrame( current.request );
    current.last = performance.now();
    if ( running() && ! document.hidden ) current.request = requestAnimationFrame( tick );
    playButton.textContent = current.time < current.until ? 'pause' : 'play';

}

function tick( now ) {

    if ( now - current.last > frameTime - 4 ) {

        current.last = now;

        if ( current.warmup > 0 ) {

            // Get past the dull opening behind a hidden canvas, a few steps per frame
            const begin = performance.now();
            while ( current.warmup > 0 && performance.now() - begin < 12 ) { current.scene.step( current.time, 1 / 30 ); current.warmup --; current.time += 1 / 30; }
            if ( current.warmup <= 0 ) { current.until += current.until > 0 ? current.time : 0; current.canvas.classList.add( 'ready' ); }

        } else {

            current.time += 1 / 30;
            current.scene.step( current.time, 1 / 30 );
            if ( current.scene.finished?.() ) current.until = 0;
            describe();

        }

    }

    if ( running() ) current.request = requestAnimationFrame( tick );
    else playButton.textContent = 'play';

}

document.addEventListener( 'visibilitychange', () => { if ( current ) play(); } );

// The canvas stretches to cover small changes, such as a phone hiding its address bar.
// Turning the phone or resizing the window a lot starts the same background again.
let resizeTimer;
window.addEventListener( 'resize', () => {

    clearTimeout( resizeTimer );
    resizeTimer = setTimeout( () => {

        if ( ! current ) return;
        const [ width, height ] = current.size;
        if ( Math.abs( window.innerWidth / width - 1 ) > 0.2 || Math.abs( window.innerHeight / height - 1 ) > 0.3 ) show( current.entry );

    }, 300 );

} );

let pointer = null;
window.addEventListener( 'pointermove', event => {

    const at = [ event.clientX / window.innerWidth, 1 - event.clientY / window.innerHeight ];
    if ( pointer && current && running() ) current.scene.pointer?.( at[ 0 ], at[ 1 ], at[ 0 ] - pointer[ 0 ], at[ 1 ] - pointer[ 1 ] );
    pointer = at;

}, { passive: true } );

// --- Choosing ---

function pick( from ) { return from[ Math.floor( Math.random() * from.length ) ]; }

function remember( id ) { try { localStorage.setItem( 'background', id ); } catch { /* private browsing */ } }

function previous() { try { return localStorage.getItem( 'background' ); } catch { return null; } }

function named( hash ) { return backgrounds.find( entry => '#' + entry.id === hash ); }

playButton.addEventListener( 'click', () => {

    if ( ! current ) return;
    current.until = current.time < current.until ? 0 : current.time + current.entry.seconds;
    play();

} );

nextButton.addEventListener( 'click', () => {

    const index = backgrounds.indexOf( current?.entry );
    const next = backgrounds[ ( index + 1 ) % backgrounds.length ];
    history.replaceState( null, '', '#' + next.id );
    show( next );

} );

// index.html#erosion opens with the erosion background, and #backgrounds opens the list

for ( const entry of backgrounds ) {

    const item = document.createElement( 'li' );
    const link = document.createElement( 'a' );
    link.href = '#' + entry.id;
    link.textContent = entry.name;
    item.append( link, ' : ' + entry.about );
    list.append( item );

}

function readAddress() {

    if ( location.hash === '#backgrounds' ) listSection.querySelector( 'details' ).open = true;
    return named( location.hash );

}

window.addEventListener( 'hashchange', () => { const entry = readAddress(); if ( entry ) show( entry ); } );

// A click on the link for the list should open it even when the address already ends in #backgrounds
document.querySelector( '#background-bar a' ).addEventListener( 'click', () => { listSection.querySelector( 'details' ).open = true; } );

document.querySelector( '#background-bar' ).hidden = false;
listSection.hidden = false;

const last = previous();
show( readAddress() ?? pick( backgrounds.filter( entry => entry.id !== last ) ) );
