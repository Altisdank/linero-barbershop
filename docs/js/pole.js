// Scenen på första skärmen, ritad med kod (WebGL): en upplyst barberstolpe i glas och krom
// framför en vägg där ordet sprejas fram medan man tittar, och ett svagt blåljus blinkar förbi.
//
// Scrollen bestämmer åt vilket håll och hur långt ränderna vrids, aldrig hur fort:
// farten har ett tak (PACE), mjukas in och ut, och stolpen rullar ut i vila.
const PACE = 0.55;          // högsta fart, varv per sekund
const IDLE = 0.035;         // lugn egen gång, varv per sekund
const PER_PIXEL = 1 / 900;  // varv per scrollad pixel
const SPRAY_START = 900;    // ms efter att lampan börjat tändas
const SPRAY_TIME = 5200;    // så länge tar det att spreja ordet
const LOOK_BACK = 1100;      // så länge tittar busungen bakåt mot blåljuset innan han springer
const BLUE_SECONDS = 12;    // och har passerat efter så här många sekunder
const TILT = -7 * Math.PI / 180;

// Väggens textur täcker x från -3.4 till 0.6 och y från -1.3 till 0.7 (512 pixlar per längdenhet).
const TEX = { x0: -3.4, y1: 0.7, w: 4, h: 2, unit: 512 };
const TAG_END = [-0.52, -0.62];   // ordets slut, strax till vänster om det stolpen skymmer
const TAG_LENGTH = 2.2;           // ordets längd på väggen

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 uRes;
uniform float uRot;     // varv
uniform float uOn;      // 0 släckt, 1 tänd
uniform float uCx;      // stolpens plats i bredd, 0 till 1
uniform float uZoom;    // över 1 på en smal skärm, så att hela ordet får plats
uniform sampler2D uTag; // klottret
uniform float uTagOn;
uniform vec2 uTagL;     // ordets början på väggen
uniform vec2 uTagD;     // skrivriktningen
uniform float uTagLen;
uniform float uSpray;   // 0 inget sprejat, 1 hela ordet
uniform float uBlue;    // blåljusets styrka just nu
uniform vec4 uFig;      // busungen: x, vänd (-1 vänster, 0 ryggen mot oss, 1 höger), benens fas, läge (0 borta, 1 står eller går, 2 springer)
uniform vec3 uAim;      // vart armen pekar (x, y) och om den är lyft
uniform float uLook;    // 0 unge i luvtröja, 1 nisse
uniform float uFw;      // nyårsraketernas klocka i sekunder, under noll när de inte används
uniform vec3 uPaint;    // sprejfärgen: vit, eller röd till jul
const float FLOOR = -1.40;     // där busungen står
const float FIG = 0.62;        // busungens längd
const float PI = 3.14159265;
const float TURNS = 1.12;      // rändernas stigning, varv per längdenhet
const float RG = 0.185;        // glasrörets radie
const float RI = 0.166;        // randiga insatsens radie
const float WALL = -0.47;
const vec3 BLUE = vec3(0.045, 0.16, 1.0);

float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }

// Svarvad profil för kromdelarna: q = (radie, |y|)
float chrome(vec2 q){
  float d = sdBox(q - vec2(0.0, 0.836), vec2(0.230, 0.034), 0.014);
  d = min(d, sdBox(q - vec2(0.0, 0.886), vec2(0.206, 0.022), 0.010));
  vec2 e = vec2(q.x, (q.y - 0.905) / 0.60);
  d = min(d, max(length(e) - 0.200, -e.y) * 0.60);
  d = min(d, sdBox(q - vec2(0.0, 1.040), vec2(0.026, 0.032), 0.006));
  d = min(d, length(q - vec2(0.0, 1.106)) - 0.054);
  return d;
}

vec2 map(vec3 p){
  vec2 q = vec2(length(p.xz), abs(p.y));
  float g = sdBox(q, vec2(RG, 0.806), 0.0);
  float c = chrome(q);
  return g < c ? vec2(g, 1.0) : vec2(c, 2.0);
}

