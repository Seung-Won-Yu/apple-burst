'use strict';

/* 마우스, 손가락, 키보드 입력 */
// 버튼의 data-do 값마다 하는 일
const ACTIONS = {
    start: () => Game.start(),
    pause: () => Game.pause(),
    resume: () => Game.resume(),
    restart: () => Game.restart(),
    lobby: () => Game.showLobby(),
    share: () => Game.share(),
    sound: () => Game.toggleSound(),
    music: () => Game.toggleMusic(),
    mode: (button) => Game.setMode(button.dataset.mode),
    keep: () => Game.openKeep(),
    closeKeep: () => Game.closeKeep(),
    pasteKeep: () => Game.openKeep("paste"),
    sendKeep: () => Game.sendKeep(),
    readKeep: () => Game.readKeepInput(),
    takeKeep: () => Game.takeKeep(),
    addHome: () => Game.addHome(),
};

Object.assign(Game, {
    bindEvents() {
        const refresh = () => this.handleViewportChange();
        window.addEventListener('resize', refresh);
        window.addEventListener('orientationchange', () => setTimeout(refresh, 250));
        document.addEventListener('fullscreenchange', refresh);
        document.addEventListener('visibilitychange', () => {
            if(document.hidden) this.pause();
            else if(this.phase === "start" && this.day !== dayKey()) { this.day = dayKey(); this.updateBest(); }
        });
        // 그래픽 장치가 다시 시작되면 구워 둔 그림이 모두 지워진다.
        this.canvas.addEventListener('contextrestored', () => this.repaint());
        document.addEventListener('click', (e) => {
            const button = e.target.closest?.('[data-do]');
            if(button) ACTIONS[button.dataset.do](button);
        });
        // 열려 있는 탭에서 기록 링크를 열면 새로고침 없이 # 뒤만 바뀐다.
        window.addEventListener('hashchange', () => { if(this.phase === "start") this.openKeepLink(); });
        // 안드로이드 크롬은 이 신호가 있을 때만 홈 화면에 추가하는 창을 띄울 수 있다.
        window.addEventListener('beforeinstallprompt', (e) => { if(!this.isTouchDevice()) return; e.preventDefault(); this.installPrompt = e; });
        document.addEventListener('keydown', (e) => this.onKey(e));
        document.addEventListener('keydown', () => { this.usingKeys = true; }, true);
        document.addEventListener('pointerdown', () => { this.usingKeys = false; }, true);
        // 탭 키로 게임판에 들어오면 고를 칸을 바로 보여 준다.
        this.canvas.addEventListener('focus', () => { if(this.active && !this.paused && !this.cursor) this.moveCursor(ROWS >> 1, COLS >> 1); });

        this.app.addEventListener('pointerdown', (e) => this.onDown(e));
        this.app.addEventListener('pointermove', (e) => this.onMove(e));
        this.app.addEventListener('pointerup', (e) => this.onUp(e, true));
        // 전화나 시스템 제스처로 끊긴 드래그는 답으로 치지 않는다.
        this.app.addEventListener('pointercancel', (e) => this.onUp(e, false));
        this.app.addEventListener('lostpointercapture', (e) => this.onUp(e, false));
        // 결과 화면에서 휴대폰을 기울이면 쌓인 사과가 그쪽으로 굴러간다.
        window.addEventListener('deviceorientation', (e) => {
            if(this.phase !== "result" || e.gamma === null || !this.isTouchDevice() || reducedMotion.matches) return;
            if(Pile.lean(clamp(e.gamma / 40, -1, 1))) this.wake();
        });
        this.app.addEventListener('contextmenu', (e) => { if(this.phase === "game") e.preventDefault(); });
    },

    onKey(e) {
        if(!$('screen-keep').hidden) {
            if(e.key === 'Escape') this.closeKeep();
            else if(e.key === 'Enter' && e.target === $('keep-input') && !e.isComposing) this.readKeepInput();
            return;
        }
        if(e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
        // 한글 자판에서는 P가 'ㅔ'로 들어온다. 그때는 자판 위치로 읽는다.
        const typed = e.key.toLowerCase(), key = /^[a-z]$/.test(typed) ? typed : { KeyP: 'p', KeyM: 'm', KeyR: 'r' }[e.code] || typed;
        const on = document.activeElement, free = on === document.body || on === this.canvas || on?.id === 'screen-result';
        if(this.phase === "game" && !this.paused && (free || key.startsWith('arrow')) && this.onBoardKey(key, e.repeat)) { e.preventDefault(); return; }
        if(e.repeat) return;
        if(key === 'escape' || key === 'p') {
            if(this.drag) this.cancelDrag();
            else if(this.paused) this.resume();
            else this.pause();
        } else if(key === 'm') this.toggleSound();
        else if(key === 'enter' && this.phase === "start" && (free || on?.matches('.mode-btn[aria-pressed="true"]'))) { e.preventDefault(); this.start(); }
        else if(key === 'r' && this.phase === "result" && !$('screen-result').classList.contains('locked')) this.start();
        else if(key === 'r' && this.paused) this.restart();
    },

    // 방향키로 칸을 옮기고, 스페이스로 잡아 넓힌 뒤 다시 스페이스로 딴다.
    onBoardKey(key, repeat) {
        const step = { arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1] }[key], now = performance.now();
        if(!step && key !== ' ') return false;
        if(!this.active || this.pointerId !== null || now < this.introEndsAt - 200 || (repeat && !step)) return true;
        this.lastActAt = now;
        const at = this.cursor;
        if(!at) this.moveCursor(ROWS >> 1, COLS >> 1);
        else if(step) this.moveCursor(clamp(at.r + step[0], 0, ROWS - 1), clamp(at.c + step[1], 0, COLS - 1));
        else if(this.drag) this.check();
        else { this.holdFrom(at, 'keyboard'); this.say(`합계 ${this.drag.sel.sum}, 잡았어요`); }
        this.canvas.focus({ preventScroll: true });
        this.wake();
        return true;
    },

    moveCursor(r, c) {
        this.cursor = { r, c };
        if(this.drag) { this.drag.to = { r, c }; this.updateSelection(); this.say(`합계 ${this.drag.sel.sum}`); }
        else {
            const apple = this.grid[r][c];
            this.say(`${apple.removed ? "사과 없음" : `${apple.gold ? "황금 사과 " : ""}${apple.val}`}, ${r + 1}행 ${c + 1}열`);
        }
        this.wake();
    },

    // 화면 읽기 프로그램에 들려줄 말. 키보드로 할 때만 쓴다.
    say(text) { $('board-spoken').textContent = text; },

    onDown(e) {
        if(this.pointerId !== null || e.button > 0 || !$('screen-keep').hidden || e.target.closest('button, input, .sheet, .online-panel')) return;
        const { clientX: x, clientY: y } = e;
        let taken = false;
        if(this.phase === "start" && this.hitsHero(x, y)) {
            this.hero.drag = { x, y, moved: 0, speed: 0, last: x, lastAt: performance.now(), at: performance.now(), yaw: this.hero.yaw, pitch: this.hero.pitch };
            this.hero.vsquash += 0.9;
            taken = true;
        } else if(this.phase === "game") taken = this.beginDrag(x, y, e.pointerType);
        else if(this.phase === "result") taken = Pile.grab(x, y) || Pile.poke(x, y);
        if(!taken) return;
        e.preventDefault();
        if(document.activeElement !== document.body) document.activeElement?.blur?.();
        if(this.soundOn && !this.audioEnabled && this.phase !== "start") this.primeAudio().then(() => this.updateMusic());
        this.pointerId = e.pointerId;
        this.app.setPointerCapture?.(e.pointerId);
        this.app.style.cursor = this.phase === "game" ? 'crosshair' : 'grabbing';
        this.wake();
    },

    onMove(e) {
        const { clientX: x, clientY: y } = e;
        if(this.pointerId === null) {
            if(e.pointerType !== 'mouse') return;
            this.app.style.cursor = this.phase === "game" ? (this.active && this.nearBoard(x, y) ? 'crosshair' : '')
                : this.phase === "start" ? (this.hitsHero(x, y) ? 'grab' : '')
                : Pile.items.some((b) => Math.hypot(b.x - x, b.y - y) < b.r) ? 'grab' : '';
            if(this.phase === "game") this.setHover(this.active && !this.paused && this.nearBoard(x, y) ? this.toCell(x, y) : null);
            if(this.phase === "start") {
                const h = this.heroBox();
                this.hero.tyaw = this.hero.turn + clamp((x - h.x) / this.vw, -1, 1) * 0.42;
                this.hero.tpitch = clamp((y - h.y) / this.vh, -1, 1) * 0.24;
                this.wake();
            }
            return;
        }
        if(e.pointerId !== this.pointerId) return;
        if(this.hero.drag) {
            const d = this.hero.drag, r = this.heroBox().size * 0.4;
            d.moved = Math.max(d.moved, Math.hypot(x - d.x, y - d.y));
            // 좌우는 손을 1:1로 따라 돌고, 위아래는 끝으로 갈수록 뻑뻑해진다.
            const soft = (v, max) => max * Math.tanh(v / max);
            this.hero.vyaw = this.hero.vpitch = 0;
            this.hero.yaw = d.yaw + (x - d.x) / r;
            const at = performance.now(), gap = Math.max(1, at - d.lastAt);
            d.speed += ((x - d.last) / r / gap * 1000 - d.speed) * Math.min(1, gap / 40);
            d.last = x; d.lastAt = at;
            this.hero.pitch = soft(d.pitch + (y - d.y) / r, 0.45);
            this.wake();
        } else if(this.drag) this.moveDrag(x, y);
        else if(Pile.held) { Pile.drag(x, y); this.wake(); }
    },

    onUp(e, commit) {
        if(e.pointerId !== this.pointerId) return;
        this.pointerId = null;
        this.app.style.cursor = '';
        if(this.hero.drag) {
            const d = this.hero.drag;
            this.hero.drag = null; this.hero.tpitch = 0;
            // 튕긴 속도만큼 돌다가 숫자가 앞을 보는 자리에서 멈춘다.
            const speed = performance.now() - d.lastAt > 90 ? 0 : clamp(d.speed, -17, 17);
            this.hero.vyaw = speed;
            this.hero.turn = this.hero.tyaw = Math.PI * 2 * Math.round((this.hero.yaw + speed * 0.6) / (Math.PI * 2));
            if(commit && d.moved < 8 && performance.now() - d.at < 320) this.start();
        }
        if(this.drag) commit ? this.check() : this.cancelDrag();
        if(Pile.held) Pile.release();
        this.wake();
    },

    setHover(at) {
        const cell = at && { r: Math.floor(at.row), c: Math.floor(at.col) };
        const next = cell && this.grid[cell.r]?.[cell.c] || null;
        if(next === this.hover) return;
        this.hover = next;
        this.wake();
    },

    nearBoard(x, y) {
        const b = this.board, reach = 28;
        return x > b.x - reach && x < b.x + b.w + reach && y > b.y - reach && y < b.y + b.h + reach;
    },

    beginDrag(x, y, pointerType) {
        if(!this.active || this.paused || performance.now() < this.introEndsAt - 200 || !this.nearBoard(x, y)) return false;
        const { col, row } = this.toCell(x, y);
        const from = { r: clamp(Math.floor(row), 0, ROWS - 1), c: clamp(Math.floor(col), 0, COLS - 1) };
        this.lastActAt = performance.now();
        this.cursor = null;
        this.holdFrom(from, pointerType);
        return true;
    },

    holdFrom(from, pointerType) {
        this.drag = { from: { ...from }, to: { ...from }, pointerType, sel: null };
        this.ringOut = null;
        this.updateSelection(true);
        this.ring = this.rangeRect(this.drag.sel);
    },

    moveDrag(x, y) {
        const { col, row } = this.toCell(x, y), to = this.drag.to;
        const next = { r: dragCell(row, to.r, ROWS), c: dragCell(col, to.c, COLS) };
        if(next.r === to.r && next.c === to.c) return;
        this.drag.to = next;
        this.updateSelection();
        this.wake();
    },

    updateSelection(quiet = false) {
        const before = this.drag.sel?.sum;
        const sel = this.drag.sel = this.getSel();
        this.grid.flat().forEach((apple) => { apple.picked = false; });
        sel.items.forEach(({ r, c }) => { this.grid[r][c].picked = true; });
        if(quiet || sel.sum === before) return;
        if(sel.sum === 10) { this.playSound("ready10"); this.haptic("ready"); }
        else this.playSound("pick", { sum: sel.sum });
    },

    dragCorner({ from, to }) { return `${to.c >= from.c ? 'left' : 'right'} ${to.r >= from.r ? 'top' : 'bottom'}`; },
    getSel() { return selectRange(this.grid, this.drag.from, this.drag.to); },

    cancelDrag() {
        if(!this.drag) return;
        this.ringOut = { rect: this.ring, tone: 'plain', age: 0 };
        this.drag = null; this.ring = null;
        this.grid.flat().forEach((apple) => { apple.picked = false; });
        this.wake();
    },
});
