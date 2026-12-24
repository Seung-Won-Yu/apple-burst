'use strict';

/* 모드, 기록, 품종, 도전장 */
function recordKey(kind, layout, mode) { return `apple_${kind}_v${SCORE_VERSION}_${layout}_${mode}`; }

Object.assign(Game, {
    setMode(mode, remember = true) {
        this.mode = ["daily", "rush"].includes(mode) ? mode : "classic";
        this.modeTime = this.mode === "rush" ? 60 : 120;
        if(!this.active) this.time = this.modeTime;
        if(remember) store.set('apple_mode', this.mode);
        $('challenge-banner').hidden = !this.rival();
        for(const name of ["daily", "rush", "classic"]) $(`mode-${name}`).setAttribute('aria-pressed', String(this.mode === name));
        $('mode-picker').dataset.mode = this.mode;
        this.updateBest();
        this.updateHud();
    },

    getModeLabel() {
        return this.mode === "daily" ? "오늘의 상자" : this.mode === "rush" ? "60초" : "120초";
    },

    updateBest() {
        const best = this.getLocalBest();
        const clear = this.getLocalClear();
        $('best-value').textContent = clear ? `모두 따기 ${clear.toFixed(1)}초` : best ? `${tierOf(best, this.modeTime) || `${BOX_SIZE}개 중`} ${best}개` : "아직 없어요";
        const box = countDay(store.json(DAYS_KEY), this.day).count;
        $('best-label').textContent = this.mode !== "daily" ? "내 최고 기록" : box > 1 ? `오늘 기록 · ${box}번째` : "오늘 기록";
        // 홈 화면에 새로 추가한 앱은 비어 있으므로 가져오기를 먼저 보여 준다.
        const kept = this.hasRecord();
        $('keep-button').textContent = kept ? "지키기" : "가져오기";
        $('keep-button').hidden = !kept && !HOME_APP;
        const welcome = this.rival() ? '' : welcomeText(store.json(LAST_KEY), this.day);
        $('welcome').textContent = welcome;
        $('welcome').hidden = !welcome;
        const waiting = store.get(TUTORIAL_KEY) === "1" && store.json(DAYS_KEY)?.day !== this.day;
        $('mode-daily').classList.toggle('fresh', waiting);
        $('mode-daily').setAttribute('aria-label', waiting ? "오늘의 상자, 아직 안 했어요" : "오늘의 상자");
        this.updateVarieties();
        window.OnlineRanking?.render();
    },

    getRecordKey(kind) {
        // 오늘의 상자는 날마다 다른 판이라 기록도 날짜별로 둔다.
        return recordKey(kind, this.getLayoutKey(), this.mode === "daily" ? `daily-${this.day}` : this.mode);
    },

    getLayoutKey() {
        return this.phase !== "start" && this.roundLayout || (this.desktopLayout ? "desktop" : "mobile");
    },

    getLocalBest() { return wholeNumber(store.get(this.getRecordKey("best")), BOX_SIZE); },
    setLocalBest(score) { store.set(this.getRecordKey("best"), score); },

    getLocalClear() {
        const time = Number(store.get(this.getRecordKey("clear")));
        return time > 0 && time <= DEFAULT_TIME ? time : 0;
    },

    getLocalPace() { return unpackPace(store.get(this.getRecordKey("pace"))); },

    // 단계 이름을 처음 얻는지 볼 때 쓰는 내 최고점. 날마다 새로 시작하는 오늘의 상자는 120초 기록도 함께 본다.
    getPeak() {
        return Math.max(this.getLocalBest(), this.mode === "daily" ? wholeNumber(store.get(recordKey("best", this.getLayoutKey(), "classic")), BOX_SIZE) : 0);
    },

    // 지금까지 오늘의 상자를 한 날 수
    getDays() {
        const record = store.json(DAYS_KEY);
        return record ? countDay(record, record.day).count : 0;
    },

    // 한 판을 끝까지 했을 때 남기는 것. 다음에 왔을 때 인사에 쓴다.
    keepRound() {
        if(this.mode === "daily") store.set(DAYS_KEY, JSON.stringify(countDay(store.json(DAYS_KEY), this.day)));
        if(!this.score) return;
        store.set(LAST_KEY, JSON.stringify({ day: this.day, score: this.score }));
        store.set(ROUNDS_KEY, wholeNumber(store.get(ROUNDS_KEY)) + 1);
    },

    // 지난 날의 '오늘의 상자' 기록은 다시 볼 일이 없어 지운다.
    dropOldDays() {
        for(const key of store.keys()) if(/^apple_.+_daily-/.test(key) && !key.endsWith(this.day)) store.remove(key);
    },

    getGold() { return wholeNumber(store.get(GOLD_KEY)); },

    applyVariety() {
        const at = VARIETIES.findIndex(({ id }) => id === store.get(VARIETY_KEY));
        Art.use(VARIETIES[at > 0 && at < openVarieties(this.getGold()) ? at : 0]);
    },

    drawVarieties() {
        const box = $('varieties'), open = openVarieties(this.getGold());
        if(!box.children.length) VARIETIES.forEach((variety, i) => {
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'variety';
            button.append(Object.assign(document.createElement('span'), { className: 'seed' }));
            button.addEventListener('click', () => this.pickVariety(i));
            box.append(button);
        });
        // 화면 배율이 그대로면 다시 그리지 않는다.
        if(box.dataset.dpr !== String(this.dpr)) VARIETIES.forEach((variety, i) => Art.drawSeed(box.children[i].firstChild, variety));
        box.dataset.dpr = this.dpr;
        const next = nextVariety(this.getGold());
        VARIETIES.forEach((variety, i) => Art.fillSeed(box.children[i].firstChild, i < open ? 1 : i === next?.index ? next.ratio : 0));
        this.updateVarieties();
    },

    updateVarieties() {
        clearTimeout(this.varietyTimer);
        const gold = this.getGold(), open = openVarieties(gold);
        $('variety-name').textContent = Art.variety.name;
        $('variety-note').textContent = open < VARIETIES.length ? `황금 사과 ${gold}/${VARIETY_NEEDS[open]}` : `황금 사과 ${gold}개`;
        [...$('varieties').children].forEach((button, i) => {
            button.setAttribute('aria-pressed', String(VARIETIES[i] === Art.variety));
            button.setAttribute('aria-label', i < open ? VARIETIES[i].name : `잠긴 품종, 황금 사과 ${VARIETY_NEEDS[i]}개`);
        });
    },

    pickVariety(i) {
        const need = VARIETY_NEEDS[i] - this.getGold(), h = this.hero;
        if(need > 0) {
            // 잠긴 품종을 누르면 그 자리에서 이름과 필요한 개수를 잠깐 보여 준다.
            $('variety-name').textContent = VARIETIES[i].name;
            $('variety-note').textContent = `황금 사과 ${VARIETY_NEEDS[i]}개에 열려요`;
            clearTimeout(this.varietyTimer);
            this.varietyTimer = setTimeout(() => this.updateVarieties(), 2200);
            if(!reducedMotion.matches) $('varieties').children[i].firstChild.animate([{ rotate: '0deg' }, { rotate: '-9deg' }, { rotate: '7deg' }, { rotate: '0deg' }], { duration: 260, easing: 'ease-out' });
            this.playSound("miss");
            return;
        }
        if(VARIETIES[i] === Art.variety) return;
        Art.use(VARIETIES[i]);
        store.set(VARIETY_KEY, VARIETIES[i].id);
        this.updateVarieties();
        this.playSound("ready");
        this.haptic("ready");
        // 고른 사과가 한 바퀴 돌며 나타난다.
        if(!reducedMotion.matches) { h.tyaw += Math.PI * 2; h.turn += Math.PI * 2; h.vsquash += 1.2; }
        this.wake();
        const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
        later(() => { if(this.phase === "start") this.bake(); }, { timeout: 1500 });
    },

    cleanNick(value) {
        return String(value || "")
            .normalize("NFKC")
            .replace(/[^\p{L}\p{N}_ -]/gu, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, MAX_NICK)
            .toUpperCase();
    },

    buildShareUrl() {
        const url = new URL(window.location.href);
        url.search = ""; url.hash = "";
        url.searchParams.set('challenge', '1');
        url.searchParams.set('mode', this.mode === "rush" ? "rush" : "classic");
        url.searchParams.set('score', Math.max(0, Math.round(this.score)));
        url.searchParams.set('box', this.seed.toString(36));
        url.searchParams.set('pace', packPace(paceOf(this.hits, this.modeTime)));
        if(this.nick !== DEFAULT_NICK) url.searchParams.set('nick', this.nick);
        return url.toString();
    },

    loadChallenge() {
        const params = new URLSearchParams(window.location.search);
        if(params.get('challenge') !== '1') return;
        const mode = params.get('mode') === "rush" ? "rush" : "classic";
        const score = Math.round(Number(params.get('score')) || 0), box = params.get('box') || "";
        // 새 사과가 계속 들어오던 예전 판의 도전장은 견줄 수 없어 넘긴다.
        if(score < 1 || score > BOX_SIZE || !/^[0-9a-z]{1,7}$/.test(box)) return;
        const nick = this.cleanNick(params.get('nick') || ""), named = nick && nick !== DEFAULT_NICK;
        this.challenge = { mode, score, seed: Number.parseInt(box, 36) >>> 0, pace: unpackPace(params.get('pace'), score), name: named ? `${nick}님` : "친구", beaten: named ? `${nick}님을 넘었어요!` : "친구를 넘었어요!" };
        this.setMode(mode, false);
        $('challenge-banner').textContent = `${this.challenge.name}${named ? '이' : '가'} ${score}개 딴 바로 그 판이에요`;
    },

    // 지금 하는 판의 상대. 다른 모드를 고르면 도전장은 잠시 쉰다.
    rival() { return this.challenge?.mode === this.mode ? this.challenge : null; },

    // 도전장 판을 한 번 끝내고 처음으로 돌아오면 다시 새 상자로 한다.
    leaveChallenge() {
        if(!this.challenge || !this.challengePlayed) return;
        this.challenge = null; this.challengePlayed = false;
        window.history.replaceState(null, '', window.location.pathname);
        this.setMode(store.get('apple_mode') || "classic");
    },

    share() {
        const tier = tierOf(this.score, this.modeTime);
        const text = this.clearTime ? `사과 팡팡에서 170개를 ${this.clearTime.toFixed(1)}초에 모두 땄어요. 같은 판으로 붙어 볼래요?`
            : `사과 팡팡 ${this.mode === "daily" ? "오늘의 상자에서" : `${this.getModeLabel()} 동안`} ${this.score}개 땄어요.${tier ? ` ${tier}이에요.` : ''} 같은 판으로 붙어 볼래요?`;
        this.sendLink(`${text} ${this.buildShareUrl()}`, "도전장을 복사했어요");
    },

    // 공유 창이 없거나 열리지 않으면 복사한다.
    sendLink(message, copied) {
        const byHand = () => window.prompt("아래 글을 복사해 주세요", message);
        const copy = () => navigator.clipboard?.writeText(message).then(() => this.showToast(copied)).catch(byHand);
        if(navigator.share) {
            navigator.share({ title: '사과 팡팡', text: message }).catch((error) => {
                // 공유 창을 그냥 닫은 것은 복사하지 않는다.
                if(error?.name !== "AbortError") copy();
            });
        } else if(navigator.clipboard) copy();
        else byHand();
    },
});
