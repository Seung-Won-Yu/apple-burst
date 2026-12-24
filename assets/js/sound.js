'use strict';

/* 소리와 진동. 음원 파일 없이 합성한다 */
const SFX_GAIN = 14, MUSIC_GAIN = 9;

/* 배경 음악. 마림바 네 마디를 돌리고, 연속으로 맞히면 악기가 늘고, 마지막 10초에는 빨라진다. */
const Music = {
    timer: 0, step: 0, nextAt: 0, level: 0, hurry: false, ctx: null, out: null, noise: null,
    CHORDS: [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]],
    PATTERN: [0, -1, 2, 1, -1, 3, 2, -1, 0, 2, -1, 3, 1, -1, 2, 3],
    TUNE: [76, 0, 79, 0, 81, 79, 0, 76, 72, 0, 76, 0, 74, 0, 72, 0, 69, 0, 72, 0, 77, 76, 0, 72, 74, 0, 79, 0, 74, 0, 71, 0],

    play(ctx, out) {
        if(this.timer) return;
        this.ctx = ctx;
        this.out = ctx.createGain();
        this.out.gain.value = 1;
        this.out.connect(out);
        this.step = 0; this.nextAt = ctx.currentTime + 0.35;
        this.timer = setInterval(() => this.fill(), 90);
    },
    stop() {
        if(!this.timer) return;
        clearInterval(this.timer);
        this.timer = 0; this.level = 0; this.hurry = false;
        const out = this.out;
        out.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
        setTimeout(() => out.disconnect(), 500);
    },
    fill() {
        // 탭이 잠깐 멈췄다 돌아오면 밀린 음을 한꺼번에 내지 않는다.
        if(this.nextAt < this.ctx.currentTime - 0.2) this.nextAt = this.ctx.currentTime + 0.05;
        while(this.nextAt < this.ctx.currentTime + 0.26) {
            this.beat(this.step, this.nextAt);
            this.nextAt += this.hurry ? 0.215 : 0.262;
            this.step = (this.step + 1) % 32;
        }
    },
    beat(step, at) {
        const chord = this.CHORDS[Math.floor(step / 8)], half = step % 16, pick = this.PATTERN[half];
        if(pick >= 0) this.tone(chord[pick] + 12, at, 0.24, 0.0105, true);
        if(step % 8 === 0 || step % 8 === 3 || step % 8 === 6) this.tone(chord[0] - 12, at, 0.3, 0.026);
        if(this.level >= 2 || this.hurry) this.shaker(at, step % 2 ? 0.0045 : 0.0025);
        if(this.level >= FEVER_COMBO && this.TUNE[step]) this.tone(this.TUNE[step] + 12, at, 0.3, 0.0085, true);
        if(this.level >= NIGHT_COMBO && this.TUNE[step]) this.tone(this.TUNE[step] + 24, at + 0.02, 0.5, 0.004);
    },
    tone(midi, at, length, volume, bright = false) {
        const pitch = 440 * 2 ** ((midi - 69) / 12);
        // 마림바 채는 기음 위로 두 옥타브 배음이 짧게 울린다.
        for(const [ratio, loud, long] of bright ? [[1, 1, 1], [4, 0.28, 0.28]] : [[1, 1, 1]]) {
            const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
            osc.frequency.value = pitch * ratio;
            gain.gain.setValueAtTime(0.0001, at);
            gain.gain.exponentialRampToValueAtTime(volume * loud, at + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + length * long);
            osc.connect(gain); gain.connect(this.out);
            osc.start(at); osc.stop(at + length * long + 0.02);
        }
    },
    shaker(at, volume) {
        if(!this.noise) {
            this.noise = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.05), this.ctx.sampleRate);
            const data = this.noise.getChannelData(0);
            for(let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
        }
        const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
        source.buffer = this.noise; filter.type = 'highpass'; filter.frequency.value = 5200; gain.gain.value = volume * 4;
        source.connect(filter); filter.connect(gain); gain.connect(this.out);
        source.start(at);
    },
};

