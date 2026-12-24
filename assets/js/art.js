'use strict';

/* 사과 그림. WebGL로 한 번 구워 두고 게임 중에는 옮겨 찍기만 한다. */
const Art = {
    gl: null, tried: false,
    VARIANTS: 5, BLEED: 1.36,
    size: 0, atlas: null, shadow: null, rolls: null, rollSize: 0, drops: null, variety: VARIETIES[0],

    // 품종을 바꾸면 구워 둔 그림을 버리고 다음에 쓸 때 다시 굽는다.
    use(variety) {
        if(this.variety === variety) return;
        this.variety = variety;
        this.atlas = this.rolls = this.drops = null;
    },
    paint(gold = 0, variety = this.variety) {
        return { gold, ink: gold ? [0.030, 0.007, 0.002] : variety.ink, colors: variety.colors };
    },
    // 고르기 버튼에 들어가는 작은 사과. 그림자 위에 색 있는 사과를 겹쳐 두고, 모은 만큼 아래에서부터 차오르게 한다.
    drawSeed(el, variety) {
        if(!el.children.length) el.append(document.createElement('canvas'), document.createElement('canvas'));
        const size = Math.round((Number.parseFloat(getComputedStyle(el).width) || 44) * Math.min(3, window.devicePixelRatio || 1)), gl = this.renderer();
        const [shade, color] = [...el.children].map((c) => { c.width = c.height = size; return c.getContext('2d'); });
        if(gl) color.drawImage(gl.drawApple({ width: size * 2, height: size * 2, scale: 0.74, y: -0.07, pitch: 0.31, seed: 1, ...this.paint(0, variety) }), 0, 0, size, size);
        else this.flatApple(color, size / 2, size * 0.53, size, '', 0, 0, variety);
        shade.drawImage(color.canvas, 0, 0);
        shade.globalCompositeOperation = 'source-in';
        shade.fillStyle = 'rgba(22, 48, 31, 0.24)'; shade.fillRect(0, 0, size, size);
    },
    // 사과 몸통은 그림 높이의 22%에서 92% 사이에 있다.
    fillSeed(el, ratio) {
        el.style.setProperty('--empty', ratio >= 1 ? '0%' : ratio <= 0 ? '100%' : `${92 - ratio * 70}%`);
    },

    renderer() {
        if(this.gl && !this.gl.lost()) return this.gl;
        if(this.tried && !this.gl) return null;
        this.tried = true;
        this.gl = window.AppleRender?.create() || null;
        return this.gl;
    },

    canvas(width, height) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(width));
        c.height = Math.max(1, Math.round(height));
        return c;
    },

    // 사과 여러 개를 한 줄로 그려 out의 (0, y)에 size 크기로 옮긴다.
    row(out, y, size, count, options) {
        const x = out.getContext('2d');
        const gl = this.renderer();
        if(!gl) {
            for(let i = 0; i < count; i++) this.flatApple(x, i * size + size / 2, y + size / 2, size, options(i).text, options(i).roll || 0, options(i).gold);
            return;
        }
        const big = Math.floor(Math.min(size * 2, gl.maxSize / count));
        let sheet;
        for(let i = 0; i < count; i++) {
            sheet = gl.drawApple({ width: big, height: big, slot: i, slots: count, font: LABEL_FONT, ...options(i) });
        }
        x.imageSmoothingQuality = 'high';
        x.drawImage(sheet, 0, 0, big * count, big, 0, y, size * count, size);
    },

    broke(gl) { return this.gl !== gl || Boolean(gl?.lost()); },

    // 게임판 사과: 가로로 0(숫자 없음)~9, 세로로 모양 변형
    // 굽는 도중에 그래픽 장치를 잃으면 일부가 비어 있다. 그때만 한 번 더 굽는다.
    bakeBoard(cellPx, again = false) {
        const size = Math.round(cellPx * this.BLEED / 2) * 2;
        if(this.size === size && this.atlas) return;
        this.size = size;
        this.atlas = this.canvas(size * 10, size * (this.VARIANTS + 1));
        const gl = this.renderer();
        // 마지막 줄은 황금 사과. 밝은 껍질이라 숫자를 짙게 쓴다.
        for(let v = 0; v <= this.VARIANTS; v++) {
            this.row(this.atlas, v * size, size, 10, (i) => ({
                scale: 0.665, y: -0.055, pitch: 0.34, yaw: (v % this.VARIANTS - 2) * 0.16, roll: [0.05, -0.06, 0.0, 0.08, -0.03, 0.04][v], seed: v * 1.7,
                ...this.paint(v === this.VARIANTS ? 1 : 0),
                text: i ? String(i) : '', decal: 1.70, decalY: -0.09, detail: 0.6,
            }));
        }
        if(!again && this.broke(gl)) { this.atlas = null; this.bakeBoard(cellPx, true); return; }
        this.shadow = this.canvas(cellPx * 1.5, cellPx * 1.5);
        const s = this.shadow.width, x = this.shadow.getContext('2d');
        const g = x.createRadialGradient(s / 2, s / 2, s * 0.12, s / 2, s / 2, s * 0.40);
        g.addColorStop(0, 'rgba(24, 44, 16, 0.66)'); g.addColorStop(0.62, 'rgba(24, 44, 16, 0.42)'); g.addColorStop(1, 'rgba(24, 44, 16, 0)');
        x.fillStyle = g; x.fillRect(0, 0, s, s);
    },

    bakeTray(el, { cols, rows, pad, cell, dpr }, again = false) {
        const w = Math.round((cols * cell + pad * 2) * dpr), h = Math.round((rows * cell + pad * 2) * dpr);
        const round = cell * 0.42;
        if(el.width === w && el.height === h && el.dataset.baked === this.variety.id) return;
        el.width = w; el.height = h; el.dataset.baked = this.variety.id;
        const x = el.getContext('2d');
        const gl = this.renderer();
        if(gl) {
            const k = Math.min(1, gl.maxSize / Math.max(w, h));
            x.drawImage(gl.drawTray({ width: Math.round(w * k), height: Math.round(h * k), cols, rows, pad: pad * dpr * k, cell: cell * dpr * k, round: round * dpr * k, tint: this.variety.tray }), 0, 0, w, h);
            if(!again && this.broke(gl)) { el.dataset.baked = ''; this.bakeTray(el, { cols, rows, pad, cell, dpr }, true); }
            return;
        }
        x.fillStyle = '#a5bf97'; x.fillRect(0, 0, w, h);
        for(let r = 0; r < rows; r++) for(let c = 0; c < cols; c++) {
            const cx = (pad + (c + 0.5) * cell) * dpr, cy = (pad + (r + 0.5) * cell) * dpr, rad = cell * 0.47 * dpr;
            const g = x.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad);
            g.addColorStop(0, '#6f8b63'); g.addColorStop(1, '#b4cca6');
            x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
        }
    },

    dropSprites() {
        return this.drops ??= [this.variety.juice[0], ['#fffdf2', '#f6e2ae', '#c79d56'], this.variety.juice[1], ['#fff8d2', '#ffc21f', '#a86a04']].map(([light, mid, dark]) => {
            const c = this.canvas(64, 64), x = c.getContext('2d');
            const g = x.createRadialGradient(24, 20, 2, 32, 32, 31);
            g.addColorStop(0, light); g.addColorStop(0.42, mid); g.addColorStop(0.9, dark); g.addColorStop(1, mid);
            x.globalAlpha = 0.94; x.fillStyle = g; x.beginPath(); x.arc(32, 32, 30, 0, Math.PI * 2); x.fill();
            x.globalAlpha = 0.9; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(22, 19, 7, 4.5, -0.7, 0, Math.PI * 2); x.fill();
            x.globalAlpha = 0.35; x.beginPath(); x.ellipse(42, 47, 9, 4, -0.7, 0, Math.PI * 2); x.fill();
            return c;
        });
    },

    // 결과 화면에 쌓이는 사과. 빛 방향이 유지되도록 굴러간 각도별로 굽는다.
    ROLLS: 12,
    bakeRolls(radiusPx, again = false) {
        const size = Math.round(radiusPx * 2 * 1.5);
        if(this.rollSize === size && this.rolls) return;
        this.rollSize = size;
        this.rolls = this.canvas(size * this.ROLLS, size * 3);
        const gl = this.renderer();
        for(let k = 0; k < 3; k++) {
            this.row(this.rolls, k * size, size, this.ROLLS, (i) => ({
                scale: 0.68, pitch: k === 1 ? 0.62 : 0.24, ...this.paint(k === 2 ? 1 : 0), yaw: i * 1.3, roll: -i * Math.PI * 2 / this.ROLLS, seed: i * 0.9 + k * 4, detail: 0.8, leaf: (i + k) % 3 === 0,
            }));
        }
        if(!again && this.broke(gl)) { this.rolls = null; this.bakeRolls(radiusPx, true); }
    },

    // WebGL이 없는 기기에서 쓰는 2D 사과
    flatApple(x, cx, cy, size, text, roll, gold = 0, variety = this.variety) {
        const r = size / 2 * 0.655;
        x.save(); x.translate(cx, cy); x.rotate(-roll); x.scale(r, r);
        x.fillStyle = '#5a3a1c'; x.fillRect(-0.05, -1.12, 0.1, 0.4);
        x.fillStyle = '#3f8f35'; x.beginPath(); x.ellipse(0.32, -1.0, 0.32, 0.15, -0.4, 0, Math.PI * 2); x.fill();
        const g = x.createRadialGradient(-0.38, -0.45, 0.05, 0.1, 0.1, 1.15);
        (gold ? ['#fff0b0', '#f5b82a', '#a86a04'] : variety.flat).forEach((color, i) => g.addColorStop([0, 0.3, 1][i], color));
        x.fillStyle = g; x.beginPath(); x.moveTo(0, -0.72);
        x.bezierCurveTo(0.5, -1.02, 1.05, -0.62, 0.98, 0.05); x.bezierCurveTo(0.92, 0.62, 0.5, 1.02, 0, 0.88);
        x.bezierCurveTo(-0.5, 1.02, -0.92, 0.62, -0.98, 0.05); x.bezierCurveTo(-1.05, -0.62, -0.5, -1.02, 0, -0.72); x.fill();
        if(text) {
            x.fillStyle = gold ? '#4a2a08' : variety.ink ? '#1b2410' : '#fbf6e8'; x.textAlign = 'center'; x.textBaseline = 'middle';
            x.font = `900 ${text.length > 1 ? 0.95 : 1.15}px ${FONT}`; x.fillText(text, 0, 0.1);
        }
        x.restore();
    },

    // 한 점을 가운데로 돌려 그리기. 사과마다 save, translate, rotate, restore를 부르는 것보다 명령이 절반이다.
    // x.k는 그 층의 해상도(CSS 1px에 몇 픽셀)다. 느린 기기에서는 움직이는 층만 낮아진다.
    turn(x, cx, cy, rot) {
        const c = Math.cos(rot) * x.k, s = Math.sin(rot) * x.k;
        x.setTransform(c, s, -s, c, cx * x.k, cy * x.k);
    },
    unturn(x) { x.setTransform(x.k, 0, 0, x.k, 0, 0); },

    drawCell(x, apple, cx, cy, scale, rot, dpr) {
        const s = this.size / dpr * scale;
        const sx = (apple.hide ? 0 : apple.val) * this.size, sy = apple.v * this.size;
        if(rot) {
            this.turn(x, cx, cy, rot);
            x.drawImage(this.atlas, sx, sy, this.size, this.size, -s / 2, -s / 2, s, s);
            this.unturn(x);
            return;
        }
        // 멈춰 있을 때는 기기 픽셀에 딱 맞춰 찍어 번지지 않게 한다.
        const snap = scale === 1 ? (v) => Math.round((v - s / 2) * x.k) / x.k : (v) => v - s / 2;
        x.drawImage(this.atlas, sx, sy, this.size, this.size, snap(cx), snap(cy), s, s);
    },
};