vec3 normalAt(vec3 p){
  vec2 e = vec2(0.0012, -0.0012);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

// Ränderna: röd, vit, blå, vit. u räknas i varv.
vec3 bands(float u, float aa){
  float f = fract(u);
  float r = smoothstep(0.0, aa, f) - smoothstep(0.20, 0.20 + aa, f);
  float b = smoothstep(0.50, 0.50 + aa, f) - smoothstep(0.70, 0.70 + aa, f);
  vec3 col = vec3(1.0, 0.92, 0.78);
  col = mix(col, vec3(0.60, 0.008, 0.030), r);
  col = mix(col, vec3(0.012, 0.050, 0.330), b);
  return col;
}

// Avstånd till närmaste kant i ett sexkantsnät (salongens taklampor).
float hexEdge(vec2 p){
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(dot(g, s * 0.5), g.x);
}

// Det som speglas i krom och glas: salongens sexkantiga lysrör i taket och två stående ljuslådor.
vec3 env(vec3 d){
  float az = atan(d.x, d.z);
  vec3 c = vec3(0.012);
  if (d.y > 0.12) {
    vec2 cp = d.xz / d.y * 1.15 + vec2(0.31, 0.2);
    float line = smoothstep(0.075, 0.018, hexEdge(cp));
    c += vec3(0.95, 0.98, 1.00) * (2.6 * line * smoothstep(0.30, 0.62, d.y) + 0.16) * smoothstep(0.12, 0.42, d.y);
  }
  c += vec3(1.00, 0.97, 0.92) * 2.4 * smoothstep(0.20, 0.02, abs(az + 0.92)) * smoothstep(0.80, 0.30, abs(d.y - 0.05));
  c += vec3(0.86, 0.92, 1.00) * 1.3 * smoothstep(0.075, 0.01, abs(az - 1.22)) * smoothstep(0.85, 0.30, abs(d.y + 0.10));
  c += vec3(0.045) * smoothstep(0.35, 0.0, abs(d.y));
  return c;
}

// Stolpens eget sken på väggen: ränderna på baksidan lyser i sina färger.
vec3 wallGlow(vec3 wp){
  vec3 g = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    float y = -0.76 + 1.52 * float(i) / 8.0;
    vec3 dv = wp - vec3(0.0, y, 0.0);
    g += bands(-0.25 + y * TURNS + uRot, 0.13) / (0.055 + dot(dv, dv) * 5.2);
  }
  return g * 0.0150;
}

// Blåljuset kommer snett nerifrån vänster, som från gatan utanför bild.
vec3 blueLight(vec3 wp){
  vec3 dv = wp - vec3(-5.0, -1.4, 1.5);
  return BLUE * (0.052 * uBlue / (1.0 + 0.22 * dot(dv, dv)));
}

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float seg2(vec2 p, vec2 a, vec2 b, float r){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0); return length(pa - ba * h) - r; }
float cover(float d){ return 1.0 - smoothstep(-0.012, 0.012, d); }

