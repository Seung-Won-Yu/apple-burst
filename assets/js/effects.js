'use strict';

/* 과즙, 조각, 점수처럼 잠깐 나왔다 사라지는 것들. 시간 기준이라 60Hz와 120Hz에서 똑같이 움직인다. */
const Fx = {
    bits: [], texts: [], rings: [],
    clear() { this.bits = []; this.texts = []; this.rings = []; },
    get active() { return this.bits.length + this.texts.length + this.rings.length > 0; },

    juice(cx, cy, unit, count, power = 1, grain = 1, gold = false) {
        for(let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, s = unit * (2.6 + Math.random() * 6.4) * power;
            this.bits.push({
                kind: 'drop', x: cx + Math.cos(a) * unit * 0.2, y: cy + Math.sin(a) * unit * 0.2,
                vx: Math.cos(a) * s, vy: Math.sin(a) * s - unit * 2.4 * power, g: unit * 26,
                r: unit * grain * (0.03 + Math.pow(Math.random(), 2) * 0.09), image: Art.dropSprites()[gold ? [3, 3, 1, 3][i % 4] : [0, 1, 0, 2][i % 4]],
                age: 0, life: 0.34 + Math.random() * 0.26,
            });
        }
    },
    // 사과 그림을 네 조각으로 나눠 흩뜨린다.
    chunks(image, sx, sy, size, cx, cy, draw, power = 1) {
        for(let i = 0; i < 4; i++) {
            const dx = i % 2 ? 1 : -1, dy = i > 1 ? 1 : -1;
            const s = draw * (1.7 + Math.random() * 1.5) * power;
            this.bits.push({
                kind: 'chunk', image, sx: sx + (dx > 0 ? size / 2 : 0), sy: sy + (dy > 0 ? size / 2 : 0), ss: size / 2,
                x: cx + dx * draw / 4, y: cy + dy * draw / 4, w: draw / 2,
                vx: dx * s, vy: dy * s * 0.7 - draw * 1.5 * power, g: draw * 13, rot: 0, vr: dx * (3 + Math.random() * 5),
                age: 0, life: 0.42 + Math.random() * 0.12,
            });
        }
    },
    // 황금 사과는 터지지 않고 위쪽 빈자리로 날아가 모인다.
    fly(row, x, y, to, draw, onArrive) {
        this.bits.push({ kind: 'fly', row, x, y, from: { x, y }, to, bend: { x: x + (to.x - x) * 0.25, y: Math.min(y, to.y) - draw * 1.3 }, w: draw, onArrive, age: 0, life: 0.62 });
    },
    ring(cx, cy, unit, power = 1) { this.rings.push({ x: cx, y: cy, r: unit * 0.4, to: unit * (0.95 + 0.35 * power), w: unit * 0.1, age: 0, life: 0.3 }); },
    text(value, cx, cy, size, color, life = 0.8) { this.texts.push({ image: this.label(value, size, color), x: cx, y: cy, size, age: 0, life }); },

    // 굵은 외곽선 글자는 매번 새로 그리면 무겁다. 한 번 그려 두고 옮겨 찍는다. 가장 커지는 순간(1.12배)의 크기로 그려 번지지 않게 한다.
    labels: new Map(), dpr: 1,
    label(value, size, color) {
        const key = `${value}|${size}|${color}|${this.dpr}`;
        let image = this.labels.get(key);
        if(image) return image;
        if(this.labels.size > 40) this.labels.clear();
        image = document.createElement('canvas');
        const x = image.getContext('2d'), k = this.dpr * 1.12, font = `900 ${size}px ${FONT}`;
        x.font = font;
        image.across = x.measureText(value).width + size * 0.4; image.tall = size * 1.5;
        image.width = Math.ceil(image.across * k); image.height = Math.ceil(image.tall * k);
        x.setTransform(k, 0, 0, k, image.width / 2, image.height / 2);
        x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
        x.strokeStyle = '#16301f'; x.lineWidth = size * 0.16; x.strokeText(value, 0, 0);
        x.fillStyle = color; x.fillText(value, 0, 0);
        this.labels.set(key, image);
        return image;
    },
    leaves(width, count) {
        for(let i = 0; i < count; i++) {
            this.bits.push({
                kind: 'leaf', x: Math.random() * width, y: -20 - Math.random() * 260, vx: 0, vy: 130 + Math.random() * 110, g: 0,
                r: 7 + Math.random() * 7, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 5, sway: Math.random() * 6,
                color: ['#4d9a35', '#79b84a', '#2f7a2c'][i % 3], age: 0, life: 3.4,
            });
        }
    },

    step(dt) {
        for(const list of [this.bits, this.texts, this.rings]) {
            for(const p of list) {
                p.age += dt;
                if(p.vx === undefined) continue;
                p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
                if(p.vr) p.rot += p.vr * dt;
                if(p.kind === 'leaf') p.x += Math.sin(p.age * 3 + p.sway) * 46 * dt;
            }
        }
        const alive = (p) => p.age < p.life, landed = this.bits.filter((p) => p.onArrive && !alive(p));
        this.bits = this.bits.filter(alive); this.texts = this.texts.filter(alive); this.rings = this.rings.filter(alive);
        // 도착해서 새로 생기는 과즙이 위에서 지워지지 않게 정리한 다음에 부른다.
        landed.forEach((p) => p.onArrive());
    },

    draw(x) {
        const dpr = this.dpr;
        for(const p of this.rings) {
            const t = easeOut(p.age / p.life);
            x.globalAlpha = 1 - p.age / p.life;
            x.strokeStyle = '#fffbe9'; x.lineWidth = p.w * (1 - t * 0.8);
            x.beginPath(); x.arc(p.x, p.y, p.r + (p.to - p.r) * t, 0, Math.PI * 2); x.stroke();
        }
        for(const p of this.bits) {
            const t = p.age / p.life;
            if(p.kind === 'fly') {
                const k = t * t * (3 - 2 * t), a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
                const w = p.w * (1.25 - k * 0.85);
                x.globalAlpha = 1;
                Art.turn(x, a * p.from.x + b * p.bend.x + c * p.to.x, a * p.from.y + b * p.bend.y + c * p.to.y, k * 5.4, dpr);
                x.drawImage(Art.atlas, 0, p.row * Art.size, Art.size, Art.size, -w / 2, -w / 2, w, w); Art.unturn(x, dpr);
                continue;
            }
            x.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
            if(p.kind === 'drop') {
                const r = p.r * (1 - t * 0.4), fast = Math.hypot(p.vx, p.vy), long = 1 + Math.min(0.9, fast / (p.g + 1) * 0.9);
                if(long > 1.12) {
                    Art.turn(x, p.x, p.y, Math.atan2(p.vy, p.vx), dpr);
                    x.drawImage(p.image, -r * long, -r / Math.sqrt(long), r * 2 * long, r * 2 / Math.sqrt(long)); Art.unturn(x, dpr);
                } else x.drawImage(p.image, p.x - r, p.y - r, r * 2, r * 2);
            } else {
                Art.turn(x, p.x, p.y, p.rot, dpr);
                if(p.kind === 'chunk') {
                    const w = p.w * (1 - t * 0.45);
                    x.drawImage(p.image, p.sx, p.sy, p.ss, p.ss, -w / 2, -w / 2, w, w);
                } else {
                    x.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.age * 3.4 + p.sway)));
                    x.fillStyle = p.color; x.beginPath(); x.moveTo(-p.r, 0);
                    x.quadraticCurveTo(0, -p.r * 0.9, p.r, 0); x.quadraticCurveTo(0, p.r * 0.9, -p.r, 0); x.fill();
                }
                Art.unturn(x, dpr);
            }
        }
        for(const p of this.texts) {
            const t = p.age / p.life, pop = t < 0.18 ? 0.7 + 0.42 * easeOut(t / 0.18) : 1.12 - 0.12 * easeOut((t - 0.18) / 0.2);
            x.globalAlpha = t < 0.65 ? 1 : (1 - t) / 0.35;
            const w = p.image.across * pop, h = p.image.tall * pop;
            x.drawImage(p.image, p.x - w / 2, p.y - p.size * 1.1 * easeOut(t) - h / 2, w, h);
        }
        x.globalAlpha = 1;
    },
};

