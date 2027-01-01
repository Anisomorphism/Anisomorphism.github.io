// Runs plots inside the page. Each <a class="plot"> shows a picture and links to the plotter.
// A click replaces it with the live plot, so nothing heavy loads until someone asks for it.

for ( const link of document.querySelectorAll( 'a.plot' ) ) {

    link.addEventListener( 'click', event => {

        // Leave clicks that open a new tab alone
        if ( event.ctrlKey || event.metaKey || event.shiftKey ) return;
        event.preventDefault();

        const frame = document.createElement( 'iframe' );
        frame.className = 'plot';
        frame.src = link.href + '&embed';
        frame.title = link.querySelector( 'img' )?.alt || 'Interactive plot';
        frame.allow = 'fullscreen';
        link.replaceWith( frame );

    } );

}