// Busungen är en utklippt figur vid väggen, mätt i sin egen längd (fötterna i origo).
float figSide(){ return uFig.y == 0.0 ? 1.0 : uFig.y; }
vec2 figShoulder(){ return vec2(0.09 * figSide(), 0.60); }
vec2 figHand(){
  vec2 sh = figShoulder();
  if (uAim.z > 0.5) return sh + normalize((uAim.xy - vec2(uFig.x, FLOOR)) / FIG - sh) * 0.30;
  float sw = uFig.w > 1.5 ? sin(uFig.z + PI) * 0.9 : 0.25;        // armen pendlar i språnget
  return sh + vec2(sin(sw) * 0.26 * figSide(), -cos(sw) * 0.26);
}
vec4 figure(vec2 wp){
  if (uFig.w < 0.5) return vec4(0.0);
  vec2 n = (wp - vec2(uFig.x, FLOOR)) / FIG;
  if (abs(n.x) > 0.9 || n.y < -0.1 || n.y > 1.35) return vec4(0.0);
  float face = uFig.y, run = step(1.5, uFig.w);
  n.x -= 0.16 * n.y * face * run;                                  // framåtlutad när han springer
  float amp = mix(0.07, 0.24, run), lift = 0.10 * (0.3 + run);
  vec2 hip = vec2(0.0, 0.34);
  vec2 fa = vec2(sin(uFig.z) * amp + 0.07 * (1.0 - run), max(0.0, cos(uFig.z)) * lift);
  vec2 fb = vec2(-sin(uFig.z) * amp - 0.07 * (1.0 - run), max(0.0, -cos(uFig.z)) * lift);
  vec2 sh = figShoulder(), hand = figHand(), hc = vec2(0.03 * face, 0.77);
  vec3 coat = uLook > 0.5 ? vec3(0.55, 0.03, 0.04) : vec3(0.10, 0.13, 0.19);
  vec3 c = vec3(0.05, 0.05, 0.07);
  float a = cover(min(seg2(n, hip, fa, 0.055), seg2(n, hip, fb, 0.055)));             // benen
  float k = cover(sdBox(n - vec2(0.0, 0.50), vec2(0.15, 0.17), 0.09)); c = mix(c, coat, k); a = max(a, k);   // kroppen
  if (uLook > 0.5) {
    c = mix(c, vec3(0.03), cover(sdBox(n - vec2(0.0, 0.415), vec2(0.155, 0.028), 0.008)));                     // skärpet
    c = mix(c, vec3(0.85, 0.63, 0.18), cover(sdBox(n - vec2(0.05 * face, 0.415), vec2(0.032, 0.034), 0.006))); // spännet
  }
  k = cover(length(n - hc) - 0.125); c = mix(c, vec3(0.80, 0.55, 0.42), k); a = max(a, k);                   // huvudet
  if (face != 0.0) {
    k = cover(length(n - vec2(hc.x + 0.125 * face, 0.75)) - 0.035); c = mix(c, vec3(0.85, 0.50, 0.40), k); a = max(a, k);   // näsan
    c = mix(c, vec3(0.03), cover(length(n - vec2(hc.x + 0.065 * face, 0.80)) - 0.018));                                    // ögat
  }
  if (uLook > 0.5) {
    // nissen: skägg, luva med vit kant och tofs
    if (face != 0.0) { k = cover(length((n - vec2(hc.x + 0.05 * face, 0.655)) * vec2(1.0, 0.8)) - 0.105); c = mix(c, vec3(0.92), k); a = max(a, k); }
    vec2 tipp = vec2(hc.x - 0.17 * figSide(), 1.13);
    float dHat = 1.0;
    for (int i = 0; i < 7; i++) { float t = float(i) / 6.0; dHat = min(dHat, length(n - mix(vec2(hc.x, 0.87), tipp, t)) - mix(0.125, 0.032, t)); }
    k = cover(max(dHat, 0.835 - n.y)); c = mix(c, coat, k); a = max(a, k);
    k = cover(min(sdBox(n - vec2(hc.x, 0.835), vec2(0.135, 0.030), 0.02), length(n - tipp) - 0.046)); c = mix(c, vec3(0.92), k); a = max(a, k);
  } else {
    // ungen: luvan uppdragen
    float dHood = face == 0.0 ? length(n - hc) - 0.137 : max(length(n - vec2(hc.x - 0.03 * face, 0.785)) - 0.142, (hc.x + 0.02 * face - n.x) * -face);
    k = cover(dHood); c = mix(c, coat * 0.8, k); a = max(a, k);
  }
  k = cover(seg2(n, sh, hand, 0.045)); c = mix(c, coat * 1.15, k); a = max(a, k);                             // armen
  if (uAim.z > 0.5) { k = cover(sdBox(n - hand - normalize(hand - sh) * 0.07, vec2(0.040, 0.062), 0.02)); c = mix(c, vec3(0.55, 0.57, 0.60), k); a = max(a, k); }   // burken
  return vec4(c, a);
}