/* 결과 화면: 딴 사과가 개수만큼 쏟아져 쌓인다. 손으로 집어 던질 수도 있다. */
const Pile = {
    items: [], width: 0, floor: 0, r: 0, waiting: 0, spawnEvery: 0, spawnClock: 0, quiet: 0, held: null, onLand: null, time: 0, tilt: 0, gold: 0,

    begin({ count, width, floor, height, dpr, onLand, from = 0, gold = 0 }) {
        this.clear();
        this.width = width; this.floor = floor; this.time = 0; this.from = from;
        const cap = width >= 900 ? 58 : 34;
        this.r = clamp(Math.sqrt(width * height * 0.60 / (Math.PI * Math.max(1, count))), 9, cap);
        Art.bakeRolls(this.r * dpr);
        this.waiting = count; this.onLand = onLand; this.gold = gold; this.total = count;
        this.spawnEvery = clamp(1.25 / Math.max(1, count), 0.008, 0.09); this.spawnClock = 0; this.quiet = 0;
    },
    clear() { this.items = []; this.waiting = 0; this.held = null; this.quiet = 99; },
    get active() { return this.waiting > 0 || this.held || (this.items.length > 0 && this.quiet < 0.35); },

    spawn() {
        const i = this.items.length;
        const r = this.r * (0.9 + Math.random() * 0.14);
        this.items.push({
            x: Math.max(r, this.from) + Math.random() * (this.width - r - Math.max(r, this.from)), y: -r * 1.5 - Math.random() * r * 3, r,
            vx: (Math.random() - 0.5) * 160, vy: 420 + Math.random() * 240, a: Math.random() * Math.PI * 2, va: 0, k: this.gold > 0 && i % Math.max(1, Math.floor(this.total / this.gold)) === 0 && i / Math.max(1, Math.floor(this.total / this.gold)) < this.gold ? 2 : i % 2,
        });
        this.waiting--;
        this.onLand?.(i + 1);
    },

    grab(px, py) {
        const hit = this.items.filter((b) => Math.hypot(b.x - px, b.y - py) < Math.max(b.r, 22)).pop();
        if(!hit) return false;
        this.held = { b: hit, x: px, y: py, dx: hit.x - px, dy: hit.y - py, moved: 0 }; this.quiet = 0;
        return true;
    },
    // 빈 곳을 두드리면 주변 사과가 튀어 오른다.
    poke(px, py) {
        const reach = this.r * 6;
        let hit = false;
        for(const b of this.items) {
            const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy) || 1;
            if(d > reach) continue;
            const force = (1 - d / reach) * 1250;
            b.vx += dx / d * force; b.vy += dy / d * force * 0.6 - force * 0.75; hit = true;
        }
        if(hit) this.stir();
        return hit;
    },
    stir() { this.quiet = 0; this.time = Math.min(this.time, 2.6); },
    lean(amount) {
        if(Math.abs(amount - this.tilt) < 0.06) return false;
        this.tilt = amount; this.stir();
        return this.items.length > 0;
    },
    drag(px, py) {
        const held = this.held;
        if(!held) return;
        held.moved += Math.hypot(px - held.x, py - held.y); held.x = px; held.y = py;
    },
    release() {
        const { b, moved } = this.held;
        this.held = null; this.stir();
        // 끌지 않고 톡 누른 사과는 위로 튀어 오른다.
        if(moved < 8) this.poke(b.x, b.y + b.r * 0.8);
    },

    step(dt) {
        this.time += dt;
        this.spawnClock += dt;
        while(this.waiting > 0 && this.spawnClock >= this.spawnEvery) { this.spawnClock -= this.spawnEvery; this.spawn(); }
        const sub = 2, h = dt / sub;
        // 오래 끌리면 천천히 굳혀서 반드시 멈추게 한다.
        const damp = Math.exp(-h * (this.time > 3.6 && !this.held ? 5 : 0.35));
        let fastest = 0;
        for(let s = 0; s < sub; s++) {
            const items = this.items;
            for(const b of items) {
                if(this.held?.b === b) {
                    b.vx = clamp((this.held.x + this.held.dx - b.x) / 0.03, -2600, 2600);
                    b.vy = clamp((this.held.y + this.held.dy - b.y) / 0.03, -2600, 2600);
                } else { b.vy += 2300 * h; b.vx += 2100 * this.tilt * h; }
                b.vx *= damp; b.vy *= damp; b.va *= damp;
                b.x += b.vx * h; b.y += b.vy * h; b.a += b.va * h;
            }
            items.sort((a, b) => a.x - b.x);
            for(let pass = 0; pass < 3; pass++) {
                for(let i = 0; i < items.length; i++) {
                    const a = items[i];
                    for(let j = i + 1; j < items.length; j++) {
                        const b = items[j], dx = b.x - a.x;
                        if(dx > this.r * 2.4) break;
                        const dy = b.y - a.y, min = (a.r + b.r) * 0.95, d2 = dx * dx + dy * dy;
                        if(d2 >= min * min || d2 === 0) continue;
                        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
                        const ka = this.held?.b === a ? 0 : this.held?.b === b ? 1 : 0.5, kb = 1 - ka;
                        const push = (min - d) * 0.45;
                        a.x -= nx * push * 2 * ka; a.y -= ny * push * 2 * ka; b.x += nx * push * 2 * kb; b.y += ny * push * 2 * kb;
                        const rvx = b.vx - a.vx, rvy = b.vy - a.vy, vn = rvx * nx + rvy * ny;
                        if(vn < 0) {
                            const e = vn < -160 ? 1.18 : 1, jn = -vn * e;
                            const vt = -rvx * ny + rvy * nx, jt = clamp(-vt * 0.12, -jn * 0.3, jn * 0.3);
                            const ix = nx * jn - ny * jt, iy = ny * jn + nx * jt;
                            a.vx -= ix * ka; a.vy -= iy * ka; b.vx += ix * kb; b.vy += iy * kb;
                            a.va += -jt * 0.4 / a.r; b.va += -jt * 0.4 / b.r;
                        }
                    }
                }
                for(const b of items) {
                    if(b.y > this.floor - b.r) {
                        b.y = this.floor - b.r;
                        if(b.vy > 0) b.vy = b.vy > 200 ? -b.vy * 0.22 : 0;
                        b.vx *= 0.96; b.va += (b.vx / b.r - b.va) * 0.35;
                    }
                    if(b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.3; }
                    if(b.x > this.width - b.r) { b.x = this.width - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
                }
            }
        }
        for(const b of this.items) fastest = Math.max(fastest, Math.abs(b.vx) + Math.abs(b.vy));
        this.quiet = this.waiting || this.held || (fastest > 26 && this.time < 5.5) ? 0 : this.quiet + dt;
        if(this.held) this.time = Math.min(this.time, 3);
    },

    draw(x, dpr) {
        const s = Art.rollSize, turn = Math.PI * 2 / Art.ROLLS;
        const order = [...this.items].sort((a, b) => a.y - b.y);
        for(const b of order) {
            const soft = b.r * 3.1;
            x.globalAlpha = 0.42; x.drawImage(Art.shadow, b.x - soft / 2 + b.r * 0.06, b.y - soft / 2 + b.r * 0.16, soft, soft); x.globalAlpha = 1;
            const step = Math.round(b.a / turn), frame = ((step % Art.ROLLS) + Art.ROLLS) % Art.ROLLS;
            const w = s / dpr * (b.r / this.r);
            Art.turn(x, b.x, b.y, b.a - step * turn, dpr);
            x.drawImage(Art.rolls, frame * s, b.k * s, s, s, -w / 2, -w / 2, w, w);
            Art.unturn(x, dpr);
        }
    },
};
