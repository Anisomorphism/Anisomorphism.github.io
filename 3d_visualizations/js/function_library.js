// Functions for the complex volume shader, in two parts:
//
//   glslFor( formula )  the GLSL helpers that a formula calls, and nothing else,
//                       so the shader stays short and quick to compile
//   categories          the presets in the panel, grouped by equation and symmetry group
//
// To add a helper, add an entry to `helpers` (helpers it calls must come before it).
// To add a preset, add an entry to a category.

// ---------------------------------------------------------------------------
// GLSL helpers. A complex number is a vec2( real, imaginary ).
// ---------------------------------------------------------------------------

const helpers = {

    PI: `const float PI = 3.14159265359;`,
    I: `const vec2 I = vec2( 0.0, 1.0 );`,

    // --- Complex arithmetic ---

    re: `vec2 re( float a ) { return vec2( a, 0.0 ); }`,
    cis: `vec2 cis( float a ) { return vec2( cos( a ), sin( a ) ); } // e^(ia)`,
    conj: `vec2 conj( vec2 a ) { return vec2( a.x, -a.y ); }`,
    cmul: `vec2 cmul( vec2 a, vec2 b ) { return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x ); }`,
    cinv: `vec2 cinv( vec2 a ) { return vec2( a.x, -a.y ) / max( dot( a, a ), 1e-20 ); }`,
    cdiv: `vec2 cdiv( vec2 a, vec2 b ) { return cmul( a, cinv( b ) ); }`,
    cexp: `vec2 cexp( vec2 a ) { return exp( a.x ) * cis( a.y ); }`,
    clog: `vec2 clog( vec2 a ) { return vec2( 0.5 * log( max( dot( a, a ), 1e-30 ) ), atan( a.y, a.x ) ); }`,
    csqrt: `
        vec2 csqrt( vec2 a ) {
            float s = length( a );
            return vec2( sqrt( max( 0.5 * ( s + a.x ), 0.0 ) ), ( a.y < 0.0 ? -1.0 : 1.0 ) * sqrt( max( 0.5 * ( s - a.x ), 0.0 ) ) );
        }`,
    cpow: `vec2 cpow( vec2 a, vec2 b ) { return cexp( cmul( b, clog( a ) ) ); }`,
    cpowi: `
        vec2 cpowi( vec2 a, int n ) {
            vec2 b = n < 0 ? cinv( a ) : a;
            vec2 p = vec2( 1.0, 0.0 );
            for ( int j = 0; j < abs( n ); j ++ ) p = cmul( p, b );
            return p;
        }`,
    csin: `vec2 csin( vec2 a ) { return vec2( sin( a.x ) * cosh( a.y ), cos( a.x ) * sinh( a.y ) ); }`,
    ccos: `vec2 ccos( vec2 a ) { return vec2( cos( a.x ) * cosh( a.y ), -sin( a.x ) * sinh( a.y ) ); }`,
    ctan: `vec2 ctan( vec2 a ) { return cdiv( csin( a ), ccos( a ) ); }`,
    csinh: `vec2 csinh( vec2 a ) { return vec2( sinh( a.x ) * cos( a.y ), cosh( a.x ) * sin( a.y ) ); }`,
    ccosh: `vec2 ccosh( vec2 a ) { return vec2( cosh( a.x ) * cos( a.y ), sinh( a.x ) * sin( a.y ) ); }`,
    ctanh: `vec2 ctanh( vec2 a ) { return cdiv( csinh( a ), ccosh( a ) ); }`,
    ipow: `
        float ipow( float a, int n ) {
            float p = 1.0;
            for ( int j = 0; j < n; j ++ ) p *= a;
            return p;
        }`,

    // --- Gamma and theta ---

    cgamma: `
        // Gamma( a ): shift right, Stirling's series, and reflection for Re( a ) < 1/2
        vec2 cgamma( vec2 a ) {
            bool reflected = a.x < 0.5;
            vec2 b = reflected ? vec2( 1.0 - a.x, -a.y ) : a;
            vec2 shift = vec2( 1.0, 0.0 );
            for ( int j = 0; j < 5; j ++ ) { shift = cmul( shift, b ); b.x += 1.0; }
            vec2 inv = cinv( b );
            vec2 logG = cmul( b - vec2( 0.5, 0.0 ), clog( b ) ) - b + vec2( 0.9189385332, 0.0 )
                      + inv / 12.0 - cmul( inv, cmul( inv, inv ) ) / 360.0;
            vec2 g = cdiv( cexp( logG ), shift );
            return reflected ? PI * cinv( cmul( csin( PI * a ), g ) ) : g;
        }`,
    theta3: `
        // exp( -Im( v )^2 / s ) * theta_3( v ), nome q = exp( -s ). The prefactor cancels
        // the Gaussian growth, which leaves a modulus that is doubly periodic in v.
        vec2 theta3( vec2 v, float s ) {
            float centre = -v.y / s;
            vec2 sum = vec2( 0.0 );
            for ( int j = -5; j <= 5; j ++ ) {
                float n = round( centre ) + float( j );
                sum += exp( -s * ( n - centre ) * ( n - centre ) ) * cis( 2.0 * n * v.x );
            }
            return sum;
        }`,

    // --- Orthogonal polynomials ---

    laguerre: `
        // L_n^(a)( x )
        float laguerre( int n, float a, float x ) {
            float p0 = 1.0, p1 = 1.0 + a - x;
            if ( n == 0 ) return p0;
            for ( int j = 1; j < n; j ++ ) {
                float i = float( j );
                float p2 = ( ( 2.0 * i + 1.0 + a - x ) * p1 - ( i + a ) * p0 ) / ( i + 1.0 );
                p0 = p1; p1 = p2;
            }
            return p1;
        }`,
    hermite: `
        // Normalised Hermite function: H_n( x ) exp( -x^2 / 2 ) / sqrt( 2^n n! sqrt( pi ) )
        float hermite( int n, float x ) {
            float h0 = 0.0, h1 = 0.7511255444 * exp( -0.5 * x * x );
            for ( int j = 0; j < n; j ++ ) {
                float i = float( j );
                float h2 = sqrt( 2.0 / ( i + 1.0 ) ) * x * h1 - sqrt( i / ( i + 1.0 ) ) * h0;
                h0 = h1; h1 = h2;
            }
            return h1;
        }`,
    gegenbauer: `
        // C_n^(a)( x )
        float gegenbauer( int n, float a, float x ) {
            float c0 = 1.0, c1 = 2.0 * a * x;
            if ( n == 0 ) return c0;
            for ( int j = 2; j <= n; j ++ ) {
                float i = float( j );
                float c2 = ( 2.0 * x * ( i + a - 1.0 ) * c1 - ( i + 2.0 * a - 2.0 ) * c0 ) / i;
                c0 = c1; c1 = c2;
            }
            return c1;
        }`,
    jacobi: `
        // P_n^(a,b)( x )
        float jacobi( int n, float a, float b, float x ) {
            float p0 = 1.0, p1 = 0.5 * ( a - b + ( a + b + 2.0 ) * x );
            if ( n == 0 ) return p0;
            for ( int j = 2; j <= n; j ++ ) {
                float i = float( j ), c = 2.0 * i + a + b;
                float p2 = ( ( c - 1.0 ) * ( c * ( c - 2.0 ) * x + a * a - b * b ) * p1
                         - 2.0 * ( i + a - 1.0 ) * ( i + b - 1.0 ) * c * p0 ) / ( 2.0 * i * ( i + a + b ) * ( c - 2.0 ) );
                p0 = p1; p1 = p2;
            }
            return p1;
        }`,

    // --- Bessel and Airy functions, real argument ---

    besselJ: `
        // J_n( x ) for n >= 0, x >= 0: power series, then Hankel's expansion with upward recurrence
        float besselJ( int n, float x ) {
            if ( x < max( 8.0, float( n ) ) ) {
                float term = 1.0, q = -0.25 * x * x;
                for ( int j = 1; j <= n; j ++ ) term *= 0.5 * x / float( j );
                float sum = term;
                for ( int j = 1; j < 26; j ++ ) { term *= q / float( j * ( j + n ) ); sum += term; }
                return sum;
            }
            float y = 1.0 / ( 8.0 * x ), y2 = y * y, a = x - 0.7853981634, s = sqrt( 0.6366197724 / x );
            float j0 = s * ( cos( a ) * ( 1.0 - 4.5 * y2 + 459.375 * y2 * y2 ) + sin( a ) * y * ( 1.0 - 37.5 * y2 ) );
            float j1 = s * ( sin( a ) * ( 1.0 + 7.5 * y2 - 590.625 * y2 * y2 ) + cos( a ) * y * ( 3.0 - 52.5 * y2 ) );
            if ( n == 0 ) return j0;
            for ( int j = 1; j < n; j ++ ) { float j2 = 2.0 * float( j ) / x * j1 - j0; j0 = j1; j1 = j2; }
            return j1;
        }`,
    sphericalJ: `
        // j_l( x )
        float sphericalJ( int l, float x ) {
            if ( x < float( l ) + 1.0 ) {
                float term = 1.0, q = -0.5 * x * x;
                for ( int j = 1; j <= l; j ++ ) term *= x / float( 2 * j + 1 );
                float sum = term;
                for ( int j = 1; j < 14; j ++ ) { term *= q / float( j * ( 2 * l + 2 * j + 1 ) ); sum += term; }
                return sum;
            }
            float j0 = sin( x ) / x, j1 = ( j0 - cos( x ) ) / x;
            if ( l == 0 ) return j0;
            for ( int j = 1; j < l; j ++ ) { float j2 = float( 2 * j + 1 ) / x * j1 - j0; j0 = j1; j1 = j2; }
            return j1;
        }`,
    sphericalY: `
        // y_l( x )
        float sphericalY( int l, float x ) {
            x = max( x, 1e-3 );
            float y0 = -cos( x ) / x, y1 = ( y0 - sin( x ) ) / x;
            if ( l == 0 ) return y0;
            for ( int j = 1; j < l; j ++ ) { float y2 = float( 2 * j + 1 ) / x * y1 - y0; y0 = y1; y1 = y2; }
            return y1;
        }`,
    airyAi: `
        // Ai( x )
        float airyAi( float x ) {
            if ( abs( x ) < 3.8 ) {
                float x3 = x * x * x, f = 1.0, g = x, tf = 1.0, tg = x;
                for ( int j = 1; j < 16; j ++ ) {
                    float i = 3.0 * float( j );
                    tf *= x3 / ( i * ( i - 1.0 ) ); tg *= x3 / ( i * ( i + 1.0 ) );
                    f += tf; g += tg;
                }
                return 0.3550280539 * f - 0.2588194038 * g;
            }
            float a = abs( x ), zt = 2.0 / 3.0 * a * sqrt( a ), u = 1.0 / zt, s = 0.5641895835 / sqrt( sqrt( a ) );
            if ( x > 0.0 ) return 0.5 * s * exp( -zt ) * ( 1.0 - u * ( 0.0694444444 - u * ( 0.0371334877 - u * 0.0379930591 ) ) );
            return s * ( sin( zt + 0.7853981634 ) * ( 1.0 - 0.0371334877 * u * u )
                       - cos( zt + 0.7853981634 ) * u * ( 0.0694444444 - 0.0379930591 * u * u ) );
        }`,

    // --- SO(3) ---

    Y: `
        // Spherical harmonic Y_l^m in the direction of p: orthonormal, Condon-Shortley phase
        vec2 Y( int l, int m, vec3 p ) {
            int am = abs( m );
            if ( am > l ) return vec2( 0.0 );
            p /= max( length( p ), 1e-6 );
            vec2 e = vec2( 0.2820947918, 0.0 );
            for ( int j = 1; j <= am; j ++ ) e = -sqrt( float( 2 * j + 1 ) / float( 2 * j ) ) * cmul( e, p.xy );
            float p0 = 0.0, p1 = 1.0;
            for ( int j = am + 1; j <= l; j ++ ) {
                float a = sqrt( float( 4 * j * j - 1 ) / float( j * j - am * am ) );
                float b = j == am + 1 ? 0.0 : sqrt( float( ( j - 1 ) * ( j - 1 ) - am * am ) / float( 4 * ( j - 1 ) * ( j - 1 ) - 1 ) );
                float p2 = a * ( p.z * p1 - b * p0 );
                p0 = p1; p1 = p2;
            }
            e *= p1;
            return m < 0 ? ( ( am & 1 ) == 1 ? -1.0 : 1.0 ) * conj( e ) : e;
        }`,
    Yreal: `
        // Real spherical harmonic: cosine type for m > 0, sine type for m < 0
        float Yreal( int l, int m, vec3 p ) {
            vec2 y = Y( l, abs( m ), p );
            return m == 0 ? y.x : 1.4142135624 * ( ( abs( m ) & 1 ) == 1 ? -1.0 : 1.0 ) * ( m > 0 ? y.x : y.y );
        }`,
    balloon: `
        // Solid bounded by the surface r = size * |f|, coloured by the phase of f
        vec2 balloon( vec2 f, float r, float size ) {
            float a = length( f );
            return f / max( a, 1e-6 ) * smoothstep( 0.0, 0.03 * size, size * a - r );
        }`,
    cubicHarmonic: `
        // The l = 4 combination that is invariant under the octahedral group
        float cubicHarmonic( vec3 p ) { return 0.7637626158 * Y( 4, 0, p ).x + 0.9128709292 * Y( 4, 4, p ).x; }`,
    icosahedralHarmonic: `
        // The l = 6 combination that is invariant under the icosahedral group
        float icosahedralHarmonic( vec3 p ) { return 0.6633249581 * Y( 6, 0, p ).x + 1.0583005244 * Y( 6, 5, p ).x; }`,
    spherePacket: `
        // A spot of angular width s on the sphere, centred on a, as a sum over l = 0 ... 12.
        // wave = false: Schrodinger, frequency l ( l + 1 ). wave = true: waves, frequency l + 1/2.
        vec2 spherePacket( vec3 a, float s, float t, bool wave, vec3 p ) {
            float c = dot( normalize( a ), p / max( length( p ), 1e-6 ) ), p0 = 0.0, p1 = 1.0;
            vec2 sum = vec2( 0.0 );
            for ( int j = 0; j <= 12; j ++ ) {
                float l = float( j ), e = l * ( l + 1.0 );
                sum += ( 2.0 * l + 1.0 ) * exp( -0.5 * s * s * e ) * p1 * cis( -( wave ? l + 0.5 : e ) * t );
                float p2 = ( ( 2.0 * l + 1.0 ) * c * p1 - l * p0 ) / ( l + 1.0 ); // the next Legendre polynomial
                p0 = p1; p1 = p2;
            }
            return sum;
        }`,
    randomSky: `
        // Every real harmonic from l = 2 to l = top with a random coefficient, and variance 1 / l ( l + 1 )
        float randomSky( int top, vec3 p ) {
            p /= max( length( p ), 1e-6 );
            vec2 e = vec2( 0.2820947918, 0.0 );
            float sum = 0.0;
            for ( int m = 0; m <= top; m ++ ) {
                if ( m > 0 ) e = -sqrt( float( 2 * m + 1 ) / float( 2 * m ) ) * cmul( e, p.xy );
                float p0 = 0.0, p1 = 1.0;
                for ( int l = m; l <= top; l ++ ) {
                    if ( l > m ) {
                        float a = sqrt( float( 4 * l * l - 1 ) / float( l * l - m * m ) );
                        float b = l == m + 1 ? 0.0 : sqrt( float( ( l - 1 ) * ( l - 1 ) - m * m ) / float( 4 * ( l - 1 ) * ( l - 1 ) - 1 ) );
                        float p2 = a * ( p.z * p1 - b * p0 );
                        p0 = p1; p1 = p2;
                    }
                    if ( l < 2 ) continue;
                    vec2 r = fract( sin( float( 17 * l + 131 * m ) * vec2( 12.9898, 78.233 ) ) * 437.585 );
                    vec2 g = sqrt( -2.0 * log( r.x + 1e-4 ) ) * cis( 6.2831853 * r.y ); // two normal random numbers
                    sum += ( m == 0 ? g.x * e.x : 1.4142135624 * dot( g, e ) ) * p1 / sqrt( float( l * ( l + 1 ) ) );
                }
            }
            return sum;
        }`,
    monopoleY: `
        // Wu-Yang monopole harmonic Y_{q,l,m}, in the gauge that is regular at the north pole
        vec2 monopoleY( int q, int l, int m, vec3 p ) {
            int a = abs( q + m ), b = abs( q - m ), n = l - ( a + b ) / 2;
            if ( n < 0 ) return vec2( 0.0 );
            float c = p.z / max( length( p ), 1e-6 );
            return ipow( sqrt( max( 0.5 - 0.5 * c, 0.0 ) ), a ) * ipow( sqrt( max( 0.5 + 0.5 * c, 0.0 ) ), b )
                 * jacobi( n, float( a ), float( b ), c ) * cis( float( m + q ) * atan( p.y, p.x ) );
        }`,

    // --- Laplace ---

    solidHarmonic: `vec2 solidHarmonic( int l, int m, vec3 p ) { return ipow( length( p ), l ) * Y( l, m, p ); } // r^l Y`,
    multipole: `vec2 multipole( int l, int m, vec3 p ) { return ipow( 1.0 / max( length( p ), 1e-3 ), l + 1 ) * Y( l, m, p ); } // r^(-l-1) Y`,
    nullPoles: `
        // Sum over j of e^(i m u) / ( zeta + i a ), zeta = z + i ( x cos u + y sin u ), u = 2 pi j / n.
        // Any analytic function of zeta is harmonic, since ( cos u, sin u ) i and 1 make a null vector.
        vec2 nullPoles( int n, int m, float a, vec3 p ) {
            vec2 sum = vec2( 0.0 );
            for ( int j = 0; j < n; j ++ ) {
                float u = 2.0 * PI * float( j ) / float( n );
                sum += cmul( cis( float( m ) * u ), cinv( vec2( p.z, a + p.x * cos( u ) + p.y * sin( u ) ) ) );
            }
            return sum;
        }`,
    chargeRing: `
        // n point charges on a circle of radius a, with phases e^(i m u)
        vec2 chargeRing( int n, int m, float a, vec3 p ) {
            vec2 sum = vec2( 0.0 );
            for ( int j = 0; j < n; j ++ ) {
                float u = 2.0 * PI * float( j ) / float( n );
                sum += cis( float( m ) * u ) / max( distance( p, vec3( a * cos( u ), a * sin( u ), 0.0 ) ), 1e-3 );
            }
            return sum;
        }`,

    // --- Helmholtz ---

    sphericalWave: `vec2 sphericalWave( int l, int m, float k, vec3 p ) { return sphericalJ( l, k * length( p ) ) * Y( l, m, p ); }`,
    outgoingWave: `
        // h_l( kr ) Y_l^m, h = j + i y
        vec2 outgoingWave( int l, int m, float k, vec3 p ) {
            float x = k * length( p );
            return cmul( vec2( sphericalJ( l, x ), sphericalY( l, x ) ), Y( l, m, p ) );
        }`,
    besselBeam: `
        // J_m( kr rho ) e^( i m phi + i kz z )
        vec2 besselBeam( int m, float kr, float kz, vec3 p ) {
            return besselJ( abs( m ), kr * length( p.xy ) ) * cis( float( m ) * atan( p.y, p.x ) + kz * p.z );
        }`,
    gyroid: `float gyroid( vec3 p ) { return dot( sin( p ), cos( p.yzx ) ); }`,
    icosahedralWaves: `
        // Standing waves along the six five-fold axes of an icosahedron
        float icosahedralWaves( vec3 p ) {
            vec2 a = vec2( 0.5257311121, 0.8506508084 );
            return cos( a.x * p.y + a.y * p.z ) + cos( a.x * p.y - a.y * p.z )
                 + cos( a.x * p.z + a.y * p.x ) + cos( a.x * p.z - a.y * p.x )
                 + cos( a.x * p.x + a.y * p.y ) + cos( a.x * p.x - a.y * p.y );
        }`,

    // --- Schrodinger: hydrogen ---

    hydrogen: `
        // Normalised bound state psi_nlm, atomic units
        vec2 hydrogen( int n, int l, int m, vec3 p ) {
            if ( n < 1 || l >= n ) return vec2( 0.0 );
            float f = 2.0 / float( n ), x = f * length( p ), c = f * f * f / float( 2 * n );
            for ( int j = n - l; j <= n + l; j ++ ) c /= float( j );
            return sqrt( c ) * ipow( x, l ) * exp( -0.5 * x ) * laguerre( n - l - 1, float( 2 * l + 1 ), x ) * Y( l, m, p );
        }`,
    hydrogenParabolic: `
        // Stark state in parabolic coordinates, n = n1 + n2 + |m| + 1, not normalised
        vec2 hydrogenParabolic( int n1, int n2, int m, vec3 p ) {
            int am = abs( m );
            float r = length( p ), n = float( n1 + n2 + am + 1 );
            float xi = max( r + p.z, 0.0 ) / n, eta = max( r - p.z, 0.0 ) / n;
            return exp( -r / n ) * ipow( length( p.xy ) / n, am ) * laguerre( n1, float( am ), xi ) * laguerre( n2, float( am ), eta )
                 * cis( float( m ) * atan( p.y, p.x ) );
        }`,
    hydrogenMomentum: `
        // Momentum-space state, q = n * momentum, not normalised: a harmonic on Fock's three-sphere
        vec2 hydrogenMomentum( int n, int l, int m, vec3 q ) {
            if ( l >= n ) return vec2( 0.0 );
            float q2 = dot( q, q ), d = 1.0 / ( 1.0 + q2 );
            return ipow( sqrt( q2 ) * d, l ) * d * d * gegenbauer( n - l - 1, float( l + 1 ), ( q2 - 1.0 ) * d ) * Y( l, m, q );
        }`,

    rabi: `
        // Two states a and b coupled by a resonant or detuned drive, starting in a (rotating-wave
        // approximation). omega is the Rabi frequency, detuning = drive - ( E_b - E_a ), and E_a = 0.
        vec2 rabi( vec2 a, vec2 b, float omega, float detuning, float drive, float t ) {
            float W = max( sqrt( omega * omega + detuning * detuning ), 1e-6 );
            float c = cos( 0.5 * W * t ), s = sin( 0.5 * W * t ) / W;
            vec2 ca = vec2( c, -detuning * s );
            vec2 cb = cmul( vec2( 0.0, -omega * s ), cis( -drive * t ) );
            return cmul( cmul( ca, a ) + cmul( cb, b ), cis( 0.5 * detuning * t ) );
        }`,

    // --- Schrodinger: oscillator ---

    oscillator: `
        // Isotropic oscillator with n radial nodes, energy 2n + l + 3/2, not normalised
        vec2 oscillator( int n, int l, int m, vec3 p ) {
            float r2 = dot( p, p );
            return ipow( sqrt( r2 ), l ) * exp( -0.5 * r2 ) * laguerre( n, float( l ) + 0.5, r2 ) * Y( l, m, p );
        }`,
    coherentState: `
        // Oscillator ground state displaced onto a circular orbit of radius a
        vec2 coherentState( float a, float t, vec3 p ) {
            vec2 u = cis( t );
            vec3 d = p - vec3( a * u, 0.0 );
            return exp( -0.5 * dot( d, d ) ) * cis( a * ( u.x * p.y - u.y * p.x ) - 1.5 * t );
        }`,
    freePacket: `
        // Gaussian wave packet with momentum k along z, narrowest at t = 0
        vec2 freePacket( float k, float t, vec3 p ) {
            vec2 q = vec2( 1.0, t );
            vec3 d = p - vec3( 0.0, 0.0, k * t );
            return cmul( cexp( -0.5 * dot( d, d ) * cinv( q ) - 1.5 * clog( q ) ), cis( k * p.z - 0.5 * k * k * t ) );
        }`,

    // --- Schrodinger: particle in a box, with walls at x, y, z = -1 and 1 ---

    boxState: `
        // Stationary state with n, l, m half-waves along x, y, z. Energy n^2 + l^2 + m^2.
        float boxState( int n, int l, int m, vec3 p ) {
            vec3 q = sin( 0.5 * PI * vec3( n, l, m ) * ( p + 1.0 ) );
            return q.x * q.y * q.z;
        }`,
    boxPacket: `
        // One dimension: a packet of width s released at rest at x = a, as a sum of 10 states
        vec2 boxPacket( float a, float s, float t, float x ) {
            vec2 sum = vec2( 0.0 );
            for ( int j = 1; j <= 10; j ++ ) {
                float n = float( j ), q = 0.5 * PI * n;
                sum += exp( -0.5 * s * s * q * q ) * sin( q * ( a + 1.0 ) ) * sin( q * ( x + 1.0 ) ) * cis( -n * n * t );
            }
            return sum;
        }`,

    // --- Paraxial beams: wavenumber 1, Rayleigh range zr ---

    laguerreGauss: `
        vec2 laguerreGauss( int n, int m, float zr, vec3 p ) {
            float s = p.z / zr, g = 1.0 + s * s, u = dot( p.xy, p.xy ) / ( zr * g );
            int am = abs( m );
            return ipow( sqrt( u ), am ) * laguerre( n, float( am ), u ) * exp( -0.5 * u ) / sqrt( g )
                 * cis( float( m ) * atan( p.y, p.x ) + 0.5 * u * s - float( 2 * n + am + 1 ) * atan( s ) );
        }`,
    hermiteGauss: `
        vec2 hermiteGauss( int nx, int ny, float zr, vec3 p ) {
            float s = p.z / zr, g = 1.0 + s * s;
            vec2 u = p.xy / sqrt( zr * g );
            return hermite( nx, u.x ) * hermite( ny, u.y ) / sqrt( g )
                 * cis( 0.5 * dot( u, u ) * s - float( nx + ny + 1 ) * atan( s ) );
        }`,
    airyBeam: `
        // Keeps its shape while it bends along the parabola x = y = z^2 / 4
        vec2 airyBeam( vec3 p ) {
            float z = p.z;
            return airyAi( p.x - 0.25 * z * z ) * airyAi( p.y - 0.25 * z * z ) * cis( 0.5 * z * ( p.x + p.y ) - z * z * z / 6.0 );
        }`,

    // --- SU(2), the three-sphere, by stereographic projection ---

    s3a: `vec2 s3a( vec3 p ) { float s = dot( p, p ); return vec2( 1.0 - s, 2.0 * p.z ) / ( 1.0 + s ); }`,
    s3b: `vec2 s3b( vec3 p ) { return 2.0 * p.xy / ( 1.0 + dot( p, p ) ); }`,
    su2Element: `
        // Matrix element of SU(2) with Hopf weights m1, m2 and spin j = n + ( |m1| + |m2| ) / 2
        vec2 su2Element( int n, int m1, int m2, vec3 p ) {
            vec2 a = s3a( p ), b = s3b( p );
            vec2 u = cpowi( m1 < 0 ? conj( a ) : a, abs( m1 ) ), v = cpowi( m2 < 0 ? conj( b ) : b, abs( m2 ) );
            return cmul( u, v ) * jacobi( n, float( abs( m2 ) ), float( abs( m1 ) ), dot( a, a ) - dot( b, b ) );
        }`,
    glow: `vec2 glow( vec2 f, float w ) { return w * f / ( dot( f, f ) + w * w ); } // bright where f = 0, keeps the phase`,

    // --- Other groups ---

    horosphericalWave: `
        // ( ( 1 - |p|^2 ) / |p - xi|^2 )^( 1 + i k ) in the unit ball, xi on its boundary
        vec2 horosphericalWave( float k, vec3 xi, vec3 p ) {
            float s = 1.0 - dot( p, p );
            if ( s <= 0.0 ) return vec2( 0.0 );
            vec3 d = p - xi;
            float h = s / max( dot( d, d ), 1e-6 );
            return h * cis( k * log( h ) );
        }`,
    horosphericalStar: `
        // One wave from each of the 12 vertices of an icosahedron at infinity
        vec2 horosphericalStar( float k, vec3 p ) {
            vec2 a = vec2( 0.5257311121, 0.8506508084 );
            vec2 sum = vec2( 0.0 );
            for ( int j = 0; j < 4; j ++ ) {
                vec2 s = a * vec2( ( j & 1 ) == 0 ? 1.0 : -1.0, j < 2 ? 1.0 : -1.0 );
                sum += horosphericalWave( k, vec3( 0.0, s ), p ) + horosphericalWave( k, vec3( s, 0.0 ), p )
                     + horosphericalWave( k, vec3( s.y, 0.0, s.x ), p );
            }
            return sum;
        }`,
    nilTheta: `
        // Ground state with n flux quanta per unit cell on the Heisenberg nilmanifold
        vec2 nilTheta( int n, vec3 p ) {
            float q = float( max( n, 1 ) );
            vec2 sum = vec2( 0.0 );
            for ( int j = -3; j <= 3; j ++ ) {
                float i = float( j ) - round( p.x );
                sum += exp( -PI * q * ( p.x + i ) * ( p.x + i ) ) * cis( 2.0 * PI * q * i * p.y );
            }
            return cmul( sum, cis( 2.0 * PI * q * p.z ) );
        }`,
    feynman: `
        // e^( -i k s ) / s with s^2 = ( |t| - i e )^2 - x^2 - y^2, and p.z as the time t
        vec2 feynman( float k, float e, vec3 p ) {
            float t = abs( p.z );
            vec2 s = csqrt( vec2( t * t - e * e - dot( p.xy, p.xy ), -2.0 * t * e - 1e-6 ) );
            return cdiv( cexp( k * vec2( s.y, -s.x ) ), s );
        }`,
    twistedPulse: `
        // ( x + i y )^n / d^( n + 1 ), d = r^2 - ( t - i a )^2
        vec2 twistedPulse( int n, float a, float t, vec3 p ) {
            vec2 d = cinv( vec2( dot( p, p ) - t * t + a * a, 2.0 * a * t ) );
            return cmul( d, cpowi( cmul( p.xy, d ), n ) );
        }`,

};