// En raket: stiger från marken och slår ut i en krans av gnistor som sjunker och slocknar.
void burst(vec2 p, float tl, vec2 from, vec2 c, vec3 tint, inout vec3 sparks, inout vec3 wl){
  if (tl < 0.0 || tl > 2.7) return;
  if (tl < 0.55) {
    float k = tl / 0.55; vec2 head = mix(from, c, 1.0 - (1.0 - k) * (1.0 - k));
    vec2 pa = p - from, ba = head - from; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
    float d = length(pa - ba * h);
    sparks += vec3(1.0, 0.72, 0.38) * (0.00007 / (d * d + 0.00006)) * h * h * h + vec3(1.0, 0.9, 0.7) * (0.0004 / (dot(p - head, p - head) + 0.0002));
    return;
  }
  float tb = tl - 0.55;
  vec2 d = p - c; d.y += 0.16 * tb * tb;
  float fade = exp(-1.5 * tb) * smoothstep(2.1, 1.3, tb);
  float sg = 6.2831853 / 26.0;
  for (int ring = 0; ring < 2; ring++) {
    float off = float(ring) * 0.5;
    float a0 = (floor(atan(d.y, d.x) / sg + off) + 0.5 - off) * sg;
    float r = (0.60 - 0.25 * float(ring)) * (1.0 - exp(-3.4 * tb)) * (0.82 + 0.18 * hash(vec2(a0, float(ring) + c.x)));
    vec2 q = d - vec2(cos(a0), sin(a0)) * r;
    sparks += tint * fade * (0.00026 / (dot(q, q) + 0.00009));
  }
  sparks += tint * 0.6 * exp(-dot(d, d) / 0.004) * exp(-7.0 * tb);
  wl += tint * (fade * 0.050 / (0.25 + dot(p - c, p - c) * 1.2));
}
vec3 fireworks(vec2 p, out vec3 wl){
  vec3 s = vec3(0.0); wl = vec3(0.0);
  if (uFw < 0.0) return s;
  vec2 from = vec2(-1.78, FLOOR + 0.06);
  burst(p, uFw - 1.6, from, vec2(-1.55, 0.48), vec3(1.0, 0.72, 0.30), s, wl);
  burst(p, uFw - 2.8, from, vec2(-0.78, 0.70), vec3(1.0, 0.22, 0.26), s, wl);
  burst(p, uFw - 3.9, from, vec2(-2.35, 0.28), vec3(0.50, 0.68, 1.0), s, wl);
  burst(p, uFw - 4.7, from, vec2(-1.15, 0.86), vec3(0.95, 0.95, 1.0), s, wl);
  return s;
}

