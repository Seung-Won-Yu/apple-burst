/*
 * 사과와 난좌(과일 받침)를 WebGL로 직접 그린다. 외부 라이브러리와 이미지 파일을 쓰지 않는다.
 * 화면에 붙지 않은 캔버스 하나에 그린 뒤, 필요한 곳에서 2D 캔버스로 옮겨 담는다.
 * WebGL을 쓸 수 없으면 create()가 null을 돌려주고, 부르는 쪽이 2D 그림으로 대신한다.
 */
(function(root) {
    const TAU = Math.PI * 2;
    // 사과 옆선: [반지름, 높이]. 아래 꼭지에서 위 꼭지까지.
    const PROFILE = [
        [0, -0.76], [0.09, -0.80], [0.20, -0.885], [0.33, -0.94], [0.48, -0.905],
        [0.67, -0.73], [0.85, -0.42], [0.955, -0.05], [0.985, 0.28], [0.915, 0.59],
        [0.755, 0.815], [0.56, 0.90], [0.375, 0.855], [0.215, 0.715], [0.095, 0.565], [0, 0.49],
    ];

    function spline(points, t) {
        const n = points.length - 1;
        const x = Math.min(n - 1e-6, Math.max(0, t * n));
        const i = Math.floor(x), f = x - i;
        const p = (k) => points[Math.min(n, Math.max(0, k))];
        const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
        return [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f
            + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f
            + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
    }

    function bodyPoint(u, t) {
        const [r0, y0] = spline(PROFILE, t);
        const low = Math.max(0, 1 - t * 1.7), high = Math.max(0, t * 2.4 - 1.5);
        const lobe = Math.cos(5 * u + 0.6) * (0.045 * low + 0.022 * high);
        const r = Math.max(0, r0 * (1 + lobe + 0.018 * Math.cos(2 * u + 0.8)));
        return [r * Math.sin(u), y0 + 0.035 * r0 * Math.cos(u - 0.9), r * Math.cos(u)];
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

    function buildMesh() {
        const data = [], index = [];
        const grid = (cols, rows, mat, at) => {
            const base = data.length / 9;
            for(let j = 0; j <= rows; j++) {
                for(let i = 0; i <= cols; i++) {
                    const u = i / cols, v = j / rows;
                    const p = at(u, v), e = 1e-3;
                    const du = sub(at(u + e, v), at(u - e, v));
                    const dv = sub(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)));
                    data.push(...p, ...norm(cross(du, dv)), u, v, mat);
                }
            }
            for(let j = 0; j < rows; j++) {
                for(let i = 0; i < cols; i++) {
                    const a = base + j * (cols + 1) + i, b = a + cols + 1;
                    index.push(a, a + 1, b, a + 1, b + 1, b);
                }
            }
        };
        grid(112, 72, 0, (u, v) => bodyPoint(u * TAU, 0.004 + v * 0.992));
        // 꼭지: 살짝 휘고 끝이 뭉툭하게 벌어진다.
        const stemAt = (v) => [0.02 + 0.15 * v * v, 0.47 + 0.70 * v, 0.02 + 0.03 * v];
        grid(18, 18, 1, (u, v) => {
            const c = stemAt(Math.min(1, v * 1.04));
            const cap = v > 0.97 ? 0 : 1;
            const r = (0.036 + 0.026 * Math.pow(v, 5) + 0.012 * Math.pow(1 - v, 3)) * cap;
            return [c[0] + r * Math.sin(u * TAU), c[1] + (cap ? 0 : 0.004), c[2] + r * Math.cos(u * TAU)];
        });
        // 잎: 가운데 맥을 따라 접히고 끝이 처진다.
        grid(16, 28, 2, (u, v) => {
            const w = (u - 0.5) * 2;
            const half = 0.21 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.8)), 0.85) * (1 - 0.25 * v);
            const along = v * 0.86;
            const wave = 0.012 * Math.sin(v * 17 + w * 2.0) * Math.abs(w);
            const lift = 0.30 * Math.sin(v * 1.9) - 0.26 * v * v + Math.abs(w) * half * 0.42 + wave;
            const s = stemAt(0.62);
            return [s[0] + along * 0.90 + w * half * 0.26, s[1] + lift, s[2] + along * 0.30 - w * half * 0.95];
        });
        return { data: new Float32Array(data), index: new Uint16Array(index) };
    }

    const NOISE = `
        float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p){
            vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
        }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
    `;

    const VERT = `
        attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aUvm;
        uniform mat3 uRot; uniform vec4 uView; // x: 배율, y: 화면비, zw: 이동
        uniform vec2 uSquash;
        varying vec3 vObj, vNor, vPos, vUvm;
        void main(){
            vec3 p = uRot * aPos; p.xy *= uSquash;
            vObj = aPos; vNor = uRot * aNor; vPos = p; vUvm = aUvm;
            float persp = 1.0 / (1.0 - p.z * 0.16);
            gl_Position = vec4(p.x * uView.x * persp / uView.y + uView.z, p.y * uView.x * persp + uView.w, -p.z * 0.3, 1.0);
        }`;

    const FRAG = `
        precision highp float;
        varying vec3 vObj, vNor, vPos, vUvm;
        uniform sampler2D uLabel; uniform vec4 uDecal; // x: 켬, y: 배율, zw: 중심
        uniform float uSeed, uDew, uDetail, uGold;
        uniform vec3 uInk;
        uniform vec3 uGround, uCrown, uSkin, uDeep, uBleed; // 품종 색: 바탕, 꼭지 둘레, 밝은 껍질, 짙은 껍질, 속에서 비치는 빛
        uniform mat3 uRot, uFace;
        ${NOISE}
        const vec3 KEY = vec3(-0.52, 0.66, 0.54);

        // 왼쪽 위 창 모양 조명, 오른쪽 옅은 반사판, 밝은 바닥이 있는 촬영대
        vec3 studio(vec3 d, float rough){
            float soft = mix(0.085, 0.55, rough);
            vec3 k = normalize(KEY);
            vec3 x = normalize(cross(vec3(0,1,0), k)), y = cross(k, x);
            float f = dot(d, k);
            vec2 q = vec2(dot(d, x), dot(d, y)) / max(f, 0.001);
            float win = smoothstep(0.40 + soft, 0.40 - soft, abs(q.x)) * smoothstep(0.52 + soft, 0.52 - soft, abs(q.y)) * step(0.0, f);
            vec3 r = normalize(vec3(0.93, 0.12, 0.34));
            float side = smoothstep(0.86 - soft * 0.4, 0.99, dot(d, r));
            vec3 sky = mix(vec3(0.30, 0.33, 0.27), vec3(0.66, 0.70, 0.62), smoothstep(-0.3, 0.9, d.y));
            sky = mix(sky, vec3(0.50, 0.53, 0.44), smoothstep(-0.1, -0.8, d.y));
            return sky * 0.62 + vec3(1.0, 0.97, 0.90) * win * mix(9.5, 2.4, rough) * (0.72 + 0.5 * clamp(q.y + 0.4, 0.0, 1.0)) + vec3(0.92, 0.98, 1.0) * side * 0.42;
        }
        vec3 tone(vec3 c){ c *= 0.92; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }

        void main(){
            vec3 V = normalize(vec3(-vPos.xy * 0.16, 1.0));
            vec3 N = normalize(vNor);
            if(dot(N, V) < 0.0 && vUvm.z > 1.5) N = -N;
            vec3 L = normalize(KEY);
            vec3 col; float gloss = 1.0, rough = 0.30, ao = 1.0, sss = 0.0; vec3 bleed = vec3(0.0);
            float ink = 0.0, t = vUvm.y, ang = vUvm.x * 6.2831853;
            vec3 face = uFace * vObj;
            vec2 luv = (face.xy - uDecal.zw) / uDecal.y + 0.5;
            if(vUvm.z < 0.5) ink = texture2D(uLabel, vec2(luv.x, 1.0 - luv.y)).a * uDecal.x * step(0.0, face.z);

            if(vUvm.z < 0.5){
                float top = smoothstep(0.80, 0.985, t), bot = smoothstep(0.17, 0.02, t);
                // 이음매가 생기지 않도록 각도는 원 위의 좌표로 바꿔 쓴다.
                vec2 ring = vec2(sin(ang), cos(ang));
                float wide = fbm(ring * 1.7 + uSeed * 7.3 + t * 0.9);
                float streak = fbm(vec2(noise(ring * 9.0 + uSeed) * 9.0 + ring.x * 13.0, ring.y * 13.0 + t * 1.3));
                float fine = noise(vec2(ring.x * 44.0 + uSeed, ring.y * 44.0 + t * 2.4));
                float blush = clamp(0.92 + (wide - 0.5) * 0.75 - top * 0.62 - bot * 0.55, 0.0, 1.0);
                blush = clamp(blush + (streak - 0.5) * 0.55 * (0.35 + top + bot), 0.0, 1.0);
                vec3 ground = mix(uGround, uCrown, top);
                vec3 skin = mix(uSkin, uDeep, clamp(streak * 1.15 - 0.08 + (wide - 0.5) * 1.2, 0.0, 1.0));
                skin *= 0.90 + 0.22 * fine;
                col = mix(ground, skin, smoothstep(0.10, 0.72, blush));
                vec3 honey = mix(vec3(0.80, 0.27, 0.006), vec3(0.95, 0.45, 0.022), clamp(streak * 1.25, 0.0, 1.0));
                honey = mix(honey, vec3(0.72, 0.12, 0.008), smoothstep(0.50, 0.86, wide) * 0.6);
                col = mix(col, honey, uGold);
                // 과점
                vec2 g = vec2(vUvm.x * 74.0, t * 50.0); vec2 id = floor(g); vec2 o = vec2(hash(id + uSeed), hash(id + 9.7 + uSeed));
                float dotR = 0.045 + 0.085 * hash(id + 3.1);
                float speck = smoothstep(dotR, dotR * 0.35, length((fract(g) - 0.22 - 0.56 * o) * vec2(1.0, 0.86))) * step(0.42, hash(id + 5.5));
                col = mix(col, vec3(0.80, 0.50, 0.26), speck * 0.36 * uDetail * (1.0 - top) * (1.0 - bot));
                col = mix(col, vec3(0.34, 0.24, 0.10), smoothstep(0.93, 1.0, t) * 0.75);
                ao = mix(1.0, 0.20, smoothstep(0.80, 0.99, t)) * mix(1.0, 0.45, smoothstep(0.26, 0.0, t));
                // 꼭지 그림자
                vec2 sh = vObj.xz - vec2(0.10, -0.10); float sd = abs(dot(sh, normalize(vec2(0.62, 0.50))));
                ao *= 1.0 - 0.45 * smoothstep(0.075, 0.0, sd) * step(0.0, sh.x) * smoothstep(0.78, 0.84, t);
                sss = 0.34; bleed = mix(uBleed, vec3(0.62, 0.22, 0.01), uGold);

                col = mix(col, uInk, ink);
                ao = mix(ao, 1.0, ink); bleed *= 1.0 - ink;
                if(uDew > 0.0){
                    // 물방울: 볼록한 법선으로 바꾸고 아래쪽에 빛을 모은다.
                    for(int k = 0; k < 2; k++){
                        float s = k == 0 ? 15.0 : 31.0;
                        vec2 c = vec2(vUvm.x * s * 2.0, t * s * 1.05); vec2 ci = floor(c);
                        float keep = step(k == 0 ? 0.80 : 0.72, hash(ci + 31.0 * float(k + 1)));
                        vec2 co = vec2(hash(ci + 1.3), hash(ci + 2.9)) * 0.4 + 0.3;
                        float cr = 0.10 + 0.19 * hash(ci + 8.8);
                        vec2 q = (fract(c) - co) / cr; q.x *= 0.92;
                        float dd = length(q);
                        if(keep > 0.5 && dd < 1.0 && t > 0.10 && t < 0.86){
                            vec3 tx = normalize(uRot * vec3(cos(ang), 0.0, -sin(ang)));
                            vec3 ty = cross(N, tx);
                            float h = smoothstep(1.0, 0.82, dd) * uDew;
                            float lens = clamp(dot(q, vec2(0.55, -0.62)), -1.0, 1.0);
                            col = mix(col, col * (0.55 + 1.25 * smoothstep(-0.5, 0.9, lens)) + vec3(0.05, 0.02, 0.01) * smoothstep(0.2, 0.9, lens), h);
                            N = normalize(mix(N, normalize(N + (tx * q.x + ty * q.y) * 0.95), h));
                        } else if(keep > 0.5 && dd < 1.35 && t > 0.10 && t < 0.86){
                            ao *= 1.0 - 0.28 * smoothstep(1.35, 1.0, dd) * smoothstep(-0.2, 0.8, q.x - q.y);
                        }
                    }
                }
            } else if(vUvm.z < 1.5){
                float fib = fbm(vec2(vUvm.x * 22.0, t * 9.0));
                col = mix(vec3(0.13, 0.065, 0.025), vec3(0.34, 0.20, 0.085), fib);
                col = mix(col, vec3(0.46, 0.33, 0.17), smoothstep(0.955, 0.975, t));
                rough = 0.85; gloss = 0.35; ao = smoothstep(0.0, 0.5, t) * 0.75 + 0.25;
            } else {
                float w = abs(vUvm.x - 0.5) * 2.0;
                float mid = smoothstep(0.07, 0.0, w);
                float vein = smoothstep(0.16, 0.0, abs(fract(t * 8.0 - w * 1.15) - 0.5)) * (1.0 - w * 0.6);
                col = mix(vec3(0.055, 0.20, 0.022), vec3(0.15, 0.36, 0.045), fbm(vec2(vUvm.x * 7.0, t * 9.0)));
                col = mix(col, vec3(0.34, 0.52, 0.14), max(mid * 0.85, vein * 0.34));
                N = normalize(N + vec3(0.0, 0.10, 0.0) * vein);
                rough = 0.55; gloss = 0.65; sss = 0.55; bleed = vec3(0.16, 0.34, 0.03);
                ao = 0.72 + 0.28 * smoothstep(0.0, 0.22, t);
            }

            float nl = dot(N, L), nv = max(dot(N, V), 0.0);
            float wrap = clamp((nl + 0.36) / 1.36, 0.0, 1.0);
            float direct = pow(wrap, 2.4);
            vec3 amb = mix(vec3(0.20, 0.20, 0.13), vec3(0.40, 0.43, 0.40), N.y * 0.5 + 0.5);
            float fill = clamp(dot(N, normalize(vec3(0.93, 0.12, 0.34))), 0.0, 1.0);
            vec3 lit = col * (vec3(1.0, 0.96, 0.88) * direct * 2.55 + amb * 0.78 + vec3(0.8, 0.88, 0.92) * fill * 0.20) * ao;
            lit += bleed * sss * smoothstep(0.55, -0.15, abs(nl - 0.04)) * 0.16 * ao;
            lit += col * ink * 0.34 * (1.0 - direct);
            vec3 R = reflect(-V, N);
            float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
            lit += studio(R, 0.0) * fres * gloss * mix(1.0, ao, 0.8) * (rough < 0.4 ? 1.0 : 0.25);
            lit += studio(R, rough) * (0.030 + 0.05 * pow(1.0 - nv, 3.0)) * gloss * ao;
            gl_FragColor = vec4(tone(lit), 1.0);
        }`;

    const TRAY_VERT = `attribute vec2 aQ; varying vec2 vQ; void main(){ vQ = aQ * 0.5 + 0.5; gl_Position = vec4(aQ, 0.0, 1.0); }`;
    const TRAY_FRAG = `
        precision highp float; varying vec2 vQ;
        uniform vec2 uGrid; uniform float uPad, uCell, uRound; uniform vec3 uTint;
        ${NOISE}
        float lip(vec2 p, vec2 size){ vec2 h = size * 0.5; vec2 q = abs(p - h) - h + uRound; return -(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRound); }
        float height(vec2 p, vec2 size){
            vec2 g = (p - uPad) / uCell;
            vec2 id = clamp(floor(g), vec2(0.0), uGrid - 1.0);
            float d = length((g - id - 0.5) * vec2(1.0, 1.02)) / 0.485;
            float bowl = d < 1.0 ? -0.23 * pow(1.0 - d * d, 0.78) : 0.0;
            // 받침 사이의 작은 돌기
            vec2 c = g - floor(g + 0.5); vec2 ci = floor(g + 0.5);
            float inside = step(0.5, ci.x) * step(ci.x, uGrid.x - 0.5) * step(0.5, ci.y) * step(ci.y, uGrid.y - 0.5);
            bowl += inside * 0.045 * smoothstep(0.17, 0.02, length(c));
            float e = lip(p, size) / uCell;
            bowl += 0.075 * smoothstep(0.17, 0.09, e) - 0.16 * smoothstep(0.055, 0.0, e);
            return bowl;
        }
        void main(){
            vec2 size = uGrid * uCell + 2.0 * uPad;
            vec2 p = vec2(vQ.x, 1.0 - vQ.y) * size;
            float e = uCell * 0.012;
            float h = height(p, size);
            vec2 grad = vec2(height(p + vec2(e, 0.0), size) - height(p - vec2(e, 0.0), size), height(p + vec2(0.0, e), size) - height(p - vec2(0.0, e), size)) / (2.0 * e / uCell);
            vec2 q = p / uCell;
            float fib = fbm(q * vec2(20.0, 26.0)) - 0.5, grain = noise(q * 74.0) - 0.5;
            float fe = 0.02;
            grad += 0.055 * vec2(fbm((q + vec2(fe, 0.0)) * 24.0) - fbm(q * 24.0), fbm((q + vec2(0.0, fe)) * 24.0) - fbm(q * 24.0)) / fe * 0.16;
            vec3 N = normalize(vec3(-grad, 1.0));
            vec3 L = normalize(vec3(-0.46, -0.58, 0.72));
            float nl = max(dot(N, L), 0.0);
            float ao = 1.0 + h * 1.15;
            vec3 col = uTint * (1.0 + fib * 0.10 + grain * 0.05);
            float fleck = smoothstep(0.80, 0.90, noise(q * vec2(31.0, 19.0) + 40.0));
            col = mix(col, uTint * 0.72, fleck * 0.22);
            vec3 lit = col * (nl * 1.12 + 0.34) * ao;
            gl_FragColor = vec4(pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
        }`;

    // Rz * Rx * Ry, 열 우선
    function rotation(pitch, yaw, roll) {
        const [cx, sx, cy, sy, cz, sz] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
        return [
            cz * cy - sz * sx * sy, sz * cy + cz * sx * sy, -cx * sy,
            -sz * cx, cz * cx, sx,
            cz * sy + sz * sx * cy, sz * sy - cz * sx * cy, cx * cy,
        ];
    }

    const RED = Object.freeze({ ground: [0.72, 0.47, 0.10], crown: [0.58, 0.55, 0.14], skin: [0.62, 0.028, 0.014], deep: [0.27, 0.004, 0.010], bleed: [0.62, 0.06, 0.02] });

    function create() {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 16;
        const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
        if(!gl) return null;

        const program = (vs, fs) => {
            const pr = gl.createProgram();
            [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
                const sh = gl.createShader(type);
                gl.shaderSource(sh, src); gl.compileShader(sh);
                gl.attachShader(pr, sh);
            });
            gl.linkProgram(pr);
            if(!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
                const logs = gl.getAttachedShaders(pr).map((sh) => gl.getShaderInfoLog(sh)).join('\n');
                throw new Error(`사과 셰이더를 만들지 못했어요: ${gl.getProgramInfoLog(pr)} ${logs}`);
            }
            const cache = {};
            return { pr, u: (name) => (cache[name] ??= gl.getUniformLocation(pr, name)), a: (name) => gl.getAttribLocation(pr, name) };
        };

        let apple, tray;
        try {
            apple = program(VERT, FRAG);
            tray = program(TRAY_VERT, TRAY_FRAG);
        } catch(error) {
            console.warn(error);
            return null;
        }
        const mesh = buildMesh();
        const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
        const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
        const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const maxSize = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));

        const begin = (w, h) => {
            if(canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            gl.viewport(0, 0, w, h);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        };
        const leafStart = mesh.index.length - 16 * 28 * 6;

        // 숫자를 사과 껍질에 입힐 무늬로 만든다.
        const labels = new Map();
        const label = (text, font) => {
            const key = `${text}|${font}`;
            if(labels.has(key)) return labels.get(key);
            const size = text.length > 1 ? 1024 : 512, c = document.createElement('canvas');
            c.width = c.height = size;
            const x = c.getContext('2d');
            x.font = font.replace('$', String(text.length > 1 ? 660 : 420));
            x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
            const m = x.measureText(text);
            x.fillText(text, size / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, size / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            labels.set(key, tex);
            return tex;
        };

        return {
            canvas, maxSize,
            lost: () => gl.isContextLost(),
            forgetLabels: () => { for(const tex of labels.values()) gl.deleteTexture(tex); labels.clear(); },
            drawApple({ width, height, slot = 0, slots = 1, leaf = true, scale = 0.86, x = 0, y = 0, pitch = 0.32, yaw = 0, roll = 0, face = null, squash = [1, 1], text = '', font = "900 $px sans-serif", decal = 1.0, decalY = 0, seed = 0, dew = 0, detail = 1, gold = 0, ink = [0.95, 0.92, 0.84], colors = RED }) {
                // slots > 1이면 가로로 이어 붙인 칸 중 slot번째에 그린다. 첫 칸에서만 지운다.
                if(slot === 0) begin(width * slots, height);
                gl.viewport(slot * width, 0, width, height);
                gl.enable(gl.DEPTH_TEST);
                gl.useProgram(apple.pr);
                gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
                [['aPos', 0], ['aNor', 12], ['aUvm', 24]].forEach(([name, offset]) => {
                    const loc = apple.a(name);
                    gl.enableVertexAttribArray(loc);
                    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 36, offset);
                });
                gl.uniformMatrix3fv(apple.u('uRot'), false, rotation(pitch, yaw, roll));
                gl.uniformMatrix3fv(apple.u('uFace'), false, rotation(...(face || [pitch, yaw, roll])));
                gl.uniform4f(apple.u('uView'), scale, width / height, x, y);
                gl.uniform2f(apple.u('uSquash'), squash[0], squash[1]);
                gl.uniform1f(apple.u('uSeed'), seed);
                gl.uniform1f(apple.u('uDew'), dew);
                gl.uniform1f(apple.u('uDetail'), detail);
                gl.uniform1f(apple.u('uGold'), gold);
                gl.uniform3f(apple.u('uInk'), ...ink);
                [['uGround', 'ground'], ['uCrown', 'crown'], ['uSkin', 'skin'], ['uDeep', 'deep'], ['uBleed', 'bleed']].forEach(([name, key]) => gl.uniform3f(apple.u(name), ...colors[key]));
                gl.uniform4f(apple.u('uDecal'), text ? 1 : 0, decal, 0, decalY);
                if(text) {
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, label(text, font));
                    gl.uniform1i(apple.u('uLabel'), 0);
                }
                gl.drawElements(gl.TRIANGLES, leaf ? mesh.index.length : leafStart, gl.UNSIGNED_SHORT, 0);
                return canvas;
            },
            drawTray({ width, height, cols, rows, pad, cell, round, tint = [0.36, 0.47, 0.30] }) {
                begin(width, height);
                gl.disable(gl.DEPTH_TEST);
                gl.useProgram(tray.pr);
                gl.bindBuffer(gl.ARRAY_BUFFER, quad);
                const loc = tray.a('aQ');
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
                gl.uniform2f(tray.u('uGrid'), cols, rows);
                gl.uniform1f(tray.u('uPad'), pad);
                gl.uniform1f(tray.u('uCell'), cell);
                gl.uniform1f(tray.u('uRound'), round);
                gl.uniform3f(tray.u('uTint'), ...tint);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                return canvas;
            },
        };
    }

    root.AppleRender = Object.freeze({ create });
})(window);
