/* eslint-disable */
/* API Lab runtime: a faithful in-browser stand-in for Node + Express 5 + node-postgres.
   Runs inside a Web Worker (browser) or a vm context (tests). No eval: the user's app.js is
   concatenated after this file into the worker script. */
var LabRuntime = (function () {
  'use strict';

  /* ---------------- clock (tests can fast-forward Date) ---------------- */
  var RealDate = Date, clockOffset = 0;
  function LabDate() {
    var a = Array.prototype.slice.call(arguments);
    if (!(this instanceof LabDate)) return new RealDate(RealDate.now() + clockOffset).toString();
    var d = a.length === 0 ? new RealDate(RealDate.now() + clockOffset) : new (Function.prototype.bind.apply(RealDate, [null].concat(a)))();
    Object.setPrototypeOf(d, LabDate.prototype);
    return d;
  }
  LabDate.prototype = Object.create(RealDate.prototype);
  LabDate.prototype.constructor = LabDate;
  LabDate.now = function () { return RealDate.now() + clockOffset; };
  LabDate.parse = RealDate.parse; LabDate.UTC = RealDate.UTC;

  /* ---------------- hashing (sync, pure JS) ---------------- */
  function utf8(s) { return new TextEncoder().encode(String(s)); }
  function toBytes(x) {
    if (x instanceof Uint8Array) return x;
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    return utf8(x == null ? '' : x);
  }
  function concatBytes(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; }
  var K256 = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  function sha256(msg) {
    msg = toBytes(msg);
    var l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
    m.set(msg); m[l] = 0x80;
    var bits = l * 8; for (var i = 0; i < 8; i++) m[nb - 1 - i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
    var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], w = new Array(64);
    for (var off = 0; off < nb; off += 64) {
      for (i = 0; i < 16; i++) w[i] = (m[off+4*i]<<24)|(m[off+4*i+1]<<16)|(m[off+4*i+2]<<8)|m[off+4*i+3];
      for (i = 16; i < 64; i++) {
        var s0 = ((w[i-15]>>>7)|(w[i-15]<<25))^((w[i-15]>>>18)|(w[i-15]<<14))^(w[i-15]>>>3);
        var s1 = ((w[i-2]>>>17)|(w[i-2]<<15))^((w[i-2]>>>19)|(w[i-2]<<13))^(w[i-2]>>>10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
      }
      var a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7)), ch = (e&f)^(~e&g);
        var t1 = (hh + S1 + ch + K256[i] + w[i]) | 0;
        var S0 = ((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10)), mj = (a&b)^(a&c)^(b&c);
        var t2 = (S0 + mj) | 0;
        hh=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
      }
      h[0]=(h[0]+a)|0;h[1]=(h[1]+b)|0;h[2]=(h[2]+c)|0;h[3]=(h[3]+d)|0;h[4]=(h[4]+e)|0;h[5]=(h[5]+f)|0;h[6]=(h[6]+g)|0;h[7]=(h[7]+hh)|0;
    }
    var out = new Uint8Array(32); for (i = 0; i < 8; i++) { out[4*i]=h[i]>>>24; out[4*i+1]=(h[i]>>>16)&255; out[4*i+2]=(h[i]>>>8)&255; out[4*i+3]=h[i]&255; }
    return out;
  }
  function sha1(msg) {
    msg = toBytes(msg);
    var l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
    m.set(msg); m[l] = 0x80; var bits = l * 8; for (var i = 0; i < 8; i++) m[nb - 1 - i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
    var h0=0x67452301,h1=0xefcdab89,h2=0x98badcfe,h3=0x10325476,h4=0xc3d2e1f0,w=new Array(80);
    for (var off = 0; off < nb; off += 64) {
      for (i = 0; i < 16; i++) w[i] = (m[off+4*i]<<24)|(m[off+4*i+1]<<16)|(m[off+4*i+2]<<8)|m[off+4*i+3];
      for (i = 16; i < 80; i++) { var x = w[i-3]^w[i-8]^w[i-14]^w[i-16]; w[i] = (x<<1)|(x>>>31); }
      var a=h0,b=h1,c=h2,d=h3,e=h4;
      for (i = 0; i < 80; i++) {
        var f,k; if(i<20){f=(b&c)|(~b&d);k=0x5a827999}else if(i<40){f=b^c^d;k=0x6ed9eba1}else if(i<60){f=(b&c)|(b&d)|(c&d);k=0x8f1bbcdc}else{f=b^c^d;k=0xca62c1d6}
        var t = (((a<<5)|(a>>>27)) + f + e + k + w[i]) | 0; e=d; d=c; c=(b<<30)|(b>>>2); b=a; a=t;
      }
      h0=(h0+a)|0;h1=(h1+b)|0;h2=(h2+c)|0;h3=(h3+d)|0;h4=(h4+e)|0;
    }
    var out = new Uint8Array(20), hs=[h0,h1,h2,h3,h4]; for (i=0;i<5;i++){out[4*i]=hs[i]>>>24;out[4*i+1]=(hs[i]>>>16)&255;out[4*i+2]=(hs[i]>>>8)&255;out[4*i+3]=hs[i]&255}
    return out;
  }
  function md5(msg) {
    msg = toBytes(msg);
    var S=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    var K=[];for(var i=0;i<64;i++)K[i]=Math.floor(Math.abs(Math.sin(i+1))*4294967296)|0;
    var l=msg.length,nb=((l+9+63)>>6)<<6,m=new Uint8Array(nb);m.set(msg);m[l]=0x80;var bits=l*8;for(i=0;i<8;i++)m[nb-8+i]=Math.floor(bits/Math.pow(2,8*i))&255;
    var a0=0x67452301,b0=0xefcdab89|0,c0=0x98badcfe|0,d0=0x10325476;
    for(var off=0;off<nb;off+=64){var M=[];for(i=0;i<16;i++)M[i]=m[off+4*i]|(m[off+4*i+1]<<8)|(m[off+4*i+2]<<16)|(m[off+4*i+3]<<24);
      var A=a0,B=b0,C=c0,D=d0;
      for(i=0;i<64;i++){var F,g;if(i<16){F=(B&C)|(~B&D);g=i}else if(i<32){F=(D&B)|(~D&C);g=(5*i+1)%16}else if(i<48){F=B^C^D;g=(3*i+5)%16}else{F=C^(B|~D);g=(7*i)%16}
        F=(F+A+K[i]+M[g])|0;A=D;D=C;C=B;B=(B+((F<<S[i])|(F>>>(32-S[i]))))|0}
      a0=(a0+A)|0;b0=(b0+B)|0;c0=(c0+C)|0;d0=(d0+D)|0}
    var out=new Uint8Array(16),hs=[a0,b0,c0,d0];for(i=0;i<4;i++){out[4*i]=hs[i]&255;out[4*i+1]=(hs[i]>>>8)&255;out[4*i+2]=(hs[i]>>>16)&255;out[4*i+3]=hs[i]>>>24}
    return out;
  }
  var HASH = { sha256: { fn: sha256, block: 64 }, sha1: { fn: sha1, block: 64 }, md5: { fn: md5, block: 64 } };
  function hmac(alg, key, msg) {
    var H = HASH[alg]; key = toBytes(key);
    if (key.length > H.block) key = H.fn(key);
    var k = new Uint8Array(H.block); k.set(key);
    var ipad = new Uint8Array(H.block), opad = new Uint8Array(H.block);
    for (var i = 0; i < H.block; i++) { ipad[i] = k[i] ^ 0x36; opad[i] = k[i] ^ 0x5c; }
    return H.fn(concatBytes(opad, H.fn(concatBytes(ipad, toBytes(msg)))));
  }

  /* ---------------- Buffer (the slice of Node's Buffer people use in APIs) ---------------- */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64enc(bytes, url) {
    var s = '', i;
    for (i = 0; i + 2 < bytes.length; i += 3) { var n = (bytes[i] << 16) | (bytes[i+1] << 8) | bytes[i+2]; s += B64[n>>18] + B64[(n>>12)&63] + B64[(n>>6)&63] + B64[n&63]; }
    var r = bytes.length - i;
    if (r === 1) { n = bytes[i] << 16; s += B64[n>>18] + B64[(n>>12)&63] + (url ? '' : '=='); }
    else if (r === 2) { n = (bytes[i] << 16) | (bytes[i+1] << 8); s += B64[n>>18] + B64[(n>>12)&63] + B64[(n>>6)&63] + (url ? '' : '='); }
    return url ? s.replace(/\+/g, '-').replace(/\//g, '_') : s;
  }
  function b64dec(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
    var out = [], buf = 0, bitsN = 0;
    for (var i = 0; i < s.length; i++) { buf = (buf << 6) | B64.indexOf(s[i]); bitsN += 6; if (bitsN >= 8) { bitsN -= 8; out.push((buf >> bitsN) & 255); } }
    return new Uint8Array(out);
  }
  function hex(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); return s; }
  function LabBuffer(bytes) { var b = new Uint8Array(bytes); Object.setPrototypeOf(b, LabBuffer.prototype); return b; }
  LabBuffer.prototype = Object.create(Uint8Array.prototype);
  LabBuffer.prototype.toString = function (enc) {
    enc = (enc || 'utf8').toLowerCase();
    if (enc === 'hex') return hex(this);
    if (enc === 'base64') return b64enc(this, false);
    if (enc === 'base64url') return b64enc(this, true);
    return new TextDecoder().decode(this);
  };
  LabBuffer.prototype.toJSON = function () { return { type: 'Buffer', data: Array.from(this) }; };
  LabBuffer.prototype.equals = function (o) { if (o.length !== this.length) return false; for (var i = 0; i < o.length; i++) if (o[i] !== this[i]) return false; return true; };
  LabBuffer.from = function (v, enc) {
    if (v instanceof Uint8Array || Array.isArray(v)) return LabBuffer(v);
    enc = (enc || 'utf8').toLowerCase();
    if (enc === 'hex') { var o = new Uint8Array(String(v).length >> 1); for (var i = 0; i < o.length; i++) o[i] = parseInt(String(v).substr(i * 2, 2), 16); return LabBuffer(o); }
    if (enc === 'base64' || enc === 'base64url') return LabBuffer(b64dec(v));
    return LabBuffer(utf8(v));
  };
  LabBuffer.alloc = function (n) { return LabBuffer(new Uint8Array(n)); };
  LabBuffer.byteLength = function (s) { return typeof s === 'string' ? utf8(s).length : s.length; };
  LabBuffer.isBuffer = function (b) { return b instanceof LabBuffer; };
  LabBuffer.concat = function (list) { var n = 0; list.forEach(function (x) { n += x.length; }); var o = new Uint8Array(n), p = 0; list.forEach(function (x) { o.set(x, p); p += x.length; }); return LabBuffer(o); };

  function digestOut(bytes, enc) { var b = LabBuffer(bytes); return enc ? b.toString(enc) : b; }
  function randomBytesArr(n) { var a = new Uint8Array(n); (typeof self !== 'undefined' ? self : globalThis).crypto.getRandomValues(a); return a; }
  var cryptoModule = {
    createHash: function (alg) {
      alg = String(alg).toLowerCase().replace('-', ''); if (!HASH[alg]) throw new Error('Digest method not supported in the lab: ' + alg + ' (use sha256, sha1 or md5)');
      var parts = []; return { update: function (d) { parts.push(toBytes(d)); return this; }, digest: function (enc) { return digestOut(HASH[alg].fn(LabBuffer.concat(parts)), enc); } };
    },
    createHmac: function (alg, key) {
      alg = String(alg).toLowerCase().replace('-', ''); if (!HASH[alg]) throw new Error('HMAC algorithm not supported in the lab: ' + alg);
      var parts = []; return { update: function (d) { parts.push(toBytes(d)); return this; }, digest: function (enc) { return digestOut(hmac(alg, key, LabBuffer.concat(parts)), enc); } };
    },
    randomBytes: function (n) { return LabBuffer(randomBytesArr(n)); },
    randomUUID: function () { var b = randomBytesArr(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; var h = hex(b); return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20); },
    randomInt: function (a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.floor(Math.random() * (b - a)); },
    timingSafeEqual: function (a, b) {
      if (a.length !== b.length) { var e = new RangeError('Input buffers must have the same byte length'); e.code = 'ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH'; throw e; }
      var r = 0; for (var i = 0; i < a.length; i++) r |= a[i] ^ b[i]; return r === 0;
    },
  };

  /* bcryptjs-compatible API (lab version: salted, iterated SHA-256; same calls as the real library) */
  function bcryptHash(pw, rounds, salt) {
    rounds = rounds || 10; salt = salt || b64enc(randomBytesArr(16), true).slice(0, 22);
    var h = utf8(salt + ':' + pw); for (var i = 0; i < 64; i++) h = sha256(concatBytes(h, utf8(salt)));
    return '$2b$' + String(rounds).padStart(2, '0') + '$' + salt + b64enc(h, true).slice(0, 31);
  }
  var bcryptModule = {
    hashSync: function (pw, r) { return bcryptHash(String(pw), typeof r === 'number' ? r : 10, typeof r === 'string' ? r.slice(7, 29) : undefined); },
    hash: function (pw, r) { return Promise.resolve(bcryptModule.hashSync(pw, r)); },
    compareSync: function (pw, hashed) { if (typeof hashed !== 'string' || hashed.length < 60) return false; var rounds = parseInt(hashed.slice(4, 6), 10), salt = hashed.slice(7, 29); return bcryptHash(String(pw), rounds, salt) === hashed; },
    compare: function (pw, hashed) { return Promise.resolve(bcryptModule.compareSync(pw, hashed)); },
    genSaltSync: function (r) { return '$2b$' + String(r || 10).padStart(2, '0') + '$' + b64enc(randomBytesArr(16), true).slice(0, 22); },
    genSalt: function (r) { return Promise.resolve(bcryptModule.genSaltSync(r)); },
  };

  /* jsonwebtoken-compatible API (HS256, real JWT format) */
  function JsonWebTokenError(msg) { var e = new Error(msg); e.name = 'JsonWebTokenError'; return e; }
  function parseDur(v) {
    if (typeof v === 'number') return v;
    var m = /^(\d+)\s*(ms|s|m|h|d)?$/.exec(String(v)); if (!m) throw new Error('"expiresIn" should be a number of seconds or string representing a timespan');
    var n = +m[1]; return { ms: n / 1000, s: n, m: n * 60, h: n * 3600, d: n * 86400 }[m[2] || 's'];
  }
  var jwtModule = {
    sign: function (payload, secret, opts) {
      opts = opts || {}; if (!secret) throw new Error('secretOrPrivateKey must have a value');
      var now = Math.floor(LabDate.now() / 1000), p = Object.assign({}, payload);
      if (p.iat === undefined) p.iat = now;
      if (opts.expiresIn !== undefined) p.exp = p.iat + parseDur(opts.expiresIn);
      if (opts.subject) p.sub = String(opts.subject); if (opts.issuer) p.iss = opts.issuer; if (opts.audience) p.aud = opts.audience;
      var head = b64enc(utf8(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), true), body = b64enc(utf8(JSON.stringify(p)), true);
      return head + '.' + body + '.' + b64enc(hmac('sha256', secret, head + '.' + body), true);
    },
    verify: function (token, secret) {
      if (typeof token !== 'string' || token.split('.').length !== 3) throw JsonWebTokenError('jwt malformed');
      var parts = token.split('.'), sig = b64enc(hmac('sha256', secret, parts[0] + '.' + parts[1]), true);
      if (sig !== parts[2]) throw JsonWebTokenError('invalid signature');
      var p; try { p = JSON.parse(new TextDecoder().decode(b64dec(parts[1]))); } catch (e) { throw JsonWebTokenError('jwt malformed'); }
      if (p.exp !== undefined && Math.floor(LabDate.now() / 1000) >= p.exp) { var e2 = new Error('jwt expired'); e2.name = 'TokenExpiredError'; e2.expiredAt = new RealDate(p.exp * 1000); throw e2; }
      return p;
    },
    decode: function (token) { try { return JSON.parse(new TextDecoder().decode(b64dec(String(token).split('.')[1]))); } catch (e) { return null; } },
    JsonWebTokenError: function (m) { return JsonWebTokenError(m); },
  };

  /* ---------------- helpers ---------------- */
  var STATUS = { 100:'Continue',200:'OK',201:'Created',202:'Accepted',204:'No Content',206:'Partial Content',207:'Multi-Status',301:'Moved Permanently',302:'Found',303:'See Other',304:'Not Modified',307:'Temporary Redirect',308:'Permanent Redirect',400:'Bad Request',401:'Unauthorized',402:'Payment Required',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',406:'Not Acceptable',409:'Conflict',410:'Gone',412:'Precondition Failed',413:'Payload Too Large',415:'Unsupported Media Type',422:'Unprocessable Entity',428:'Precondition Required',429:'Too Many Requests',500:'Internal Server Error',501:'Not Implemented',502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout' };
  function inspect(v, depth) {
    depth = depth || 0;
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'string') return depth ? JSON.stringify(v) : v;
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return String(v);
    if (typeof v === 'function') return '[Function: ' + (v.name || 'anonymous') + ']';
    if (v instanceof Error) return (v.stack || (v.name + ': ' + v.message)) + (v.code ? '\n  code: ' + JSON.stringify(v.code) : '') + (v.detail ? '\n  detail: ' + JSON.stringify(v.detail) : '');
    if (v instanceof RealDate) return isNaN(v) ? 'Invalid Date' : v.toISOString();
    try { return JSON.stringify(v, function (k, x) { return typeof x === 'bigint' ? x.toString() : x; }, 2); } catch (e) { return String(v); }
  }
  function byteLen(s) { return utf8(s).length; }
  function etagOf(body) { var h = sha1(utf8(body)); return 'W/"' + byteLen(body).toString(16) + '-' + b64enc(h, false).slice(0, 27) + '"'; }

  function compilePath(path, end) {
    if (path instanceof RegExp) return { re: path, keys: [] };
    var keys = [];
    var src = String(path).replace(/\/+$/, '') || '';
    var re = src.replace(/[.+^${}()|[\]\\]/g, function (c) { return c === '{' || c === '}' ? '' : '\\' + c; })
      .replace(/\/:(\w+)\?/g, function (_, k) { keys.push(k); return '(?:/([^/]+))?'; })
      .replace(/:(\w+)(\([^)]*\))?/g, function (_, k, pat) { keys.push(k); return pat ? pat : '([^/]+)'; })
      .replace(/\/\*(\w+)/g, function (_, k) { keys.push(k); return '/(.*)'; })
      .replace(/\*/g, function () { keys.push(String(keys.length)); return '(.*)'; });
    return { re: new RegExp('^' + re + (end ? '/?$' : '(?=/|$)'), 'i'), keys: keys };
  }

  /* ---------------- the environment for one app.js ---------------- */
  function createEnv(host) {
    var apps = [], exportsObj = {}, moduleObj = { exports: exportsObj }, startupErr = null;
    var env = { NODE_ENV: 'development', PORT: '3000', JWT_SECRET: 'lab-jwt-secret-change-me', WEBHOOK_SECRET: 'whsec_lab_7Gq2', DATABASE_URL: 'postgres://lab:lab@localhost:5432/lab' };
    Object.assign(env, host.env || {});
    var processObj = { env: env, version: 'v22.11.0', platform: 'lab', exit: function () { throw new Error('process.exit() is not available in the lab'); }, on: function () {}, nextTick: function (f) { Promise.resolve().then(f); }, uptime: function () { return (LabDate.now() - bootAt) / 1000; }, hrtime: { bigint: function () { return BigInt(Math.round(performance.now() * 1e6)); } }, memoryUsage: function () { return { rss: 50e6, heapUsed: 20e6 }; } };
    var bootAt = LabDate.now(), currentReq = null;
    function log(level, args) { host.log({ kind: 'console', level: level, text: Array.prototype.map.call(args, function (a) { return inspect(a); }).join(' '), req: currentReq }); }
    var consoleObj = { log: function () { log('log', arguments); }, info: function () { log('info', arguments); }, warn: function () { log('warn', arguments); }, error: function () { log('error', arguments); }, debug: function () { log('debug', arguments); }, table: function (t) { log('log', [t]); }, time: function () {}, timeEnd: function () {} };

    /* ---- node-postgres Pool ---- */
    function DatabaseError(e) { var err = new Error(e.message); err.name = 'error'; ['code','detail','hint','constraint','table','column','schema','position','severity','where','routine','dataType'].forEach(function (k) { if (e[k] !== undefined && e[k] !== null) err[k] = e[k]; }); err.length = 100; return err; }
    function normalizeQuery(text, params) { if (text && typeof text === 'object') { params = text.values; text = text.text; } return { text: String(text), params: params || [] }; }
    function runSql(q, cid) {
      if (typeof q.text !== 'string' || !q.text.trim()) return Promise.reject(new TypeError('Client was passed a null or undefined query'));
      if (!Array.isArray(q.params)) return Promise.reject(new TypeError('Query values must be an array'));
      return host.sql(q.text, q.params.map(function (p) { return p instanceof RealDate ? p.toISOString() : (p && typeof p === 'object' && !(p instanceof Uint8Array) && !Array.isArray(p)) ? JSON.stringify(p) : p; }), cid, currentReq)
        .then(function (r) { return r; }, function (e) { throw DatabaseError(e); });
    }
    var pool = {
      query: function (text, params, cb) {
        if (typeof params === 'function') { cb = params; params = undefined; }
        var q = normalizeQuery(text, params);
        if (/^\s*(begin|start transaction|commit|rollback)\b/i.test(q.text)) host.log({ kind: 'warn', text: 'You ran "' + q.text.trim().split(/\s+/)[0].toUpperCase() + '" with db.query(). In real node-postgres every pool.query() may use a different connection, so BEGIN/COMMIT here do not wrap your other queries. Use: const client = await db.connect(); await client.query(\'BEGIN\') … client.release()', req: currentReq });
        var p = runSql(q, null);
        if (cb) { p.then(function (r) { cb(null, r); }, function (e) { cb(e); }); return undefined; }
        return p;
      },
      connect: function () {
        return host.connect(currentReq).then(function (cid) {
          var released = false, reqAtConnect = currentReq;
          return {
            query: function (text, params) { if (released) return Promise.reject(new Error('Client was released; get a new one with db.connect()')); var saved = currentReq; currentReq = reqAtConnect; var p = runSql(normalizeQuery(text, params), cid); currentReq = saved; return p; },
            release: function (err) { if (released) { host.log({ kind: 'warn', text: 'client.release() called twice. This throws in real node-postgres: "Release called on client which has already been released to the pool."', req: reqAtConnect }); return; } released = true; host.release(cid); },
          };
        });
      },
      end: function () { return Promise.resolve(); }, on: function () { return pool; },
      totalCount: 10, idleCount: 10, waitingCount: 0,
    };
    var pgModule = { Pool: function () { return pool; }, Client: function () { var c = { connect: function () { return Promise.resolve(); }, query: pool.query, end: function () { return Promise.resolve(); } }; return c; }, types: { setTypeParser: function () {} } };

    /* ---- Express ---- */
    function makeLayerList() { return []; }
    function addLayers(stack, method, path, fns, end) {
      fns.forEach(function (fn) {
        if (Array.isArray(fn)) return addLayers(stack, method, path, fn, end);
        if (typeof fn !== 'function') throw new TypeError((method ? 'app.' + method.toLowerCase() + '()' : 'app.use()') + ' requires a callback function but got a ' + (fn === null ? 'null' : typeof fn) + (fn === undefined ? '. Check that the handler you passed is defined and exported.' : ''));
        var c = compilePath(path, end);
        stack.push({ method: method, path: path, re: c.re, keys: c.keys, fn: fn, end: end });
      });
    }
    function createRouter(isApp) {
      var stack = makeLayerList(), settings = { etag: true, 'x-powered-by': true, 'json spaces': undefined, 'trust proxy': false };
      function router(req, res, out) { handle(req, res, out); }
      function handle(req, res, out) {
        var idx = 0, baseUrl = req.baseUrl || '', path = req._path;
        var savedParams = req.params;
        function next(err) {
          if (err === 'route') err = undefined;
          if (err === 'router') return out(undefined);
          var layer;
          while (idx < stack.length) {
            layer = stack[idx++];
            if (layer.method && layer.method !== req.method && !(layer.method === 'GET' && req.method === 'HEAD') && layer.method !== 'ALL') { if (layer.method) recordAllow(req, layer, path); continue; }
            var m = layer.re.exec(path || '/');
            if (!m) continue;
            if (layer.method) req._matchedRoute = true;
            var isErrHandler = layer.fn.length === 4;
            if (err && !isErrHandler) continue;
            if (!err && isErrHandler) continue;
            var params = {}; layer.keys.forEach(function (k, i) { var v = m[i + 1]; if (v !== undefined) { try { params[k] = decodeURIComponent(v); } catch (e) { params[k] = v; } } });
            req.params = Object.assign({}, layer.method ? {} : savedParams, params);
            if (!layer.method) {
              var matched = m[0], restPath = path.slice(matched.length) || '/';
              if (restPath[0] !== '/') restPath = '/' + restPath;
              return call(layer, err, matched, restPath);
            }
            req.route = { path: layer.path, method: layer.method.toLowerCase() };
            return call(layer, err, '', path);
          }
          req.params = savedParams;
          out(err);
        }
        function call(layer, err, prefix, restPath) {
          var prevPath = req._path, prevBase = req.baseUrl;
          if (prefix) { req.baseUrl = baseUrl + prefix.replace(/\/$/, ''); req._path = restPath; req.url = restPath + (req._search || ''); }
          var restore = function () { req._path = prevPath; req.baseUrl = prevBase; req.url = prevPath + (req._search || ''); };
          var nextWrapped = function (e) { if (prefix) restore(); next(e); };
          try {
            var r = err ? layer.fn(err, req, res, nextWrapped) : layer.fn(req, res, nextWrapped);
            if (r && typeof r.then === 'function') r.then(null, function (e) { nextWrapped(e || new Error('Rejected promise')); });
          } catch (e) { nextWrapped(e); }
        }
        next();
      }
      function recordAllow(req, layer, path) { if (layer.re.exec(path || '/')) { req._allow = req._allow || {}; req._allow[layer.method] = 1; } }
      router.use = function () {
        var args = Array.prototype.slice.call(arguments), path = '/';
        if (typeof args[0] === 'string' || args[0] instanceof RegExp || (Array.isArray(args[0]) && typeof args[0][0] === 'string')) path = args.shift();
        if (Array.isArray(path)) { path.forEach(function (p) { router.use.apply(router, [p].concat(args)); }); return router; }
        if (!args.length) throw new TypeError('app.use() requires a middleware function');
        addLayers(stack, null, path === '/' ? '' : path, args, false);
        return router;
      };
      ['get','post','put','patch','delete','head','options','all'].forEach(function (m) {
        router[m] = function (path) {
          if (m === 'get' && arguments.length === 1 && typeof path === 'string' && isApp) return settings[path];
          var fns = Array.prototype.slice.call(arguments, 1);
          if (!fns.length) throw new TypeError('Route.' + m + '() requires a callback function but got a undefined');
          addLayers(stack, m === 'all' ? 'ALL' : m.toUpperCase(), path, fns, true); return router;
        };
      });
      router.del = router.delete;
      router.route = function (path) { var r = {}; ['get','post','put','patch','delete','all'].forEach(function (m) { r[m] = function () { router[m].apply(router, [path].concat(Array.prototype.slice.call(arguments))); return r; }; }); return r; };
      router.param = function () { host.log({ kind: 'warn', text: 'router.param() is not supported in the lab; read req.params in the handler instead.' }); return router; };
      if (isApp) {
        router.set = function (k, v) { settings[k] = v; return router; };
        router.enable = function (k) { settings[k] = true; return router; };
        router.disable = function (k) { settings[k] = false; return router; };
        router.enabled = function (k) { return !!settings[k]; };
        router.disabled = function (k) { return !settings[k]; };
        router.listen = function (port, cb) { host.log({ kind: 'info', text: 'app.listen(' + (port || '') + ') — the lab serves your app for you; requests go straight to it.' }); if (typeof port === 'function') port(); else if (typeof cb === 'function') setTimeout(cb, 0); return { close: function (f) { if (f) f(); }, address: function () { return { port: 3000 }; } }; };
        router.locals = {};
        router._settings = settings;
      }
      router._stack = stack;
      return router;
    }
    function express() { var app = createRouter(true); apps.push(app); return app; }
    express.Router = function () { return createRouter(false); };
    express.json = function (opts) { opts = opts || {}; return function jsonParser(req, res, next) {
      if (req._bodyParsed || !req._rawBody || !/json/i.test(req.headers['content-type'] || '')) { if (req.body === undefined && !req._bodyParsed) req.body = req.body; return next(); }
      req._bodyParsed = true;
      try { req.body = JSON.parse(req._rawBody); if (opts.verify) opts.verify(req, res, LabBuffer.from(req._rawBody)); next(); }
      catch (e) { var err = new SyntaxError(String(e.message).replace(/^JSON\.parse: /, '')); err.status = 400; err.statusCode = 400; err.type = 'entity.parse.failed'; err.body = req._rawBody; err.expose = true; next(err); }
    }; };
    express.urlencoded = function () { return function (req, res, next) { if (!req._bodyParsed && /x-www-form-urlencoded/i.test(req.headers['content-type'] || '')) { req._bodyParsed = true; var o = {}; new URLSearchParams(req._rawBody).forEach(function (v, k) { o[k] = v; }); req.body = o; } next(); }; };
    express.text = function () { return function (req, res, next) { if (!req._bodyParsed && /text\//i.test(req.headers['content-type'] || '')) { req._bodyParsed = true; req.body = req._rawBody; } next(); }; };
    express.raw = function () { return function (req, res, next) { if (!req._bodyParsed) { req._bodyParsed = true; req.body = LabBuffer.from(req._rawBody || ''); } next(); }; };
    express.static = function () { return function (req, res, next) { next(); }; };

    function corsModule(opts) { opts = opts || {}; return function cors(req, res, next) {
      var origin = opts.origin === undefined ? '*' : opts.origin;
      res.set('Access-Control-Allow-Origin', origin === true ? (req.get('origin') || '*') : Array.isArray(origin) ? (origin.indexOf(req.get('origin')) >= 0 ? req.get('origin') : 'false') : origin);
      if (opts.credentials) res.set('Access-Control-Allow-Credentials', 'true');
      if (req.method === 'OPTIONS') { res.set('Access-Control-Allow-Methods', (opts.methods || 'GET,HEAD,PUT,PATCH,POST,DELETE').toString()); if (req.get('access-control-request-headers')) res.set('Access-Control-Allow-Headers', req.get('access-control-request-headers')); res.set('Content-Length', '0'); return res.status(204).end(); }
      next();
    }; }

    var modules = {
      express: express, pg: pgModule, crypto: cryptoModule, 'node:crypto': cryptoModule, bcrypt: bcryptModule, bcryptjs: bcryptModule, jsonwebtoken: jwtModule,
      cors: corsModule, dotenv: { config: function () { return { parsed: {} }; } }, 'dotenv/config': {},
      uuid: { v4: cryptoModule.randomUUID }, nanoid: { nanoid: function (n) { n = n || 21; var a = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict', b = randomBytesArr(n), s = ''; for (var i = 0; i < n; i++) s += a[b[i] & 63]; return s; } },
      url: { URL: URL, URLSearchParams: URLSearchParams }, util: { inspect: inspect, promisify: function (f) { return function () { var a = Array.prototype.slice.call(arguments); return new Promise(function (res, rej) { f.apply(null, a.concat(function (e, v) { e ? rej(e) : res(v); })); }); }; } },
      events: { EventEmitter: function () { var h = {}; this.on = function (e, f) { (h[e] = h[e] || []).push(f); return this; }; this.emit = function (e) { var a = Array.prototype.slice.call(arguments, 1); (h[e] || []).forEach(function (f) { f.apply(null, a); }); return !!(h[e] || []).length; }; this.off = function (e, f) { h[e] = (h[e] || []).filter(function (x) { return x !== f; }); return this; }; } },
    };
    modules['./db'] = pool; modules['./db.js'] = pool; modules['../db'] = pool;
    function requireFn(name) {
      if (Object.prototype.hasOwnProperty.call(modules, name)) return modules[name];
      var hint = /^(zod|joi|express-validator|validator)$/.test(name) ? ' Validation libraries are not bundled; validate by hand here (it is what interviewers want to see) and use ' + name + ' in your local project.'
        : /^(redis|ioredis)$/.test(name) ? ' Use a Map or a PostgreSQL table to stand in for Redis in the lab.'
        : /^(sequelize|prisma|@prisma\/client|knex|typeorm|mongoose)$/.test(name) ? ' The lab uses raw SQL through node-postgres (require("./db")).' : '';
      var e = new Error("Cannot find module '" + name + "'." + hint + ' Available: express, ./db (pg Pool), pg, crypto, bcryptjs, jsonwebtoken, cors, uuid, nanoid.');
      e.code = 'MODULE_NOT_FOUND'; throw e;
    }

    /* ---- request handling ---- */
    var appResolved = null;
    function getApp() {
      if (appResolved) return appResolved;
      var ex = moduleObj.exports;
      if (ex && typeof ex === 'function' && ex._settings) appResolved = ex;
      else if (ex && ex.app && ex.app._settings) appResolved = ex.app;
      else if (apps.length) { appResolved = apps[apps.length - 1]; host.log({ kind: 'warn', text: 'app.js did not export the app. Add `module.exports = app;` at the bottom (the lab used the app you created).' }); }
      return appResolved;
    }

    function handleRequest(spec) {
      return new Promise(function (resolve) {
        var app = getApp();
        var url = new URL(spec.url || spec.path || '/', 'http://localhost:3000');
        var started = performance.now(), reqId = spec.id;
        var headers = {}; Object.keys(spec.headers || {}).forEach(function (k) { headers[k.toLowerCase()] = String(spec.headers[k]); });
        var rawBody = spec.body == null ? '' : typeof spec.body === 'string' ? spec.body : JSON.stringify(spec.body);
        if (rawBody && !headers['content-type']) headers['content-type'] = 'application/json';
        if (rawBody) headers['content-length'] = String(byteLen(rawBody));
        headers.host = headers.host || 'localhost:3000';
        var query = {}; url.searchParams.forEach(function (v, k) { if (k in query) { query[k] = [].concat(query[k], v); } else query[k] = v; });
        var req = {
          method: String(spec.method || 'GET').toUpperCase(), url: url.pathname + url.search, originalUrl: url.pathname + url.search, path: url.pathname, _path: url.pathname, _search: url.search,
          baseUrl: '', query: query, params: {}, headers: headers, body: undefined, _rawBody: rawBody, rawBody: rawBody, ip: spec.ip || '127.0.0.1', ips: [], protocol: 'http', secure: false, hostname: 'localhost', subdomains: [],
          get: function (n) { n = String(n).toLowerCase(); if (n === 'referrer') n = 'referer'; return headers[n]; },
          is: function (t) { var ct = headers['content-type'] || ''; return ct.indexOf(t === 'json' ? 'json' : t) >= 0 ? t : false; },
          accepts: function (t) { var a = headers.accept || '*/*'; return a.indexOf('*/*') >= 0 || a.indexOf(t) >= 0 ? t : false; },
          app: app, res: null, cookies: {}, signedCookies: {}, socket: { remoteAddress: spec.ip || '127.0.0.1' }, connection: { remoteAddress: spec.ip || '127.0.0.1' },
        };
        Object.defineProperty(req, 'path', { get: function () { return req._path; }, enumerable: true });
        req.header = req.get;
        (headers.cookie || '').split(';').forEach(function (c) { var i = c.indexOf('='); if (i > 0) req.cookies[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
        var resHeaders = {}, finished = false, timer;
        var res = {
          statusCode: 200, locals: {}, headersSent: false, req: req, app: app,
          status: function (c) { if (typeof c !== 'number' || c < 100 || c > 999 || c % 1 !== 0) { var e = new RangeError('Invalid status code: ' + JSON.stringify(c) + '. Status code must be an integer between 100 and 999.'); e.code = 'ERR_HTTP_INVALID_STATUS_CODE'; throw e; } res.statusCode = c; return res; },
          set: function (k, v) { if (typeof k === 'object') { Object.keys(k).forEach(function (x) { res.set(x, k[x]); }); return res; } guardHeaders(); resHeaders[String(k).toLowerCase()] = Array.isArray(v) ? v.map(String) : String(v); return res; },
          get: function (k) { return resHeaders[String(k).toLowerCase()]; },
          append: function (k, v) { k = String(k).toLowerCase(); var cur = resHeaders[k]; resHeaders[k] = cur === undefined ? String(v) : [].concat(cur, String(v)); return res; },
          removeHeader: function (k) { delete resHeaders[String(k).toLowerCase()]; },
          getHeader: function (k) { return res.get(k); }, getHeaders: function () { return Object.assign({}, resHeaders); },
          type: function (t) { var map = { json: 'application/json', html: 'text/html', text: 'text/plain', txt: 'text/plain' }; return res.set('Content-Type', (map[t] || t) + (/^text|json/.test(map[t] || t) ? '; charset=utf-8' : '')); },
          location: function (u) { return res.set('Location', u === 'back' ? (req.get('referer') || '/') : u); },
          cookie: function (n, v, o) { o = o || {}; var c = n + '=' + encodeURIComponent(typeof v === 'object' ? 'j:' + JSON.stringify(v) : v) + '; Path=' + (o.path || '/'); if (o.maxAge !== undefined) c += '; Max-Age=' + Math.floor(o.maxAge / 1000) + '; Expires=' + new RealDate(LabDate.now() + o.maxAge).toUTCString(); if (o.httpOnly) c += '; HttpOnly'; if (o.secure) c += '; Secure'; if (o.sameSite) c += '; SameSite=' + (o.sameSite === true ? 'Strict' : o.sameSite[0].toUpperCase() + String(o.sameSite).slice(1)); return res.append('Set-Cookie', c); },
          clearCookie: function (n, o) { return res.cookie(n, '', Object.assign({}, o, { maxAge: 0 })); },
          json: function (obj) {
            var sp = app && app._settings['json spaces'];
            var body = obj === undefined ? '' : JSON.stringify(obj, function (k, x) { return typeof x === 'bigint' ? x.toString() : x; }, sp);
            if (!res.get('content-type')) res.set('Content-Type', 'application/json; charset=utf-8');
            return res.send(body === undefined ? '' : body, true);
          },
          send: function (body, fromJson) {
            if (body !== null && typeof body === 'object' && !(body instanceof Uint8Array) && !fromJson) return res.json(body);
            if (typeof body === 'number' && !fromJson) { host.log({ kind: 'warn', text: 'res.send(' + body + ') sends the number as the body. To set a status use res.sendStatus(' + body + ') or res.status(' + body + ').send(...)', req: reqId }); body = String(body); }
            if (body === undefined || body === null) body = '';
            if (body instanceof Uint8Array) { if (!res.get('content-type')) res.set('Content-Type', 'application/octet-stream'); body = new TextDecoder().decode(body); }
            else if (!res.get('content-type') && body !== '') res.set('Content-Type', 'text/html; charset=utf-8');
            body = String(body);
            if (app && app._settings.etag && (req.method === 'GET' || req.method === 'HEAD') && res.statusCode >= 200 && res.statusCode < 300 && !res.get('etag') && body.length) res.set('ETag', etagOf(body));
            if ((req.method === 'GET' || req.method === 'HEAD') && res.statusCode >= 200 && res.statusCode < 300 && res.get('etag') && req.get('if-none-match')) {
              var inm = req.get('if-none-match').split(',').map(function (s) { return s.trim(); });
              if (inm.indexOf(res.get('etag')) >= 0 || inm.indexOf('*') >= 0) { res.statusCode = 304; body = ''; res.removeHeader('content-type'); res.removeHeader('content-length'); }
            }
            if (res.statusCode === 204 || res.statusCode === 304) { body = ''; res.removeHeader('content-type'); }
            else res.set('Content-Length', String(byteLen(body)));
            return res.end(body);
          },
          sendStatus: function (c) { res.status(c); res.set('Content-Type', 'text/plain; charset=utf-8'); return res.send(STATUS[c] || String(c)); },
          redirect: function (a, b) { var code = typeof a === 'number' ? a : 302, to = typeof a === 'number' ? b : a; res.status(code).location(to); res.set('Content-Type', 'text/plain; charset=utf-8'); return res.send((STATUS[code] || 'Found') + '. Redirecting to ' + to); },
          end: function (data) {
            if (finished) { var e = new Error('Cannot set headers after they are sent to the client'); e.code = 'ERR_HTTP_HEADERS_SENT'; throw e; }
            finished = true; res.headersSent = true; clearTimeout(timer);
            var body = data == null ? '' : String(data); if (req.method === 'HEAD') body = '';
            finish(body);
            return res;
          },
          setHeader: function (k, v) { return res.set(k, v); }, writeHead: function (c, h) { res.status(c); if (h) res.set(h); return res; },
          write: function (chunk) { res._chunks = (res._chunks || '') + chunk; return true; },
          format: function (obj) { var fn = obj['application/json'] || obj.json || obj.default; if (fn) fn(); return res; },
          vary: function (f) { return res.append('Vary', f); }, links: function (l) { return res.set('Link', Object.keys(l).map(function (r) { return '<' + l[r] + '>; rel="' + r + '"'; }).join(', ')); },
          attachment: function () { return res; }, render: function () { throw new Error('res.render() needs a view engine; return JSON from your API instead.'); },
        };
        function guardHeaders() { if (finished) { var e = new Error('Cannot set headers after they are sent to the client'); e.code = 'ERR_HTTP_HEADERS_SENT'; throw e; } }
        req.res = res;
        if (app && app._settings['x-powered-by']) resHeaders['x-powered-by'] = 'Express';
        function finish(body) {
          if (res._chunks) body = res._chunks + body;
          var ct = resHeaders['content-type'] || '', json;
          if (/json/.test(ct) && body) { try { json = JSON.parse(body); } catch (e) {} }
          resolve({ id: reqId, status: res.statusCode, statusText: STATUS[res.statusCode] || '', headers: resHeaders, body: body, json: json, ms: Math.round((performance.now() - started) * 10) / 10 });
        }
        function finalHandler(err) {
          if (finished) { if (err) host.log({ kind: 'error', text: 'Error after response was sent: ' + inspect(err), req: reqId }); return; }
          if (err) {
            var code = err.status || err.statusCode || 500; if (code < 400 || code > 599) code = 500;
            host.log({ kind: 'error', text: inspect(err), req: reqId, unhandled: true });
            res.statusCode = code; resHeaders = { 'x-powered-by': resHeaders['x-powered-by'], 'content-security-policy': "default-src 'none'", 'x-content-type-options': 'nosniff' }; if (!resHeaders['x-powered-by']) delete resHeaders['x-powered-by'];
            res.set('Content-Type', 'text/html; charset=utf-8');
            var text = code >= 500 ? (err.stack || String(err)) : (err.expose === false ? STATUS[code] : (err.message || STATUS[code]));
            return res.send('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Error</title>\n</head>\n<body>\n<pre>' + String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>\n</body>\n</html>\n');
          }
          if (req.method === 'OPTIONS' && req._allow) { var allow = Object.keys(req._allow); if (allow.indexOf('GET') >= 0) allow.push('HEAD'); res.set('Allow', allow.join(', ')); res.set('Content-Type', 'text/plain; charset=utf-8'); return res.send(allow.join(', ')); }
          res.statusCode = 404; resHeaders = resHeaders['x-powered-by'] ? { 'x-powered-by': 'Express' } : {};
          res.set({ 'Content-Security-Policy': "default-src 'none'", 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/html; charset=utf-8' });
          res.send('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Error</title>\n</head>\n<body>\n<pre>Cannot ' + req.method + ' ' + req._path.replace(/</g, '&lt;') + '</pre>\n</body>\n</html>\n');
        }
        if (!app) { resolve({ id: reqId, status: 0, error: startupErr ? 'Your app.js failed to start: ' + startupErr : 'app.js did not create an Express app. Start with: const express = require("express"); const app = express(); … module.exports = app;' }); return; }
        timer = setTimeout(function () { if (!finished) { finished = true; resolve({ id: reqId, status: 0, timeout: true, error: 'No response after ' + ((host.timeoutMs || 5000) / 1000) + ' s. Every code path must end with res.json(), res.send(), res.sendStatus() or res.end(), or call next(err). A missing await, a forgotten return, or a db.query() waiting on an open transaction can also cause this.' }); } }, host.timeoutMs || 5000);
        currentReq = reqId;
        try { app(req, res, finalHandler); } catch (e) { finalHandler(e); }
        currentReq = null;
      });
    }

    return {
      require: requireFn, module: moduleObj, exports: exportsObj, process: processObj, console: consoleObj, Buffer: LabBuffer, Date: LabDate,
      setStartupError: function (e) { startupErr = e; },
      handle: handleRequest,
      setClockOffset: function (ms) { clockOffset = ms; },
      advanceClock: function (ms) { clockOffset += ms; },
      routes: function () { var app = getApp(); if (!app) return []; var out = []; (function walk(stack, prefix) { stack.forEach(function (l) { if (l.method) out.push([l.method === 'ALL' ? 'ALL' : l.method, (prefix + (l.path === '' ? '' : l.path)) || '/']); else if (l.fn._stack) walk(l.fn._stack, prefix + l.path); }); })(app._stack, ''); return out; },
    };
  }

  return { createEnv: createEnv, inspect: inspect, sha256hex: function (s) { return hex(sha256(s)); }, hmacHex: function (k, m) { return hex(hmac('sha256', k, m)); } };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LabRuntime;
