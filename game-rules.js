(function(root) {
    const SCORE_VERSION = 9;
    const BIG_POP_MIN_APPLES = 3;
    const DRAG_SLACK = 0.2;
    const FEVER_COMBO = 5;
    const NIGHT_COMBO = 10;
    // 점수에 붙는 이름과 필요한 개수. 60초 판은 딸 시간이 절반이라 기준도 낮다. 점수 계산에는 영향이 없다.
    const TIER_NAMES = Object.freeze(['일꾼', '솜씨꾼', '달인', '명인']);
    const TIER_NEEDS = Object.freeze({ 60: [20, 40, 60, 80], 120: [40, 70, 100, 130] });
    const LAST_MILESTONE = 150;
    const LAST_APPLES = 10;
    const GOLD_PER_CELLS = 36;
    const PACE_STEP = 5;
    // 어느 기기에서나 같은 상자 한 개, 사과 170개. 휴대폰은 세워서 쓴다.
    const DESKTOP_BOARD = Object.freeze({ rows: 10, cols: 17 });
    const MOBILE_BOARD = Object.freeze({ rows: 17, cols: 10 });
    const BOX_SIZE = 170;

    function scoreForApples(count) {
        if(!Number.isFinite(count) || count <= 0) return 0;
        return Math.floor(count);
    }

    // 연속이 끊기기까지의 시간. 처음에는 넉넉하고 이어질수록 빠듯해진다. 연속은 점수에 더해지지 않는다.
    function comboWindow(combo) {
        return !isFever(combo) ? 4500 : combo < NIGHT_COMBO ? 3400 : 2800;
    }

    function nextCombo(currentCombo, lastHitAt, now, windowMs = comboWindow(currentCombo)) {
        const current = Number.isFinite(currentCombo) && currentCombo > 0
            ? Math.floor(currentCombo)
            : 0;
        const isContinuous = Number.isFinite(lastHitAt)
            && Number.isFinite(now)
            && now >= lastHitAt
            && now - lastHitAt <= windowMs;
        return isContinuous ? current + 1 : 1;
    }

    function isBigPop(count) {
        return Number.isFinite(count) && Math.floor(count) >= BIG_POP_MIN_APPLES;
    }

    // 한 축에서 드래그가 닿은 칸. 다음 칸으로 slack만큼 들어가야 넘어가고,
    // 이미 고른 칸은 같은 폭만큼 벗어나야 놓는다. 경계에서 손이 떨려도 선택이 깜빡이지 않는다.
    function dragCell(position, previous, count, slack = DRAG_SLACK) {
        const last = count - 1;
        const clamp = (value) => Math.min(last, Math.max(0, value));
        if(!Number.isFinite(position)) return clamp(previous);
        if(position >= previous + 1 + slack) return clamp(Math.floor(position - slack));
        if(position <= previous - slack) return clamp(Math.ceil(position + slack) - 1);
        return clamp(previous);
    }

    // 두 칸을 모서리로 하는 직사각형 안의 합과 남은 사과
    function selectRange(grid, from, to) {
        const r1 = Math.min(from.r, to.r), r2 = Math.max(from.r, to.r);
        const c1 = Math.min(from.c, to.c), c2 = Math.max(from.c, to.c);
        const items = [];
        let sum = 0;
        for(let r = r1; r <= r2; r++) {
            for(let c = c1; c <= c2; c++) {
                const apple = grid[r]?.[c];
                if(!apple || apple.removed) continue;
                sum += apple.val;
                items.push({ r, c });
            }
        }
        return { r1, c1, r2, c2, sum, items };
    }

    // 합이 10인 직사각형 하나를 찾는다. 없으면 null.
    function findTen(grid) {
        const rows = grid.length, cols = grid[0]?.length || 0;
        const sums = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));
        for(let r = 0; r < rows; r++) {
            for(let c = 0; c < cols; c++) {
                const apple = grid[r][c];
                sums[r + 1][c + 1] = (apple && !apple.removed ? apple.val : 0) + sums[r][c + 1] + sums[r + 1][c] - sums[r][c];
            }
        }
        for(let r1 = 0; r1 < rows; r1++) {
            for(let c1 = 0; c1 < cols; c1++) {
                for(let r2 = r1; r2 < rows; r2++) {
                    for(let c2 = c1; c2 < cols; c2++) {
                        const sum = sums[r2 + 1][c2 + 1] - sums[r1][c2 + 1] - sums[r2 + 1][c1] + sums[r1][c1];
                        if(sum === 10) return selectRange(grid, { r: r1, c: c1 }, { r: r2, c: c2 });
                        if(sum > 10) break;
                    }
                }
            }
        }
        return null;
    }

    // 합이 10인 묶음 가운데 가장 좁은 것. 힌트와 '놓친 10'에 쓴다.
    function nearestTen(grid) {
        const rows = grid.length, cols = grid[0]?.length || 0;
        let best = null, size = Infinity;
        for(let r1 = 0; r1 < rows; r1++) {
            for(let c1 = 0; c1 < cols; c1++) {
                const columns = new Array(cols).fill(0);
                for(let r2 = r1; r2 < rows && r2 - r1 + 1 < size; r2++) {
                    let sum = 0;
                    for(let c2 = c1; c2 < cols; c2++) {
                        const apple = grid[r2][c2];
                        if(apple && !apple.removed) columns[c2] += apple.val;
                        sum += columns[c2];
                        const area = (r2 - r1 + 1) * (c2 - c1 + 1);
                        if(sum === 10 && area < size) { size = area; best = [r1, c1, r2, c2]; }
                    }
                }
            }
        }
        return best && selectRange(grid, { r: best[0], c: best[1] }, { r: best[2], c: best[3] });
    }

    // 같은 씨앗이면 언제나 같은 순서로 나오는 난수
    function seededRandom(seed) {
        let state = seed >>> 0;
        return () => {
            state = (state + 0x6D2B79F5) >>> 0;
            let t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function pickSplit(count, random) {
        const cuts = new Set([0, 10]);
        while(cuts.size < count + 1) cuts.add(1 + Math.floor(random() * 9));
        const points = [...cuts].sort((a, b) => a - b);
        return points.slice(1).map((point, i) => point - points[i]);
    }

    // 빈 상자에 실제로 딸 수 있는 순서대로 숫자를 적는다. 그래서 어떤 판이든 170개를 모두 딸 수 있다.
    // 상자가 비어 갈수록 멀리 떨어진 묶음을 골라 뒤로 갈수록 찾기 어려워진다.
    function createBox(seed) {
        const { rows, cols } = DESKTOP_BOARD, random = seededRandom(seed), wide = cols + 1;
        const values = new Array(rows * cols).fill(0), left = new Array(rows * cols).fill(1);
        const steps = [];
        let remain = rows * cols;
        while(remain) {
            const sums = new Array((rows + 1) * wide).fill(0), open = [];
            for(let r = 0; r < rows; r++) {
                for(let c = 0; c < cols; c++) {
                    const i = r * cols + c;
                    if(left[i]) open.push(i);
                    sums[(r + 1) * wide + c + 1] = left[i] + sums[r * wide + c + 1] + sums[(r + 1) * wide + c] - sums[r * wide + c];
                }
            }
            const count = (r1, c1, r2, c2) => sums[(r2 + 1) * wide + c2 + 1] - sums[r1 * wide + c2 + 1] - sums[(r2 + 1) * wide + c1] + sums[r1 * wide + c1];
            const dice = random();
            let size = dice < 0.78 ? 2 : dice < 0.94 ? 3 : 4;
            if(remain <= 3) size = remain;
            else if(remain - size === 1) size = size === 3 ? 2 : 3;
            let rect = null;
            for(let attempt = 0; attempt < 12 && !rect; attempt++) {
                const seedCell = open[Math.floor(random() * open.length)], r0 = Math.floor(seedCell / cols), c0 = seedCell % cols, options = [];
                for(let r1 = r0; r1 >= 0; r1--) {
                    if(count(r1, c0, r0, c0) > size) break;
                    for(let r2 = r0; r2 < rows; r2++) {
                        if(count(r1, c0, r2, c0) > size) break;
                        for(let c1 = c0; c1 >= 0; c1--) {
                            if(count(r1, c1, r2, c0) > size) break;
                            for(let c2 = c0; c2 < cols; c2++) {
                                const apples = count(r1, c1, r2, c2);
                                if(apples > size) break;
                                if(apples === size) options.push([(r2 - r1 + 1) * (c2 - c1 + 1), r1, c1, r2, c2]);
                            }
                        }
                    }
                }
                if(!options.length) continue;
                options.sort((a, b) => a[0] - b[0]);
                const far = Math.min(1, (1 - remain / BOX_SIZE) * (0.7 + random() * 0.9));
                rect = options[Math.floor(far * (options.length - 1))];
            }
            if(!rect) {
                // 원하는 개수가 안 나오면 가장 가까운 두 개. 그 사이에는 다른 사과가 있을 수 없다.
                let nearest = Infinity;
                for(const a of open) for(const b of open) {
                    if(a >= b) continue;
                    const c1 = Math.min(a % cols, b % cols), c2 = Math.max(a % cols, b % cols), r1 = Math.floor(a / cols), r2 = Math.floor(b / cols);
                    const area = (r2 - r1 + 1) * (c2 - c1 + 1);
                    if(area < nearest) { nearest = area; rect = [area, r1, c1, r2, c2]; }
                }
            }
            const group = open.filter((i) => {
                const r = Math.floor(i / cols), c = i % cols;
                return r >= rect[1] && r <= rect[3] && c >= rect[2] && c <= rect[4];
            });
            // 바로 옆과 우연히 10이 되는 숫자는 되도록 피한다.
            let split = null, luck = Infinity;
            for(let attempt = 0; attempt < 12; attempt++) {
                const next = pickSplit(group.length, random);
                let easy = random() * 0.5;
                group.forEach((i, k) => {
                    const r = Math.floor(i / cols), c = i % cols;
                    if(c > 0 && values[i - 1] + next[k] === 10) easy++;
                    if(c < cols - 1 && values[i + 1] + next[k] === 10) easy++;
                    if(r > 0 && values[i - cols] + next[k] === 10) easy++;
                    if(r < rows - 1 && values[i + cols] + next[k] === 10) easy++;
                });
                if(easy < luck) { luck = easy; split = next; }
            }
            group.forEach((i, k) => { values[i] = split[k]; left[i] = 0; });
            remain -= group.length;
            steps.push(rect.slice(1));
        }
        const gold = new Set();
        while(gold.size < goldCount(rows, cols)) gold.add(Math.floor(random() * BOX_SIZE));
        return {
            steps,
            cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ({ val: values[r * cols + c], gold: gold.has(r * cols + c) }))),
        };
    }

    // 행과 열을 바꾼다. 휴대폰을 세워도, 창 크기를 바꿔도 같은 판이다.
    function transpose(grid) {
        return grid[0].map((_, c) => grid.map((row) => row[c]));
    }

    // 남은 숫자 가운데 합이 10이 되는 조합 하나의 번호. 없으면 null.
    function subsetOfTen(values) {
        const reach = new Array(11).fill(null);
        reach[0] = [];
        values.forEach((value, i) => {
            for(let sum = 10; sum >= value; sum--) if(!reach[sum] && reach[sum - value]) reach[sum] = [...reach[sum - value], i];
        });
        return reach[10];
    }

    // 막힌 상자를 흔든다. 남은 숫자의 새 자리를 돌려주고, 어떻게 놓아도 10이 안 되면 null.
    // 돌려주는 값: 숫자 번호마다 새 칸 { r, c }
    function shakeBox(values, cells, board, random = Math.random) {
        const ten = subsetOfTen(values);
        if(!ten) return null;
        const place = (spots) => {
            const grid = Array.from({ length: board.rows }, () => new Array(board.cols).fill(null));
            spots.forEach(({ r, c }, i) => { grid[r][c] = { val: values[i], removed: false }; });
            return findTen(grid);
        };
        for(let attempt = 0; attempt < 60; attempt++) {
            const spots = [...cells];
            for(let i = spots.length - 1; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [spots[i], spots[j]] = [spots[j], spots[i]];
            }
            if(place(spots)) return spots;
        }
        // 그래도 안 되면 10이 되는 사과끼리 가운데 줄에 나란히 놓는다.
        const order = [...ten, ...values.map((_, i) => i).filter((i) => !ten.includes(i))];
        const width = Math.min(board.cols, order.length), top = Math.floor((board.rows - Math.ceil(order.length / width)) / 2), start = Math.floor((board.cols - width) / 2);
        const spots = [];
        order.forEach((index, i) => { spots[index] = { r: top + Math.floor(i / width), c: start + i % width }; });
        return spots;
    }

    // 황금 사과를 모으면 열리는 품종. 점수에는 영향이 없다.
    const VARIETY_NEEDS = Object.freeze([0, 10, 30, 60]);

    // 기기에 저장해 둔 값은 깨져 있을 수 있다. 0부터 max까지의 정수가 아니면 0으로 본다.
    function wholeNumber(value, max = Number.MAX_SAFE_INTEGER) {
        const number = Number(value);
        return Number.isInteger(number) && number > 0 && number <= max ? number : 0;
    }

    function openVarieties(gold) {
        return VARIETY_NEEDS.filter((need) => need <= (Number(gold) || 0)).length;
    }

    // 다음 품종까지: 몇 번째 품종인지, 몇 개 남았는지, 그 사이 얼마나 모았는지(0~1). 모두 열었으면 null.
    function nextVariety(gold) {
        const have = Math.max(0, Number(gold) || 0), at = openVarieties(have);
        if(at >= VARIETY_NEEDS.length) return null;
        const from = VARIETY_NEEDS[at - 1], need = VARIETY_NEEDS[at];
        return { index: at, left: need - have, ratio: (have - from) / (need - from) };
    }

    // 기기 시간으로 오늘 날짜. 자정이 지나면 새 상자가 나온다.
    function dayKey(date = new Date()) {
        return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    }

    function hashText(text) {
        let hash = 2166136261;
        for(const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
        return hash >>> 0;
    }

    function dailySeed(day) { return hashText(`apple ${day}`); }

    // 오늘의 상자를 며칠 했는지. 오래 쉬어도 줄지 않는다. streak은 연속으로 세던 때 저장한 값이다.
    function countDay(record, day) {
        const before = wholeNumber(record?.count) || wholeNumber(record?.streak);
        return { day, count: Math.max(1, before + (record?.day === day ? 0 : 1)) };
    }

    // 다시 온 날의 인사. 같은 날에는 아무 말도 하지 않는다.
    function welcomeText(last, day) {
        const score = wholeNumber(last?.score, BOX_SIZE);
        const days = Math.round((Date.parse(day) - Date.parse(last?.day)) / 86400000);
        if(!score || !(days >= 1)) return '';
        const away = days < 2 ? '' : days < 7 ? `${days}일` : days < 14 ? '일주일' : days < 30 ? `${Math.floor(days / 7)}주`
            : days < 60 ? '한 달' : days < 365 ? `${Math.min(11, Math.floor(days / 30))}달` : `${Math.floor(days / 365)}년`;
        return `${away ? `${away} 만이에요. ` : ''}지난번엔 ${score}개 땄어요`;
    }

    function tierOf(score, seconds) {
        const at = TIER_NEEDS[seconds].filter((need) => score >= need).length;
        return at ? TIER_NAMES[at - 1] : '';
    }

    function nextTier(score, seconds) {
        const at = TIER_NEEDS[seconds].findIndex((need) => score < need);
        return at < 0 ? null : { name: TIER_NAMES[at], left: TIER_NEEDS[seconds][at] - score };
    }

    // 기록을 링크 하나에 담는다. records는 { best, clear, pace } 네 칸이고 순서는 keep.js의 KEEP_SLOTS와 같다.
    function packKeep({ gold, days, variety, records }) {
        const code = (number) => Math.round(number).toString(36);
        const body = [SCORE_VERSION, gold, days, variety].map(code)
            .concat(records.map(({ best, clear, pace }) => best ? `${code(best)}.${code(clear * 100)}.${pace ? packPace(pace) : ''}` : '0')).join('_');
        return `${body}_${checkCode(body)}`;
    }

    function checkCode(body) { return hashText(body).toString(36).padStart(4, '0').slice(-4); }

    // 붙여 넣은 글에서 기록을 찾아 읽는다. 잘렸거나 값이 이상하면 null.
    function unpackKeep(text) {
        const found = /[#&?]keep=([0-9a-z._]+)/.exec(text || '')?.[1] || '', cut = found.lastIndexOf('_');
        const body = found.slice(0, cut), parts = body.split('_'), number = (part) => Number.parseInt(part, 36);
        if(cut < 1 || found.slice(cut + 1) !== checkCode(body) || parts.length !== 8 || number(parts[0]) !== SCORE_VERSION) return null;
        const records = parts.slice(4).map((part) => {
            const [best, clear, pace] = part.split('.'), score = wholeNumber(number(best), BOX_SIZE), time = number(clear) / 100;
            return { best: score, clear: score === BOX_SIZE && time > 0 && time <= 120 ? time : 0, pace: score ? unpackPace(pace, score) : null };
        });
        return { gold: wholeNumber(number(parts[1]), 99999), days: wholeNumber(number(parts[2]), 99999), variety: wholeNumber(number(parts[3]), VARIETY_NEEDS.length - 1), records };
    }

    // 두 기록 가운데 높은 쪽만 남긴다. 바뀔 것이 없으면 changed가 false다.
    function mergeKeep(mine, theirs) {
        const wins = (a, b) => a.best > b.best || (a.best === b.best && a.clear > 0 && (!b.clear || a.clear < b.clear));
        const won = mine.records.map((record, i) => wins(theirs.records[i], record));
        return {
            changed: won.includes(true) || theirs.gold > mine.gold || theirs.days > mine.days,
            gold: Math.max(mine.gold, theirs.gold), days: Math.max(mine.days, theirs.days),
            variety: mine.gold ? mine.variety : theirs.variety,
            records: mine.records.map((record, i) => won[i] ? theirs.records[i] : record),
        };
    }

    // 5초마다의 점수. 최고 기록이나 친구 기록과 같은 시점을 비교한다.
    function paceOf(hits, seconds) {
        const pace = [];
        for(let at = PACE_STEP; at <= seconds; at += PACE_STEP) {
            let score = 0;
            for(const hit of hits) if(hit.at <= at) score = hit.score;
            pace.push(score);
        }
        return pace;
    }

    function paceAt(pace, second) {
        if(!Array.isArray(pace) || !pace.length || !(second >= 0)) return null;
        const at = Math.min(second / PACE_STEP, pace.length), low = Math.floor(at);
        const from = low ? pace[low - 1] : 0, to = pace[Math.min(low, pace.length - 1)];
        return Math.floor(from + (to - from) * (at - low));
    }

    // 최고 기록에 졌을 때, 몇 초까지 앞서 있었는지. 15초도 못 버텼으면 0.
    function ledUntil(hits, best, seconds) {
        if(!Array.isArray(best) || !best.length) return 0;
        const mine = paceOf(hits, seconds), size = Math.min(mine.length, best.length);
        if(!size || mine[size - 1] >= best[size - 1]) return 0;
        for(let i = size - 1; i >= 0; i--) if(mine[i] > best[i]) return (i + 1) * PACE_STEP >= 15 ? (i + 1) * PACE_STEP : 0;
        return 0;
    }

    function packPace(pace) {
        return pace.map((score) => Math.min(1295, score).toString(36).padStart(2, '0')).join('');
    }

    // 점수는 줄어들 수 없고 최종 점수를 넘을 수도 없다. 그렇지 않으면 믿지 않는다.
    function unpackPace(text, most = BOX_SIZE) {
        if(!/^([0-9a-z]{2}){1,24}$/.test(text || '')) return null;
        const pace = text.match(/../g).map((pair) => Number.parseInt(pair, 36));
        return pace.every((score, i) => score <= most && score >= (pace[i - 1] || 0)) ? pace : null;
    }

    // 점수 아래 한 줄. 최고 기록(또는 친구 기록)과 지금 이 순간을 견준다.
    function goalText({ score, target, pace = null, elapsed = 0, left = Infinity, name = "최고" }) {
        if(!target) return "내 점수";
        if(score > target) return name === "최고" ? "새 기록" : "목표 넘음";
        const gap = target - score;
        if(left <= 20 && gap <= 30) return gap ? `${name}까지 ${gap}` : `${name}와 같아요`;
        const then = elapsed >= PACE_STEP ? paceAt(pace, elapsed) : null;
        if(then === null) return `${name} ${target}`;
        return score >= then ? `${name}보다 +${score - then}` : `${name}보다 −${then - score}`;
    }

    // 결과 화면 한 줄. 기록 비교만 하고 점수는 바꾸지 않는다.
    function resultMessage({ score, best, challenge = null, clearTime = 0, bestClear = 0 }) {
        if(clearTime) {
            // 화면에 보이는 0.1초 단위로 견준다. "0.0초 빨라졌어요"는 나오지 않는다.
            const time = clearTime.toFixed(1), faster = bestClear.toFixed(1) - time;
            return `${time}초 만에 모두 땄어요${faster > 0.05 ? `. ${faster.toFixed(1)}초 빨라졌어요` : ''}`;
        }
        if(score <= 0) return "이번엔 하나도 못 땄어요";
        if(challenge && score > challenge.score) return `${challenge.name} 기록을 ${score - challenge.score}점 넘었어요`;
        if(challenge && score === challenge.score) return `${challenge.name}${challenge.name.endsWith('님') ? '과' : '와'} 똑같은 점수예요`;
        if(!best && !challenge) return "첫 기록이에요";
        if(best && score > best) return `새 기록이에요. ${score - best}점 더 땄어요`;
        if(score === best) return "최고 기록과 같아요";
        if(challenge) return `${challenge.name} 기록까지 ${challenge.score - score}점 남았어요`;
        return `최고 기록까지 ${best - score}점 남았어요`;
    }

    // 한 판에 섞이는 황금 사과 수. 점수는 보통 사과와 같은 1점이고 따로 모으기만 한다.
    function goldCount(rows, cols) {
        return Math.max(1, Math.round(rows * cols / GOLD_PER_CELLS));
    }

    function isFever(combo) {
        return Number.isFinite(combo) && combo >= FEVER_COMBO;
    }

    // 연속이 길어질수록 하루가 저문다. 낮, 노을, 밤.
    function moodOf(combo) {
        return !isFever(combo) ? 'day' : combo >= NIGHT_COMBO ? 'night' : 'dusk';
    }

    // 방금 딴 것으로 크게 외칠 일. 겹치면 앞선 것 하나만 외친다.
    function cheerFor({ score, points, combo, target = 0, seconds = 120, peak = target }) {
        const before = score - points, left = BOX_SIZE - score;
        const mile = [...TIER_NEEDS[seconds], LAST_MILESTONE].find((count) => before < count && score >= count);
        if(target > 0 && before <= target && score > target) return { kind: 'record' };
        // 이름은 처음 오른 단계에서만 부른다.
        if(mile) return { kind: 'mile', count: mile, name: mile > peak && mile < LAST_MILESTONE ? tierOf(mile, seconds) : '' };
        if(left > 0 && left <= LAST_APPLES && left + points > LAST_APPLES) return { kind: 'left', count: left };
        if(combo > 0 && combo % NIGHT_COMBO === 0) return { kind: 'combo', count: combo };
        return null;
    }

    // 화면이 계속 밀리는지 본다. fast는 이 기기가 낼 수 있는 가장 짧은 간격, late는 최근에 밀린 정도.
    // 어쩌다 한 번 늦은 프레임이나 절전 모드처럼 일정하게 느린 화면은 밀린 것으로 보지 않는다.
    function watchFrames(state, ms) {
        const { fast, late } = state || { fast: Infinity, late: 0 };
        if(!(ms > 1) || ms > 400) return { fast, late, slow: false };
        const best = Math.min(fast * 1.0005, Math.max(4, ms)), next = late * 0.97 + (ms > 20 && ms > best * 1.6 ? 1 : 0);
        return { fast: best, late: next, slow: next > 6 };
    }

    function boardForLayout(layout) {
        return layout === "desktop" ? DESKTOP_BOARD : MOBILE_BOARD;
    }

    const AppleBurstRules = Object.freeze({
        SCORE_VERSION,
        comboWindow,
        BIG_POP_MIN_APPLES,
        MOBILE_BOARD,
        DESKTOP_BOARD,
        scoreForApples,
        nextCombo,
        isBigPop,
        dragCell,
        selectRange,
        findTen,
        nearestTen,
        createBox,
        transpose,
        shakeBox,
        paceOf,
        paceAt,
        packPace,
        unpackPace,
        wholeNumber,
        goalText,
        BOX_SIZE,
        VARIETY_NEEDS,
        TIER_NEEDS,
        openVarieties,
        nextVariety,
        ledUntil,
        dayKey,
        dailySeed,
        countDay,
        welcomeText,
        tierOf,
        nextTier,
        packKeep,
        unpackKeep,
        mergeKeep,
        resultMessage,
        goldCount,
        isFever,
        FEVER_COMBO,
        NIGHT_COMBO,
        moodOf,
        cheerFor,
        watchFrames,
        boardForLayout,
    });

    if(root) root.AppleBurstRules = AppleBurstRules;
    if(typeof module !== 'undefined' && module.exports) module.exports = AppleBurstRules;
})(typeof window !== 'undefined' ? window : null);
