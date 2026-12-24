const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { bundle } = require('../tools/bundle.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// 게임이 실제로 불러오는 스크립트. 꺼 둔 온라인 랭킹은 들어가지 않는다.
const scripts = [...read('index.html').matchAll(/<script defer src="([^"]+)"/g)].map((match) => match[1]);
const game = () => scripts.map(read).join('\n');

const rules = require('../game-rules.js');
const {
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
    openVarieties,
    nextVariety,
    ledUntil,
    dayKey,
    dailySeed,
    countDay,
    welcomeText,
    TIER_NEEDS,
    tierOf,
    nextTier,
    packKeep,
    unpackKeep,
    mergeKeep,
    resultMessage,
    goldCount,
    isFever,
    moodOf,
    cheerFor,
    watchFrames,
    boardForLayout,
} = rules;

test('사과는 제거한 개수만큼 1점씩 계산한다', () => {
    assert.equal(scoreForApples(1), 1);
    assert.equal(scoreForApples(4), 4);
    assert.equal(scoreForApples(9), 9);
});

test('잘못된 사과 개수는 점수에 반영하지 않는다', () => {
    assert.equal(scoreForApples(0), 0);
    assert.equal(scoreForApples(-3), 0);
    assert.equal(scoreForApples(Number.NaN), 0);
});

test('다시 채우지 않는 170개 상자는 점수 버전 9를 사용한다', () => {
    assert.equal(SCORE_VERSION, 9);
});

test('모바일과 데스크톱은 방향만 다른 같은 170개 상자를 사용한다', () => {
    assert.deepEqual(MOBILE_BOARD, { rows: 17, cols: 10 });
    assert.deepEqual(DESKTOP_BOARD, { rows: 10, cols: 17 });
    assert.equal(MOBILE_BOARD.rows * MOBILE_BOARD.cols, BOX_SIZE);
    assert.equal(DESKTOP_BOARD.rows * DESKTOP_BOARD.cols, BOX_SIZE);
    assert.equal(boardForLayout('mobile'), MOBILE_BOARD);
    assert.equal(boardForLayout('desktop'), DESKTOP_BOARD);
    assert.equal(boardForLayout('unknown'), MOBILE_BOARD);
});

test('제한 시간 안의 연속 정답만 콤보로 이어진다', () => {
    for(const combo of [1, 4, 5, 9, 10, 40]) {
        assert.equal(nextCombo(combo, 1000, 1000 + comboWindow(combo)), combo + 1);
        assert.equal(nextCombo(combo, 1000, 1001 + comboWindow(combo)), 1);
    }
    assert.equal(nextCombo(3, Number.NaN, 2000), 1);
});

test('연속을 잇는 시간은 처음에 넉넉하고 이어질수록 줄어든다', () => {
    assert.deepEqual([0, 1, 4, 5, 9, 10, 40].map(comboWindow), [4500, 4500, 4500, 3400, 3400, 2800, 2800]);
});

test('사과 3개 이상 제거하면 BIG POP으로 판정한다', () => {
    assert.equal(BIG_POP_MIN_APPLES, 3);
    assert.equal(isBigPop(2), false);
    assert.equal(isBigPop(3), true);
    assert.equal(isBigPop(6), true);
    assert.equal(isBigPop(Number.NaN), false);
});

const gridOf = (rows) => rows.map((row) => row.map((val) => ({ val: val || 1, removed: val === 0 })));

test('드래그는 다음 칸에 충분히 들어가야 넘어가고 경계에서 흔들리지 않는다', () => {
    assert.equal(dragCell(1.5, 1, 6), 1);
    assert.equal(dragCell(2.1, 1, 6), 1);
    assert.equal(dragCell(2.25, 1, 6), 2);
    assert.equal(dragCell(1.9, 2, 6), 2);
    assert.equal(dragCell(1.75, 2, 6), 1);
    assert.equal(dragCell(4.05, 1, 6), 3);
    assert.equal(dragCell(-3, 2, 6), 0);
    assert.equal(dragCell(99, 2, 6), 5);
    assert.equal(dragCell(Number.NaN, 2, 6), 2);
});

test('선택 범위는 방향과 상관없이 남은 사과만 더한다', () => {
    const grid = gridOf([[4, 0, 6], [1, 2, 3]]);
    const forward = selectRange(grid, { r: 0, c: 0 }, { r: 0, c: 2 });
    const backward = selectRange(grid, { r: 0, c: 2 }, { r: 0, c: 0 });
    assert.equal(forward.sum, 10);
    assert.deepEqual(forward.items, [{ r: 0, c: 0 }, { r: 0, c: 2 }]);
    assert.deepEqual(forward, backward);
});

test('합이 10인 묶음을 찾고 없으면 알려준다', () => {
    const found = findTen(gridOf([[9, 9, 9], [9, 3, 7]]));
    assert.equal(found.sum, 10);
    assert.deepEqual(found.items, [{ r: 1, c: 1 }, { r: 1, c: 2 }]);
    assert.equal(findTen(gridOf([[9, 9], [9, 9]])), null);
    assert.equal(findTen(gridOf([[0, 0], [0, 0]])), null);
});

test('어떤 판이든 처음부터 끝까지 모두 딸 수 있다', () => {
    for(let seed = 1; seed <= 60; seed++) {
        const box = createBox(seed);
        const grid = box.cells.map((row) => row.map((cell) => ({ ...cell, removed: false })));
        assert.equal(grid.flat().length, BOX_SIZE);
        assert.ok(grid.flat().every((cell) => cell.val >= 1 && cell.val <= 9), `seed ${seed}`);
        assert.equal(grid.flat().filter((cell) => cell.gold).length, 5);
        for(const [r1, c1, r2, c2] of box.steps) {
            const pick = selectRange(grid, { r: r1, c: c1 }, { r: r2, c: c2 });
            assert.equal(pick.sum, 10, `seed ${seed}`);
            pick.items.forEach(({ r, c }) => { grid[r][c].removed = true; });
        }
        assert.ok(grid.flat().every((cell) => cell.removed), `seed ${seed}`);
    }
});

test('같은 씨앗은 같은 판을 만들고 세워도 같은 묶음이 나온다', () => {
    assert.deepEqual(createBox(2024), createBox(2024));
    assert.notDeepEqual(createBox(2024).cells, createBox(2025).cells);
    const box = createBox(7), tall = transpose(box.cells);
    assert.equal(tall.length, MOBILE_BOARD.rows);
    assert.equal(tall[0].length, MOBILE_BOARD.cols);
    const [r1, c1, r2, c2] = box.steps[0];
    assert.equal(selectRange(tall, { r: c1, c: r1 }, { r: c2, c: r2 }).sum, 10);
    assert.deepEqual(transpose(tall), box.cells);
});

test('가장 가까운 10을 찾는다', () => {
    const near = nearestTen(gridOf([[1, 9, 5], [4, 8, 0], [6, 8, 5]]));
    assert.equal(near.sum, 10);
    assert.equal(near.items.length, 2);
    assert.equal((near.r2 - near.r1 + 1) * (near.c2 - near.c1 + 1), 2);
    assert.equal(nearestTen(gridOf([[9, 9], [9, 9]])), null);
});

test('막힌 상자를 흔들면 다시 10을 만들 수 있고, 만들 수 없으면 알려준다', () => {
    const cells = [{ r: 0, c: 0 }, { r: 0, c: 9 }, { r: 16, c: 0 }, { r: 8, c: 4 }, { r: 8, c: 5 }];
    for(const values of [[9, 9, 9, 9, 1], [8, 7, 6, 5, 2], [4, 4, 9, 9, 2]]) {
        const spots = shakeBox(values, cells, MOBILE_BOARD);
        assert.equal(new Set(spots.map(({ r, c }) => `${r},${c}`)).size, values.length);
        const grid = Array.from({ length: 17 }, () => new Array(10).fill(null));
        spots.forEach(({ r, c }, i) => { grid[r][c] = { val: values[i], removed: false }; });
        assert.equal(findTen(grid).sum, 10);
    }
    assert.equal(shakeBox([9, 9, 2], cells.slice(0, 3), MOBILE_BOARD), null);
});

test('최고 기록과 같은 시점의 점수를 비교한다', () => {
    const pace = paceOf([{ at: 2, score: 4 }, { at: 9, score: 10 }, { at: 19, score: 20 }], 20);
    assert.deepEqual(pace, [4, 10, 10, 20]);
    assert.equal(paceAt(pace, 0), 0);
    assert.equal(paceAt(pace, 5), 4);
    assert.equal(paceAt(pace, 17.5), 15);
    assert.equal(paceAt(pace, 99), 20);
    assert.equal(paceAt(null, 5), null);
    assert.deepEqual(unpackPace(packPace(pace)), pace);
    assert.equal(unpackPace('zz<'), null);
    assert.equal(unpackPace('zzzz'), null, '한 상자보다 많은 점수는 믿지 않는다');
    assert.equal(unpackPace(packPace([5, 3])), null, '줄어드는 점수는 믿지 않는다');
    assert.equal(unpackPace(packPace([5, 30]), 20), null, '최종 점수를 넘는 중간 점수는 믿지 않는다');
    assert.equal(goalText({ score: 3, target: 0 }), '내 점수');
    assert.equal(goalText({ score: 3, target: 20, pace, elapsed: 2 }), '최고 20');
    assert.equal(goalText({ score: 13, target: 20, pace, elapsed: 10 }), '최고보다 +3');
    assert.equal(goalText({ score: 7, target: 20, pace, elapsed: 10 }), '최고보다 −3');
    assert.equal(goalText({ score: 15, target: 20, pace, elapsed: 50, left: 10 }), '최고까지 5');
    assert.equal(goalText({ score: 21, target: 20 }), '새 기록');
    assert.equal(goalText({ score: 21, target: 20, name: '목표' }), '목표 넘음');
});

test('황금 사과를 모으면 품종이 차례로 열린다', () => {
    assert.equal(openVarieties(0), 1);
    assert.equal(openVarieties(Number.NaN), 1);
    assert.equal(openVarieties(VARIETY_NEEDS[1] - 1), 1);
    assert.equal(openVarieties(VARIETY_NEEDS[1]), 2);
    assert.equal(openVarieties(9999), VARIETY_NEEDS.length);
});

test('다음 품종까지 남은 개수와 모은 비율을 알려 준다', () => {
    assert.deepEqual(nextVariety(0), { index: 1, left: 10, ratio: 0 });
    assert.deepEqual(nextVariety(7), { index: 1, left: 3, ratio: 0.7 });
    assert.deepEqual(nextVariety(20), { index: 2, left: 10, ratio: 0.5 });
    assert.equal(nextVariety(VARIETY_NEEDS.at(-1)), null);
    assert.equal(nextVariety(Number.NaN).left, 10);
});

test('진 판에서는 최고 기록보다 언제까지 앞섰는지 찾는다', () => {
    const best = [2, 4, 6, 8, 20, 30];
    const hits = [{ at: 3, score: 4 }, { at: 9, score: 9 }, { at: 28, score: 12 }];
    assert.equal(ledUntil(hits, best, 30), 20);
    assert.equal(ledUntil([{ at: 3, score: 4 }], best, 30), 0, '처음 몇 초만 앞선 것은 말하지 않는다');
    assert.equal(ledUntil([{ at: 3, score: 40 }], best, 30), 0, '이긴 판에는 쓰지 않는다');
    assert.equal(ledUntil(hits, null, 30), 0);
});

test('오늘의 상자는 날짜마다 다르고 같은 날에는 누구에게나 같다', () => {
    assert.equal(dayKey(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
    assert.equal(dailySeed('2027-01-05'), dailySeed('2027-01-05'));
    const seeds = Array.from({ length: 400 }, (_, i) => dailySeed(dayKey(new Date(2027, 0, 1 + i))));
    assert.equal(new Set(seeds).size, 400);
});

test('오늘의 상자는 오래 쉬어도 센 날이 줄지 않는다', () => {
    const first = countDay(null, '2026-12-31');
    assert.deepEqual(first, { day: '2026-12-31', count: 1 });
    assert.deepEqual(countDay(first, '2026-12-31'), first);
    assert.deepEqual(countDay(first, '2027-03-02'), { day: '2027-03-02', count: 2 });
    // 연속으로 세던 때 저장한 값에서 이어 센다.
    assert.deepEqual(countDay({ day: '2026-12-29', streak: 9 }, '2026-12-31'), { day: '2026-12-31', count: 10 });
    assert.deepEqual(countDay({ day: '2026-12-31', streak: 3 }, '2026-12-31'), { day: '2026-12-31', count: 3 });
});

test('다시 온 날에는 얼마 만인지와 지난 점수를 알려 준다', () => {
    const hello = (day, score = 62) => welcomeText({ day, score }, '2027-03-31');
    assert.equal(hello('2027-03-31'), '');
    assert.equal(hello('2027-04-02'), '', '기기 날짜를 뒤로 돌린 경우');
    assert.equal(hello('2027-03-30'), '지난번엔 62개 땄어요');
    assert.equal(hello('2027-03-28'), '3일 만이에요. 지난번엔 62개 땄어요');
    assert.match(hello('2027-03-24'), /^일주일 만/);
    assert.match(hello('2027-03-10'), /^3주 만/);
    assert.match(hello('2027-02-20'), /^한 달 만/);
    assert.match(hello('2026-12-31'), /^3달 만/);
    assert.match(hello('2026-04-02'), /^11달 만/);
    assert.match(hello('2025-01-01'), /^2년 만/);
    for(const broken of [null, {}, { day: 'x', score: 5 }, { day: '2027-03-01', score: 'x' }]) assert.equal(welcomeText(broken, '2027-03-31'), '');
});

test('딴 개수에 단계 이름이 붙고 60초 판은 기준이 낮다', () => {
    assert.deepEqual([0, 39, 40, 70, 100, 130, 170].map((score) => tierOf(score, 120)), ['', '', '일꾼', '솜씨꾼', '달인', '명인', '명인']);
    assert.equal(tierOf(60, 60), '달인');
    assert.deepEqual(nextTier(96, 120), { name: '달인', left: 4 });
    assert.equal(nextTier(130, 120), null);
    for(const needs of Object.values(TIER_NEEDS)) assert.deepEqual(needs, [...needs].sort((a, b) => a - b));
});

test('기록 링크는 그대로 되살아나고 망가진 링크는 읽지 않는다', () => {
    const empty = { best: 0, clear: 0, pace: null };
    const mine = { gold: 23, days: 12, variety: 1, records: [{ best: 96, clear: 0, pace: paceOf([{ at: 3, score: 96 }], 120) }, { best: 41, clear: 0, pace: null }, { best: 170, clear: 97.34, pace: null }, empty] };
    const link = `내 기록이에요 https://example.test/apple/#keep=${packKeep(mine)}`;
    assert.deepEqual(unpackKeep(link), mine);
    assert.deepEqual(unpackKeep(`${link} 라고 보냈어요`), mine);
    for(let cut = 1; cut < 30; cut++) assert.equal(unpackKeep(link.slice(0, -cut)), null, `${cut}자 잘림`);
    assert.equal(unpackKeep(link.replace(/keep=9_n/, 'keep=9_z')), null);
    for(const text of ['', null, 'https://example.test/', '#keep=', '#keep=abc_1234']) assert.equal(unpackKeep(text), null);
});

test('기록을 가져와도 지금 기록보다 낮아지지 않는다', () => {
    const slot = (best, clear = 0) => ({ best, clear, pace: null });
    const data = (gold, days, variety, ...records) => ({ gold, days, variety, records });
    const mine = data(20, 3, 1, slot(90), slot(30), slot(170, 100), slot(0)), theirs = data(5, 8, 2, slot(80), slot(44), slot(170, 90), slot(10));
    assert.deepEqual(mergeKeep(mine, theirs), { changed: true, ...data(20, 8, 1, slot(90), slot(44), slot(170, 90), slot(10)) });
    assert.equal(mergeKeep(mine, mine).changed, false);
    assert.equal(mergeKeep(mine, data(0, 0, 0, slot(10), slot(10), slot(170, 110), slot(0))).changed, false);
});

test('모두 따면 걸린 시간을 알려 준다', () => {
    assert.equal(resultMessage({ score: 170, best: 100, clearTime: 97.34 }), '97.3초 만에 모두 땄어요');
    assert.equal(resultMessage({ score: 170, best: 170, clearTime: 90, bestClear: 97.5 }), '90.0초 만에 모두 땄어요. 7.5초 빨라졌어요');
    assert.equal(resultMessage({ score: 170, best: 170, clearTime: 25.467, bestClear: 25.487 }), '25.5초 만에 모두 땄어요');
});

test('결과 문구는 기록과 도전장에 맞춰 달라진다', () => {
    assert.match(resultMessage({ score: 0, best: 20 }), /못 땄어요/);
    assert.match(resultMessage({ score: 12, best: 0 }), /첫 기록/);
    assert.match(resultMessage({ score: 25, best: 20 }), /새 기록이에요\. 5점/);
    assert.match(resultMessage({ score: 17, best: 20 }), /3점 남았어요/);
    assert.match(resultMessage({ score: 31, best: 40, challenge: { name: '친구', score: 30 } }), /친구 기록을 1점 넘었어요/);
    assert.match(resultMessage({ score: 21, best: 20, challenge: { name: '친구', score: 30 } }), /새 기록/);
    assert.match(resultMessage({ score: 30, best: 40, challenge: { name: '친구', score: 30 } }), /^친구와 똑같은/);
    assert.match(resultMessage({ score: 30, best: 40, challenge: { name: '사과님', score: 30 } }), /^사과님과 똑같은/);
    assert.match(resultMessage({ score: 21, best: 0, challenge: { name: '친구', score: 30 } }), /친구 기록까지 9점 남았어요/);
});

test('황금 사과는 판 크기에 맞춰 섞이고 점수는 그대로 1점이다', () => {
    assert.equal(goldCount(MOBILE_BOARD.rows, MOBILE_BOARD.cols), 5);
    assert.equal(goldCount(DESKTOP_BOARD.rows, DESKTOP_BOARD.cols), 5);
    assert.equal(goldCount(1, 1), 1);
    assert.match(game(), /const points = scoreForApples\(sel\.items\.length\);/);
});

test('노을빛 모드는 5번 연속부터 켜진다', () => {
    assert.equal(isFever(4), false);
    assert.equal(isFever(5), true);
    assert.equal(isFever(Number.NaN), false);
});

test('연속이 이어지면 낮에서 노을, 밤으로 바뀐다', () => {
    assert.deepEqual([0, 4, 5, 9, 10, 40, Number.NaN].map(moodOf), ['day', 'day', 'dusk', 'dusk', 'night', 'night', 'day']);
});

test('크게 외치는 말은 한 번에 하나이고 모두 나올 수 있다', () => {
    const cheer = (score, points, combo = 1, target = 0, more = {}) => cheerFor({ score, points, combo, target, ...more });
    assert.deepEqual(cheer(41, 2), { kind: 'mile', count: 40, name: '일꾼' });
    assert.deepEqual(cheer(41, 2, 1, 80), { kind: 'mile', count: 40, name: '' }, '이미 얻은 이름은 다시 부르지 않는다');
    assert.deepEqual(cheer(20, 2, 1, 0, { seconds: 60 }), { kind: 'mile', count: 20, name: '일꾼' });
    assert.deepEqual(cheer(100, 2, 1, 120, { peak: 88 }), { kind: 'mile', count: 100, name: '달인' }, '친구 기록이 아니라 내 최고점으로 본다');
    assert.deepEqual(cheer(151, 2), { kind: 'mile', count: 150, name: '' });
    assert.deepEqual(cheer(160, 2), { kind: 'left', count: 10 });
    assert.deepEqual(cheer(163, 5), { kind: 'left', count: 7 });
    assert.deepEqual(cheer(24, 2, 10), { kind: 'combo', count: 10 });
    assert.deepEqual(cheer(51, 2, 10, 50), { kind: 'record' });
    assert.equal(cheer(53, 2, 1, 50), null);
    assert.equal(cheer(40, 0, 0, 40)?.kind, undefined);
    assert.equal(cheer(170, 2), null);
    assert.equal(cheer(2, 2), null);
});

test('글꼴 파일에 화면 글자가 빠짐없이 들어 있다', () => {
    const glyphs = read('assets/fonts/glyphs.txt');
    const source = `${read('index.html')}\n${game()}`
        .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm, '');
    const missing = [...new Set(source.match(/[가-힣]/g))].filter((char) => !glyphs.includes(char));
    assert.deepEqual(missing, [], 'tools/build-fonts.py를 다시 돌려 주세요');
});

test('공개 게임은 행사 전용 문구 없이 하나의 기본 주소를 사용한다', () => {
    const readme = read('README.md');
    const manifest = JSON.parse(read('manifest.webmanifest'));
    const publicText = `${read('index.html')}\n${game()}\n${readme}`;

    assert.doesNotMatch(publicText, /ais7|인공지능사관학교|멘토매칭데이/);
    assert.equal(manifest.start_url, './');
    assert.equal(
        (readme.match(/https:\/\/seung-won-yu\.github\.io\/apple-burst\//g) || []).length,
        1,
    );
});

test('결과 화면에서 같은 모드 재도전과 모드 변경을 모두 제공한다', () => {
    const index = read('index.html');
    assert.match(index, /id="retry-button"[^>]*data-do="start"[^>]*>60초 다시 하기<\/button>/);
    assert.match(index, /data-do="lobby"[^>]*>모드 바꾸기<\/button>/);
    assert.match(game(), /\$\('retry-button'\)\.textContent = `\$\{this\.modeTime\}초 다시 하기`/);
});

test('깨진 저장값은 0으로 읽는다', () => {
    for(const value of ['abc', '', null, undefined, '-5', 'Infinity', '1.5', '171']) assert.equal(wholeNumber(value, BOX_SIZE), 0, String(value));
    assert.equal(wholeNumber('170', BOX_SIZE), 170);
    assert.equal(wholeNumber('4321'), 4321);
});

test('저장소는 store를 거쳐서만 쓴다', () => {
    const outside = game().replace(/const store = \{[\s\S]*?\n\};/, '');
    assert.doesNotMatch(outside, /localStorage/);
});

test('불러오는 스크립트가 모두 있고, 버튼마다 할 일이 정해져 있다', () => {
    for(const file of scripts) assert.ok(fs.existsSync(path.join(root, file)), file);
    const list = read('assets/js/input.js').match(/const ACTIONS = \{([\s\S]*?)\n\};/)[1];
    const known = [...list.matchAll(/^    (\w+):/gm)].map((match) => match[1]);
    const used = [...new Set([...read('index.html').matchAll(/data-do="(\w+)"/g)].map((match) => match[1]))];
    assert.deepEqual(used.filter((name) => !known.includes(name)), []);
    assert.deepEqual(known.filter((name) => !used.includes(name)), []);
});

test('온라인 랭킹은 꺼져 있다', () => {
    assert.doesNotMatch(read('index.html'), /firebase|online-ranking/i);
    assert.doesNotMatch(game(), /firebase|https?:\/\//i);
});

test('나눈 파일끼리 같은 함수를 두 번 정의하지 않는다', () => {
    const names = scripts.filter((file) => file.startsWith('assets/js/')).flatMap((file) => [...read(file).matchAll(/^Object\.assign\(Game, \{([\s\S]*?)^\}\);|^const Game = \{([\s\S]*?)^\};/gm)]
        .flatMap((match) => [...(match[1] || match[2]).matchAll(/^    (?:async )?(\w+)\([^\n]*\) \{/gm)].map((found) => found[1])));
    assert.ok(names.length > 90);
    assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), []);
});

test('화면 코드가 찾는 규칙, 요소, 함수가 모두 있다', () => {
    const code = game(), index = read('index.html');
    const wanted = read('assets/js/core.js').match(/const \{([\s\S]*?)\} = window\.AppleBurstRules/)[1].match(/\w+/g);
    assert.deepEqual(wanted.filter((name) => rules[name] === undefined), []);
    const ids = [...new Set([...code.matchAll(/\$\('([\w-]+)'\)/g)].map((match) => match[1]))];
    assert.deepEqual(ids.filter((id) => !index.includes(`id="${id}"`)), []);
    const inGame = scripts.filter((file) => /js\/(game|input|screen|board|draw|sound|records|keep)\.js$/.test(file)).map(read).join('\n');
    const calls = [...new Set([...inGame.matchAll(/(?:Game|this)\.(\w+)\(/g)].map((match) => match[1]))];
    // Music도 같은 파일에 있어 함께 본다.
    assert.deepEqual(calls.filter((name) => !new RegExp(`^    (?:async )?${name}\\(`, 'm').test(inGame)), []);
});

test('스크립트를 쓰는 순서대로 부른다', () => {
    const at = (name) => scripts.indexOf(name === 'game-rules' ? 'game-rules.js' : `assets/js/${name}.js`);
    assert.ok(at('game-rules') === 0 && at('core') > 0);
    for(const name of ['art', 'effects', 'game']) assert.ok(at('core') < at(name), name);
    for(const name of ['input', 'screen', 'board', 'draw', 'sound', 'records', 'keep']) assert.ok(at('game') < at(name), name);
});

test('배포할 때는 스크립트를 모두 한 파일에 담는다', () => {
    const page = bundle();
    assert.doesNotMatch(page, /<script[^>]+src=/);
    let from = 0;
    for(const file of scripts) {
        from = page.indexOf(read(file).trim(), from);
        assert.ok(from > 0, file);
    }
    assert.equal((page.match(/\.woff2\?v=[0-9a-f]{8}"/g) || []).length, 4);
    assert.match(read('.github/workflows/deploy-pages.yml'), /node tools\/bundle\.js _site\/index\.html/);
});

test('계속 밀리는 기기만 느리다고 본다', () => {
    const run = (gaps) => { let state = null; for(const ms of gaps) { state = watchFrames(state, ms); if(state.slow) return true; } return false; };
    const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
    assert.equal(run(many(600, () => 16.7)), false);
    assert.equal(run(many(600, () => 33.3)), false, '절전 모드의 30프레임');
    assert.equal(run(many(1200, (i) => i % 2 ? 8.3 : 16.7)), false, '120Hz 화면이 60으로 떨어진 정도');
    assert.equal(run(many(600, (i) => i % 60 ? 16.7 : 60)), false, '1초에 한 번 늦은 정도');
    assert.equal(run(many(60, (i) => i % 3 ? 16.7 : 40)), true);
    assert.equal(run([16.7, ...many(20, () => 45)]), true);
    assert.equal(run([16.7, ...many(20, () => 5000)]), false, '탭을 떠났다 온 시간');
});

test('게임 중에 매 프레임 무거운 일을 하지 않는다', () => {
    const effects = read('assets/js/effects.js'), draws = [...effects.matchAll(/^    draw\(x[^]*?^    \},/gm)].map((match) => match[0]);
    assert.equal(draws.length, 2);
    // 외곽선 글자는 한 번 그려 둔 그림을 옮겨 찍고, 조각마다 save/restore를 부르지 않는다.
    for(const code of draws) assert.doesNotMatch(code, /strokeText|fillText|\.save\(|\.restore\(/);
    // 효과를 주려고 그림을 멈추면 이어서 하는 드래그까지 얼어붙는다.
    assert.match(read('assets/js/draw.js'), /dt = clamp\(raw, 0\.001, 0\.034\)/);
    assert.match(read('assets/js/game.js'), /\(\) => this\.bake\(\)[^\n]*openAudio[^\n]*commonLabels/);
});
