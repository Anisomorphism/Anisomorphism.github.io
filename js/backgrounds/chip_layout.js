// A chip layout in the style of a layout editor, drawn layer by layer.
//
// Rows of standard cells and a few memories are placed first. Then Lee's maze router joins the
// pins: for each net a search spreads from the marked pins over two metal layers until it
// reaches the next pin, and the cheapest path back becomes a wire that later nets must avoid.
// Metal 2 prefers to run left and right, metal 3 up and down.

const layers = {
    well:      { line: 'rgba(120,128,190,0.35)', fill: 'rgba(120,128,190,0.10)', pattern: 'sparse' },
    diffusion: { line: '#4f9e58', fill: 'rgba(79,158,88,0.55)', pattern: 'dots' },
    poly:      { line: '#c8503f', fill: 'rgba(200,80,63,0.65)', pattern: 'solid' },
    metal1:    { line: '#3f6fc4', fill: 'rgba(63,111,196,0.75)', pattern: 'down' },
    metal2:    { line: '#f07ae6', fill: 'rgba(240,122,230,0.9)', pattern: 'up' },
    metal3:    { line: '#48e0cf', fill: 'rgba(72,224,207,0.9)', pattern: 'down' }
};
const ground = '#04090d', contact = '#c9ccd6', active = '#fff3b0';

const between = ( a, b ) => a + Math.floor( Math.random() * ( b - a + 1 ) );

