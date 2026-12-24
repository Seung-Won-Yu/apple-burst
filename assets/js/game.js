'use strict';

/* 게임 상태와 한 판의 흐름. 입력·화면·게임판·그리기·소리·기록은 같은 폴더의 다른 파일이 Game에 더한다. */
const Game = {
    app: $('app'), canvas: $('stage'), ctx: $('stage').getContext('2d'),
    phase: "start", cursor: null, active: false, paused: false, desktopLayout: false, wideBoard: false,
    dpr: 1, vw: 0, vh: 0, board: { x: 0, y: 0, w: 0, h: 0, cell: 0, pad: 0 },
    score: 0, time: DEFAULT_TIME, mode: "classic", modeTime: DEFAULT_TIME,
    gold: 0, goldShown: 0, goldTotal: 0, goldSlot: null, combo: 0, maxCombo: 0, lastHitAt: 0, biggestPop: 0,
    introEndsAt: 0, roundEndsAt: 0, pausedAt: 0, timer: null, startingBest: 0, startingClear: 0, startingPace: null, startingPeak: 0, installPrompt: null, manifestLink: null, found: null, hits: [], seed: 0, clearTime: 0, lastActAt: 0, day: '', roundLayout: '', opened: null, growing: null, varietyTimer: null, restAt: 0, restStale: true, box: null, nextSeed: null, pace: null, lite: 0, woke: false, missed: null, challenge: null, challengePlayed: false,
    grid: [], waves: [], hover: null, drag: null, ring: null, ringOut: null, tutorial: null, usingKeys: false,
    hero: { yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, tyaw: 0, tpitch: 0, squash: 0, vsquash: 0, turn: 0, shown: false, drag: null, quality: 1 },
    pointerId: null, frameId: 0, lastFrame: 0, fontsReady: null,
    nick: DEFAULT_NICK,
    audioCtx: null, audioMaster: null, audioEnabled: false, soundOn: false, musicOn: true, toastTimer: null, comboTimer: null, comboAnimations: [],

    init() {
        this.nick = this.cleanNick(store.get('apple_nick') || "") || DEFAULT_NICK;
        this.soundOn = store.get('apple_sound') === "on";
        this.musicOn = store.get('apple_music') !== "off";
        this.hero.quality = this.isTouchDevice() ? 0.7 : 1;
        this.day = dayKey();
        this.dropOldDays();
        this.applyVariety();
        this.configureBoardShape();
        this.layout();
        this.setMode(store.get('apple_mode') || "classic");
        this.loadChallenge();
        this.openKeepLink();
        if(HOME_APP) navigator.storage?.persist?.();
        this.updateSoundControl();
        this.bindEvents();
        window.OnlineRanking?.open();
        const fonts = Promise.all([document.fonts?.load(`900 40px "Orchard Sans"`, '0123456789'), document.fonts?.load(`700 16px "Orchard Sans"`, '가')]);
        let late = false;
        this.fontsReady = Promise.race([fonts, new Promise((resolve) => setTimeout(() => { late = true; resolve(); }, 1500))]).catch(() => {});
        // 느린 연결에서 글꼴이 늦게 오면 숫자를 제 글꼴로 다시 찍는다.
        fonts.then(() => { if(late) { Art.gl?.forgetLabels(); this.repaint(); } }).catch(() => {});
        this.fontsReady.then(() => {
            this.hero.shown = true;
            this.drawVarieties();
            this.hero.squash = -0.05; this.hero.vsquash = reducedMotion.matches ? 0 : 0.9;
            if(reducedMotion.matches) this.hero.squash = 0;
            this.wake();
            this.prepare();
        });
    },

    // 첫 화면이 뜬 뒤 한가할 때 하나씩 미리 해 둔다. 게임 중에 처음 하면 그 순간 화면이 멈칫한다.
    prepare() {
        const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
        const jobs = [() => this.bake(), () => this.boxFor(this.pickSeed()), () => { if(this.soundOn) this.openAudio(); }, ...this.commonLabels().map((make) => () => make())];
        const next = () => {
            if(this.phase !== "start" || !jobs.length) return;
            jobs.shift()();
            later(next, { timeout: 1200 });
        };
        later(next, { timeout: 1200 });
    },

    async start() {
        if(this.phase === "game" || this.phase === "ending") return;
        // 키보드로 시작했으면 곧바로 방향키를 쓸 수 있게 게임판에 초점을 준다.
        const fromStart = this.phase === "start", byKey = this.usingKeys;
        this.phase = "game"; this.active = false; this.paused = false;
        const audioReady = this.primeAudio();
        const fullscreen = this.enterFullscreen();
        window.OnlineRanking?.begin();
        Pile.clear(); Fx.clear();
        if(fromStart) this.burstHero();
        this.score = 0; this.gold = this.goldShown = this.goldTotal = 0; this.hits = []; this.clearTime = 0; this.missed = null; this.waves = []; this.hover = this.cursor = null; this.time = this.modeTime;
        this.combo = 0; this.maxCombo = 0; this.lastHitAt = 0; this.biggestPop = 0;
        // 기록은 시작할 때의 날짜와 배치로 견주고 저장한다. 하다가 자정을 넘기거나 창 크기를 바꿔도 섞이지 않는다.
        this.day = dayKey(); this.roundLayout = this.desktopLayout ? "desktop" : "mobile";
        this.startingBest = this.getLocalBest(); this.startingClear = this.getLocalClear(); this.startingPace = this.getLocalPace(); this.startingPeak = this.getPeak();
        this.drag = this.ring = this.ringOut = null; this.grid = [];
        this.opened = this.growing = null;
        this.applyVariety();
        this.wipeRest();
        this.hideCombo();
        this.showScreen("game");
        this.updateHud();
        this.wake();
        await Promise.all([fullscreen, this.fontsReady]);
        if(this.phase !== "game") return;

        this.layout();
        this.bake();
        this.buildBoard(this.pickSeed());
        this.nextSeed = null; this.pace = null;
        this.goldTotal = this.grid.flat().filter((apple) => apple.gold).length;
        this.drawGolds();
        const now = performance.now();
        const intro = reducedMotion.matches ? 0 : INTRO_MS;
        this.dropIn(now + (fromStart && intro ? 60 : 0));
        this.tutorial = store.get(TUTORIAL_KEY) === "1" ? null : { sel: nearestTen(this.grid), at: now + intro };
        this.active = true;
        this.lastActAt = now + intro;
        this.startClock(now + intro);
        if(byKey) this.canvas.focus({ preventScroll: true });
        audioReady.then((ready) => { if(!ready || !this.active) return; this.playSound("start"); this.updateMusic(); });
        this.tick();
        if(document.hidden) this.pause();
        this.wake();
    },

    startClock(at) {
        this.introEndsAt = at;
        this.roundEndsAt = at + this.modeTime * 1000;
    },

    tick() {
        clearTimeout(this.timer);
        if(!this.active || this.paused) return;
        // 처음 하는 사람은 첫 10을 만들 때까지 시계가 기다린다.
        if(this.tutorial) return;
        const left = Math.max(0, this.roundEndsAt - performance.now());
        const next = Math.min(this.modeTime, Math.ceil(left / 1000));
        if(next !== this.time) {
            this.time = next;
            this.updateHud();
            if(next > 0 && next <= 5) {
                this.playSound("tick", { remaining: next });
                this.haptic("tick");
                $('count').textContent = this.isCenterOpen() ? next : '';
                $('count').animate([{ opacity: 0, transform: reducedMotion.matches ? 'none' : 'scale(1.16)' }, { opacity: 0.62, transform: 'none', offset: 0.2 }, { opacity: 0.4, transform: 'none', offset: 0.75 }, { opacity: 0, transform: 'none' }], { duration: 990, easing: 'ease-out' });
                $('alarm').animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
            }
            Music.hurry = next <= 10;
            if(next > 0 && next <= 10) {
                // 마지막 10초는 판 전체가 초마다 박자를 탄다. 갈수록 세진다.
                this.bump($('v-time').parentElement, 1.14);
                this.addWave(this.board.x + this.board.w / 2, this.board.y + this.board.h / 2, 0.35 + (10 - next) * 0.06);
            }
        }
        if(left <= 0) { this.end(); return; }
        if(!this.drag && performance.now() - this.lastActAt > HINT_AFTER_MS) this.hint();
        this.timer = setTimeout(() => this.tick(), (left % 1000) + 6);
    },

    pause() {
        if(this.phase !== "game" || !this.active || this.paused) return;
        this.paused = true;
        Music.stop();
        this.pausedAt = performance.now();
        clearTimeout(this.timer);
        this.cancelDrag();
        this.pointerId = null;
        this.comboAnimations.forEach((animation) => animation.pause());
        clearTimeout(this.comboTimer);
        // 멈춘 동안 숫자를 미리 풀 수 없게 가린다.
        this.grid.flat().forEach((apple) => { apple.hide = true; });
        this.showScreen("pause");
        $('resume-button').focus({ preventScroll: true });
        this.wake();
    },

    resume() {
        if(!this.paused) return;
        const gone = performance.now() - this.pausedAt;
        this.paused = false;
        this.roundEndsAt += gone; this.introEndsAt += gone; this.lastActAt += gone;
        if(this.lastHitAt) this.lastHitAt += gone;
        if(this.tutorial) this.tutorial.at += gone;
        this.grid.flat().forEach((apple) => { apple.hide = false; });
        if(this.combo >= 2) {
            this.comboAnimations.forEach((animation) => animation.play());
            this.comboTimer = setTimeout(() => this.hideCombo(), Math.max(0, this.lastHitAt + comboWindow(this.combo) - performance.now()));
        }
        this.showScreen("game");
        if(this.cursor) this.canvas.focus({ preventScroll: true }); else document.activeElement?.blur?.();
        this.primeAudio().then(() => this.updateMusic());
        this.ensureBoard();
        this.tick();
        this.wake();
    },

    restart() {
        if(this.phase !== "game") return;
        clearTimeout(this.timer);
        this.active = false; this.phase = "result";
        this.start();
    },

    showLobby() {
        this.phase = "start"; this.active = false; this.paused = false;
        Music.stop();
        clearTimeout(this.timer);
        this.hideCombo();
        this.drag = this.ring = this.ringOut = this.tutorial = null; this.grid = [];
        this.day = dayKey();
        this.leaveChallenge();
        this.applyVariety();
        this.wipeRest();
        this.drawVarieties();
        Pile.clear(); Fx.clear();
        this.time = this.modeTime;
        Object.assign(this.hero, { shown: true, turn: 0, yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, tyaw: 0, tpitch: 0, squash: 0, vsquash: reducedMotion.matches ? 0 : 0.9 });
        this.showScreen("start");
        this.layout();
        this.updateHud();
        this.updateBest();
        this.wake();
        requestAnimationFrame(() => $(`mode-${this.mode}`).focus({ preventScroll: true }));
    },

    // reason: time(시간 끝), clear(상자를 비움), stuck(남은 숫자로는 10이 안 됨)
    end(reason = "time") {
        if(!this.active) return;
        // 종이 울리는 순간 이미 10을 잡고 있었다면 쳐준다.
        if(reason === "time" && this.drag?.sel.sum === 10) {
            this.check();
            if(!this.active) return;
        }
        this.active = false;
        this.phase = "ending";
        clearTimeout(this.timer);
        this.cancelDrag();
        this.pointerId = null;
        this.hideCombo();
        this.updateHud();
        Music.stop();
        const before = openVarieties(this.getGold()), grown = nextVariety(this.getGold());
        if(this.gold) store.set(GOLD_KEY, this.getGold() + this.gold);
        const open = openVarieties(this.getGold());
        if(open > before) {
            // 새로 열린 품종은 다음 판에 바로 나온다.
            this.opened = VARIETIES[open - 1];
            store.set(VARIETY_KEY, this.opened.id);
        }
        // 결과 화면에서 다음 품종이 얼마나 찼는지 보여 준다. 이번 판에 모은 만큼 차오른다.
        this.growing = grown && { ...grown, to: open > before ? 1 : nextVariety(this.getGold()).ratio };
        this.keepRound();
        if(this.rival()) this.challengePlayed = true;
        const now = performance.now(), cell = this.board.cell;
        this.hover = this.cursor = null;
        // 난좌를 뒤집은 것처럼 남은 사과가 쏟아진다. 바로 옆에 있던 10 하나만 잠깐 남겨 보여 준다.
        const miss = reason === "time" ? nearestTen(this.grid) : null;
        this.missed = miss && { sel: miss, until: now + 1250 };
        const kept = new Set(miss?.items.map(({ r, c }) => this.grid[r][c]));
        this.grid.forEach((row, r) => row.forEach((apple) => {
            const wait = kept.has(apple) ? 1250 : Math.random() * 150 + (ROWS - 1 - r) * 90 / ROWS;
            apple.picked = kept.has(apple);
            // 동작 줄이기를 켠 기기에서는 쏟지 않고 그대로 둔 채 결과로 넘어간다.
            if(!reducedMotion.matches) apple.fall = { at: now + wait, vx: (Math.random() - 0.5) * cell * 5, vr: (Math.random() - 0.5) * 7 };
        }));
        this.wake();
        const previousBest = this.startingBest, best = this.getLocalBest(), clear = this.getLocalClear();
        const faster = reason === "clear" && (!clear || this.clearTime < clear);
        const isNewBest = this.score > best || faster;
        if(isNewBest) {
            this.setLocalBest(Math.max(best, this.score));
            store.set(this.getRecordKey("pace"), packPace(paceOf(this.hits, this.modeTime)));
        }
        if(faster) store.set(this.getRecordKey("clear"), this.clearTime.toFixed(2));
        this.playSound(reason === "clear" ? "clear" : "end");
        this.haptic("end");
        $('time-up-text').textContent = { time: "시간 끝!", clear: "모두 땄어요!", stuck: "여기까지!" }[reason];
        $('time-up-note').textContent = reason === "clear" ? `${this.clearTime.toFixed(1)}초` : miss ? "하나 더 있었어요" : reason === "stuck" ? "남은 숫자로는 10을 못 만들어요" : "";
        $('time-up-note').hidden = !$('time-up-note').textContent;
        // 남겨 둔 10을 안내판이 가리지 않게 반대쪽에 놓는다.
        const at = miss && this.rangeRect(miss), low = at && at.y + at.h / 2 > this.vh / 2;
        $('time-up').style.transform = at ? `translateY(${(low ? -1 : 1) * this.board.h * 0.24}px)` : '';
        $('time-up').hidden = false;
        if(reason === "clear" && !reducedMotion.matches) Fx.leaves(this.vw, this.desktopLayout ? 60 : 32);
        setTimeout(() => this.showResult(previousBest, isNewBest), reason === "clear" ? 1700 : miss || reason === "stuck" ? 1650 : reducedMotion.matches ? 500 : 950);
    },

    showResult(previousBest, isNewBest) {
        if(this.phase !== "ending") return;
        this.phase = "result";
        this.grid = []; this.missed = null; Fx.clear();
        $('time-up').hidden = true;
        const challenge = this.rival();
        $('res-title').textContent = this.mode === "daily" ? (this.getDays() > 1 ? `오늘의 상자 ${this.getDays()}번째` : "오늘의 상자에서 딴 사과") : this.time > 0 ? "딴 사과" : `${this.modeTime}초 동안 딴 사과`;
        $('res-combo').textContent = `${this.maxCombo.toLocaleString()}번`;
        $('res-biggest-pop').textContent = `${this.biggestPop.toLocaleString()}개`;
        $('res-gold-row').hidden = !this.gold;
        $('res-gold').textContent = `${this.gold}/${this.goldTotal}`;
        $('retry-button').textContent = `${this.modeTime}초 다시 하기`;
        if(this.mode === "daily") $('retry-button').textContent = "오늘의 상자 다시 하기";
        if(challenge) $('retry-button').textContent = "같은 판 다시 하기";
        $('share-button').hidden = !this.score;
        const growing = this.growing, seed = $('res-unlock').firstElementChild;
        $('res-unlock').hidden = !growing;
        if(growing) $('res-unlock').lastElementChild.textContent = this.opened ? `새 품종 ${this.opened.name}가 열렸어요` : `${VARIETIES[growing.index].name}까지 황금 사과 ${nextVariety(this.getGold()).left}개`;
        const message = $('res-message'), screen = $('screen-result');
        const led = challenge || this.clearTime || this.score >= previousBest ? 0 : ledUntil(this.hits, this.startingPace, this.modeTime);
        const first = document.createElement('span'), then = document.createElement('span');
        const tier = tierOf(this.score, this.modeTime), higher = !challenge && this.score > 0 && this.score >= previousBest && nextTier(this.score, this.modeTime);
        first.textContent = resultMessage({ score: this.score, best: previousBest, challenge, clearTime: this.clearTime, bestClear: this.startingClear });
        message.replaceChildren(first);
        // 다음 목표는 하나만 보여 준다. 최고 기록에 못 미쳤으면 최고 기록이, 넘었으면 다음 단계가 목표다.
        if(led || higher) {
            // 좁은 화면에서는 문장 사이에서만 줄이 바뀐다.
            first.textContent += '.';
            then.textContent = led ? `${led}초까지는 앞섰어요` : `${higher.name}까지 ${higher.left}개 남았어요`;
            message.append(' ', then);
        }
        message.classList.remove('rise');
        message.style.visibility = 'hidden';
        $('res-tier').textContent = tier;
        $('res-tier').hidden = true;
        $('keep-invite').hidden = !this.score || !this.shouldInviteKeep();
        screen.classList.remove('record');
        screen.classList.add('locked');
        window.OnlineRanking?.save();
        this.showScreen("result");
        // 결과 화면으로 바뀌는 프레임에 일이 몰리지 않게 품종 그림은 다음 프레임에 그린다.
        if(growing) { Art.fillSeed(seed, growing.ratio); requestAnimationFrame(() => Art.drawSeed(seed, VARIETIES[growing.index])); }
        this.pileDone = () => {
            this.pileDone = null;
            message.style.visibility = '';
            message.classList.add('rise');
            $('res-tier').hidden = !tier;
            if(growing) Art.fillSeed(seed, growing.to);
            if(!isNewBest) return;
            screen.classList.add('record');
            this.bump($('res-score'), 1.06);
            this.playSound("best");
            if(!reducedMotion.matches) { Fx.leaves(this.vw, this.desktopLayout ? 46 : 24); this.wake(); }
        };
        this.showPile(true);
        // 막판에 두드리던 손가락이 '다시 하기'를 잘못 누르지 않게 잠깐 잠근다.
        setTimeout(() => {
            screen.classList.remove('locked');
            if(this.phase !== "result") return;
            this.boxFor(this.pickSeed());
            $('retry-button').focus({ preventScroll: true });
            // 화면 읽기 프로그램에는 결과를 한 문장으로 들려준다.
            $('result-spoken').textContent = `${$('res-title').textContent} ${this.score}개. ${tier ? `${tier}이에요. ` : ''}${message.textContent}`;
        }, RESULT_LOCK_MS);
    },

    showPile(animate) {
        this.fitStage();
        const actions = document.querySelector('.result-actions').getBoundingClientRect();
        const top = this.desktopLayout ? actions.bottom + 24 : $('pile-slot').getBoundingClientRect().top + 12;
        const floor = this.desktopLayout ? this.vh : actions.top - 14;
        // 넓은 화면에서는 버튼 오른쪽에 쌓는다. 버튼 아래 자리가 얕은 낮은 창에서는 바닥 전체에 얇게 깐다.
        const room = floor - top, from = this.desktopLayout && room >= 100 ? Math.max(actions.right + 40, this.vw * 0.46) : 0;
        const count = Math.min(BOX_SIZE, this.score);
        const label = $('res-score');
        const still = !animate || reducedMotion.matches;
        label.textContent = still ? this.score.toLocaleString() : "0";
        Pile.begin({
            count, gold: Math.min(this.gold, count), from, width: this.vw, floor, height: Math.max(40, room), dpr: this.dpr,
            onLand: (landed) => {
                if(!still) {
                    label.textContent = Math.round(landed / count * this.score).toLocaleString();
                    if(landed % 3 === 0) this.playSound("drop", { step: landed / count });
                }
                if(landed === count) this.pileDone?.();
            },
        });
        if(!count) this.pileDone?.();
        if(still) for(let i = 0; i < 360 && Pile.active; i++) Pile.step(1 / 60);
        this.wake();
    },
};

// 나머지 파일이 모두 더해진 다음에 시작한다.
document.addEventListener('DOMContentLoaded', () => Game.init());
