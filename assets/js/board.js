'use strict';

/* 게임판: 사과 놓기, 정답 확인, 흔들기, 힌트 */
Object.assign(Game, {
    makeApple({ val, gold = false }) {
        return {
            val, removed: false, v: gold ? Art.VARIANTS : Math.floor(Math.random() * Art.VARIANTS),
            gold, bornAt: 0, popAt: 0, gone: false, fall: null, z: 0, vz: 0, picked: false, hide: false, slide: null, rest: 0, lift: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0,
        };
    },

    // 같은 번호면 PC와 휴대폰에서 같은 판이 나온다.
    buildBoard(seed) {
        this.seed = seed >>> 0;
        const { cells } = createBox(this.seed);
        this.grid = (this.wideBoard ? cells : transpose(cells)).map((row) => row.map((cell) => this.makeApple(cell)));
        this.restStale = true;
    },

    activeCount() { return this.grid.flat().filter((apple) => !apple.removed).length; },
    findTenSelection() { return this.grid.length ? nearestTen(this.grid) : null; },
    hasAnyTen() { return this.grid.length > 0 && Boolean(findTen(this.grid)); },

    dropIn(at) {
        const span = ROWS + COLS;
        this.grid.forEach((row, r) => row.forEach((apple, c) => {
            apple.bornAt = reducedMotion.matches ? 0 : at + (r + c) / span * 250 + Math.random() * 50;
        }));
    },

    check() {
        const sel = this.drag.sel, from = this.drag.from, now = performance.now();
        this.lastActAt = now;
        const rect = this.ring, corner = this.dragCorner(this.drag);
        this.drag = null; this.ring = null;
        this.grid.flat().forEach((apple) => { apple.picked = false; });
        if(!this.active) return;
        if(sel.sum === 10 && sel.items.length) {
            const points = scoreForApples(sel.items.length);
            const bigPop = isBigPop(sel.items.length);
            this.combo = nextCombo(this.combo, this.lastHitAt || Number.NaN, now, COMBO_WINDOW_MS);
            this.lastHitAt = now;
            this.maxCombo = Math.max(this.maxCombo, this.combo);
            this.biggestPop = Math.max(this.biggestPop, sel.items.length);
            if(bigPop) this.bigPops += 1;
            this.score += points;
            this.hits.push({ at: (now - this.introEndsAt) / 1000, score: this.score });
            this.cleared += sel.items.length;
            // 드래그를 시작한 쪽부터 차례로 터진다.
            const step = Math.min(34, 170 / sel.items.length);
            const fever = isFever(this.combo);
            const power = 1 + Math.min(4, this.combo - 1) * 0.09 + (bigPop ? 0.18 : 0) + (fever ? 0.15 : 0);
            sel.items.map((p) => ({ ...p, d: Math.hypot(p.r - from.r, p.c - from.c) })).sort((a, b) => a.d - b.d).forEach((p, i) => {
                const apple = this.grid[p.r][p.c];
                if(apple.gold) this.gold++;
                apple.removed = true; apple.popAt = now + 50 + i * step; apple.power = power;
            });
            const size = this.board.cell * (bigPop ? 0.92 : 0.7);
            Fx.text(`+${points}`, rect.x + rect.w / 2, rect.y + rect.h / 2, size, bigPop ? '#ffd24a' : '#fffbe9');
            this.ringOut = { rect, tone: 'exact', age: 0 };
            this.addWave(rect.x + rect.w / 2, rect.y + rect.h / 2, 0.42 + points * 0.12 + (fever ? 0.3 : 0), points >= 4 ? 0 : points * 1.6 + (fever ? 2.5 : 0));
            // 네 개 이상은 터지는 순간 그림만 잠깐 멈춰 무게를 준다. 입력은 멈추지 않는다.
            if(points >= 4 && !reducedMotion.matches) this.freeze = { from: now + 60, to: now + 60 + Math.min(110, points * 18) };
            // 한 번에 하나만 외친다. 기록을 넘는 순간이 가장 먼저다.
            const left = BOX_SIZE - this.cleared, rival = this.rival(), target = rival ? rival.score : this.startingBest;
            if(!this.recordShown && target > 0 && this.score > target) {
                this.recordShown = true;
                this.bump($('hud-goal'), 1.35);
                this.callout(rival ? rival.beaten : "새 기록!", rival ? 0.62 : 1, "best");
            } else if(Math.floor(this.score / MILESTONE) > Math.floor((this.score - points) / MILESTONE)) this.callout(`${Math.floor(this.score / MILESTONE) * MILESTONE}개!`);
            else if(left && left <= LAST_APPLES && left + sel.items.length > LAST_APPLES) this.callout(`${left}개 남았어요!`, 0.72);
            else if(this.combo % NIGHT_COMBO === 0) this.callout(`${this.combo}번 연속!`, 0.84);
            if(this.tutorial) { this.tutorial = null; store.set(TUTORIAL_KEY, "1"); }
            this.showCombo();
            this.playSound("hit", { points, combo: this.combo });
            this.haptic(bigPop ? "big" : "hit");
            this.bump($('v-score-wrap'), bigPop ? 1.22 : 1.12);
            if(!this.activeCount()) {
                this.clearTime = (now - this.introEndsAt) / 1000;
                this.updateHud();
                this.end("clear");
                return;
            }
            setTimeout(() => this.ensureBoard(), 320);
        } else if(sel.items.length > 1) {
            // 사과 하나만 톡 누른 것은 실패로 치지 않는다.
            this.combo = 0; this.lastHitAt = 0;
            this.hideCombo();
            if(!reducedMotion.matches) sel.items.forEach(({ r, c }) => { this.grid[r][c].vr += (Math.random() < 0.5 ? -1 : 1) * 7; this.grid[r][c].vx += (Math.random() - 0.5) * this.board.cell * 5; });
            this.ringOut = { rect, tone: 'miss', sum: sel.sum, corner, age: 0 };
            this.haptic("miss");
            this.playSound("miss");
        } else this.ringOut = { rect, tone: 'plain', age: 0 };
        this.updateHud();
        this.wake();
    },

    // 판 한가운데에 크게 외치고 판 전체가 한 번 출렁인다.
    callout(text, scale = 1, sound = "mile") {
        const b = this.board, x = this.ctx;
        let size = Math.min(b.cell * 1.7, 96) * scale;
        // 이름이 긴 친구를 넘어도 판 밖으로 나가지 않게 맞춘다.
        x.font = `900 ${size}px ${FONT}`;
        size *= Math.min(1, b.w * 0.86 / x.measureText(text).width);
        Fx.text(text, b.x + b.w / 2, b.y + b.h / 2, size, '#ffd24a', 1.1);
        this.addWave(b.x + b.w / 2, b.y + b.h / 2, 1.2);
        this.playSound(sound);
    },

    // 황금 사과 하나가 위쪽 빈자리에 들어갔다.
    landGold() {
        this.goldShown++;
        this.drawGolds();
        if(this.active && this.goldShown === this.goldTotal) this.callout("황금 사과 다 땄어요!", 0.6);
    },

    burst(apple, r, c) {
        const { x, y } = this.cellCenter(r, c), unit = this.board.cell, power = apple.power || 1;
        apple.gone = true;
        if(reducedMotion.matches) { if(apple.gold) this.landGold(); return; }
        if(apple.gold) {
            const target = this.goldTarget(this.goldShown + Fx.bits.filter((bit) => bit.kind === 'fly').length);
            Fx.ring(x, y, unit, 1.6);
            Fx.juice(x, y, unit, 16, power, 0.9, true);
            Fx.fly(apple.v, x, y, target, Art.size / this.dpr, () => {
                this.landGold();
                this.bump($('hud-gold'), 1.18);
                Fx.juice(target.x, target.y, unit * 0.6, 12, 1, 1, true);
            });
            this.playSound("gold");
            return;
        }
        Fx.ring(x, y, unit, power);
        Fx.chunks(Art.atlas, 0, apple.v * Art.size, Art.size, x, y, Art.size / this.dpr, power);
        Fx.juice(x, y, unit, Math.round(9 * power), power);
        // 옆 사과들이 충격에 밀렸다 돌아온다.
        for(let rr = Math.max(0, r - 2); rr <= Math.min(ROWS - 1, r + 2); rr++) {
            for(let cc = Math.max(0, c - 2); cc <= Math.min(COLS - 1, c + 2); cc++) {
                const other = this.grid[rr][cc];
                if(other.removed) continue;
                const dx = cc - c, dy = rr - r, d = Math.hypot(dx, dy) || 1, kick = unit * 3.4 * power / (d * d);
                other.vx += dx / d * kick; other.vy += dy / d * kick; other.vr += dx / d * 2.2 / d;
            }
        }
    },

    // 한 점에서 퍼져 나가며 지나가는 사과를 튀어 오르게 하는 물결
    // reach(칸)를 주면 그 둘레만 흔들린다. 작은 정답은 작게, 큰 순간만 판 전체가 출렁인다.
    addWave(x, y, power, reach = 0) {
        if(reducedMotion.matches || this.paused) return;
        const whole = Math.hypot(this.board.w, this.board.h);
        this.waves.push({ x, y, power, front: 0, max: reach ? Math.min(whole, reach * this.board.cell) : whole, floor: reach ? 0 : 0.3 });
        this.wake();
    },

    ensureBoard() {
        if(!this.active || this.paused) return;
        if(this.activeCount() && !this.hasAnyTen()) this.shake();
    },

    // 더 만들 10이 없으면 상자를 흔들어 남은 사과의 자리를 바꾼다. 새 사과는 들어오지 않는다.
    shake() {
        const b = this.board, rest = [];
        this.grid.forEach((row, r) => row.forEach((apple, c) => { if(!apple.removed) rest.push({ apple, r, c }); }));
        const spots = shakeBox(rest.map(({ apple }) => apple.val), rest.map(({ r, c }) => ({ r, c })), { rows: ROWS, cols: COLS });
        if(!spots) { this.end("stuck"); return; }
        this.cancelDrag();
        this.pointerId = null;
        this.shakes++;
        this.lastActAt = performance.now();
        const next = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ ...this.makeApple({ val: 0 }), removed: true, gone: true })));
        rest.forEach(({ apple, r, c }, i) => {
            const to = spots[i];
            next[to.r][to.c] = apple;
            if(reducedMotion.matches) return;
            // 상자 안에서만 미끄러지게 튕김 없이 옮긴다.
            apple.slide = { at: performance.now() + Math.random() * 90, x: (c - to.c) * b.cell, y: (r - to.r) * b.cell, turn: (Math.random() - 0.5) * 9 };
            apple.vz = 8;
        });
        this.grid = next;
        this.restStale = true;
        // 이어 가던 연속 기록이 흔드는 동안 끊기지 않게 시간을 돌려준다.
        if(this.combo) { this.lastHitAt = performance.now(); this.showCombo(); }
        Fx.text("흔들기!", b.x + b.w / 2, b.y + b.h / 2, Math.min(b.cell * 1.1, 64), '#fffbe9');
        if(!reducedMotion.matches) for(const el of [$('tray'), $('rest'), this.canvas]) {
            el.animate([0, -9, 8, -6, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 380, easing: 'ease-out' });
        }
        this.haptic("big");
        this.playSound("shuffle");
        this.wake();
    },

    // 한동안 못 찾으면 가까운 10이 한 번 들썩인다.
    hint() {
        this.lastActAt = performance.now();
        const ten = this.findTenSelection();
        if(ten && reducedMotion.matches) this.ringOut = { rect: this.rangeRect(ten), tone: 'plain', age: -0.8 };
        else ten?.items.forEach(({ r, c }) => { this.grid[r][c].vz += 11; this.grid[r][c].vr += (Math.random() < 0.5 ? -1 : 1) * 3; });
        this.wake();
    },
});
