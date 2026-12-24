'use strict';

/*
 * 온라인 랭킹 (지금은 꺼져 있다. index.html이 이 파일을 부르지 않는다.)
 *
 * 다시 열려면 index.html의 records.js 다음 줄에 Firebase SDK 두 개(app-compat, database-compat),
 * firebase-config.js, 이 파일을 차례로 넣는다. game.js와 records.js는 이 파일이 있을 때만 아래 네 함수를 부른다.
 * 저장 열쇠와 값이 지금의 firebase-rules.json과 맞지 않으니(기기 구분 layout) 규칙도 함께 고쳐야 저장된다.
 *   open()   첫 화면이 뜰 때    begin()  한 판이 시작될 때
 *   render() 모드가 바뀔 때     save()   한 판이 끝났을 때
 */
(() => {
    const config = window.APPLE_BURST_FIREBASE_CONFIG;
    if(typeof firebase === 'undefined' || !config?.apiKey || !config.databaseURL) return;
    firebase.initializeApp(config);
    const db = firebase.database();
    const SAVE_COOLDOWN_MS = 8000, PREFIX = `v${SCORE_VERSION}_`;

    const STYLE = `
        .online-panel { max-height: 30dvh; margin-bottom: 12px; overflow: auto; font-size: var(--t-note); touch-action: pan-y; pointer-events: auto; }
        .online-panel input { width: 100%; min-height: 44px; border: 1px solid var(--line); border-radius: 10px; background: #f8fbf2; text-align: center; font-size: 1rem; }
        .online-panel button { min-height: 44px; border: 0; background: transparent; color: var(--muted); }
        .online-panel button[aria-pressed="true"] { color: var(--ink); }
        .online-panel li { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; }
        .online-panel ol { margin: 0; padding: 0; list-style: none; }
        .online-panel li span:nth-child(2) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
    const PANEL = `
        <label class="sr-only" for="nick-input">닉네임</label>
        <input type="text" id="nick-input" placeholder="닉네임" maxlength="${MAX_NICK}" autocomplete="off" spellcheck="false" aria-describedby="nick-help">
        <p id="nick-help"></p>
        <div role="group" aria-label="랭킹 범위">
            <button type="button" data-scope="all" aria-pressed="true">전체</button>
            <button type="button" data-scope="today" aria-pressed="false">오늘</button>
        </div>
        <p id="rank-meta"></p>
        <ol id="rank-list" aria-live="polite"></ol>`;

    const playerKey = () => encodeURIComponent(Game.cleanNick(Game.nick).toLowerCase() || 'player').slice(0, 90);
    const rankKey = () => `${PREFIX}${Game.getLayoutKey()}_${Game.mode}_${playerKey()}`;
    const cooldownKey = () => `apple_last_save_${PREFIX}${Game.getLayoutKey()}_${Game.mode}`;

    window.OnlineRanking = {
        rows: [], scope: 'all', startedAt: 0,

        open() {
            const style = document.createElement('style');
            style.textContent = STYLE;
            document.head.append(style);
            const panel = document.createElement('div');
            panel.className = 'online-panel';
            panel.innerHTML = PANEL;
            document.querySelector('.best').before(panel);

            const input = $('nick-input');
            input.value = Game.nick === DEFAULT_NICK ? '' : Game.nick;
            // 한글을 조합하는 동안에는 글자를 고치지 않는다.
            input.addEventListener('input', (e) => { if(!e.isComposing) this.readNick(); });
            input.addEventListener('compositionend', () => this.readNick());
            input.addEventListener('keydown', (e) => { if(e.key === 'Enter' && !e.isComposing) Game.start(); });
            panel.addEventListener('click', (e) => {
                const button = e.target.closest('[data-scope]');
                if(!button) return;
                this.scope = button.dataset.scope;
                panel.querySelectorAll('[data-scope]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
                this.render();
            });
            db.ref('ranks').orderByChild('score').on('value', (snapshot) => { this.rows = this.read(snapshot); this.render(); }, (error) => {
                console.warn(error);
                $('rank-list').textContent = '랭킹을 불러오지 못했어요';
            });
        },

        begin() {
            this.startedAt = Date.now();
            this.readNick();
            store.set('apple_nick', Game.nick);
        },

        readNick() {
            const input = $('nick-input'), clean = Game.cleanNick(input.value);
            $('nick-help').textContent = input.value.toUpperCase() === clean ? '' : '쓸 수 없는 글자는 지웠어요';
            if(input.value !== clean) input.value = clean;
            Game.nick = clean || DEFAULT_NICK;
            this.render();
        },

        // 열쇠는 v9_mobile_rush_이름 꼴이다. 점수 규칙이 다른 옛 기록은 버린다.
        read(snapshot) {
            const rows = [];
            snapshot.forEach((child) => {
                const data = child.val() || {}, score = Number(data.score);
                if(!child.key.startsWith(PREFIX) || !Number.isFinite(score) || score <= 0) return;
                const [layout, mode] = child.key.slice(PREFIX.length).split('_');
                rows.push({ key: child.key, layout, mode, nick: Game.cleanNick(data.nick) || DEFAULT_NICK, score: Math.round(score), updatedAt: Number(data.updatedAt) || 0 });
            });
            return rows.sort((a, b) => b.score - a.score);
        },

        render() {
            const list = $('rank-list');
            if(!list) return;
            const midnight = new Date().setHours(0, 0, 0, 0), mine = rankKey();
            const rows = this.rows.filter((row) => row.mode === Game.mode && row.layout === Game.getLayoutKey() && (this.scope === 'all' || row.updatedAt >= midnight));
            $('rank-meta').textContent = `${Game.getModeLabel()} ${this.scope === 'today' ? '오늘' : '전체'} 랭킹 ${rows.length.toLocaleString()}명`;
            const line = (place, name, score) => {
                const item = document.createElement('li');
                [place, name, score].forEach((text) => item.append(Object.assign(document.createElement('span'), { textContent: text })));
                return item;
            };
            const at = rows.findIndex((row) => row.key === mine);
            const items = rows.slice(0, 10).map((row, index) => line(`#${index + 1}`, row.nick, row.score.toLocaleString()));
            if(at >= 10) items.push(line(`#${at + 1}`, '내 순위', rows[at].score.toLocaleString()));
            if(items.length) list.replaceChildren(...items);
            else list.textContent = '아직 랭킹이 없어요';
        },

        save() {
            const score = Math.round(Game.score), now = Date.now();
            // 오늘의 상자, 너무 짧게 끝난 판, 말이 안 되는 점수, 연달아 저장하는 것은 막는다.
            const least = Game.clearTime ? 45000 : Math.max(45000, Game.modeTime * 1000 - 2500);
            if(Game.mode === 'daily' || !(score > 0 && score <= BOX_SIZE) || now - this.startedAt < least) return;
            if(now - (Number(store.get(cooldownKey())) || 0) < SAVE_COOLDOWN_MS) return;
            store.set(cooldownKey(), now);
            const entry = { nick: Game.nick, score, version: SCORE_VERSION, layout: Game.getLayoutKey(), updatedAt: firebase.database.ServerValue.TIMESTAMP };
            db.ref(`ranks/${rankKey()}`).transaction((current) => (current && Number(current.score) >= score ? undefined : entry), (error, saved) => {
                if(error) console.warn(error);
                if(error || saved) Game.showToast(error ? '랭킹에 저장하지 못했어요' : '랭킹에 저장했어요');
            });
        },
    };
})();
