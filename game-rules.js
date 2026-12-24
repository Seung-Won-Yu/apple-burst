(function(root) {
    const SCORE_VERSION = 8;
    const COMBO_WINDOW_MS = 2800;
    const BIG_POP_MIN_APPLES = 3;
    const DRAG_SLACK = 0.2;
    const FEVER_COMBO = 5;
    const GOLD_PER_CELLS = 36;
    const MOBILE_BOARD = Object.freeze({ rows: 12, cols: 6 });
    const DESKTOP_BOARD = Object.freeze({ rows: 7, cols: 14 });

    function scoreForApples(count) {
        if(!Number.isFinite(count) || count <= 0) return 0;
        return Math.floor(count);
    }

    function nextCombo(currentCombo, lastHitAt, now, windowMs = COMBO_WINDOW_MS) {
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

    // 결과 화면 한 줄. 기록 비교만 하고 점수는 바꾸지 않는다.
    function resultMessage({ score, best, challenge = null }) {
        if(score <= 0) return "이번엔 하나도 못 땄어요";
        if(challenge && score > challenge.score) return `${challenge.name} 기록을 ${score - challenge.score}점 넘었어요`;
        if(challenge && score === challenge.score) return `${challenge.name}과 똑같은 점수예요`;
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

    function boardForLayout(layout) {
        return layout === "desktop" ? DESKTOP_BOARD : MOBILE_BOARD;
    }

    const AppleBurstRules = Object.freeze({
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
        FEVER_COMBO,
        boardForLayout,
    });

    if(root) root.AppleBurstRules = AppleBurstRules;
    if(typeof module !== 'undefined' && module.exports) module.exports = AppleBurstRules;
})(typeof window !== 'undefined' ? window : null);
