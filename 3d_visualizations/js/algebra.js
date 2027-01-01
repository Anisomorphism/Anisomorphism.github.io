/* =====================================================================
 * algebra.js — algebraic string expressions -> numbers
 * ---------------------------------------------------------------------
 * Recursive-descent parser for the small expression language used in the
 * polyhedron coordinate tables. No eval(), no Function(), no injection
 * surface -- the data files stay pure data.
 *
 * Grammar (precedence climbing, ^ is right-associative):
 *
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/') unary)*
 *   unary   := ('+' | '-') unary | power
 *   power   := primary ('^' unary)?
 *   primary := NUMBER
 *            | IDENT '(' expr ')'
 *            | IDENT
 *            | '(' expr ')'
 *
 * Note that `unary` sits ABOVE `power`, so -2^2 is -(2^2) = -4 and not
 * (-2)^2 = 4, matching ordinary mathematical notation. `power` recurses
 * through `unary` on its right, which keeps ^ right-associative
 * (2^3^2 = 512) and still admits a signed exponent (2^-3).
 *
 * Implicit multiplication is NOT supported: write 2*phi, not 2phi. The
 * ambiguity with function application is not worth the convenience.
 * ===================================================================== */

(function (global) {
  'use strict';

  var PHI = (1 + Math.sqrt(5)) / 2;

  var CONSTANTS = {
    phi:   PHI,               // golden ratio
    iphi:  1 / PHI,           // 1/phi === phi - 1
    pi:    Math.PI,
    tau:   2 * Math.PI,
    e:     Math.E,
    sqrt2: Math.SQRT2,
    sqrt3: Math.sqrt(3),
    sqrt5: Math.sqrt(5)
  };

  var FUNCTIONS = {
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs:  Math.abs,
    sin:  Math.sin,
    cos:  Math.cos,
    tan:  Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    exp:  Math.exp,
    log:  Math.log,
    sign: Math.sign
  };

  /* ---------------------------------------------------------------- */
  /* Tokenizer                                                        */
  /* ---------------------------------------------------------------- */

  var NUM_RE   = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
  var IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*/;

  function tokenize(src) {
    var tokens = [];
    var i = 0;

    while (i < src.length) {
      var ch = src[i];

      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        i++;
        continue;
      }

      if ('+-*/^()'.indexOf(ch) !== -1) {
        tokens.push({ type: ch, pos: i });
        i++;
        continue;
      }

      var rest = src.slice(i);

      var numMatch = NUM_RE.exec(rest);
      if (numMatch) {
        tokens.push({ type: 'num', value: parseFloat(numMatch[0]), pos: i });
        i += numMatch[0].length;
        continue;
      }

      var identMatch = IDENT_RE.exec(rest);
      if (identMatch) {
        tokens.push({ type: 'ident', value: identMatch[0], pos: i });
        i += identMatch[0].length;
        continue;
      }

      throw new SyntaxError(
        'algebra: unexpected character ' + JSON.stringify(ch) +
        ' at position ' + i + ' of ' + JSON.stringify(src)
      );
    }

    tokens.push({ type: 'eof', pos: src.length });
    return tokens;
  }

  /* ---------------------------------------------------------------- */
  /* Parser / evaluator                                               */
  /* ---------------------------------------------------------------- */

  function Parser(src, scope) {
    this.src    = src;
    this.tokens = tokenize(src);
    this.index  = 0;
    this.scope  = scope || {};
  }

  Parser.prototype.peek = function () {
    return this.tokens[this.index];
  };

  Parser.prototype.next = function () {
    return this.tokens[this.index++];
  };

  Parser.prototype.expect = function (type) {
    var token = this.peek();
    if (token.type !== type) {
      throw new SyntaxError(
        'algebra: expected ' + JSON.stringify(type) + ' but found ' +
        JSON.stringify(token.type) + ' at position ' + token.pos +
        ' of ' + JSON.stringify(this.src)
      );
    }
    return this.next();
  };

  Parser.prototype.parse = function () {
    var value = this.parseExpr();
    this.expect('eof');
    return value;
  };

  Parser.prototype.parseExpr = function () {
    var value = this.parseTerm();
    for (;;) {
      var type = this.peek().type;
      if (type === '+') { this.next(); value += this.parseTerm(); }
      else if (type === '-') { this.next(); value -= this.parseTerm(); }
      else { return value; }
    }
  };

  Parser.prototype.parseTerm = function () {
    var value = this.parseUnary();
    for (;;) {
      var type = this.peek().type;
      if (type === '*') { this.next(); value *= this.parseUnary(); }
      else if (type === '/') { this.next(); value /= this.parseUnary(); }
      else { return value; }
    }
  };

  /**
   * Unary sign. Sits above `power`, so the exponent binds first and
   * -2^2 evaluates to -(2^2) = -4.
   */
  Parser.prototype.parseUnary = function () {
    var type = this.peek().type;
    if (type === '-') { this.next(); return -this.parseUnary(); }
    if (type === '+') { this.next(); return this.parseUnary(); }
    return this.parsePower();
  };

  /**
   * Exponentiation. Recursing through parseUnary on the right keeps ^
   * right-associative (2^3^2 === 2^(3^2)) while allowing a signed
   * exponent (2^-3).
   */
  Parser.prototype.parsePower = function () {
    var base = this.parsePrimary();
    if (this.peek().type === '^') {
      this.next();
      return Math.pow(base, this.parseUnary());
    }
    return base;
  };

  Parser.prototype.parsePrimary = function () {
    var token = this.next();

    if (token.type === 'num') {
      return token.value;
    }

    if (token.type === '(') {
      var inner = this.parseExpr();
      this.expect(')');
      return inner;
    }

    if (token.type === 'ident') {
      var name = token.value;

      // function application
      if (this.peek().type === '(') {
        this.next();
        var arg = this.parseExpr();
        this.expect(')');
        var fn = FUNCTIONS[name];
        if (!fn) {
          throw new SyntaxError(
            'algebra: unknown function ' + JSON.stringify(name) +
            ' in ' + JSON.stringify(this.src)
          );
        }
        return fn(arg);
      }

      // constant lookup: caller-supplied scope shadows the built-ins
      if (Object.prototype.hasOwnProperty.call(this.scope, name)) {
        return this.scope[name];
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return CONSTANTS[name];
      }

      throw new SyntaxError(
        'algebra: unknown identifier ' + JSON.stringify(name) +
        ' in ' + JSON.stringify(this.src)
      );
    }

    throw new SyntaxError(
      'algebra: unexpected token ' + JSON.stringify(token.type) +
      ' at position ' + token.pos + ' of ' + JSON.stringify(this.src)
    );
  };

  /* ---------------------------------------------------------------- */
  /* Public surface                                                   */
  /* ---------------------------------------------------------------- */

  /**
   * Evaluate one scalar. Numbers pass through untouched so coordinate
   * tables can mix `1` and `"phi/2"` freely.
   */
  function evaluate(expression, scope) {
    if (typeof expression === 'number') {
      return expression;
    }
    if (typeof expression !== 'string') {
      throw new TypeError(
        'algebra: expected a number or string, got ' + typeof expression
      );
    }
    return new Parser(expression, scope).parse();
  }

  /** Evaluate a [x, y, z] triple. */
  function evaluateVector(triple, scope) {
    if (!Array.isArray(triple) || triple.length !== 3) {
      throw new TypeError(
        'algebra: expected a 3-element array, got ' + JSON.stringify(triple)
      );
    }
    return [
      evaluate(triple[0], scope),
      evaluate(triple[1], scope),
      evaluate(triple[2], scope)
    ];
  }

  global.Algebra = {
    evaluate:       evaluate,
    evaluateVector: evaluateVector,
    CONSTANTS:      CONSTANTS,
    FUNCTIONS:      FUNCTIONS
  };

}(typeof globalThis !== 'undefined' ? globalThis : this));
