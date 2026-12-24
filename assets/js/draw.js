'use strict';

/* 그리기. 움직이는 것이 있을 때만 돈다 */
Object.assign(Game, {
    wake() {
        if(this.frameId) return;
        this.lastFrame = performance.now(); this.woke = true;
        if(this.lite && this.phase === "result") this.fitStage();
        this.frameId = requestAnimationFrame((t) => this.frame(t));
    },

    // 그리다가 오류가 나도 다음 wake()에서 다시 시작할 수 있게 한다.
    frame(t) {
        let busy = false;
        try {
            busy = this.paint(t);
            // 느린 기기에서 낮춰 둔 해상도는 결과 화면의 사과가 멈추면 되돌린다.
            if(!busy && this.phase === "result" && this.ctx.k < this.dpr) { this.fitStage(false); this.paint(t); }
        }
        finally { this.frameId = busy ? requestAnimationFrame((next) => this.frame(next)) : 0; }
    },

    paint(t) {
        const now = performance.now();
        this.watchPace(t - this.lastFrame);
        const raw = (t - this.lastFrame) / 1000, dt = clamp(raw, 0.001, 0.034);
        this.lastFrame = t;
        const x = this.ctx;
        x.setTransform(x.k, 0, 0, x.k, 0, 0);
        x.clearRect(0, 0, this.vw, this.vh);
        let busy = false;
        if(this.phase === "start" && this.hero.shown) busy = this.drawHero(x, dt, raw) || busy;
        if(this.grid.length && Art.atlas) busy = this.drawBoard(x, now, dt) || busy;
        if(Pile.items.length || Pile.waiting) {
            Pile.step(dt); Pile.draw(x, this.dpr);
            busy = Pile.active || busy;
        }
        if(Fx.active) { Fx.step(dt); Fx.draw(x); busy = true; }
        return busy;
    },

    // 프레임이 계속 밀리는 기기에서는 스스로 가벼워진다. 가만히 있는 사과와 판은 늘 선명하게 둔다.
    // 1단계: 움직이는 층만 해상도를 낮춘다. 2단계: 물결과 과즙을 줄이고, 다음 판부터 그림도 2배까지만 굽는다.
    watchPace(ms) {
        // 쉬다가 깨어난 첫 프레임은 간격이 들쭉날쭉해서 세지 않는다.
        if(this.woke) { this.woke = false; return; }
        if(this.phase !== "game" || !this.active || this.paused) return;
        this.pace = watchFrames(this.pace, ms);
        if(!this.pace.slow) return;
        this.lite = Math.min(2, this.lite + 1);
        this.pace = null;
        this.fitStage();
    },

    fitStage(moving = true) {
        // 휴대폰은 2배, PC는 1.5배보다 낮추지 않는다. 더 낮추면 움직이는 숫자가 흐려 보인다.
        const low = this.lite && moving && this.phase !== "start", full = window.devicePixelRatio || 1;
        const k = !low ? this.dpr : full > 2 ? 2 : Math.max(1, this.dpr * 0.75);
        const w = Math.round(this.vw * k), h = Math.round(this.vh * k);
        if(this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
        this.ctx.k = k;
    },

    heroBox() {
        const slot = $('hero-slot').getBoundingClientRect();
        // 사과는 그림 폭의 80%, 높이의 88%를 차지한다. 세로를 채우고 양옆은 화면 밖으로 넘친다.
        const size = Math.min(slot.height * (this.desktopLayout ? 0.97 : 0.965) / 0.885, slot.width * (this.desktopLayout ? 1.1 : 1.45) / 0.8);
        const half = size * 0.4, column = this.desktopLayout ? document.querySelector('.controls').getBoundingClientRect().right + 28 + half : 0;
        return { x: Math.max(slot.left + slot.width / 2, column), y: slot.top + slot.height / 2, size };
    },

    hitsHero(px, py) {
        const h = this.heroBox();
        return Math.hypot((px - h.x) / (h.size * 0.41), (py - h.y - h.size * 0.05) / (h.size * 0.40)) < 1;
    },

    drawHero(x, dt, raw) {
        const h = this.hero, box = this.heroBox();
        // 아주 낮은 화면에서는 사과가 들어갈 자리가 없다.
        if(box.size * this.dpr < 2) return false;
        const spring = (value, speed, target, k, c) => { const v = speed + (-k * (value - target) - c * speed) * dt; return [value + v * dt, v]; };
        if(!h.drag) {
            const far = Math.abs(h.yaw - h.tyaw) > 1.2;
            [h.yaw, h.vyaw] = spring(h.yaw, h.vyaw, h.tyaw, far ? 34 : 95, far ? 4.5 : 8.5);
            [h.pitch, h.vpitch] = spring(h.pitch, h.vpitch, h.tpitch, 95, 8.5);
        }
        [h.squash, h.vsquash] = spring(h.squash, h.vsquash, h.drag && h.drag.moved < 8 ? 0.05 : 0, 260, 13);
        const moving = h.drag || Math.abs(h.vyaw) + Math.abs(h.vpitch) + Math.abs(h.vsquash) > 0.006
            || Math.abs(h.yaw - h.tyaw) + Math.abs(h.pitch - h.tpitch) + Math.abs(h.squash) > 0.002;
        if(moving && raw > 0.024 && h.quality > 0.45) h.quality -= 0.04;
        if(!moving) { h.tyaw -= h.turn; h.turn = 0; h.yaw = h.tyaw; h.pitch = h.tpitch; h.squash = h.vsquash = 0; }
        x.save();
        x.translate(box.x + box.size * 0.03, box.y + box.size * 0.425); x.scale(1, 0.13);
        const g = x.createRadialGradient(0, 0, box.size * 0.05, 0, 0, box.size * 0.42);
        g.addColorStop(0, 'rgba(40, 50, 16, 0.58)'); g.addColorStop(0.45, 'rgba(56, 66, 28, 0.30)'); g.addColorStop(1, 'rgba(56, 66, 28, 0)');
        x.fillStyle = g; x.fillRect(-box.size / 2, -box.size / 2, box.size, box.size);
        x.restore();
        const gl = Art.renderer();
        if(!gl) {
            Art.flatApple(x, box.x, box.y + box.size * 0.03, box.size * 1.2, '10', 0);
            return false;
        }
        const res = Math.round(Math.min(gl.maxSize, box.size * this.dpr) * (moving ? h.quality : 1));
        const image = gl.drawApple({
            width: res, height: res, scale: 0.80, y: -0.06, pitch: 0.31 + h.pitch, yaw: h.yaw, face: [0.31, 0, 0], squash: [1 + h.squash, 1 - h.squash],
            text: '10', font: LABEL_FONT, decal: 1.4, decalY: -0.10, dew: 1, seed: 0, ...Art.paint(),
        });
        x.imageSmoothingQuality = 'high';
        const s = box.size, px = (v) => Math.round(v * this.dpr) / this.dpr;
        x.drawImage(image, px(box.x - s / 2), px(box.y - s / 2), s, s);
        return Boolean(moving);
    },

    burstHero() {
        this.hero.shown = false;
        const gl = Art.renderer();
        if(reducedMotion.matches || !gl) return;
        const box = this.heroBox(), res = 640;
        if(box.size < 2) return;
        const copy = Art.canvas(res, res);
        copy.getContext('2d').drawImage(gl.drawApple({ width: res, height: res, scale: 0.80, y: -0.06, pitch: 0.31, dew: 1, ...Art.paint() }), 0, 0);
        const unit = box.size * 0.42;
        Fx.chunks(copy, 0, 0, res, box.x, box.y, box.size, 0.8);
        Fx.juice(box.x, box.y, unit, 90, 0.9, 0.42);
    },

    drawBoard(x, now, dt) {
        const cell = this.board.cell;
        let busy = false;
        const exact = this.drag?.sel.sum === 10, over = this.drag?.sel.sum > 10;
        const queue = [], movers = [], settled = [];
        const beats = this.waves.map((w) => { const from = w.front; w.front += dt * cell * 26; return { ...w, from, to: w.front }; });
        this.waves = this.waves.filter((w) => w.front < w.max);
        if(this.waves.length) busy = true;
        // 이번 프레임에 쉬는 층을 다시 그려야 하는가
        let dirty = this.restStale;
        for(let r = 0; r < ROWS; r++) {
            for(let c = 0; c < COLS; c++) {
                const a = this.grid[r][c];
                if(a.gone) { if(a.rest || a.shade) { a.rest = a.shade = 0; dirty = true; } continue; }
                // 쉬는 층에 있고 건드릴 일이 없는 사과는 계산도 하지 않는다.
                if(a.rest && a.rest === (a.hide ? 2 : 1) && !beats.length && !a.removed && !a.slide && !a.fall && !a.picked && !a.lift && a !== this.hover && !a.vx && !a.vy && !a.vr && !a.vz) continue;
                // ground: 바닥에 붙어 있어 그림자를 쉬는 층에 둘 수 있는가
                let scale = 1, alpha = 1, still = true, ground = true;
                const p = this.cellCenter(r, c);
                let turn = 0;
                if(a.slide) {
                    const left = 1 - clamp((now - a.slide.at) / 460, 0, 1), rest = left * left * left;
                    p.x += a.slide.x * rest; p.y += a.slide.y * rest; turn = a.slide.turn * rest;
                    if(!left) a.slide = null;
                    still = ground = false; busy = true;
                }
                if(a.removed) {
                    still = ground = false; busy = true;
                    if(now >= a.popAt) { this.burst(a, r, c); if(a.rest || a.shade) { a.rest = a.shade = 0; dirty = true; } continue; }
                    scale = 1.1 + 0.16 * clamp(1 - (a.popAt - now) / 90, 0, 1);
                } else if(now < a.bornAt + 300) {
                    still = ground = false; busy = true;
                    const t = (now - a.bornAt) / 300;
                    if(t <= 0) continue;
                    // 위에서 떨어져 칸에 눌렸다가 자리 잡는다.
                    scale = t < 0.62 ? 1.7 - 0.76 * Math.pow(t / 0.62, 2) : 0.94 + 0.06 * easeOut((t - 0.62) / 0.38);
                    alpha = clamp(t / 0.3, 0, 1);
                }
                if(a.fall) {
                    const t = (now - a.fall.at) / 1000;
                    still = ground = false; busy = true;
                    if(a.rest || a.shade) { a.rest = a.shade = 0; dirty = true; }
                    if(t > 0) {
                        const y = p.y - cell * 5 * t + cell * 36 * t * t;
                        if(y < this.vh + cell) queue.push([a, p.x + a.fall.vx * t, y, 1.06, a.fall.vr * t, 1]);
                        continue;
                    }
                }
                for(const w of beats) {
                    const d = Math.hypot(p.x - w.x, p.y - w.y);
                    // 물결이 지나갈 자리의 사과는 미리 한꺼번에 쉬는 층에서 뺀다.
                    if(d < w.max) still = false;
                    if(d < w.from || d >= w.to || d >= w.max) continue;
                    const push = w.power * Math.max(w.floor, 1 - d / w.max);
                    a.vz += 15 * push; a.vr += (p.x < w.x ? -1 : 1) * push * 0.9;
                }
                const target = a.picked ? 1 : a === this.hover && !this.drag ? 0.45 : 0;
                a.lift += (target - a.lift) * (1 - Math.exp(-dt * 30));
                if(Math.abs(target - a.lift) < 0.01) a.lift = target; else busy = true;
                if(a.vx || a.vy || a.vr || a.x || a.y || a.rot || a.z || a.vz) {
                    const k = 560, d = Math.exp(-dt * 15);
                    a.vx = (a.vx - k * a.x * dt) * d; a.vy = (a.vy - k * a.y * dt) * d; a.vr = (a.vr - k * a.rot * dt) * d; a.vz = (a.vz - 300 * a.z * dt) * Math.exp(-dt * 9);
                    a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt; a.z += a.vz * dt;
                    if(Math.abs(a.x) + Math.abs(a.y) < 0.12 && Math.abs(a.vx) + Math.abs(a.vy) < 4 && Math.abs(a.rot) < 0.004 && Math.abs(a.vr) < 0.1 && Math.abs(a.z) < 0.02 && Math.abs(a.vz) < 0.5) a.x = a.y = a.vx = a.vy = a.rot = a.vr = a.z = a.vz = 0;
                    else { still = false; busy = true; }
                }
                if(a.lift || a.picked) still = ground = false;
                if(a.shade && !ground) { a.shade = 0; dirty = true; }
                const want = still ? (a.hide ? 2 : 1) : 0;
                if(want !== a.rest) {
                    if(a.rest) { a.rest = 0; dirty = true; }
                    if(want) settled.push(a);
                }
                if(a.rest) continue;
                const hop = Math.max(-0.35, a.z);
                scale *= 1 + a.lift * 0.09 + hop * 0.16;
                let rot = a.rot + turn;
                if(a.picked && exact && !reducedMotion.matches) { rot += Math.sin(now * 0.05 + r * 2.1 + c * 1.3) * 0.045; busy = true; }
                movers.push({ a, x: p.x + a.x, y: p.y + a.y, scale, rot, alpha, hop, ground });
            }
        }
        // 멈춘 사과는 모아서 한 번에 쉬는 층으로 옮긴다. 하나 멈출 때마다 다시 그리면 오히려 느리다.
        if(settled.length) {
            if(dirty || !busy || now - this.restAt > 180) dirty = true;
            else busy = true;
        }
        if(dirty) {
            for(const a of settled) a.rest = a.hide ? 2 : 1;
            for(const m of movers) m.a.shade = m.ground ? 1 : 0;
            this.drawRest(); this.restAt = now;
        }
        for(const m of movers) {
            if(m.a.rest) continue;
            if(!m.a.shade) this.drawShade(x, m);
            queue.push([m.a, m.x, m.y - (m.a.lift * 0.05 + m.hop * 0.13) * cell, m.scale, m.rot, m.alpha]);
        }
        const ringTone = this.drag ? (exact ? 'exact' : over ? 'over' : 'plain') : null;
        if(this.ring) this.drawRing(x, this.ring, ringTone, 1, false);
        if(this.missed && now < this.missed.until) this.drawRing(x, this.rangeRect(this.missed.sel), 'exact', 1, false);
        queue.sort((a, b) => a[3] - b[3]);
        for(const [a, cx, cy, scale, rot, alpha] of queue) {
            x.globalAlpha = alpha;
            Art.drawCell(x, a, cx, cy, scale, rot, this.dpr);
        }
        x.globalAlpha = 1;
        if(this.cursor && !this.drag) {
            const { r, c } = this.cursor;
            this.drawRing(x, this.rangeRect({ r1: r, c1: c, r2: r, c2: c }), 'over', 1, true);
        }

        if(this.drag) {
            const to = this.rangeRect(this.drag.sel), ease = 1 - Math.exp(-dt * 95);
            let rest = 0;
            for(const key of ['x', 'y', 'w', 'h']) {
                const gap = to[key] - this.ring[key];
                if(Math.abs(gap) < 0.3) this.ring[key] = to[key]; else { this.ring[key] += gap * ease; rest = 1; }
            }
            if(rest) busy = true;
            this.drawRing(x, this.ring, ringTone, 1, true);
            if(this.drag.sel.items.length > 1) this.drawSum(x, this.ring, this.drag.sel.sum, ringTone, 1, this.dragCorner(this.drag));
        } else if(this.ringOut) {
            const o = this.ringOut, life = o.tone === 'miss' ? 0.34 : 0.16;
            o.age += dt;
            const fade = Math.min(1, 1 - o.age / life);
            if(fade <= 0) this.ringOut = null;
            else {
                const grow = o.tone === 'exact' ? (1 - fade) * cell * 0.22 : 0;
                const rect = { x: o.rect.x - grow, y: o.rect.y - grow, w: o.rect.w + grow * 2, h: o.rect.h + grow * 2 };
                this.drawRing(x, rect, o.tone, fade, true);
                if(o.tone === 'miss') this.drawSum(x, o.rect, o.sum, 'miss', fade, o.corner);
                busy = true;
            }
        } else if(this.missed && now < this.missed.until) {
            const rect = this.rangeRect(this.missed.sel);
            this.drawRing(x, rect, 'exact', 1, true);
            this.drawSum(x, rect, 10, 'exact', 1);
            busy = true;
        } else if(this.tutorial && !this.paused) {
            this.drawTutorial(x, now);
            busy = true;
        }
        return busy;
    },

    drawShade(x, { a, x: cx, y: cy, scale, alpha, hop }) {
        const cell = this.board.cell, shade = Art.shadow, spread = shade.width / this.dpr * (1 + a.lift * 0.16) * Math.max(1, scale);
        x.globalAlpha = alpha * (1 - a.lift * 0.25);
        x.drawImage(shade, cx + cell * (0.05 + a.lift * 0.04) - spread / 2, cy + cell * (0.10 + a.lift * 0.09 + Math.max(0, hop) * 0.12) - spread / 2, spread, spread);
        x.globalAlpha = 1;
    },

    // 가만히 있는 사과와, 제자리에서 튀는 사과의 그림자를 담는 층. 드래그하거나 조각이 날아다니는 동안 이 층은 다시 그리지 않는다.
    drawRest() {
        const x = $('rest').getContext('2d'), b = this.board, m = b.margin;
        x.k = this.dpr;
        x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        x.clearRect(0, 0, b.w + m * 2, b.h + m * 2);
        x.translate(m - b.x, m - b.y);
        const down = [];
        this.grid.forEach((row, r) => row.forEach((a, c) => { if(!a.gone && (a.rest || a.shade)) down.push({ a, ...this.cellCenter(r, c), scale: 1, alpha: 1, hop: 0 }); }));
        for(const apple of down) if(apple.a.shade) this.drawShade(x, apple);
        for(const { a, x: cx, y: cy } of down) if(a.rest) Art.drawCell(x, a, cx, cy, 1, 0, this.dpr);
        this.restStale = false;
    },

    wipeRest() {
        const el = $('rest');
        el.getContext('2d').setTransform(1, 0, 0, 1, 0, 0);
        el.getContext('2d').clearRect(0, 0, el.width, el.height);
        this.restStale = true;
    },

    drawRing(x, rect, tone, alpha, over) {
        const cell = this.board.cell, inset = cell * 0.03;
        x.globalAlpha = alpha;
        x.beginPath();
        this.roundRect(x, rect.x + inset, rect.y + inset, rect.w - inset * 2, rect.h - inset * 2, cell * 0.3);
        if(!over) {
            // 고른 칸의 바닥만 밝혀서 숫자를 가리지 않는다.
            x.fillStyle = tone === 'exact' ? 'rgba(255, 214, 82, 0.92)' : 'rgba(250, 253, 240, 0.72)';
            x.fill();
        } else {
            const line = Math.max(2.5, cell * 0.05);
            x.lineJoin = 'round';
            if(tone === 'exact') { x.strokeStyle = 'rgba(255, 214, 82, 0.42)'; x.lineWidth = line * 3.2; x.stroke(); }
            x.strokeStyle = tone === 'exact' ? '#ffd24a' : tone === 'miss' || tone === 'over' ? '#16301f' : '#fbfdf3';
            x.lineWidth = line;
            x.stroke();
        }
        x.globalAlpha = 1;
    },

    // 합계는 드래그를 시작한 모서리에 붙인다. 네 사과가 만나는 자리라 숫자를 가리지 않고, 손가락에도 덮이지 않는다.
    drawSum(x, rect, sum, tone, alpha, from = 'left top') {
        if(!sum) return;
        const r = Math.max(13, this.board.cell * 0.27), size = r * 1.12;
        const cx = from.includes('left') ? rect.x : rect.x + rect.w, cy = from.includes('top') ? rect.y : rect.y + rect.h;
        x.globalAlpha = alpha;
        x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2);
        x.fillStyle = tone === 'exact' ? '#ffd24a' : tone === 'miss' ? '#c4281a' : '#16301f';
        x.fill();
        x.lineWidth = Math.max(1.5, r * 0.11); x.strokeStyle = tone === 'exact' ? '#16301f' : '#fbfdf3'; x.stroke();
        x.fillStyle = tone === 'exact' ? '#16301f' : '#fbfdf3';
        x.font = `900 ${size}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
        x.fillText(sum, cx, cy + size * 0.36);
        x.globalAlpha = 1;
    },

    // 처음 하는 사람에게 실제로 되는 묶음 하나를 드래그하는 모습으로 보여 준다.
    drawTutorial(x, now) {
        const sel = this.tutorial.sel, elapsed = now - this.tutorial.at;
        if(!sel || elapsed < 0) return;
        const t = (elapsed % 1900) / 1900, go = easeOut(clamp((t - 0.12) / 0.42, 0, 1)), fade = t < 0.1 ? t / 0.1 : t > 0.86 ? (1 - t) / 0.14 : 1;
        const full = this.rangeRect(sel), cell = this.board.cell;
        const rect = { x: full.x, y: full.y, w: cell + (full.w - cell) * go, h: cell + (full.h - cell) * go };
        const done = go > 0.96;
        this.drawRing(x, rect, done ? 'exact' : 'plain', fade, true);
        if(done) this.drawSum(x, full, 10, 'exact', fade);
        x.globalAlpha = fade * 0.92;
        x.fillStyle = '#fbfdf3'; x.strokeStyle = 'rgba(22, 48, 31, 0.55)'; x.lineWidth = 2;
        x.beginPath(); x.arc(rect.x + rect.w - cell * 0.22, rect.y + rect.h - cell * 0.18, cell * 0.2, 0, Math.PI * 2); x.fill(); x.stroke();
        x.globalAlpha = 1;
    },

    roundRect(x, left, top, w, h, r) {
        const k = Math.min(r, w / 2, h / 2);
        if(x.roundRect) { x.roundRect(left, top, w, h, k); return; }
        x.moveTo(left + k, top); x.arcTo(left + w, top, left + w, top + h, k); x.arcTo(left + w, top + h, left, top + h, k);
        x.arcTo(left, top + h, left, top, k); x.arcTo(left, top, left + w, top, k); x.closePath();
    },
});