export default function create( { context, width, height, scale } ) {

    const track = Math.round( 7 * scale );                          // distance between wires
    const W = Math.ceil( width / track ), H = Math.ceil( height / track ), N = W * H;
    const used = new Uint8Array( 2 * N );                           // one entry per grid point and metal layer
    const middle = i => ( i + 0.5 ) * track;

    const sheet = () => {
        const canvas = document.createElement( 'canvas' );
        canvas.width = width; canvas.height = height;
        return canvas.getContext( '2d' );
    };
    const cells = sheet(), lower = sheet(), upper = sheet(), search = sheet();
    cells.fillStyle = ground;
    cells.fillRect( 0, 0, width, height );

    // --- Fill patterns, as layout editors use to keep overlapping layers readable ---

    function pattern( { fill, pattern: kind } ) {

        if ( kind === 'solid' ) return fill;
        const size = Math.round( ( kind === 'sparse' ? 9 : 4 ) * scale );
        const canvas = document.createElement( 'canvas' );
        canvas.width = canvas.height = size;
        const tile = canvas.getContext( '2d' );
        tile.strokeStyle = tile.fillStyle = fill;
        tile.lineWidth = scale * 0.9;
        if ( kind === 'dots' ) tile.fillRect( 0, 0, size / 2, size / 2 );
        else for ( const shift of [ - size, 0, size ] ) {
            tile.beginPath();
            if ( kind === 'up' ) { tile.moveTo( shift - 1, size + 1 ); tile.lineTo( shift + size + 1, - 1 ); }
            else { tile.moveTo( shift - 1, - 1 ); tile.lineTo( shift + size + 1, size + 1 ); }
            tile.stroke();
        }
        return cells.createPattern( canvas, 'repeat' );

    }
    for ( const name in layers ) layers[ name ].style = pattern( layers[ name ] );

    // A rectangle on one layer, in units of tracks
    function shape( target, layer, x, y, w, h ) {
        target.fillStyle = layer.style;
        target.fillRect( x * track, y * track, w * track, h * track );
        target.strokeStyle = layer.line;
        target.lineWidth = 0.7 * scale;
        target.strokeRect( x * track + 0.5, y * track + 0.5, w * track - 1, h * track - 1 );
    }

    function cut( target, x, y, size = 0.42, colour = contact ) {
        target.fillStyle = colour;
        target.fillRect( ( x + 0.5 - size / 2 ) * track, ( y + 0.5 - size / 2 ) * track, size * track, size * track );
    }

    // --- Placement: jobs that draw one cell each, done over the first seconds ---

    const row = 8;      // height of a row of cells
    const jobs = [], pins = [], memories = [];

    for ( let attempt = 0; attempt < 60 && memories.length < Math.max( 2, N / 5500 ); attempt ++ ) {

        const w = between( 16, 34 ), h = row * between( 2, 4 );
        const x = between( 0, W - 8 ), y = row * between( 0, Math.ceil( H / row ) - 2 );
        if ( memories.some( m => x < m.x + m.w + 6 && m.x < x + w + 6 && y < m.y + m.h + row && m.y < y + h + row ) ) continue;
        memories.push( { x, y, w, h } );
        for ( let j = y; j < Math.min( y + h, H ); j ++ ) for ( let i = x; i < Math.min( x + w, W ); i ++ ) used[ j * W + i ] = used[ N + j * W + i ] = 1;
        jobs.push( () => drawMemory( x, y, w, h ) );
        for ( let i = x + 2; i < x + w - 1; i += 3 ) addPin( i, y + h );

    }

    for ( let y = 0; y < H; y += row ) {

        for ( let x = - between( 0, 4 ); x < W; ) {

            const memory = memories.find( m => y < m.y + m.h && m.y < y + row && x < m.x + m.w + 1 && x + 3 > m.x - 1 );
            if ( memory ) { x = memory.x + memory.w + 1; continue; }
            let w = between( 3, 11 );
            const next = memories.find( m => y < m.y + m.h && m.y < y + row && m.x > x );
            if ( next && x + w > next.x - 1 ) w = next.x - 1 - x;
            if ( w < 3 ) { x += Math.max( w, 1 ); continue; }
            const at = x, flip = ( y / row ) % 2 === 1;
            jobs.push( () => drawCell( at, y, w, flip ) );
            for ( let i = at + 1; i < at + w - 1; i += between( 2, 4 ) ) addPin( i, y + between( 3, 5 ) );
            x += w;

        }

    }

    function addPin( x, y ) {
        if ( x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || used[ y * W + x ] ) return;
        pins.push( { x, y } );
    }

    function drawMemory( x, y, w, h ) {

        cells.fillStyle = '#0a1a22';
        cells.fillRect( x * track, y * track, w * track, h * track );
        shape( cells, layers.well, x, y, w, h );
        const half = Math.floor( h / 2 );
        for ( const [ top, tall ] of [ [ y + 0.6, half - 1.1 ], [ y + half + 0.5, h - half - 1.1 ] ] ) {
            for ( let i = x + 2.6; i < x + w - 0.8; i += 0.5 ) { cells.fillStyle = 'rgba(200,80,63,0.55)'; cells.fillRect( i * track, top * track, 0.2 * track, tall * track ); }
            for ( let j = top; j < top + tall - 0.1; j += 0.5 ) { cells.fillStyle = 'rgba(79,158,88,0.50)'; cells.fillRect( ( x + 2.6 ) * track, j * track, ( w - 3.4 ) * track, 0.22 * track ); }
            for ( let i = x + 2.6; i < x + w - 2; i += 4 ) shape( cells, layers.metal1, i, top, 0.45, tall );
        }
        shape( cells, layers.metal1, x + 0.5, y + 0.5, 1.5, h - 1 );
        shape( cells, layers.metal1, x + 2.4, y + half - 0.4, w - 3, 0.8 );

    }

    function drawCell( x, y, w, flip ) {

        const at = ( top, tall ) => flip ? y + row - top - tall : y + top; // alternate rows are upside down and share rails
        shape( cells, layers.well, x, at( 0, 4 ), w, 4 );

        // Transistors: diffusion crossed by gates
        for ( let i = x + 0.4; i < x + w - 1.2; ) {
            const run = Math.min( between( 2, 6 ), x + w - 0.4 - i );
            shape( cells, layers.diffusion, i, at( 1.3, 1.9 ), run - 0.3, 1.9 );
            shape( cells, layers.diffusion, i, at( 5.1, 1.4 ), run - 0.3, 1.4 );
            i += run;
        }
        for ( let i = x + 0.85; i < x + w - 0.5; i += 1 ) if ( Math.random() < 0.86 ) shape( cells, layers.poly, i, at( 0.9, 6.1 ), 0.26, 6.1 );

        // Metal 1: the supply rails and some local wiring
        shape( cells, layers.metal1, x, at( - 0.35, 0.7 ), w, 0.7 );
        shape( cells, layers.metal1, x, at( 7.65, 0.7 ), w, 0.7 );
        for ( let i = x + 0.25; i < x + w - 0.6; i += 1 ) {
            const kind = Math.random();
            if ( kind < 0.25 ) shape( cells, layers.metal1, i, at( 0.2, 2.2 ), 0.5, 2.2 );
            else if ( kind < 0.45 ) shape( cells, layers.metal1, i, at( 5.4, 2.4 ), 0.5, 2.4 );
            else if ( kind < 0.7 ) shape( cells, layers.metal1, i, at( 1.7, 4.4 ), 0.5, 4.4 );
            if ( kind < 0.7 ) { cut( cells, i - 0.25, at( 1.8, 1 ), 0.3 ); cut( cells, i - 0.25, at( 5.3, 1 ), 0.3 ); }
        }

    }

    const cellCount = jobs.length;
    const perFrame = Math.max( 2, cellCount / 75 );
    jobs.sort( () => Math.random() - 0.5 );

    // --- Nets: a pin and one to three others that are not far away ---

    for ( const pin of pins ) used[ pin.y * W + pin.x ] = used[ N + pin.y * W + pin.x ] = 1;
    const distance = ( a, b ) => Math.abs( a.x - b.x ) + Math.abs( a.y - b.y );
    const nets = [], free = new Set( pins ), limit = Math.min( 260, N / 75 );

    for ( const first of [ ...pins ].sort( () => Math.random() - 0.5 ) ) {
        if ( nets.length >= limit ) break;
        if ( ! free.has( first ) ) continue;
        free.delete( first );
        const reach = Math.random() < 0.12 ? 90 : between( 14, 45 );
        const near = [ ...free ].filter( other => { const d = distance( other, first ); return d > 5 && d < reach; } );
        const net = [ first ];
        for ( let extra = Math.random() < 0.6 ? 1 : between( 2, 3 ); extra > 0 && near.length; extra -- ) {
            const [ other ] = near.splice( Math.floor( Math.random() * near.length ), 1 );
            free.delete( other );
            net.push( other );
        }
        if ( net.length > 1 ) nets.push( net );
    }
    const netCount = nets.length;

    // --- The router: Dijkstra with small whole-number costs, so a list per cost replaces a heap ---

    const cost = new Int32Array( 2 * N ), from = new Int32Array( 2 * N );
    let net = null, lists = null, level = 0, targets = null, tree = null, path = null, drawn = 0, hold = 0, dimmed = 0;

    function beginNet() {

        net = nets.shift();
        const [ first, ...others ] = net;
        targets = new Set( others.map( pin => pin.y * W + pin.x ) );
        tree = [ first.y * W + first.x ];
        beginSearch();

    }

    // Each search starts from everything that the net has connected so far
    function beginSearch() {
        cost.fill( 1 << 30 );
        lists = [ [] ]; level = 0;
        for ( const node of tree ) { cost[ node ] = 0; from[ node ] = - 1; lists[ 0 ].push( node ); }
        search.clearRect( 0, 0, width, height );
    }

    function visit( next, price, previous ) {
        if ( price >= cost[ next ] || ( used[ next ] && ! targets.has( next ) ) ) return;
        cost[ next ] = price; from[ next ] = previous;
        ( lists[ price ] ??= [] ).push( next );
    }

    function spread( budget ) {

        while ( budget -- > 0 ) {

            while ( level < lists.length && ! lists[ level ]?.length ) level ++;
            if ( level >= lists.length ) { lists = null; net = null; return; } // boxed in: give up on this net

            const node = lists[ level ].pop();
            if ( cost[ node ] !== level ) continue;
            const top = node >= N, i = node % N, x = i % W, y = ( i - x ) / W;

            if ( targets.has( node ) ) {
                targets.delete( node );
                path = [];
                for ( let n = node; n >= 0; n = from[ n ] ) path.push( n );
                path.reverse();
                lists = null; drawn = 0;
                return;
            }

            search.fillStyle = top ? 'rgba(72,224,207,0.34)' : 'rgba(240,122,230,0.34)';
            search.fillRect( x * track + 1, y * track + 1, track - 2, track - 2 );

            const across = top ? 5 : 1, along = top ? 1 : 5;
            if ( x > 0 ) visit( node - 1, level + across, node );
            if ( x < W - 1 ) visit( node + 1, level + across, node );
            if ( y > 0 ) visit( node - W, level + along, node );
            if ( y < H - 1 ) visit( node + W, level + along, node );
            visit( top ? node - N : node + N, level + 3, node );

        }

    }

    // Turn a finished path into metal: one rectangle per straight run, and a via at each change of layer
    function commit() {

        for ( let a = 0; a < path.length - 1; ) {

            const step = path[ a + 1 ] - path[ a ];
            let b = a + 1;
            while ( b + 1 < path.length && path[ b + 1 ] - path[ b ] === step ) b ++;
            const p = path[ a ] % N, q = path[ b ] % N;
            const x0 = Math.min( p % W, q % W ), x1 = Math.max( p % W, q % W );
            const y0 = Math.min( Math.floor( p / W ), Math.floor( q / W ) ), y1 = Math.max( Math.floor( p / W ), Math.floor( q / W ) );

            if ( Math.abs( step ) === N ) {
                for ( const [ target, layer ] of [ [ lower, layers.metal2 ], [ upper, layers.metal3 ] ] ) shape( target, layer, x0 + 0.17, y0 + 0.17, 0.66, 0.66 );
                cut( upper, x0, y0, 0.34 );
            } else {
                const top = path[ a ] >= N;
                shape( top ? upper : lower, top ? layers.metal3 : layers.metal2, x0 + 0.22, y0 + 0.22, x1 - x0 + 0.56, y1 - y0 + 0.56 );
            }
            a = b;

        }

        for ( const node of path ) { used[ node ] = 1; tree.push( node ); }
        path = null;

    }

    function drawNet( target ) {

        // The pins that belong together
        target.lineWidth = 1.5 * scale;
        target.strokeStyle = active;
        for ( const { x, y } of net ) { target.beginPath(); target.arc( middle( x ), middle( y ), 1.1 * track, 0, 7 ); target.stroke(); }

        // The wire as it grows
        if ( ! path ) return;
        target.lineWidth = 0.5 * track;
        target.lineJoin = 'round';
        target.beginPath();
        for ( let a = 0; a < Math.min( drawn, path.length ); a ++ ) {
            const i = path[ a ] % N;
            target.lineTo( middle( i % W ), middle( Math.floor( i / W ) ) );
        }
        target.stroke();

    }

    return {

        finished() { return ! jobs.length && ! nets.length && ! net; },

        status() {
            if ( jobs.length ) return 'placing cells';
            return nets.length || net ? `net ${ netCount - nets.length }/${ netCount }` : 'routed';
        },

        step() {

            if ( jobs.length ) {

                for ( let i = 0; i < perFrame && jobs.length; i ++ ) jobs.pop()();

            } else if ( dimmed < 12 ) {

                // Fade the cells a little, so that the wires stand out on top of them
                dimmed ++;
                cells.fillStyle = 'rgba(4,9,13,0.035)';
                cells.fillRect( 0, 0, width, height );

            }
            else if ( hold > 0 ) hold --;
            else if ( path ) {

                // Slow enough to follow at first, then faster
                drawn += 4 + 0.5 * ( netCount - nets.length );
                if ( drawn >= path.length ) { commit(); if ( targets.size ) beginSearch(); else { net = null; search.clearRect( 0, 0, width, height ); } }

            }
            else if ( net ) spread( 260 + 30 * ( netCount - nets.length ) );
            else if ( nets.length ) { beginNet(); hold = netCount - nets.length < 12 ? 6 : 0; }

            for ( const layer of [ cells, lower, upper, search ] ) context.drawImage( layer.canvas, 0, 0 );
            if ( net ) drawNet( context );

        }

    };

}
