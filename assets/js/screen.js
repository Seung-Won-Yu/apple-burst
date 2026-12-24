'use strict';

/* 화면 배치와 전환, 상단 줄 */
Object.assign(Game, {
    isTouchDevice() { return window.matchMedia('(pointer: coarse)').matches; },
    isDesktopWide() { return window.matchMedia('(min-width: 900px) and (pointer: fine)').matches; },

    // 가로로 넓은 화면(PC, 눕힌 태블릿, 크게 확대한 창)에서는 판도 눕혀야 사과가 커진다. 눕힌 휴대폰은 회전 안내가 맡는다.
    isWideBoard() {
        return this.isDesktopWide() || (this.app.clientWidth > this.app.clientHeight * 1.15 && !this.isSidewaysPhone());
    },

    isSidewaysPhone() { return window.matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 500px)').matches; },

    configureBoardShape() {
        this.desktopLayout = this.isDesktopWide();
        this.wideBoard = this.isWideBoard();
        const board = boardForLayout(this.wideBoard ? "desktop" : "mobile");
        ROWS = board.rows; COLS = board.cols;
        document.body.dataset.layout = this.desktopLayout ? "desktop" : "mobile";
        this.canvas.setAttribute('aria-label', `사과 게임판 ${COLS}열 ${ROWS}행. 드래그해서 합계 10을 만드세요. 키보드는 방향키로 옮기고 스페이스로 잡고 놓습니다.`);
    },

    handleViewportChange() {
        if(this.isDesktopWide() !== this.desktopLayout || this.isWideBoard() !== this.wideBoard) {
            const wide = this.wideBoard;
            this.cancelDrag();
            this.configureBoardShape();
            // 하던 판을 그대로 눕히거나 세운다.
            if(this.grid.length && wide !== this.wideBoard) { this.grid = transpose(this.grid); this.restStale = true; this.cursor = null; }
            if(this.tutorial) this.tutorial.sel = nearestTen(this.grid);
            this.updateBest();
        }
        this.layout();
        if(this.phase === "game") this.bake();
        if(this.phase === "result") this.showPile(false);
        if(this.isSidewaysPhone()) this.pause();
        this.wake();
    },

    layout() {
        this.dpr = Fx.dpr = Math.min(3, window.devicePixelRatio || 1);
        this.vw = this.app.clientWidth; this.vh = this.app.clientHeight;
        const w = Math.round(this.vw * this.dpr), h = Math.round(this.vh * this.dpr);
        if(this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }

        const style = getComputedStyle($('screen-start')), px = (value) => Number.parseFloat(value) || 0;
        const top = px(style.paddingTop), bottom = px(style.paddingBottom);
        const hud = $('hud'), hudH = hud.offsetHeight, gap = 12, side = this.desktopLayout ? 48 : 16;
        const rim = 0.16;
        const raw = Math.min(
            (this.vw - side * 2) / (COLS + rim * 2),
            (this.vh - top - bottom - hudH - gap) / (ROWS + rim * 2),
            this.desktopLayout ? clamp(this.vw * 0.061, 60, 104) : 72,
        );
        const snap = (v) => Math.floor(v * this.dpr) / this.dpr;
        const cell = Math.max(20, snap(raw));
        // 폭에 맞춘 판은 남는 1~2px을 테두리로 돌려 정렬선에 정확히 닿게 한다.
        const slack = (this.vw - side * 2 - cell * COLS) / 2;
        const pad = slack < cell * rim + 2 ? slack : snap(cell * rim);
        const bw = cell * COLS + pad * 2, bh = cell * ROWS + pad * 2;
        const free = this.vh - top - bottom - hudH - gap - bh;
        this.board = { cell, pad, w: bw, h: bh, x: snap((this.vw - bw) / 2), y: snap(top + hudH + gap + free / 2) };
        const b = this.board, rest = $('rest');
        // 판이 움직이면 마우스 아래 있던 사과도 달라진다.
        this.hover = null;
        // 꼭지와 그림자가 판 밖으로 조금 나가서 여백을 둔다.
        b.margin = snap(cell * 0.6);
        const size = [b.w, b.h].map((v) => Math.round((v + b.margin * 2) * this.dpr));
        if(rest.width !== size[0] || rest.height !== size[1]) [rest.width, rest.height] = size;
        Object.assign(rest.style, { left: `${b.x - b.margin}px`, top: `${b.y - b.margin}px`, width: `${size[0] / this.dpr}px`, height: `${size[1] / this.dpr}px` });
        this.restStale = true;
        document.documentElement.style.setProperty('--edge', this.desktopLayout ? `${b.x}px` : '16px');
        Object.assign($('tray').style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, borderRadius: `${cell * 0.42}px` });
        $('count').style.fontSize = `${Math.min(b.w * 1.25, b.h * 0.92)}px`;
        for(const id of ['alarm', 'glow', 'count']) Object.assign($(id).style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, borderRadius: `${cell * 0.42}px` });
        Object.assign(hud.style, { left: `${b.x}px`, width: `${b.w}px`, top: `${b.y - gap - hudH}px` });
    },

    toCell(x, y) {
        const b = this.board;
        return { col: (x - b.x - b.pad) / b.cell, row: (y - b.y - b.pad) / b.cell };
    },

    cellCenter(r, c) {
        const b = this.board;
        return { x: b.x + b.pad + (c + 0.5) * b.cell, y: b.y + b.pad + (r + 0.5) * b.cell };
    },

    rangeRect({ r1, c1, r2, c2 }) {
        const b = this.board;
        return { x: b.x + b.pad + c1 * b.cell, y: b.y + b.pad + r1 * b.cell, w: (c2 - c1 + 1) * b.cell, h: (r2 - r1 + 1) * b.cell };
    },

    bake() {
        const b = this.board;
        Art.bakeBoard(b.cell * this.dpr);
        Art.bakeTray($('tray'), { cols: COLS, rows: ROWS, pad: b.pad, cell: b.cell, dpr: this.dpr });
        this.drawGolds();
    },

    // 구워 둔 그림을 모두 버리고 지금 화면을 다시 그린다.
    repaint() {
        Art.atlas = Art.rolls = Art.drops = null;
        $('tray').dataset.baked = $('varieties').dataset.dpr = '';
        this.restStale = true;
        if(this.phase === "start") this.drawVarieties(); else this.bake();
        if(this.phase === "result") this.showPile(false);
        this.wake();
    },

    showScreen(name) {
        document.body.dataset.screen = name === "pause" ? "game" : name;
        $('screen-start').hidden = name !== "start";
        $('screen-pause').hidden = name !== "pause";
        $('screen-result').hidden = name !== "result";
        $('hud').classList.toggle('off', name === "start" || name === "result");
        // 멈춤 창이 떠 있는 동안 뒤쪽 버튼으로 초점이 넘어가지 않게 한다.
        $('hud').inert = name !== "game";
    },

    lockPortrait() {
        try {
            window.screen?.orientation?.lock?.("portrait")?.catch?.(() => {});
        } catch(error) {
            // iOS Safari처럼 방향 고정을 못 하는 브라우저는 회전 안내로 대신한다.
        }
    },

    // 전체화면으로 바뀌면 게임판 크기가 달라진다. 크기가 정해진 다음에 사과를 놓도록 기다린다.
    async enterFullscreen() {
        if(!this.isTouchDevice() || document.fullscreenElement || document.webkitFullscreenElement) return;
        const el = document.documentElement, request = el.requestFullscreen || el.webkitRequestFullscreen;
        if(!request) { this.lockPortrait(); return; }
        const settled = (async () => {
            try {
                await request.call(el, { navigationUI: "hide" });
                this.lockPortrait();
                await new Promise((resolve) => setTimeout(resolve, 120));
            } catch(error) {
                // 전체화면을 거절한 브라우저에서는 지금 크기로 진행한다.
            }
        })();
        await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, 600))]);
    },

    bump(el, to) {
        if(reducedMotion.matches) return;
        el.animate([{ transform: 'scale(1)' }, { transform: `scale(${to})`, offset: 0.3 }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    },

    updateHud() {
        $('v-time').textContent = this.time;
        $('v-score').textContent = this.score.toLocaleString();
        $('time-bar').style.transform = `scaleX(${this.modeTime ? clamp(this.time / this.modeTime, 0, 1) : 0})`;
        $('hud').classList.toggle('urgent', this.active && this.time <= 10);
        const challenge = this.rival(), target = challenge ? challenge.score : this.startingBest;
        const goal = $('hud-goal');
        goal.classList.toggle('new', target > 0 && this.score > target);
        goal.textContent = goalText({
            score: this.score, target, pace: challenge ? challenge.pace : this.startingPace,
            elapsed: this.modeTime - this.time, left: this.time, name: challenge ? "목표" : "최고",
        });
    },

    // 이번 상자에 든 황금 사과. 아직 못 딴 것은 그림자로 보인다.
    drawGolds() {
        const el = $('hud-gold'), x = el.getContext('2d'), total = this.goldTotal;
        // 통통 튀는 동안에는 보이는 크기가 달라져서 원래 크기로 잰다.
        const size = el.offsetHeight, step = size * 0.8;
        el.width = Math.round(el.offsetWidth * this.dpr); el.height = Math.round(size * this.dpr);
        this.goldSlot = { step, size };
        if(!Art.atlas || !total) return;
        el.setAttribute('aria-label', `황금 사과 ${total}개 중 ${this.goldShown}개`);
        x.scale(this.dpr, this.dpr);
        x.imageSmoothingQuality = 'high';
        const put = (i) => x.drawImage(Art.atlas, 0, Art.VARIANTS * Art.size, Art.size, Art.size, i * step, 0, size, size);
        for(let i = this.goldShown; i < total; i++) put(i);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = document.body.dataset.mood === "night" ? 'rgba(255, 255, 255, 0.34)' : 'rgba(22, 48, 31, 0.26)';
        x.fillRect(0, 0, el.width, el.height);
        x.globalCompositeOperation = 'source-over';
        for(let i = 0; i < this.goldShown; i++) put(i);
    },

    // 다음에 채워질 자리의 한가운데
    goldTarget(i) {
        const el = $('hud-gold'), box = el.getBoundingClientRect(), { step, size } = this.goldSlot;
        return { x: box.left + (box.width - el.offsetWidth) / 2 + i * step + size / 2, y: box.top + box.height / 2 };
    },

    setMood(mood) {
        if(document.body.dataset.mood === mood) return;
        document.body.dataset.mood = mood;
        document.querySelector('meta[name="theme-color"]').content = { day: '#e4ecd8', dusk: '#f6dfa4', night: '#141f3d' }[mood];
        this.drawGolds();
    },

    showCombo() {
        clearTimeout(this.comboTimer);
        this.comboAnimations.forEach((animation) => animation.cancel());
        this.comboAnimations = [];
        if(this.combo < 2) { this.hideCombo(); return; }
        this.setMood(moodOf(this.combo));
        $('combo-text').textContent = `${this.combo}번 연속`;
        $('combo').classList.add('show');
        Music.level = this.combo;
        this.bump($('combo-text'), 1.12 + Math.min(0.18, this.combo * 0.02));
        this.comboAnimations = [
            $('combo-bar').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: COMBO_WINDOW_MS, fill: 'forwards' }),
            $('glow').animate([{ opacity: Math.min(1, this.combo * 0.2) }, { opacity: 0 }], COMBO_WINDOW_MS),
        ];
        this.comboTimer = setTimeout(() => this.hideCombo(), COMBO_WINDOW_MS);
    },

    hideCombo() {
        clearTimeout(this.comboTimer);
        this.comboAnimations.forEach((animation) => animation.cancel());
        this.comboAnimations = [];
        $('combo').classList.remove('show');
        this.setMood('day');
        Music.level = 0;
    },

    showToast(message) {
        const toast = $('toast');
        toast.textContent = message;
        toast.classList.add('show');
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => toast.classList.remove('show'), 2100);
    },
});