Object.assign(Game, {
    haptic(type) {
        const pattern = { ready: 8, hit: 18, big: [16, 30, 26], miss: 8, tick: 10, end: [30, 40, 30] }[type];
        if(pattern) navigator.vibrate?.(pattern);
    },

    // 소리 장치를 연다. 처음 열 때 오래 걸려서 첫 화면이 한가할 때 미리 부른다. 소리는 버튼을 누른 뒤 primeAudio()가 켠다.
    openAudio() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if(this.audioCtx || !AudioContext) return Boolean(this.audioCtx);
        this.audioCtx = new AudioContext();
        // 전화나 화면 잠금으로 끊겼다가 돌아오면 소리도 돌아온다.
        this.audioCtx.addEventListener('statechange', () => {
            this.audioEnabled = this.soundOn && this.audioCtx.state === "running";
            this.updateMusic();
        });
        this.audioMaster = this.audioCtx.createGain();
        this.audioMaster.gain.value = 0.9;
        this.audioMaster.connect(this.audioCtx.destination);
        // 효과음과 음악을 따로 묶고, 겹쳐도 찌그러지지 않게 마지막에 눌러 준다.
        const limiter = this.audioCtx.createDynamicsCompressor();
        Object.entries({ threshold: -9, knee: 6, ratio: 14, attack: 0.003, release: 0.16 }).forEach(([name, value]) => { limiter[name].value = value; });
        limiter.connect(this.audioMaster);
        [this.audioSfx, this.audioMusic] = [SFX_GAIN, MUSIC_GAIN].map((level) => {
            const bus = this.audioCtx.createGain();
            bus.gain.value = level;
            bus.connect(limiter);
            return bus;
        });
        return true;
    },

    primeAudio() {
        if(!this.soundOn || !this.openAudio()) return Promise.resolve(false);
        // iOS에는 suspended 말고 interrupted 상태도 있다.
        const resume = ["running", "closed"].includes(this.audioCtx.state) ? Promise.resolve() : this.audioCtx.resume();
        return resume.then(() => {
            this.audioEnabled = this.soundOn && this.audioCtx.state === "running";
            if(this.audioMaster) {
                this.audioMaster.gain.cancelScheduledValues(this.audioCtx.currentTime);
                this.audioMaster.gain.setTargetAtTime(this.soundOn ? 0.9 : 0.0001, this.audioCtx.currentTime, 0.01);
            }
            return this.audioEnabled;
        }).catch(() => {
            this.audioEnabled = false;
            return false;
        });
    },

    async toggleSound() {
        this.soundOn = !this.soundOn;
        this.audioEnabled = this.soundOn;
        store.set('apple_sound', this.soundOn ? "on" : "off");
        this.updateSoundControl();
        if(this.soundOn) {
            const ready = await this.primeAudio();
            if(ready && this.soundOn) this.playSound("ready");
            this.updateMusic();
        } else if(this.audioMaster && this.audioCtx) {
            this.audioMaster.gain.cancelScheduledValues(this.audioCtx.currentTime);
            this.audioMaster.gain.setTargetAtTime(0.0001, this.audioCtx.currentTime, 0.008);
            this.updateMusic();
        }
    },

    toggleMusic() {
        this.musicOn = !this.musicOn;
        store.set('apple_music', this.musicOn ? "on" : "off");
        this.updateSoundControl();
        this.updateMusic();
    },

    updateMusic() {
        const play = this.soundOn && this.musicOn && this.audioEnabled && this.active && !this.paused;
        if(play) Music.play(this.audioCtx, this.audioMusic); else Music.stop();
    },

    updateSoundControl() {
        document.querySelectorAll('[data-sound]').forEach((button) => button.setAttribute('aria-pressed', String(this.soundOn)));
        document.querySelectorAll('[data-music]').forEach((button) => button.setAttribute('aria-pressed', String(this.musicOn)));
    },

    playSound(type, detail = {}) {
        if(!this.soundOn || !this.audioEnabled || !this.audioCtx || !this.audioMaster || this.audioCtx.state !== "running") return;
        const ctx = this.audioCtx;
        const now = ctx.currentTime;
        // vary(센트)만큼 높이를 조금씩 흔들어 같은 소리가 기계처럼 반복되지 않게 한다.
        const schedule = ({ at = 0, from, to = from, duration, volume, wave = "sine", vary = 0 }) => {
            const startAt = now + at;
            volume *= vary ? 0.88 + Math.random() * 0.24 : 1;
            const gain = ctx.createGain();
            const osc = ctx.createOscillator();
            osc.type = wave;
            osc.detune.value = (Math.random() * 2 - 1) * vary;
            osc.frequency.setValueAtTime(Math.max(1, from), startAt);
            osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), startAt + duration);
            gain.gain.setValueAtTime(0.0001, startAt);
            gain.gain.exponentialRampToValueAtTime(volume, startAt + Math.min(0.018, duration * 0.25));
            gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
            osc.connect(gain);
            gain.connect(this.audioSfx);
            osc.addEventListener('ended', () => {
                osc.disconnect();
                gain.disconnect();
            }, { once: true });
            osc.start(startAt);
            osc.stop(startAt + duration + 0.02);
        };

        // 연속으로 맞힐수록 음계를 한 칸씩 올라간다.
        const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319];
        const note = scale[clamp((Number(detail.combo) || 1) - 1, 0, scale.length - 1)];
        const points = Number(detail.points) || 1;
        const cues = {
            ready: [
                { from: 620, to: 720, duration: 0.07, volume: 0.022, wave: "triangle" },
                { at: 0.075, from: 820, to: 920, duration: 0.09, volume: 0.026, wave: "triangle" },
            ],
            start: [
                { from: 392, duration: 0.065, volume: 0.02, wave: "triangle" },
                { at: 0.075, from: 523, duration: 0.065, volume: 0.022, wave: "triangle" },
                { at: 0.15, from: 659, to: 720, duration: 0.11, volume: 0.028, wave: "triangle" },
            ],
            pick: [{ from: 300 + Math.min(10, Number(detail.sum) || 0) * 26, duration: 0.03, volume: 0.008, wave: "sine", vary: 30 }],
            ready10: [{ from: 988, to: 1175, duration: 0.07, volume: 0.016, wave: "sine" }],
            hit: [
                { from: 210, to: 90, duration: 0.07, volume: 0.05, wave: "triangle", vary: 140 },
                { at: 0.02, from: note, duration: 0.1, volume: 0.032, wave: "triangle" },
                ...Array.from({ length: Math.min(5, points - 1) }, (_, i) => ({ at: 0.05 + i * 0.035, from: note * [1.25, 1.5, 2, 2.5, 3][i], duration: 0.08, volume: 0.016, wave: "sine" })),
            ],
            gold: [
                { at: 0.04, from: 1319, duration: 0.08, volume: 0.02, wave: "triangle" },
                { at: 0.11, from: 1760, duration: 0.09, volume: 0.02, wave: "triangle" },
                { at: 0.18, from: 2093, to: 2217, duration: 0.2, volume: 0.022, wave: "sine" },
            ],
            mile: [
                { at: 0.06, from: 784, duration: 0.09, volume: 0.022, wave: "triangle" },
                { at: 0.15, from: 1047, duration: 0.09, volume: 0.024, wave: "triangle" },
                { at: 0.24, from: 1319, duration: 0.2, volume: 0.026, wave: "sine" },
            ],
            clear: [523, 659, 784, 1047, 1319, 1568, 2093].map((from, i) => ({ at: 0.1 + i * 0.085, from, duration: i === 6 ? 0.5 : 0.14, volume: 0.03, wave: "triangle" })),
            miss: [{ from: 180, to: 112, duration: 0.14, volume: 0.026, wave: "triangle", vary: 60 }],
            shuffle: [
                { from: 420, to: 720, duration: 0.13, volume: 0.018, wave: "triangle" },
                { at: 0.08, from: 640, to: 980, duration: 0.15, volume: 0.022, wave: "sine" },
            ],
            tick: [{ from: 760 + (5 - Math.max(1, Number(detail.remaining) || 5)) * 35, duration: 0.045, volume: 0.016, wave: "square" }],
            drop: [{ from: 240 + (Number(detail.step) || 0) * 260, to: 180 + (Number(detail.step) || 0) * 220, duration: 0.05, volume: 0.014, wave: "triangle", vary: 90 }],
            end: [
                { from: 392, to: 330, duration: 0.12, volume: 0.021, wave: "triangle" },
                { at: 0.13, from: 294, to: 220, duration: 0.16, volume: 0.02, wave: "sine" },
            ],
            best: [
                { from: 523, duration: 0.08, volume: 0.022, wave: "triangle" },
                { at: 0.085, from: 659, duration: 0.08, volume: 0.024, wave: "triangle" },
                { at: 0.17, from: 784, duration: 0.09, volume: 0.026, wave: "triangle" },
                { at: 0.265, from: 1047, to: 1110, duration: 0.14, volume: 0.03, wave: "sine" },
            ],
        };
        (cues[type] || cues.hit).forEach(schedule);
        // 큰 소리가 날 때는 음악이 잠깐 비켜 준다.
        if(["gold", "mile", "best", "clear", "shuffle"].includes(type)) {
            const level = this.audioMusic.gain;
            level.cancelScheduledValues(now);
            level.setTargetAtTime(MUSIC_GAIN * 0.35, now, 0.03);
            level.setTargetAtTime(MUSIC_GAIN, now + 0.5, 0.18);
        }
    },
});
