const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    SCORE_VERSION,
    COMBO_WINDOW_MS,
    BIG_POP_MIN_APPLES,
    MOBILE_BOARD,
    DESKTOP_BOARD,
    scoreForApples,
    nextCombo,
    isBigPop,
    dragCell,
    selectRange,
    findTen,
    resultMessage,
    goldCount,
    isFever,
    boardForLayout,
} = require('../game-rules.js');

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

test('반응형 대형 사과 게임판은 점수 버전 8을 사용한다', () => {
    assert.equal(SCORE_VERSION, 8);
});

test('모바일과 데스크톱은 화면에 맞는 보드 밀도를 사용한다', () => {
    assert.deepEqual(MOBILE_BOARD, { rows: 12, cols: 6 });
    assert.deepEqual(DESKTOP_BOARD, { rows: 7, cols: 14 });
    assert.equal(boardForLayout('mobile'), MOBILE_BOARD);
    assert.equal(boardForLayout('desktop'), DESKTOP_BOARD);
    assert.equal(boardForLayout('unknown'), MOBILE_BOARD);
});

test('제한 시간 안의 연속 정답만 콤보로 이어진다', () => {
    assert.equal(COMBO_WINDOW_MS, 2800);
    assert.equal(nextCombo(1, 1000, 1000 + COMBO_WINDOW_MS), 2);
    assert.equal(nextCombo(4, 1000, 1000 + COMBO_WINDOW_MS + 1), 1);
    assert.equal(nextCombo(3, Number.NaN, 2000), 1);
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

test('결과 문구는 기록과 도전장에 맞춰 달라진다', () => {
    assert.match(resultMessage({ score: 0, best: 20 }), /못 땄어요/);
    assert.match(resultMessage({ score: 12, best: 0 }), /첫 기록/);
    assert.match(resultMessage({ score: 25, best: 20 }), /새 기록이에요\. 5점/);
    assert.match(resultMessage({ score: 17, best: 20 }), /3점 남았어요/);
    assert.match(resultMessage({ score: 31, best: 40, challenge: { name: '친구', score: 30 } }), /친구 기록을 1점 넘었어요/);
    assert.match(resultMessage({ score: 21, best: 20, challenge: { name: '친구', score: 30 } }), /새 기록/);
    assert.match(resultMessage({ score: 21, best: 0, challenge: { name: '친구', score: 30 } }), /친구 기록까지 9점 남았어요/);
});

test('황금 사과는 판 크기에 맞춰 섞이고 점수는 그대로 1점이다', () => {
    assert.equal(goldCount(MOBILE_BOARD.rows, MOBILE_BOARD.cols), 2);
    assert.equal(goldCount(DESKTOP_BOARD.rows, DESKTOP_BOARD.cols), 3);
    assert.equal(goldCount(1, 1), 1);
    const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(index, /const points = scoreForApples\(sel\.items\.length\);/);
});

test('노을빛 모드는 5번 연속부터 켜진다', () => {
    assert.equal(isFever(4), false);
    assert.equal(isFever(5), true);
    assert.equal(isFever(Number.NaN), false);
});

test('글꼴 파일에 화면 글자가 빠짐없이 들어 있다', () => {
    const root = path.join(__dirname, '..');
    const glyphs = fs.readFileSync(path.join(root, 'assets/fonts/glyphs.txt'), 'utf8');
    const source = ['index.html', 'game-rules.js']
        .map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n')
        .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm, '');
    const missing = [...new Set(source.match(/[가-힣]/g))].filter((char) => !glyphs.includes(char));
    assert.deepEqual(missing, [], 'tools/build-fonts.py를 다시 돌려 주세요');
});

test('공개 게임은 행사 전용 문구 없이 하나의 기본 주소를 사용한다', () => {
    const root = path.join(__dirname, '..');
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
    const publicText = `${index}\n${readme}`;

    assert.doesNotMatch(publicText, /ais7|인공지능사관학교|멘토매칭데이/);
    assert.equal(manifest.start_url, './');
    assert.equal(
        (readme.match(/https:\/\/seung-won-yu\.github\.io\/apple-burst\//g) || []).length,
        1,
    );
});

test('결과 화면에서 같은 모드 재도전과 모드 변경을 모두 제공한다', () => {
    const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

    assert.match(index, /id="retry-button"[^>]*>60초 다시 하기<\/button>/);
    assert.match(index, /onclick="Game\.showLobby\(\)">모드 바꾸기<\/button>/);
    assert.match(index, /document\.getElementById\('retry-button'\)\.innerText = `\$\{this\.modeTime\}초 다시 하기`/);
    assert.match(index, /showLobby\(\) \{/);
});
