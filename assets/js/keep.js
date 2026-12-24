'use strict';

/* 기록 지키기: 홈 화면 추가 안내, 기록을 담은 링크를 보내고 가져오기 */
// 아이폰 사파리는 한동안 찾지 않은 사이트의 저장 내용을 지운다. 홈 화면에 추가한 앱은 지우지 않는다.
const ON_APPLE = /^Apple/.test(navigator.vendor), IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(|Line\//i.test(navigator.userAgent);
// 홈 화면에서 연 앱인지. 게임이 전체 화면으로 들어가면 구별할 수 없으므로 처음 열 때 한 번만 본다.
const HOME_APP = navigator.standalone === true || ['standalone', 'fullscreen'].some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches);
// 링크에 담는 기록 칸. 순서를 바꾸면 이미 보낸 링크를 읽지 못한다.
const KEEP_SLOTS = [["mobile", "classic"], ["mobile", "rush"], ["desktop", "classic"], ["desktop", "rush"]];

Object.assign(Game, {
    readKeep() {
        const records = KEEP_SLOTS.map(([layout, mode]) => {
            const read = (kind) => store.get(recordKey(kind, layout, mode)), best = wholeNumber(read("best"), BOX_SIZE);
            return { best, clear: Number(read("clear")) || 0, pace: unpackPace(read("pace"), best) };
        });
        return { gold: this.getGold(), days: this.getDays(), variety: Math.max(0, VARIETIES.findIndex(({ id }) => id === store.get(VARIETY_KEY))), records };
    },

    writeKeep({ gold, days, variety, records }) {
        KEEP_SLOTS.forEach(([layout, mode], i) => {
            const { best, clear, pace } = records[i];
            if(best) store.set(recordKey("best", layout, mode), best);
            if(clear) store.set(recordKey("clear", layout, mode), clear.toFixed(2));
            if(pace) store.set(recordKey("pace", layout, mode), packPace(pace));
        });
        if(gold) store.set(GOLD_KEY, gold);
        if(days) store.set(DAYS_KEY, JSON.stringify({ day: store.json(DAYS_KEY)?.day || '', count: days }));
        store.set(VARIETY_KEY, VARIETIES[variety].id);
        store.set(TUTORIAL_KEY, "1");
        this.applyVariety();
        this.drawVarieties();
        this.updateBest();
        this.wake();
    },

    hasRecord() { return this.getGold() > 0 || this.readKeep().records.some(({ best }) => best); },

    // 주소의 # 뒤는 서버로 가지 않는다.
    keepHash() { return `#keep=${packKeep(this.readKeep())}`; },
    keepUrl() { return new URL(window.location.pathname, window.location.href).toString() + this.keepHash(); },

    // 기록 링크로 열었을 때
    openKeepLink() {
        if(!window.location.hash.startsWith('#keep=')) return;
        const found = unpackKeep(window.location.hash);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        // 홈 화면 앱은 처음 열 때 주소에 딸려 온 기록을 묻지 않고 넣는다. 그 뒤로는 지금 기록이 더 새것이다.
        if(HOME_APP) {
            if(!found || this.hasRecord()) return;
            this.writeKeep(mergeKeep(this.readKeep(), found));
            this.showToast("기록을 옮겨 왔어요");
        } else if(found) this.offerKeep(found);
        else this.showToast("링크가 잘려서 기록을 읽지 못했어요");
    },

    // 남의 링크일 수도 있으니 담긴 내용을 보여 주고 묻는다.
    offerKeep(found) {
        const merged = mergeKeep(this.readKeep(), found);
        if(!merged.changed) { this.showToast("이 기기에 이미 있는 기록이에요"); return false; }
        const best = (mode) => Math.max(...KEEP_SLOTS.map((slot, i) => slot[1] === mode ? found.records[i].best : 0));
        const lines = [["120초", best("classic"), "개"], ["60초", best("rush"), "개"], ["황금 사과", found.gold, "개"], ["오늘의 상자", found.days, "번"]];
        $('keep-found').replaceChildren(...lines.filter(([, count]) => count).map(([name, count, unit]) => {
            const row = document.createElement('div');
            row.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: count + unit }));
            return row;
        }));
        this.found = merged;
        this.openKeep("take");
        return true;
    },

    takeKeep() {
        this.writeKeep(this.found);
        this.closeKeep();
        this.showToast("기록을 가져왔어요");
    },

    // step: save(지키는 방법), paste(링크 붙여 넣기), take(가져올지 묻기)
    openKeep(step = this.hasRecord() ? "save" : "paste") {
        const screen = $('screen-keep'), under = $(this.phase === "result" ? 'screen-result' : 'screen-start');
        for(const name of ["save", "paste", "take"]) $(`keep-${name}`).hidden = name !== step;
        $('keep-title').textContent = { save: "기록 지키기", paste: "기록 가져오기", take: "이 기록을 가져올까요?" }[step];
        $('keep-why').textContent = this.keepAdvice();
        $('keep-home').hidden = !this.installPrompt;
        $('keep-send').classList.toggle('primary', !this.installPrompt);
        $('keep-input').value = '';
        $('keep-error').hidden = true;
        screen.hidden = false;
        under.inert = true;
        this.carryKeep(step === "save");
        const first = step === "paste" ? $('keep-input') : screen.querySelector('.sheet > div:not([hidden]) .btn:not([hidden])');
        first.focus({ preventScroll: true });
    },

    closeKeep() {
        $('screen-keep').hidden = true;
        $('screen-start').inert = $('screen-result').inert = false;
        this.carryKeep(false);
        $(this.phase === "result" ? 'retry-button' : 'start-button').focus({ preventScroll: true });
    },

    keepAdvice() {
        if(HOME_APP) return "홈 화면에서 연 앱에는 기록이 계속 남아요. 휴대폰을 바꿀 때는 링크로 옮길 수 있어요.";
        if(!ON_APPLE) return "기록은 이 기기에만 있어요. 링크를 보내 두면 기기를 바꾸거나 지워져도 되살릴 수 있어요.";
        const risk = "사파리는 오래 안 열면 기록을 지울 수 있어요.";
        if(!this.isTouchDevice()) return `${risk} 링크를 보내 두면 되살릴 수 있어요.`;
        return IN_APP ? `${risk} 링크를 보내 두고, 사파리로 열어 홈 화면에 추가해 주세요.` : `${risk} 지금 브라우저의 공유 버튼을 눌러 홈 화면에 추가하면 계속 남아요.`;
    },

    // 아이폰의 홈 화면 앱은 사파리와 기록을 나눠 쓰지 않는다. 안내를 띄운 동안만 주소에 기록을 실어 함께 옮긴다.
    // 매니페스트가 있으면 그 안의 시작 주소로 저장되므로 잠깐 떼어 둔다.
    carryKeep(on) {
        if(!ON_APPLE || !this.isTouchDevice() || HOME_APP) return;
        const link = document.querySelector('link[rel="manifest"]') || this.manifestLink;
        this.manifestLink = link;
        if(on) link.remove(); else document.head.append(link);
        window.history.replaceState(null, '', window.location.pathname + window.location.search + (on ? this.keepHash() : ''));
    },

    async addHome() {
        const prompt = this.installPrompt;
        this.installPrompt = null;
        this.closeKeep();
        await prompt?.prompt();
        navigator.storage?.persist?.();
    },

    sendKeep() { this.sendLink(`사과 팡팡 내 기록이에요. 열면 그대로 이어서 할 수 있어요. ${this.keepUrl()}`, "기록 링크를 복사했어요"); },

    readKeepInput() {
        const found = unpackKeep($('keep-input').value);
        $('keep-error').hidden = Boolean(found);
        if(!found) { $('keep-input').focus(); return; }
        if(!this.offerKeep(found)) this.closeKeep();
    },

    // 세 판째를 끝낸 결과 화면에서 한 번만 권한다. 낮은 창에서는 사과 더미와 겹치므로 미룬다.
    shouldInviteKeep() {
        const invite = !store.get(INVITED_KEY) && window.innerHeight >= 480 && wholeNumber(store.get(ROUNDS_KEY)) >= 3 && !HOME_APP && (ON_APPLE || this.isTouchDevice());
        if(invite) store.set(INVITED_KEY, "1");
        return invite;
    },
});