const names = Object.keys( helpers );
const calls = {};
for ( const name of names ) calls[ name ] = new RegExp( `\\b${ name }\\b` );

export function glslFor( formula ) {

    const used = new Set();

    ( function visit( source ) {

        for ( const name of names ) {

            if ( used.has( name ) || ! calls[ name ].test( source ) ) continue;
            used.add( name );
            visit( helpers[ name ] );

        }

    } )( formula );

    return names.filter( name => used.has( name ) ).map( name => helpers[ name ] ).join( '\n' );

}

// ---------------------------------------------------------------------------
// Presets
//
// formula    GLSL expression of type vec2. It can use x, y, z, r, rho, theta, phi, time,
//            R = vec3( x, y, z ), w = vec2( x, y ) = x + iy, the integers n, l, m and the real k
// params     starting values: a number, or [ value, min, max, label ]
// limits     ranges that depend on the other parameters
// extent     half-width of the box, in the units of x, y, z (default 12)
// sum        true marks a combination of several states in the list
// autoLevel  false keeps raw magnitudes instead of scaling the peak to 1
// ---------------------------------------------------------------------------

const lm = p => ( { m: [ - p.l, p.l ] } );
const nlm = p => ( { l: [ 0, p.n - 1 ], m: [ - Math.min( p.l, p.n - 1 ), Math.min( p.l, p.n - 1 ) ] } );
const bohr = n => 2 * n * n + 3 * n;

