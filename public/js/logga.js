// Loggan som tänds på en kaklad salongsvägg. Scenen är ritad med kod (WebGL) och styrs helt av scrollen:
// först ett varmt ljus över kaklet, sedan sveper barberstolpens ränder över väggen och lämnar loggan lysande, med ånga som stiger.
// Inget rör sig när man inte scrollar. Förlagan är salongens egen åtta sekunder långa logga-film.

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uP;          // 0 i början av avsnittet, 1 i slutet
uniform sampler2D uLogo;   // vit logga på svart, med plats runt om för glöden

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

// Stolpens ränder: röd, vit, blå, vit.
vec3 bands(float u){
  float f = fract(u);
  float r = smoothstep(0.0, 0.03, f) - smoothstep(0.20, 0.23, f);
  float b = smoothstep(0.50, 0.53, f) - smoothstep(0.70, 0.73, f);
  vec3 col = vec3(1.0, 0.93, 0.80);
  col = mix(col, vec3(0.75, 0.03, 0.06), r);
  return mix(col, vec3(0.05, 0.12, 0.60), b);
}

void main(){
  float narrow = min(1.0, uRes.x / uRes.y * 1.25);            // smal skärm: loggan får plats på bredden
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y / mix(0.94, 1.05, uP);

  // Kaklet
  vec2 g = uv / 0.115, id = floor(g), f = fract(g) - 0.5;
  float edge = max(abs(f.x), abs(f.y));
  float grout = smoothstep(0.455, 0.490, edge), bevel = smoothstep(0.30, 0.455, edge);
  float tone = 0.20 + 0.10 * hash(id);

  // Loggan och dess glöd (glöden är samma bild läst ur de suddiga, mindre kopiorna)
  vec2 lu = uv / (0.92 * narrow) + 0.5;
  float inside = step(0.0, lu.x) * step(lu.x, 1.0) * step(0.0, lu.y) * step(lu.y, 1.0);
  float logo = texture2D(uLogo, lu).r * inside;
  float halo = (texture2D(uLogo, lu, 4.5).r * 0.9 + texture2D(uLogo, lu, 6.5).r * 0.6) * inside;

  // Ljusfronten sveper snett över väggen, med stolpens ränder i kanten
  float along = uv.x * 0.8 + uv.y * 0.6;
  float front = mix(-1.3, 1.4, smoothstep(0.14, 0.80, uP));
  float lit = smoothstep(0.0, 0.10, front - along);
  float rim = smoothstep(0.30, 0.0, abs(front - along - 0.08));
  vec3 stripes = bands((uv.x - uv.y) * 3.0 + uP * 2.0);

  // Först ett varmt ljus som visar kaklet, sedan loggans eget sken
  float warmth = smoothstep(0.0, 0.16, uP) * (1.0 - smoothstep(0.50, 0.90, uP));
  vec2 lp = uv - vec2(-0.22, 0.10);
  vec3 light = vec3(1.0, 0.60, 0.28) * (0.55 * warmth * exp(-dot(lp, lp) * 1.5));
  light += vec3(1.0, 0.95, 0.86) * (halo * 0.55 * lit * smoothstep(0.30, 0.95, uP));
  light += stripes * (0.30 * rim) + vec3(0.012);

  vec3 col = light * tone * (1.0 - 0.60 * grout) * (1.0 - 0.22 * bevel) + light * 0.035 * (1.0 - grout);

  // Ångan stiger med scrollen och lyses av det som finns nära
  float steam = fbm(uv * 2.2 + vec2(0.0, -uP * 1.3)) * fbm(uv * 4.1 + vec2(uP * 0.7, -uP * 2.2));
  col += (light + vec3(0.015)) * steam * 0.85 * smoothstep(0.04, 0.40, uP);

  // Själva loggan: svagt anad innan ljuset når den, sedan vit med en kort blänk på slutet
  float flare = 1.0 + 0.7 * smoothstep(0.80, 0.91, uP) * (1.0 - smoothstep(0.91, 1.0, uP));
  col += vec3(0.5) * logo * (1.0 - lit) * 0.05 * smoothstep(0.05, 0.30, uP);
  col += vec3(1.0, 0.97, 0.90) * logo * lit * smoothstep(0.20, 0.75, uP) * flare * 1.1;

  col *= 1.0 - 0.50 * dot(uv, uv);
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

export function mountLogo(section, canvas, src, { still = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return false;
  const compile = (type, code) => {
    const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn('Logga-scenen kunde inte ritas:', e.message); return false; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'uRes'), uP = gl.getUniformLocation(prog, 'uP');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));

  let shown = still ? 1 : 0, raf = 0, last = 0;
  const target = () => {
    if (still) return 1;
    const r = section.getBoundingClientRect(), room = r.height - window.innerHeight;
    return room > 0 ? Math.min(1, Math.max(0, -r.top / room)) : 1;
  };
  function draw() {
    const q = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(canvas.clientWidth * q)), h = Math.max(1, Math.round(canvas.clientHeight * q));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(uRes, w, h); gl.uniform1f(uP, shown);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // Bilden glider mjukt efter scrollen i stället för att hoppa med varje steg på hjulet.
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const goal = target();
    shown += (goal - shown) * Math.min(1, dt * 7);
    if (Math.abs(goal - shown) < 0.0006) shown = goal;
    draw();
    if (shown !== goal) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const img = new Image();
  img.onload = () => {
    // Loggan ritas mitt på en kvadratisk duk med luft runt om, så att glöden får plats.
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d'); x.fillStyle = 'black'; x.fillRect(0, 0, 1024, 1024);
    const s = 660 / Math.max(img.width, img.height), w = img.width * s, h = img.height * s;
    x.drawImage(img, (1024 - w) / 2, (1024 - h) / 2, w, h);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    kick();
  };
  img.src = src;

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  draw();
  return true;
}