void main(){
  vec2 uv = vec2(gl_FragCoord.x - uCx * uRes.x, gl_FragCoord.y - 0.5 * uRes.y) / uRes.y * uZoom;

  vec3 ro = vec3(1.62, 0.20, 5.42);
  vec3 ta = vec3(0.0, 0.0, -0.10);
  vec3 fw = normalize(ta - ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw * 1.92 + rt * uv.x + up * (uv.y + 0.022));

  // Strålar som går förbi stolpen slipper marschen: det mesta av bilden är bara vägg.
  vec2 oc = ro.xz, dd = rd.xz;
  float qa = dot(dd, dd), qb = dot(oc, dd), qc = dot(oc, oc) - 0.0676;
  bool near = qb * qb - qa * qc > 0.0;

  float t = 4.4, id = 0.0;
  if (near) for (int i = 0; i < 84; i++) {
    vec2 h = map(ro + rd * t);
    if (h.x < 0.0011) { id = h.y; break; }
    t += h.x;
    if (t > 7.4) break;
  }

  // Var sprejmunstycket pekar just nu: längs ordet, med handens små rörelser upp och ner.
  vec2 nrm = vec2(-uTagD.y, uTagD.x);
  vec2 tip = uTagL + uTagD * (uSpray * uTagLen) + nrm * (0.11 + 0.07 * sin(uSpray * 58.0));
  float spraying = smoothstep(0.0, 0.02, uSpray) * (1.0 - smoothstep(0.985, 1.0, uSpray)) * uTagOn * uAim.z;

  vec3 col;
  if (id < 0.5) {
    // Väggen
    float tw = (WALL - ro.z) / rd.z;
    vec3 wp = ro + rd * tw;
    // En gatlykta utanför bild ger väggen en svag, varm ljuspöl där ordet står.
    vec2 pool = (wp.xy - vec2(-1.55, -0.55)) * vec2(0.62, 1.0);
    vec3 fwLight;
    vec3 sparks = fireworks(wp.xy, fwLight);
    vec3 light = wallGlow(wp) * uOn + blueLight(wp) + fwLight + vec3(1.0, 0.84, 0.60) * (0.0125 * exp(-dot(pool, pool) / 1.1));
    // Klottret är vit sprejfärg: den tar upp ljuset mycket mer än den mörka väggen.
    vec2 tuv = vec2((wp.x + 3.4) / 4.0, (wp.y + 1.3) / 2.0);
    float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
    float along = dot(wp.xy - uTagL, uTagD) / uTagLen;
    float front = uSpray * 1.07 - 0.03;
    float done = smoothstep(0.0, 0.035, front - along + 0.022 * hash(floor(wp.xy * 70.0)));
    float thick = 0.72 + 0.28 * smoothstep(0.0, 0.22, front - along);    // färgen byggs på en stund efter munstycket
    float tag = texture2D(uTag, tuv).r * inside * uTagOn * done * thick;
    col = light * mix(vec3(1.0), uPaint * 13.0, tag) + uPaint * (0.030 * tag);
    // busungen står framför väggen och lyses av samma ljus
    vec4 fg = figure(wp.xy);
    col = mix(col, fg.rgb * (light * 10.0 + vec3(0.085)), fg.a);
    // sprejstrålen från burken och dimman där färgen träffar väggen
    vec2 can = vec2(uFig.x, FLOOR) + figHand() * FIG;
    float dj = seg2(wp.xy, can, tip, 0.0), hj = clamp(dot(wp.xy - can, tip - can) / max(dot(tip - can, tip - can), 0.0001), 0.0, 1.0), wj = mix(0.012, 0.075, hj);
    col += uPaint * (light * 6.0 + vec3(0.018)) * exp(-dj * dj / (wj * wj)) * (0.25 + 0.75 * hj) * spraying;
    vec2 dm = wp.xy - tip;
    col += uPaint * (light * 9.0 + vec3(0.020)) * exp(-dot(dm, dm) / 0.011) * spraying;
    col += sparks;
  } else {
    vec3 p = ro + rd * t;
    vec3 n = normalAt(p);
    vec3 rf = reflect(rd, n);
    float cosi = clamp(dot(-rd, n), 0.0, 1.0);
    float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
    float left = smoothstep(0.0, 1.0, -rf.x);
    if (id < 1.5) {
      // Glasröret med den randiga, upplysta insatsen
      vec3 inner = vec3(0.004);
      vec3 ri = refract(rd, n, 1.0 / 1.16);
      vec2 o = p.xz, d2 = ri.xz;
      float a = dot(d2, d2), b = dot(o, d2), c = dot(o, o) - RI * RI, hh = b * b - a * c;
      if (hh > 0.0 && abs(n.y) < 0.5) {
        vec3 ip = p + ri * ((-b - sqrt(hh)) / a);
        float u = atan(ip.z, ip.x) / (2.0 * PI) + ip.y * TURNS + uRot;
        float aa = 0.012;
        #ifdef GL_OES_standard_derivatives
          vec2 v = vec2(cos(2.0 * PI * u), sin(2.0 * PI * u));
          aa = clamp(length(fwidth(v)) / (2.0 * PI) * 1.3, 0.003, 0.20);
        #endif
        vec3 ni = normalize(vec3(ip.x, 0.0, ip.z));
        float facing = max(dot(ni, -ri), 0.0);
        float lamp = mix(0.07 + 0.13 * facing, 0.30 + 0.86 * pow(facing, 1.15), uOn);
        float ends = 0.72 + 0.28 * smoothstep(0.80, 0.62, abs(ip.y));
        inner = bands(u, aa) * lamp * ends;
      }
      col = inner * (1.0 - F) + env(rf) * (F * 0.9 + 0.012) + BLUE * (0.45 * uBlue * F * left);
    } else {
      // Krom
      col = env(rf) * mix(vec3(0.74, 0.75, 0.78), vec3(1.0), F);
      // rörets sken i kromet närmast glaset
      float toward = smoothstep(0.0, 0.9, -sign(p.y) * rf.y) * smoothstep(1.15, 0.80, abs(p.y));
      col += bands(atan(p.z, p.x) / (2.0 * PI) + sign(p.y) * 0.74 * TURNS + uRot, 0.14) * toward * 0.22 * uOn;
      // väggens återsken i baksidan, och blåljuset i vänsterkanten
      col += wallGlow(vec3(p.x, p.y, WALL)) * 0.9 * smoothstep(0.0, -0.9, rf.z) * uOn;
      col += BLUE * (0.55 * uBlue * left);
    }
  }

  col = mix(col, 1.0 - exp(-col), smoothstep(0.55, 1.5, col));
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

// Ordet målas en gång på en duk som blir väggens textur: skrift med sprejdimma runt och några rinningar.
function paintTag(word, family) {
  const { unit: U } = TEX, W = TEX.w * U, H = TEX.h * U;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = 'black'; x.fillRect(0, 0, W, H);
  x.font = `200px "${family}"`;
  const size = 200 * (TAG_LENGTH * U) / x.measureText(word).width;   // så att ordet blir precis TAG_LENGTH långt
  x.save();
  x.translate((TAG_END[0] - TEX.x0) * U, (TEX.y1 - TAG_END[1]) * U);
  x.rotate(TILT);
  x.font = `${size}px "${family}"`; x.textBaseline = 'alphabetic'; x.textAlign = 'right'; x.fillStyle = 'white'; x.shadowColor = 'white';
  x.globalAlpha = 0.5; x.shadowBlur = 26; x.fillText(word, 0, 0);    // sprejdimman runt strecken
  x.globalAlpha = 1; x.shadowBlur = 3; x.fillText(word, 0, 0);       // själva strecken
  x.restore();
  // Rinningar: där färgen ligger tjockast i underkant rinner den en bit.
  const px = x.getImageData(0, 0, W, H).data;
  const cols = [];
  for (let i = 0; i < W; i += 4) { for (let j = H - 1; j > 0; j--) { if (px[(j * W + i) * 4] > 210) { cols.push([i, j]); break; } } }
  x.strokeStyle = 'white'; x.lineCap = 'round'; x.shadowBlur = 2; x.shadowColor = 'white'; x.globalAlpha = 0.9;
  [[0.07, 60, 6], [0.22, 128, 7], [0.38, 44, 5], [0.55, 96, 6], [0.71, 150, 7], [0.86, 70, 6], [0.95, 40, 5]].forEach(([f, len, w]) => {
    const hit = cols[Math.floor(f * (cols.length - 1))]; if (!hit) return;
    x.lineWidth = w; x.beginPath(); x.moveTo(hit[0], hit[1] - 6); x.lineTo(hit[0], hit[1] + len); x.stroke();
  });
  return c;
}

export function mountPole(canvas, { still = false, centre = () => 0.5, limit = () => 0, tag = null, theme = 'bus', paint = [1, 1, 1] } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  gl.getExtension('OES_standard_derivatives');

  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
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
  } catch (e) { console.warn('Scenen kunde inte ritas:', e.message); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (name) => gl.getUniformLocation(prog, name);
  const u = { res: U('uRes'), rot: U('uRot'), on: U('uOn'), cx: U('uCx'), tagOn: U('uTagOn'), zoom: U('uZoom'), fig: U('uFig'), aim: U('uAim'), fw: U('uFw'), spray: U('uSpray'), blue: U('uBlue') };
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  gl.uniform1i(U('uTag'), 0);
  const dir = [Math.cos(-TILT), Math.sin(-TILT)];
  gl.uniform2f(U('uTagD'), dir[0], dir[1]);
  gl.uniform2f(U('uTagL'), TAG_END[0] - dir[0] * TAG_LENGTH, TAG_END[1] - dir[1] * TAG_LENGTH);
  gl.uniform1f(U('uTagLen'), TAG_LENGTH);
  gl.uniform1f(U('uLook'), theme === 'jul' ? 1 : 0);
  gl.uniform3f(U('uPaint'), ...paint);
  const FLOOR = -1.40;
  const start = [TAG_END[0] - dir[0] * TAG_LENGTH, TAG_END[1] - dir[1] * TAG_LENGTH];

  // Vad som händer i scenen vid en viss tid (ms sedan ordet blev klart att spreja).
  // Jul och resten av året: busungen sprejar ordet. När det är färdigt börjar blåljuset blinka, han tittar bakåt mot det och springer.
  // Nyår: ordet står redan där. Ungen tänder raketer, och springer när blåljuset kommer.
  function story(ms) {
    const s = { spray: 1, blue: -1, fig: [0, 0, 0, 0], aim: [0, 0, 0], fw: -1 };
    if (still) return s;
    if (!tagged) { s.spray = 0; return s; }
    if (theme === 'nyar') {
      const sec = ms / 1000, x0 = -1.58;
      s.fw = sec; s.blue = sec - 5.0;
      if (sec < 5.6) { s.fig = [x0, sec > 5.0 ? -1 : 0, 0, 1]; s.aim = [-1.78, FLOOR + 0.10, sec < 4.6 ? 1 : 0]; }
      else { const x = x0 + (sec - 5.6) * 1.9; s.fig = [x, 1, (sec - 5.6) * 17, x < 2.4 ? 2 : 0]; }
      return s;
    }
    const t = ms - SPRAY_START;
    const done = t >= SPRAY_TIME;                       // ordet är färdigskrivet: nu kommer blåljuset
    const p = Math.min(1, Math.max(0, t / SPRAY_TIME));
    let face = done ? -1 : 0, mode = 1;                 // han tittar bakåt, mot ljuset
    const lift = 0.11 + 0.07 * Math.sin(p * 58);
    const tip = [start[0] + dir[0] * p * TAG_LENGTH - dir[1] * lift, start[1] + dir[1] * p * TAG_LENGTH + dir[0] * lift];
    let x = tip[0] - 0.22, phase = x * 22;
    const fled = (t - SPRAY_TIME - LOOK_BACK) / 1000;   // och sedan springer han
    if (fled > 0) { x += fled * 1.9; face = 1; mode = x < 2.4 ? 2 : 0; phase = fled * 17; }
    s.spray = p; s.blue = (t - SPRAY_TIME) / 1000;
    s.fig = [x, face, phase, mode]; s.aim = [tip[0], tip[1], face === 0 && t >= 0 ? 1 : 0];
    return s;
  }

  let quality = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2); // lite översampling ger mjuka kanter
  let rot = 0.12, goal = rot, vel = 0, clock = 0, tagged = 0, tagAt = 0;
  let running = false, visible = true, paused = still, raf = 0, last = 0, lastY = window.scrollY;
  let slow = 0, frames = 0, lite = false;

  function resize() {
    const w = Math.max(1, Math.round(canvas.clientWidth * quality)), h = Math.max(1, Math.round(canvas.clientHeight * quality));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  }
  // Lysröret tänds med två korta blinkningar, som ett riktigt.
  function lampAt(ms) {
    if (ms < 120) return 0; if (ms < 170) return 0.55; if (ms < 300) return 0.04;
    if (ms < 360) return 0.75; if (ms < 470) return 0.10;
    return Math.min(1, 0.35 + (ms - 470) / 700);
  }
  // Blåljuset: två mjuka blinkar per varv, långt under tre i sekunden, och bara en kort stund.
  function blueAt(seconds) {
    if (seconds <= 0 || seconds >= BLUE_SECONDS) return 0;
    const envelope = Math.min(1, seconds / 1.2) * (1 - Math.min(1, Math.max(0, (seconds - (BLUE_SECONDS - 2.5)) / 2.5)));
    const phase = seconds * 0.85 * 2 * Math.PI;
    return envelope * (Math.pow(Math.max(0, Math.sin(phase)), 8) + 0.6 * Math.pow(Math.max(0, Math.sin(phase + 2.2)), 8));
  }
  function draw() {
    resize();
    const now = story(tagged ? clock - tagAt : 0);
    gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform1f(u.rot, rot);
    gl.uniform1f(u.on, still ? 1 : lampAt(clock)); gl.uniform1f(u.cx, centre());
    // Ordet når 0,975 bildhöjder till vänster om stolpen. Zooma ut när det annars skulle gå förbi gränsen (texten eller skärmkanten).
    gl.uniform1f(u.zoom, Math.max(1, 0.975 / ((centre() - limit()) * canvas.width / canvas.height)));
    gl.uniform1f(u.tagOn, tagged); gl.uniform1f(u.spray, now.spray); gl.uniform1f(u.blue, blueAt(now.blue));
    gl.uniform4f(u.fig, ...now.fig); gl.uniform3f(u.aim, ...now.aim); gl.uniform1f(u.fw, now.fw);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (!paused) {
      clock += dt * 1000;
      goal += IDLE * dt;
      // mjuk följning mot målet med fartgräns: ingen ryckighet hur fort man än scrollar
      const want = Math.max(-PACE, Math.min(PACE, (goal - rot) * 2.2));
      vel += (want - vel) * Math.min(1, dt * 3.2);
      rot += vel * dt;
    }
    const t0 = performance.now(); draw();
    if (!lite && frames < 40) {           // mät de första bildrutorna, växla ner på en långsam enhet
      gl.finish(); frames++; if (performance.now() - t0 > 24) slow++;
      if (frames === 40 && slow > 20) { lite = true; quality = Math.max(0.75, quality * 0.55); canvas.dataset.lite = '1'; }
    }
    if (running && !paused) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (running && visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  function setRunning() {
    const should = visible && !document.hidden;
    if (should && !running) { running = true; kick(); }
    else if (!should && running) { running = false; if (raf) cancelAnimationFrame(raf), raf = 0; }
  }

  window.addEventListener('scroll', () => {
    const y = window.scrollY; if (!paused) { goal += (y - lastY) * PER_PIXEL; kick(); } lastY = y;
  }, { passive: true });
  window.addEventListener('resize', () => { if (!raf) draw(); });
  document.addEventListener('visibilitychange', setRunning);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; setRunning(); }, { threshold: 0.02 }).observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; });

  // Ordet kommer på väggen så fort skriften är laddad.
  if (tag && document.fonts) {
    document.fonts.load(`200px "${tag.family}"`).then((found) => {
      if (!found.length) return;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, paintTag(tag.word, tag.family));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      tagged = 1; tagAt = clock;
      if (!raf) draw();
    }).catch(() => {});
  }

  if (still) draw(); else setRunning();
  return {
    pause(v) { paused = v; if (!v) { goal = rot; lastY = window.scrollY; kick(); } },
    get paused() { return paused; },
    redraw: draw,
    seek(ms) { clock = tagAt + ms; rot = goal = 0.12 + IDLE * ms / 1000; vel = 0; if (!raf) draw(); },   // hoppa i scenens tid, för granskning
  };
}