export const categories = [

    {
        name: 'Elementary functions, Γ and θ',
        presets: [
            {
                name: 'Product of sines', math: 'sin <i>kx</i> sin <i>ky</i> sin <i>kz</i>',
                note: 'Standing wave in a cube. Translations along each axis, ℝ³.',
                formula: 'sin(k * x) * sin(k * y) * sin(k * z) * cis(-time)',
                params: { k: 0.5 }
            },
            {
                name: 'Twisted 1/sin', math: '1 / sin(<i>w e<sup>ikz</sup></i>)',
                note: 'w = x + iy. The row of poles at w = jπ turns with height.',
                formula: 'cinv(csin(cmul(0.7 * w, cis(k * z - 0.5 * time))))',
                params: { k: [ 0.12, - 0.5, 0.5 ] }, threshold: 0.2
            },
            {
                name: 'Helical braid', math: '1 / (<i>w<sup>n</sup></i> − <i>a<sup>n</sup>e<sup>ikz</sup></i>)',
                note: 'The n roots of a polynomial in w, braided by turning its constant term with height.',
                formula: 'cinv(cpowi(w / 6.0, n) - cis(k * z - time))',
                params: { n: [ 3, 1, 8 ], k: 0.8 }, threshold: 0.25
            },
            {
                name: 'Height as exponent', math: '<i>w<sup>z</sup></i>',
                note: 'A zero of growing order above the middle, a pole below, and a branch cut along x < 0.',
                formula: 'cmul(cpow(w / 6.0, vec2(z / 4.0, 0.0)), cis(-time))',
                threshold: 0.25
            },
            {
                name: '1/sin on quaternions', math: '1 / sin(<i>q</i>)',
                note: 'q = z + xi + yj behaves like the complex number z + iρ, so f(z + iρ) carries a complex function into 3D.',
                formula: 'cinv(csin(vec2(k * z - time, k * rho)))',
                params: { k: 0.6 }, threshold: 0.15, range: 0.12
            },
            {
                name: 'Gamma on quaternions', math: 'Γ(<i>q</i>)',
                note: 'The same lift applied to Γ: poles at z = 0, −1, −2, … on the axis, factorial growth above.',
                formula: 'cmul(cgamma(vec2(z, rho)), cis(-time))',
                extent: 4.2, threshold: 0.12, range: 0.1
            },
            {
                name: 'Theta function', math: '<i>θ</i><sub>3</sub>(<i>w</i>, <i>s</i>(<i>z</i>))',
                note: 'Solves the heat equation ∂θ/∂s = ¼ ∂²θ/∂w², with s rising with height. Shown with its Gaussian growth divided out.',
                formula: 'cmul(theta3(k * w, exp(0.15 * z)), cis(-time))',
                params: { k: 0.8 }, extent: 6, threshold: 0.6
            }
        ]
    },

    {
        name: 'Laplace · ∇²f = 0',
        presets: [
            {
                name: 'Solid harmonic', math: '<i>r<sup>l</sup> Y<sub>l</sub><sup>m</sup></i>',
                note: 'The harmonic polynomials of degree l: an irreducible representation of SO(3).',
                formula: 'cmul(solidHarmonic(l, m, R), cis(-time))',
                params: { l: 3, m: 2 }, limits: lm
            },
            {
                name: 'Multipole field', math: '<i>r<sup>−l−1</sup> Y<sub>l</sub><sup>m</sup></i>',
                note: 'The solid harmonic after inversion r → 1/r, a conformal symmetry of Laplace’s equation.',
                formula: 'cmul(multipole(l, m, R), cis(-time))',
                params: { l: 2, m: 1 }, limits: lm, extent: 4, threshold: 0.12, range: 0.1
            },
            {
                name: 'Cylindrical harmonic', math: '<i>J<sub>m</sub></i>(<i>kρ</i>) <i>e</i><sup>−<i>k</i>|<i>z</i>|</sup> <i>e<sup>imφ</sup></i>',
                note: 'Separated in cylindrical coordinates, by the plane’s motion group E(2). Sources on z = 0.',
                formula: 'besselJ(abs(m), k * rho) * exp(-k * abs(z)) * cis(float(m) * phi - time)',
                params: { m: 2, k: [ 0.6, 0.1, 2 ] }, threshold: 0.15, range: 0.12
            },
            {
                name: 'Null-vector poles', math: 'Σ <i>e<sup>imu</sup></i> / (<i>ζ<sub>u</sub></i> + <i>ia</i>)',
                note: 'ζ = z + i(x cos u + y sin u). Any analytic f(ζ) is harmonic; Whittaker’s integral over u gives the general solution.',
                formula: 'cmul(nullPoles(n, m, 4.0, R), cis(-time))',
                params: { n: [ 5, 1, 12 ], m: 1 }, threshold: 0.4
            },
            {
                name: 'Ring of charges', math: 'Σ <i>e<sup>imu</sup></i> / |<b>r</b> − <b>r</b><sub><i>u</i></sub>|',
                note: 'Coulomb potentials of n charges with rotating phases.',
                formula: 'cmul(chargeRing(n, m, 5.0, R), cis(-time))',
                params: { n: [ 6, 1, 12 ], m: 1 }, threshold: 0.3
            }
        ]
    },

    {
        name: 'Spherical harmonics · SO(3)',
        presets: [
            {
                name: 'Y₃² with decay', math: '<i>Y</i><sub>3</sub><sup>2</sup> <i>e</i><sup>−<i>r</i>/2</sup>',
                note: 'The formula this page opens with.',
                formula: 'vec2(cos(2.0 * phi - time), sin(2.0 * phi - time)) * (sin(theta) * sin(theta) * cos(theta)) * exp(-r * 0.5) * 20.0',
                autoLevel: false, threshold: 0.1, range: 0.1
            },
            {
                name: 'Y₃³ with decay', math: '<i>Y</i><sub>3</sub><sup>3</sup> <i>e</i><sup>−<i>r</i>/2</sup>',
                note: 'The top weight of the same representation.',
                formula: 'vec2(cos(3.0 * phi - time), sin(3.0 * phi - time)) * (sin(theta) * sin(theta) * sin(theta)) * exp(-r * 0.5) * 20.0',
                autoLevel: false, threshold: 0.1, range: 0.1
            },
            {
                name: 'On a sphere', math: '<i>Y<sub>l</sub><sup>m</sup></i>',
                note: 'Eigenfunctions of the Laplacian on S², eigenvalue −l(l + 1).',
                formula: 'cmul(Y(l, m, R), cis(-time)) * exp(-pow(r - 9.0, 2.0))',
                params: { l: 5, m: 3 }, limits: lm
            },
            {
                name: 'Polar plot', math: '<i>r</i> = |<i>Y<sub>l</sub><sup>m</sup></i>|',
                note: 'Radius is the magnitude and hue is the phase.',
                formula: 'cmul(balloon(Y(l, m, R), r, 16.0), cis(-time))',
                params: { l: 3, m: 1 }, limits: lm, extent: 9, autoLevel: false
            },
            {
                name: 'Real polar plot', math: '<i>r</i> = |<i>Y<sub>lm</sub></i>|',
                note: 'The real combinations, as in orbital charts. Hue shows the sign.',
                formula: 'balloon(re(Yreal(l, m, R)), r, 12.0)',
                params: { l: 3, m: 2 }, limits: lm, extent: 9, autoLevel: false
            },
            {
                name: 'Cubic harmonic', math: '<i>l</i> = 4, <i>O<sub>h</sub></i>',
                note: 'The first non-constant harmonic left fixed by the symmetries of a cube.',
                formula: 'balloon(re(cubicHarmonic(R)), r, 12.0)',
                extent: 9, autoLevel: false
            },
            {
                name: 'Icosahedral harmonic', math: '<i>l</i> = 6, <i>I<sub>h</sub></i>',
                note: 'The first non-constant harmonic left fixed by the symmetries of an icosahedron.',
                formula: 'balloon(re(icosahedralHarmonic(R)), r, 12.0)',
                extent: 11, autoLevel: false
            },
            {
                name: 'Two harmonics beating', sum: true, math: '<i>Y<sub>a</sub><sup>m</sup></i> + <i>Y<sub>b</sub></i><sup>0</sup>',
                note: 'A particle on a sphere in two states at once, with energies a(a + 1) and b(b + 1). For m = 0 the shape pulses, and otherwise it turns around the axis. If a = b the energies are equal and the shape stands still.',
                formula: 'balloon(cmul(Y(n, m, R), cis(-float(n * (n + 1)) * 0.15 * time)) + cmul(Y(l, 0, R), cis(-float(l * (l + 1)) * 0.15 * time)), r, 12.0)',
                params: { n: [ 3, 0, 8, 'a' ], l: [ 2, 0, 8, 'b' ], m: 2 }, limits: p => ( { m: [ - p.n, p.n ] } ), extent: 9, autoLevel: false
            },
            {
                name: 'Packet on a sphere', sum: true, math: 'Σ (2<i>l</i> + 1) <i>c<sub>l</sub> P<sub>l</sub>e</i><sup>−<i>il</i>(<i>l</i>+1)<i>t</i></sup>',
                note: 'A quantum particle released at rest at one point of a sphere. It spreads and interferes, gathers into a ring halfway around, and then returns exactly to the start, because every energy l(l + 1) is an even whole number.',
                formula: 'spherePacket(vec3(-0.8, -0.5, 0.3), 0.3, 0.06 * time, false, R) * exp(-pow(r - 9.0, 2.0))',
                threshold: 0.4, range: 0.25
            },
            {
                name: 'Ripple on a sphere', sum: true, math: 'Σ (2<i>l</i> + 1) <i>c<sub>l</sub> P<sub>l</sub>e</i><sup>−<i>i</i>(<i>l</i>+½)<i>t</i></sup>',
                note: 'The same spot as in the packet above, for a wave whose frequency is l + ½. The ring keeps its width, closes up on the opposite side and comes back.',
                formula: 'spherePacket(vec3(-0.8, -0.5, 0.3), 0.3, 0.3 * time, true, R) * exp(-pow(r - 9.0, 2.0))',
                threshold: 0.4, range: 0.25
            },
            {
                name: 'Random sky', sum: true, math: 'Σ <i>a<sub>lm</sub> Y<sub>lm</sub></i>, 2 ≤ <i>l</i> ≤ <i>L</i>',
                note: 'Every real harmonic up to L with a random coefficient, as in maps of the cosmic microwave background. Raising L adds finer detail. Hue shows the sign.',
                formula: 're(randomSky(n, R)) * exp(-pow(r - 9.0, 2.0))',
                params: { n: [ 8, 2, 14, 'L' ] }, threshold: 0.3, range: 0.2
            }
        ]
    },

    {
        name: 'Helmholtz · ∇²f = −k²f',
        presets: [
            {
                name: 'Spherical wave', math: '<i>j<sub>l</sub></i>(<i>kr</i>) <i>Y<sub>l</sub><sup>m</sup></i>',
                note: 'The Euclidean group E(3) in a basis adapted to rotations about a point.',
                formula: 'cmul(sphericalWave(l, m, k, R), cis(-time))',
                params: { l: 3, m: 2, k: 1 }, limits: lm, threshold: 0.2
            },
            {
                name: 'Outgoing multipole', math: '<i>h<sub>l</sub></i>(<i>kr</i>) <i>Y<sub>l</sub><sup>m</sup></i>',
                note: 'Radiation from a point source of order l.',
                formula: 'cmul(outgoingWave(l, m, k, R), cis(-time))',
                params: { l: 1, m: 1, k: 1 }, limits: lm, threshold: 0.25, range: 0.1
            },
            {
                name: 'Bessel beam', math: '<i>J<sub>m</sub></i>(<i>k</i><sub>⊥</sub><i>ρ</i>) <i>e</i><sup><i>i</i>(<i>mφ</i> + <i>k<sub>z</sub>z</i>)</sup>',
                note: 'Adapted to rotations about an axis and translations along it. It does not spread.',
                formula: 'cmul(besselBeam(m, 0.8 * k, 0.6 * k, R), cis(-time))',
                params: { m: 2, k: 1 }, threshold: 0.35
            },
            {
                name: 'Schwarz P', math: 'cos <i>kx</i> + cos <i>ky</i> + cos <i>kz</i>',
                note: 'Cubic space group. Its zero set approximates the Schwarz P minimal surface.',
                formula: '(cos(k * x) + cos(k * y) + cos(k * z)) * cis(-time)',
                params: { k: 0.6 }, threshold: 0.45
            },
            {
                name: 'Gyroid', math: 'sin <i>kx</i> cos <i>ky</i> + …',
                note: 'Eigenvalue −2k². Opposite hues fill the two labyrinths on either side of the gyroid.',
                formula: 'gyroid(k * R) * cis(-time)',
                params: { k: 0.6 }, threshold: 0.6
            },
            {
                name: 'Icosahedral quasicrystal', math: 'Σ cos(<i>k</i> <b>a</b><sub><i>j</i></sub>·<b>r</b>)',
                note: 'Six standing waves along five-fold axes: long-range order with no translational period.',
                formula: 'icosahedralWaves(k * R) * cis(-time)',
                params: { k: [ 1.2, 0.1, 3 ] }, threshold: 0.45
            }
        ]
    },

    {
        name: 'Hydrogen atom · SO(4)',
        presets: [
            {
                name: 'Bound state', math: '<i>ψ<sub>nlm</sub></i>',
                note: '−½∇²ψ − ψ/r = −ψ/2n². All n² states with the same n form one representation of SO(4).',
                formula: 'cmul(hydrogen(n, l, m, R), cis(-time))',
                params: { n: [ 4, 1, 8 ], l: 2, m: 1 }, limits: nlm, extent: p => bohr( p.n ), threshold: 0.15, range: 0.12
            },
            {
                name: 'Parabolic (Stark) state', math: '<i>ψ</i><sub><i>n</i>₁<i>n</i>₂<i>m</i></sub>',
                note: 'The same levels separated in parabolic coordinates, which diagonalises the Runge–Lenz vector along z.',
                formula: 'cmul(hydrogenParabolic(n, l, m, R), cis(-time))',
                params: { n: [ 3, 0, 5, 'n₁' ], l: [ 0, 0, 5, 'n₂' ], m: [ 1, - 4, 4 ] },
                extent: p => bohr( p.n + p.l + Math.abs( p.m ) + 1 ), threshold: 0.12, range: 0.1
            },
            {
                name: 'Momentum space', math: '<i>φ<sub>nlm</sub></i>(<b>p</b>)',
                note: 'Fock’s picture: a spherical harmonic on S³, projected stereographically. Axes are n times momentum.',
                formula: 'cmul(hydrogenMomentum(n, l, m, R), cis(-time))',
                params: { n: [ 4, 1, 8 ], l: 2, m: 1 }, limits: nlm, extent: 2.2, threshold: 0.12, range: 0.1
            },
            {
                name: '2p + 3d beating', sum: true, math: '<i>ψ</i><sub>211</sub> + <i>ψ</i><sub>322</sub>',
                note: 'Two energies together: the charge circles at the frequency of their difference, 5/72 in atomic units.',
                formula: 'cmul(hydrogen(2, 1, 1, R), cis(2.0 * time)) + cmul(hydrogen(3, 2, 2, R), cis(0.8888889 * time))',
                extent: 20, threshold: 0.15, range: 0.12
            },
            {
                name: 'sp³ hybrid', sum: true, math: '½(2<i>p<sub>x</sub></i> + 2<i>p<sub>y</sub></i> + 2<i>p<sub>z</sub></i> − 2<i>s</i>)',
                note: 'Four states with the same energy add up to one large lobe along (1, 1, 1), as in a tetrahedral bond. The sign of 2s is negative because that state changes sign outside its node. R.yzx and R.zxy turn the 2p orbital onto the x and y axes.',
                formula: 'cmul(0.5 * (hydrogen(2, 1, 0, R) + hydrogen(2, 1, 0, R.yzx) + hydrogen(2, 1, 0, R.zxy) - hydrogen(2, 0, 0, R)), cis(-time))',
                extent: 11.5, threshold: 0.15, range: 0.12
            },
            {
                name: 'Real orbital', sum: true, math: '(<i>ψ<sub>nlm</sub></i> + (−1)<i><sup>m</sup></i> <i>ψ</i><sub><i>nl</i>,−<i>m</i></sub>) / √2',
                note: 'The orbitals of chemistry charts. n = 3, l = 2, m = 2 is the d orbital for x² − y². Equal and opposite m cancel the circulation, which leaves lobes with fixed signs.',
                formula: 'cmul((hydrogen(n, l, m, R) + (m % 2 == 0 ? 1.0 : -1.0) * hydrogen(n, l, -m, R)) / sqrt(2.0), cis(-time))',
                params: { n: [ 3, 2, 8 ], l: 2, m: 2 }, limits: p => ( { l: [ 1, p.n - 1 ], m: [ 1, Math.min( p.l, p.n - 1 ) ] } ),
                extent: p => 0.9 * bohr( p.n ), threshold: 0.15, range: 0.12
            },
            {
                name: 'Orbiting wave packet', sum: true, math: 'Σ <i>c<sub>n</sub></i> |<i>n</i>, <i>n</i>−1, <i>n</i>−1⟩, <i>n</i> = 7, 8, 9',
                note: 'Three neighbouring circular states add up to an electron that travels around the nucleus. The levels are not evenly spaced, so the packet spreads around the orbit, and after about five orbits it gathers again.',
                formula: '0.6 * cmul(hydrogen(7, 6, 6, R), cis(300.0 * time / 98.0)) + cmul(hydrogen(8, 7, 7, R), cis(300.0 * time / 128.0)) + 0.6 * cmul(hydrogen(9, 8, 8, R), cis(300.0 * time / 162.0))',
                extent: 95, threshold: 0.55, range: 0.25
            },
            {
                name: 'Rabi: 1s ↔ np', sum: true, math: '<i>c<sub>a</sub></i>(<i>t</i>) <i>ψ</i><sub>100</sub> + <i>c<sub>b</sub></i>(<i>t</i>) <i>ψ</i><sub><i>n</i>1<i>m</i></sub>',
                note: 'A drive near resonance moves the atom back and forth between two levels, a rotation in SU(2). In between, the charge oscillates along z for m = 0 and circles for m = ±1. Detuning is in units of the Rabi frequency.',
                formula: 'rabi(hydrogen(1, 0, 0, R), hydrogen(n, 1, m, R), 0.2, 0.2 * k, 1.5, time)',
                params: { n: [ 2, 2, 4 ], m: [ 0, - 1, 1 ], k: [ 0, - 3, 3, 'detuning' ] },
                extent: p => 0.7 * bohr( p.n ), threshold: 0.2, range: 0.12
            },
            {
                name: 'Rabi: circular states', sum: true, math: '|<i>n</i>, <i>n</i>−1, <i>n</i>−1⟩ ↔ |<i>n</i>+1, <i>n</i>, <i>n</i>⟩',
                note: 'Neighbouring states of maximal angular momentum, driven by circularly polarised light. The ring fills, bunches into an orbiting packet, and refills one size larger. Rydberg versions of this pair are used in cavity QED.',
                formula: 'rabi(hydrogen(n, n - 1, n - 1, R), hydrogen(n + 1, n, n, R), 0.2, 0.2 * k, 1.5, time)',
                params: { n: [ 2, 1, 6 ], k: [ 0, - 3, 3, 'detuning' ] },
                extent: p => 0.7 * bohr( p.n + 1 ), threshold: 0.2, range: 0.12
            }
        ]
    },

    {
        name: 'Oscillator and free particle · SU(3)',
        presets: [
            {
                name: 'Cartesian oscillator', math: '<i>h<sub>a</sub></i>(<i>x</i>) <i>h<sub>b</sub></i>(<i>y</i>) <i>h<sub>c</sub></i>(<i>z</i>)',
                note: '−½∇²ψ + ½r²ψ = Eψ. States with equal a + b + c form a representation of SU(3).',
                formula: 'hermite(n, x) * hermite(l, y) * hermite(m, z) * cis(-time)',
                params: { n: [ 2, 0, 6, 'a' ], l: [ 1, 0, 6, 'b' ], m: [ 3, 0, 6, 'c' ] },
                extent: p => Math.sqrt( 2 * Math.max( p.n, p.l, p.m ) + 1 ) + 1.8, threshold: 0.2
            },
            {
                name: 'Spherical oscillator', math: '<i>r<sup>l</sup> L<sub>n</sub></i>(<i>r</i>²) <i>e</i><sup>−<i>r</i>²/2</sup> <i>Y<sub>l</sub><sup>m</sup></i>',
                note: 'The same levels, E = 2n + l + 3/2, in a basis adapted to SO(3) ⊂ SU(3).',
                formula: 'cmul(oscillator(n, l, m, R), cis(-time))',
                params: { n: [ 1, 0, 5 ], l: 3, m: 2 }, limits: lm,
                extent: p => Math.sqrt( 4 * p.n + 2 * p.l + 3 ) + 1.5, threshold: 0.2
            },
            {
                name: 'Coherent state', math: 'e<sup>−|<b>r</b>−<b>c</b>(<i>t</i>)|²/2 + <i>i</i><b>p</b>·<b>r</b></sup>',
                note: 'A Heisenberg-group translate of the ground state. It follows the classical orbit without spreading.',
                formula: 'coherentState(k, time, R)',
                params: { k: [ 2.5, 0, 4, 'radius' ] }, extent: 5, threshold: 0.2
            },
            {
                name: 'Vortex from two states', sum: true, math: '<i>h</i><sub>1</sub>(<i>x</i>) <i>h</i><sub>0</sub>(<i>y</i>) + <i>i</i> <i>h</i><sub>0</sub>(<i>x</i>) <i>h</i><sub>1</sub>(<i>y</i>)',
                note: 'Two Cartesian states with the same energy, a quarter cycle apart. Each has two lobes, and together they make a ring with angular momentum 1: the spherical state l = 1, m = 1.',
                formula: 'cmul(vec2(hermite(1, x) * hermite(0, y), hermite(0, x) * hermite(1, y)) * hermite(0, z), cis(-2.5 * time))',
                extent: 2.7, threshold: 0.25
            },
            {
                name: 'Ground + first excited', sum: true, math: '(<i>h</i><sub>0</sub>(<i>z</i>) <i>e</i><sup>−<i>it</i>/2</sup> + <i>h</i><sub>1</sub>(<i>z</i>) <i>e</i><sup>−3<i>it</i>/2</sup>) / √2',
                note: 'The simplest moving state. Each part keeps its shape, and their sum moves up and down at the classical frequency.',
                formula: '(hermite(0, z) * cis(-0.5 * time) + hermite(1, z) * cis(-1.5 * time)) / sqrt(2.0) * hermite(0, x) * hermite(0, y)',
                extent: 3.1, threshold: 0.2
            },
            {
                name: 'Cat state', sum: true, math: '|<i>α</i>⟩ + |−<i>α</i>⟩',
                note: 'Two coherent states on opposite sides of the well. They pass through each other twice per cycle, and where they overlap they interfere. The distance k sets the spacing of the fringes.',
                formula: '(exp(-0.5 * pow(x - k * cos(time), 2.0)) * cis(-k * sin(time) * x) + exp(-0.5 * pow(x + k * cos(time), 2.0)) * cis(k * sin(time) * x)) * exp(-0.5 * (y * y + z * z))',
                params: { k: [ 3.5, 0, 5, 'distance' ] }, extent: p => p.k + 1.6, threshold: 0.25
            },
            {
                name: 'Uniform field', math: 'Ai(<i>z</i>) <i>J<sub>m</sub></i>(<i>kρ</i>) <i>e<sup>imφ</sup></i>',
                note: '∇²ψ = (z − k²)ψ. A particle under a constant force: oscillating below, tunnelling above.',
                formula: 'airyAi(z) * besselJ(abs(m), k * rho) * cis(float(m) * phi - time)',
                params: { m: 1, k: [ 0.7, 0.1, 2 ] }, extent: 8, threshold: 0.3
            },
            {
                name: 'Free wave packet', math: '<i>q</i><sup>−3/2</sup> <i>e</i><sup>−|<b>r</b>−<b>k</b><i>t</i>|²/2<i>q</i></sup>, <i>q</i> = 1 + <i>it</i>',
                note: '∂ψ/∂t = ½i∇²ψ. It focuses, passes through the centre and spreads, then repeats.',
                formula: 'freePacket(k, mod(time, 6.0) - 3.0, R)',
                params: { k: 2 }, extent: 8, threshold: 0.15, range: 0.12
            }
        ]
    },

    {
        name: 'Particle in a box',
        presets: [
            {
                name: 'Box: two states', sum: true, math: '<i>ψ</i><sub>111</sub> + <i>ψ<sub>abc</sub></i>',
                note: 'The walls are the sides of the plot, and the energy is a² + b² + c². Each state on its own keeps its shape. Together the density changes at the difference of the two energies.',
                formula: 'boxState(1, 1, 1, R) * cis(-3.0 * 0.3 * time) + boxState(n, l, m, R) * cis(-float(n * n + l * l + m * m) * 0.3 * time)',
                params: { n: [ 2, 1, 6, 'a' ], l: [ 2, 1, 6, 'b' ], m: [ 1, 1, 6, 'c' ] }, extent: 1, threshold: 0.35
            },
            {
                name: 'Box: circling', sum: true, math: '<i>ψ</i><sub>111</sub> + (<i>ψ</i><sub>211</sub> + <i>iψ</i><sub>121</sub>) / √2',
                note: 'The states 211 and 121 have the same energy. Added a quarter cycle apart they carry a circulating current, and with the ground state the density travels around the box.',
                formula: 'boxState(1, 1, 1, R) * cis(-3.0 * 0.5 * time) + cmul(vec2(boxState(2, 1, 1, R), boxState(1, 2, 1, R)) / sqrt(2.0), cis(-6.0 * 0.5 * time))',
                extent: 1, threshold: 0.45
            },
            {
                name: 'Box: revival', sum: true, math: 'Σ <i>c<sub>n</sub> ψ<sub>n</sub> e</i><sup>−<i>in</i>²<i>t</i></sup>',
                note: 'A packet released at rest near one corner spreads, fills the box with interference patterns, and gathers in the opposite corner. After the same time again it is back where it started. This is exact, because every energy is a whole number times the lowest one.',
                formula: 'cmul(cmul(boxPacket(-0.4, 0.25, 0.1 * time, x), boxPacket(-0.4, 0.25, 0.1 * time, y)), boxPacket(-0.4, 0.25, 0.1 * time, z))',
                extent: 1, threshold: 0.2, range: 0.15
            }
        ]
    },

    {
        name: 'Paraxial beams · z as time',
        presets: [
            {
                name: 'Laguerre–Gauss', math: '<i>LG<sub>p</sub><sup>m</sup></i>',
                note: '∂u/∂z = ½i∇⊥²u, the free Schrödinger equation with z as time. Angular momentum m per photon.',
                formula: 'cmul(laguerreGauss(n, m, 5.0, R), cis(-time))',
                params: { n: [ 1, 0, 5, 'p' ], m: 2 }, extent: 11, threshold: 0.2
            },
            {
                name: 'Hermite–Gauss', math: '<i>HG<sub>ab</sub></i>',
                note: 'The same equation separated in x and y.',
                formula: 'cmul(hermiteGauss(n, l, 5.0, R), cis(-time))',
                params: { n: [ 2, 0, 6, 'a' ], l: [ 1, 0, 6, 'b' ] }, extent: 11, threshold: 0.2
            },
            {
                name: 'Petal beam', sum: true, math: '<i>LG<sub>p</sub><sup>m</sup></i> + <i>LG<sub>p</sub></i><sup>−<i>m</i></sup>',
                note: 'Two beams with opposite angular momentum interfere and make 2m petals.',
                formula: 'cmul(laguerreGauss(n, m, 5.0, R) + laguerreGauss(n, -m, 5.0, R), cis(-time))',
                params: { n: [ 0, 0, 4, 'p' ], m: [ 3, 1, 8 ] }, extent: 11, threshold: 0.25
            },
            {
                name: 'Twisting beam', sum: true, math: '<i>LG</i><sub>0</sub><sup>0</sup> + <i>LG</i><sub>0</sub><sup><i>m</i></sup>',
                note: 'The two parts pick up different phases on the way through the focus, so the pattern turns by half a revolution in total. It has m vortices, where the two parts cancel.',
                formula: 'cmul(laguerreGauss(0, 0, 5.0, R) + laguerreGauss(0, m, 5.0, R), cis(-time))',
                params: { m: [ 2, 1, 6 ] }, extent: 11, threshold: 0.25
            },
            {
                name: 'Airy beam', math: 'Ai(<i>x</i> − <i>z</i>²/4) Ai(<i>y</i> − <i>z</i>²/4) <i>e<sup>iχ</sup></i>',
                note: 'Keeps its shape along a parabola, thanks to the equation’s Galilean symmetry.',
                formula: 'cmul(airyBeam(R), cis(-time))',
                extent: 4.5, threshold: 0.3
            }
        ]
    },

    {
        name: 'Three-sphere · SU(2)',
        presets: [
            {
                name: 'Matrix element', math: '<i>D<sup>j</sup><sub>m′m</sub></i>',
                note: 'The Wigner functions on SU(2) ≅ S³, projected to ℝ³. By Peter–Weyl they span every function on the group.',
                formula: 'cmul(su2Element(n, l, m, R), cis(-time))',
                params: { n: [ 1, 0, 5 ], l: [ 2, - 5, 5, 'a power' ], m: [ 3, - 5, 5, 'b power' ] }, extent: 3.2, threshold: 0.5
            },
            {
                name: 'Hopf map', math: '2<i>ab̄</i>',
                note: 'S³ → S², (a, b) ↦ 2ab̄. Each phase at fixed modulus is one circle, and any two circles are linked.',
                formula: 'cmul(2.0 * cmul(s3a(R), conj(s3b(R))), cis(-time))',
                extent: 3, threshold: 0.9, range: 0.05
            },
            {
                name: 'Torus knot', math: '<i>a<sup>p</sup></i> + <i>b<sup>q</sup></i> = 0',
                note: 'Milnor’s fibration: the zero set is a (p, q) torus knot, and each hue around it is a Seifert surface.',
                formula: 'cmul(glow(cpowi(s3a(R), n) + cpowi(s3b(R), l), 0.12), cis(-time))',
                params: { n: [ 2, 1, 6, 'p' ], l: [ 3, 1, 6, 'q' ] }, extent: 2.8, threshold: 0.8, range: 0.15
            },
            {
                name: 'Monopole harmonic', math: '<i>Y<sub>q,l,m</sub></i>',
                note: 'Wu–Yang: a section of the line bundle with Chern number ∓2q over S². The phase winds at the south pole, where the Dirac string enters.',
                formula: 'cmul(monopoleY(n, l, m, R), cis(-time)) * exp(-pow(r - 9.0, 2.0))',
                params: { n: [ 1, 0, 4, 'q' ], l: 3, m: 1 }, limits: p => ( { l: [ p.n, 8 ], m: [ - p.l, p.l ] } )
            }
        ]
    },

    {
        name: 'Hyperbolic, Heisenberg, Lorentz',
        presets: [
            {
                name: 'Horospherical wave', math: '<i>P</i>(<b>x</b>, <i>ξ</i>)<sup>1 + <i>ik</i></sup>',
                note: 'The plane wave of hyperbolic space H³ = SL(2, ℂ)/SU(2), in the Poincaré ball. Δf = −(1 + k²)f.',
                formula: 'cmul(horosphericalWave(k, vec3(0.0, 0.0, 1.0), R), cis(-time))',
                params: { k: [ 4, 0, 10 ] }, extent: 1.02, threshold: 0.3, range: 0.1
            },
            {
                name: 'Twelve horospherical waves', math: 'Σ <i>P</i>(<b>x</b>, <i>ξ<sub>j</sub></i>)<sup>1 + <i>ik</i></sup>',
                note: 'The same wave sent from each vertex of an icosahedron at infinity.',
                formula: 'cmul(horosphericalStar(k, R), cis(-time))',
                params: { k: [ 4, 0, 10 ] }, extent: 1.02, threshold: 0.3
            },
            {
                name: 'Heisenberg nilmanifold', math: 'Σ <i>e</i><sup>−π<i>n</i>(<i>x</i>+<i>j</i>)² + 2π<i>in</i>(<i>jy</i>+<i>z</i>)</sup>',
                note: 'The lowest Landau level on a torus with n flux quanta, killed by X − iY with Y = ∂y + x∂z. Theta functions again.',
                formula: 'cmul(nilTheta(n, R), cis(-time))',
                params: { n: [ 2, 1, 6 ] }, extent: 1, threshold: 0.6
            },
            {
                name: 'Feynman propagator', math: '<i>e</i><sup>−<i>ikτ</i></sup> / <i>τ</i>',
                note: 'Klein–Gordon in 2 + 1 dimensions with z as time. SO(2,1) keeps the hyperboloids τ = const; outside the cone it decays.',
                formula: 'cmul(feynman(k, 0.4, R), cis(-time))',
                params: { k: 1 }, extent: 10, threshold: 0.15, range: 0.12
            },
            {
                name: 'Twisted light pulse', math: '<i>w<sup>n</sup></i> / (<i>r</i>² − (<i>t</i> − <i>ia</i>)²)<sup><i>n</i>+1</sup>',
                note: 'Solves the wave equation ∂²f/∂t² = ∇²f. A conformal image, under SO(4,2), of a static solution.',
                formula: 'twistedPulse(n, 1.5, mod(time, 12.0) - 6.0, R)',
                params: { n: [ 2, 0, 6 ] }, extent: 7, threshold: 0.1, range: 0.08
            }
        ]
    }

];
