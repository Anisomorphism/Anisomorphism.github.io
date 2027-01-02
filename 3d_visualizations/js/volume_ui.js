// Shared by the cloud and complex volume pages: a touch-friendly lil-gui panel,
// plus the canvas sizing and framing that go with it.

import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

const phone = window.matchMedia( '(max-width: 600px)' );
const touch = window.matchMedia( '(pointer: coarse)' );

const css = /* css */`
    html, body { margin: 0; height: 100%; overflow: hidden; overscroll-behavior: none; background: #0561a0; }
    canvas { display: block; }

    .volume-ui.root { --width: 300px; }
    .volume-ui .info { padding: 8px var(--padding); line-height: 1.45; }
    .volume-ui .info b { display: block; font-size: 1.15em; }
    .volume-ui .info .math { font-family: Georgia, 'Times New Roman', serif; font-size: 1.25em; }
    .volume-ui .info .note { opacity: 0.75; }
    .volume-ui sup, .volume-ui sub { font-size: 0.72em; line-height: 0; }

    .volume-ui .function button { height: auto; min-height: var(--widget-height); padding: 4px 8px; line-height: 1.35; text-align: left; }
    .volume-ui .preset button { background: transparent; }
    .volume-ui .preset .name { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; white-space: normal; }
    .volume-ui .preset .math { font-family: Georgia, 'Times New Roman', serif; opacity: 0.75; }
    .volume-ui .preset.sum .name span:first-child::after {
        content: 'sum'; margin-left: 7px; padding: 1px 5px; border-radius: 3px;
        background: #24505c; color: #9fe0ec; font-size: 0.8em;
    }
    .volume-ui .preset.selected button { background: var(--focus-color); border-color: var(--number-color); }

    .volume-ui .formula { padding: var(--spacing) var(--padding); }
    .volume-ui .formula textarea {
        display: block; width: 100%; min-height: 96px; resize: vertical; padding: 6px;
        border: 0; border-radius: var(--widget-border-radius); outline: none;
        background: var(--widget-color); color: var(--string-color);
        font: var(--input-font-size) / 1.4 var(--font-family-mono);
        user-select: text; -webkit-user-select: text;
    }
    .volume-ui .formula textarea:focus { background: var(--focus-color); }
    .volume-ui .formula .error { color: #ff8f80; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
    .volume-ui .formula .error:not(:empty) { padding-top: 6px; }
    .volume-ui .formula .help { opacity: 0.75; line-height: 1.5; padding-top: 6px; }

    /* Finger-sized rows. 16px inputs stop iOS zooming the page when one is focused. */
    @media (pointer: coarse) {
        .volume-ui.root, .volume-ui.root .lil-gui {
            --widget-height: 36px; --padding: 10px; --spacing: 7px;
            --font-size: 14px; --input-font-size: 16px; --folder-indent: 8px;
            --slider-knob-width: 4px; --slider-input-min-width: 58px; --slider-input-width: 58px;
            --name-width: 32%; --widget-border-radius: 5px; --checkbox-size: 26px;
        }
        .volume-ui.root { --width: 320px; }
    }

    /* Phones in portrait: a sheet along the bottom edge, with the volume above it. */
    @media (max-width: 600px) {
        .volume-ui.root.autoPlace {
            --width: 100%; top: auto; right: 0; bottom: 0; left: 0; max-height: 52%;
            padding-bottom: env(safe-area-inset-bottom); border-radius: 12px 12px 0 0; overflow: hidden;
        }
        .volume-ui.root > .title { text-align: center; }
        .volume-ui.root > .children { overscroll-behavior: contain; }
    }
`;

export function createPanel( title ) {

    const style = document.createElement( 'style' );
    style.textContent = css;
    document.head.appendChild( style );

    const gui = new GUI( { title } );
    gui.domElement.classList.add( 'volume-ui' );

    // On a phone, start with the volume visible and the panel tucked away
    if ( phone.matches ) gui.close();

    return gui;

}

// Raymarching cost grows with the square of this, and phones report a pixel ratio of 3
export function defaultResolution() {

    return touch.matches ? Math.min( window.devicePixelRatio, 1.25 ) : window.devicePixelRatio;

}

// Keeps the canvas matched to the window and the volume inside the part of it that the
// panel does not cover. Assumes that the camera orbits the origin.
export function fitToWindow( renderer, camera, gui ) {

    let lastFit = 1;

    function update() {

        const width = window.innerWidth;
        const height = window.innerHeight;
        const sheet = phone.matches ? gui.domElement.offsetHeight : 0;

        camera.aspect = width / height;

        // Slide the image up by half the height of the sheet
        camera.setViewOffset( width, height, 0, sheet / 2, width, height );

        // The field of view is vertical, so a narrow window needs the camera further back
        const fit = ( 0.5 + 1 / Math.min( 1, camera.aspect ) ) / 1.5;
        camera.position.multiplyScalar( fit / lastFit );
        lastFit = fit;

    }

    function resize() {

        renderer.setSize( window.innerWidth, window.innerHeight );
        update();

    }

    window.addEventListener( 'resize', resize );
    new ResizeObserver( update ).observe( gui.domElement );
    resize();

}

// Frames elapsed since the last call, counted at 60 per second whatever the display does
export function createFrameTimer() {

    let last = performance.now();

    return function () {

        const now = performance.now();
        const frames = Math.min( now - last, 100 ) * 0.06;
        last = now;
        return frames;

    };

}
