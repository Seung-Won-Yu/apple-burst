'use strict';

/* 여러 파일이 함께 쓰는 값과 도구. 규칙 계산은 game-rules.js에 있다. */
const $ = (id) => document.getElementById(id);
const FONT = '"Orchard Sans", "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
const LABEL_FONT = `900 $px ${FONT}`;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

const {
    SCORE_VERSION, comboWindow, MOBILE_BOARD,
    BOX_SIZE, scoreForApples, nextCombo, isBigPop, dragCell, selectRange, findTen, nearestTen, createBox, transpose, shakeBox,
    paceOf, packPace, unpackPace, goalText, wholeNumber, openVarieties, nextVariety, ledUntil, VARIETY_NEEDS, dayKey, dailySeed, countDay, welcomeText, TIER_NEEDS, tierOf, nextTier, packKeep, unpackKeep, mergeKeep, resultMessage, isFever, FEVER_COMBO, NIGHT_COMBO, moodOf, cheerFor, watchFrames, boardForLayout,
} = window.AppleBurstRules;
// 게임판의 줄과 칸. 화면을 눕히거나 세우면 screen.js가 바꾼다.
let ROWS = MOBILE_BOARD.rows, COLS = MOBILE_BOARD.cols;

const DEFAULT_TIME = 120, INTRO_MS = 620, RESULT_LOCK_MS = 450, HINT_AFTER_MS = 7000;
const DEFAULT_NICK = "플레이어", MAX_NICK = 12;
const GOLD_KEY = 'apple_gold_total', VARIETY_KEY = 'apple_variety', DAYS_KEY = 'apple_daily_streak';
const ROUNDS_KEY = 'apple_rounds', LAST_KEY = 'apple_last', INVITED_KEY = 'apple_keep_invited';
const TUTORIAL_KEY = `apple_tutorial_seen_v${SCORE_VERSION}`;

/* 황금 사과를 모으면 열리는 품종. 껍질, 숫자, 난좌, 과즙 색이 함께 바뀐다. 색은 렌더러가 쓰는 선형 값이다. */
const VARIETIES = [
    { id: 'fuji', name: '부사', tray: [0.36, 0.47, 0.30], flat: ['#ff9a80', '#e23a28', '#8d1510'], juice: [['#ff8a6e', '#d3230f', '#7d0b06'], ['#ffd9a8', '#ec6a3c', '#9c2411']] },
    {
        id: 'aori', name: '아오리', tray: [0.36, 0.32, 0.43], ink: [0.005, 0.016, 0.004], flat: ['#d9f29a', '#7fb52c', '#3c6a10'], juice: [['#dcf59c', '#86bb2e', '#3f6d10'], ['#f2fbc8', '#b5d65a', '#5f8a1e']],
        colors: { ground: [0.56, 0.62, 0.16], crown: [0.60, 0.60, 0.20], skin: [0.34, 0.54, 0.050], deep: [0.15, 0.34, 0.020], bleed: [0.22, 0.40, 0.03] },
    },
    {
        id: 'pink', name: '핑크 레이디', tray: [0.27, 0.41, 0.41], ink: [0.030, 0.002, 0.007], flat: ['#ffc9d2', '#e8697f', '#a22a45'], juice: [['#ffc4cf', '#e4607a', '#96233f'], ['#ffe3c2', '#f0918c', '#b2404c']],
        colors: { ground: [0.74, 0.62, 0.22], crown: [0.62, 0.62, 0.20], skin: [0.92, 0.205, 0.265], deep: [0.74, 0.090, 0.150], bleed: [0.72, 0.16, 0.14] },
    },
    {
        id: 'black', name: '블랙 다이아', tray: [0.62, 0.52, 0.36], flat: ['#9a4460', '#551429', '#1d060e'], juice: [['#b45672', '#6a1734', '#260810'], ['#e2a0a4', '#94304a', '#4a0f22']],
        colors: { ground: [0.20, 0.045, 0.035], crown: [0.24, 0.10, 0.04], skin: [0.105, 0.007, 0.026], deep: [0.018, 0.002, 0.008], bleed: [0.22, 0.01, 0.05] },
    },
];

// 저장소가 막혔거나 가득 차도 게임은 이어진다. 그때는 이 탭이 열려 있는 동안만 기억한다.
const store = {
    memory: new Map(),
    get(key) {
        if(this.memory.has(key)) return this.memory.get(key);
        try { return localStorage.getItem(key); } catch(error) { return null; }
    },
    set(key, value) {
        try { localStorage.setItem(key, value); this.memory.delete(key); } catch(error) { this.memory.set(key, String(value)); }
    },
    remove(key) {
        this.memory.delete(key);
        try { localStorage.removeItem(key); } catch(error) { /* 지울 것이 없다. */ }
    },
    json(key) {
        try { return JSON.parse(this.get(key)); } catch(error) { return null; }
    },
    keys() {
        try { return Object.keys(localStorage); } catch(error) { return []; }
    },
};
