'use strict';

/* 게임판: 사과 놓기, 정답 확인, 흔들기, 힌트 */
Object.assign(Game, {
    makeApple({ val, gold = false }) {
        return {
            val, removed: false, v: gold ? Art.VARIANTS : Math.floor(Math.random() * Art.VARIANTS),
            gold, bornAt: 0, popAt: 0, gone: false, fall: null, z: 0, vz: 0, picked: false, hide: false, slide: null, rest: 0, shade: 0, lift: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0,
        };
    },

    // 상자를 짜는 일은 느린 기기에서 한 프레임을 넘긴다. 한가할 때 다음 상자를 미리 짜 둔다.
    boxFor(seed) {
        if(this.box?.seed !== seed) this.box = { seed, ...createBox(seed) };
        return this.box;
    },
    pickSeed() { return (this.rival()?.seed ?? (this.mode === "daily" ? dailySeed(this.day) : this.nextSeed ??= Math.floor(Math.random() * 0x100000000))) >>> 0; },

    // 같은 번호면 PC와 휴대폰에서 같은 판이 나온다.
    buildBoard(seed) {
        this.seed = seed >>> 0;
        const { cells } = this.boxFor(this.seed);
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
        const rect = this.ring, corner = this.dragCorner(this.drag), byKey = this.drag.pointerType === 'keyboard';
        this.drag = null; this.ring = null;
        this.grid.flat().forEach((apple) => { apple.picked = false; });
        if(!this.active) return;
        if(sel.sum === 10 && sel.items.length) {
            if(this.tutorial) {
                this.tutorial = null;
                store.set(TUTORIAL_KEY, "1");
                this.startClock(now);
                this.tick();
            }
            const points = scoreForApples(sel.items.length);
            const bigPop = isBigPop(sel.items.length);
            this.combo = nextCombo(this.combo, this.lastHitAt || Number.NaN, now);
            this.lastHitAt = now;
            this.maxCombo = Math.max(this.maxCombo, this.combo);
            this.biggestPop = Math.max(this.biggestPop, sel.items.length);
            this.score += points;
            // 종이 울리는 순간에 딴 10은 몇 ms 늦게 온다. 제한 시간을 넘긴 기록으로 버려지지 않게 맞춘다.
            const at = Math.min(this.modeTime, (now - this.introEndsAt) / 1000);
            this.hits.push({ at, score: this.score });
            // 드래그를 시작한 쪽부터 차례로 터진다.
            const step = Math.min(34, 170 / sel.items.length);
            const fever = isFever(this.combo);
            const power = 1 + Math.min(4, this.combo - 1) * 0.09 + (bigPop ? 0.18 : 0) + (fever ? 0.15 : 0);
            sel.items.map((p) => ({ ...p, d: Math.hypot(p.r - from.r, p.c - from.c) })).sort((a, b) => a.d - b.d).forEach((p, i) => {
                const apple = this.grid[p.r][p.c];
                if(apple.gold) this.gold++;
                apple.removed = true; apple.popAt = now + 50 + i * step; apple.power = power;
            });
            const [size, color] = this.pointsLook(bigPop);
            Fx.text(`+${points}`, rect.x + rect.w / 2, rect.y + rect.h / 2, size, color);
            this.ringOut = { rect, tone: 'exact', age: 0 };
            this.addWave(rect.x + rect.w / 2, rect.y + rect.h / 2, 0.42 + points * 0.12 + (fever ? 0.3 : 0), points >= 4 ? 0 : points * 1.6 + (fever ? 2.5 : 0));
            const rival = this.rival(), cheer = cheerFor({ score: this.score, points, combo: this.combo, target: rival ? rival.score : this.startingBest, peak: this.startingPeak, seconds: this.modeTime });
            if(cheer?.kind === 'record') {
                this.bump($('hud-goal'), 1.35);
                this.callout(rival ? rival.beaten : "새 기록!", rival ? 0.62 : 1, "best");
            } else if(cheer) this.callout(...{ mile: [this.mileText(cheer)], left: [`${cheer.count}개 남았어요!`, 0.72], combo: [`${cheer.count}번 연속!`, 0.84] }[cheer.kind]);
            this.showCombo();
            this.playSound("hit", { points, combo: this.combo });
            this.haptic(bigPop ? "big" : "hit");
            this.bump($('v-score-wrap'), bigPop ? 1.22 : 1.12);
            if(byKey) this.say(`${points}개 땄어요. 모두 ${this.score}개`);
            if(!this.activeCount()) {
                this.clearTime = at;
                this.updateHud();
                this.end("clear");
                return;
            }
            setTimeout(() => this.ensureBoard(), 320);
        } else if(sel.items.length > 1) {
            // 사과 하나만 톡 누른 것은 실패로 치지 않는다.
            this.combo = 0; this.lastHitAt = 0;
            this.hideCombo();
            if(byKey) this.say(`합계 ${sel.sum}, 10이 아니에요`);
            if(!reducedMotion.matches) sel.items.forEach(({ r, c }) => { this.grid[r][c].vr += (Math.random() < 0.5 ? -1 : 1) * 7; this.grid[r][c].vx += (Math.random() - 0.5) * this.board.cell * 5; });
            this.ringOut = { rect, tone: 'miss', sum: sel.sum, corner, age: 0 };
            this.haptic("miss");
            this.playSound("miss");
        } else this.ringOut = { rect, tone: 'plain', age: 0 };
        this.updateHud();
        this.wake();
    },

    // 크게 외치고 판 전체가 한 번 출렁인다.
    callout(text, scale = 1, sound = "mile") {
        const size = this.calloutSize(text, scale), { x, y } = this.openSpot(Fx.label(text, size, '#ffd24a').across, size);
        Fx.text(text, x, y, size, '#ffd24a', 1.1);
        this.addWave(x, y, 1.2);
        this.playSound(sound);
    },

    // 사과가 가장 적게 남은 자리. 빠르게 이어 따는 중에 외침이 숫자를 가리지 않게 한다. 비슷하면 가운데에 가까운 쪽을 고른다.
    openSpot(width, size) {
        const b = this.board, mid = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        // 글자는 떠오르며 사라져서 위로 글자 하나만큼을 더 차지한다.
        const up = size * 1.7, down = size * 0.6, left = [];
        this.grid.forEach((row, r) => row.forEach((apple, c) => { if(!apple.removed) left.push(this.cellCenter(r, c)); }));
        let best = mid, least = Infinity;
        for(let y = b.y + up; y <= b.y + b.h - down; y += b.cell / 2) {
            for(let x = b.x + width / 2; x <= b.x + b.w - width / 2; x += b.cell / 2) {
                const hidden = left.filter((p) => Math.abs(p.x - x) < width / 2 && p.y > y - up && p.y < y + down).length;
                const cost = hidden + Math.hypot(x - mid.x, y - mid.y) / b.cell * 0.3;
                if(cost < least) { least = cost; best = { x, y }; }
            }
        }
        return best;
    },

    // 가운데가 거의 비었는가. 사과가 많이 남았으면 마지막 5초의 큰 숫자가 조각나서 얼룩처럼 보인다.
    isCenterOpen() {
        const cells = this.grid.flatMap((row, r) => row.filter((_, c) => Math.abs(r + 0.5 - ROWS / 2) < 4 && Math.abs(c + 0.5 - COLS / 2) < 3));
        return cells.filter((apple) => apple.removed).length > cells.length * 0.65;
    },

    pointsLook(bigPop) { return bigPop ? [this.board.cell * 0.92, '#ffd24a'] : [this.board.cell * 0.7, '#fffbe9']; },

    // 자주 나오는 글자. 첫 화면에서 미리 그려 둔다.
    commonLabels() {
        const peak = this.getPeak(), miles = TIER_NEEDS[this.modeTime].map((count) => [this.mileText({ count, name: count > peak ? tierOf(count, this.modeTime) : '' }), 1]);
        const shouts = [["10번 연속!", 0.84], ["새 기록!", 1], ["20번 연속!", 0.84], ...miles];
        return [
            ...[2, 3, 4, 5].map((points) => () => Fx.label(`+${points}`, ...this.pointsLook(isBigPop(points)))),
            ...shouts.map(([text, scale]) => () => Fx.label(text, this.calloutSize(text, scale), '#ffd24a')),
        ];
    },

    mileText({ count, name }) { return name ? `${count}개 ${name}!` : `${count}개!`; },

    // 이름이 긴 친구를 넘어도 판 밖으로 나가지 않게 맞춘다.
    calloutSize(text, scale) {
        const size = Math.min(this.board.cell * 1.7, 96) * scale;
        this.ctx.font = `900 ${size}px ${FONT}`;
        return size * Math.min(1, this.board.w * 0.86 / this.ctx.measureText(text).width);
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
        Fx.juice(x, y, unit, Math.round((this.lite > 1 ? 4 : 9) * power), power);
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
        if(this.lite > 1) reach = Math.min(reach || 4, 4);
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
        // 막 딴 사과가 아직 터지기 전이면 먼저 터뜨린다. 그냥 옮기면 황금 사과가 자리에 채워지지 않는다.
        this.grid.forEach((row, r) => row.forEach((apple, c) => { if(apple.removed && !apple.gone) this.burst(apple, r, c); }));
        const b = this.board, rest = [];
        this.grid.forEach((row, r) => row.forEach((apple, c) => { if(!apple.removed) rest.push({ apple, r, c }); }));
        const spots = shakeBox(rest.map(({ apple }) => apple.val), rest.map(({ r, c }) => ({ r, c })), { rows: ROWS, cols: COLS });
        if(!spots) { this.end("stuck"); return; }
        this.cancelDrag();
        this.pointerId = null; this.hover = null;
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
