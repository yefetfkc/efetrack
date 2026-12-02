/*
 * efeTrack background music engine, synthesised with Web Audio (no audio files). Stations:
 *   noel   – a music box playing four public-domain carols;
 *   lofi   – slow jazzy chords, soft drums, vinyl crackle;
 *   piyano – calm piano pieces;
 *   yagmur – rain on the window (one track with distant thunder);
 *   somine – a crackling fireplace; kafe – café murmur and cups; gece – crickets at night; deniz – waves.
 * Lo-fi, piano and rain tracks are generated from a fixed seed, so they are the same on every page
 * (a page can continue where the previous one stopped). Used two ways:
 *   - in the page (browsers): efe-ui.js creates a player and resumes it on every page;
 *   - in the macOS app: a hidden web view that never navigates runs the player, so the music
 *     never stops when pages change.
 *
 *   const player = EfeNoelMuzik.create({ onChange(state) {} });
 *   player.play(); player.pause(); player.next(); player.prev(); player.setVolume(0..1);
 *   player.setStation("lofi");
 *   player.state()  -> { playing, station, stationTitle, track, title, count, volume, position }
 *   player.seek(track, seconds)   (to continue where the previous page left off)
 */
(function (global) {
  "use strict";

  const HZ = {
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, "F#5": 739.99, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5,
  };

  // melody: "NOTE beats …" ("-" = rest); bass: one chord root per bar.
  const SONGS = [
    { title: "Sessiz Gece", beat: 0.32, bar: 6, lead: 0, sleigh: false,
      melody: "G4 1.5 A4 .5 G4 1 E4 3 G4 1.5 A4 .5 G4 1 E4 3 D5 2 D5 1 B4 3 C5 2 C5 1 G4 3 " +
              "A4 2 A4 1 C5 1.5 B4 .5 A4 1 G4 1.5 A4 .5 G4 1 E4 3 A4 2 A4 1 C5 1.5 B4 .5 A4 1 G4 1.5 A4 .5 G4 1 E4 3 " +
              "D5 2 D5 1 F5 1.5 D5 .5 B4 1 C5 3 E5 3 C5 1.5 G4 .5 E4 1 G4 1.5 F4 .5 D4 1 C4 6 - 6",
      bass: "C3 C3 G3 C3 F3 C3 F3 C3 G3 C3 G3 C3" },
    { title: "Jingle Bells", beat: 0.4, bar: 4, lead: 0, sleigh: true,
      melody: "E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4 F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 " +
              "E5 1 D5 1 D5 1 E5 1 D5 2 G5 2 E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4 " +
              "F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 G5 1 G5 1 F5 1 D5 1 C5 4 - 4",
      bass: "C3 C3 C3 C3 F3 C3 G3 G3 C3 C3 C3 C3 F3 C3 G3 C3" },
    { title: "Deck the Halls", beat: 0.38, bar: 4, lead: 0, sleigh: false,
      melody: "G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 D5 .5 E5 .5 F5 .5 D5 .5 E5 1.5 D5 .5 C5 1 B4 1 C5 2 " +
              "G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 D5 .5 E5 .5 F5 .5 D5 .5 E5 1.5 D5 .5 C5 1 B4 1 C5 2 " +
              "D5 1.5 E5 .5 F5 1 D5 1 E5 1.5 F5 .5 G5 1 D5 1 E5 .5 F#5 .5 G5 1 A5 .5 B5 .5 C6 1 B5 1 A5 1 G5 2 " +
              "G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 A5 .5 A5 .5 A5 .5 A5 .5 G5 1.5 F5 .5 E5 1 D5 1 C5 2 - 4",
      bass: "C3 C3 G3 C3 C3 C3 G3 C3 G3 G3 D3 G3 C3 C3 F3 C3" },
    { title: "We Wish You a Merry Christmas", beat: 0.46, bar: 3, lead: 1, sleigh: false,
      melody: "G4 1 C5 1 C5 .5 D5 .5 C5 .5 B4 .5 A4 1 A4 1 A4 1 D5 1 D5 .5 E5 .5 D5 .5 C5 .5 B4 1 G4 1 " +
              "G4 1 E5 1 E5 .5 F5 .5 E5 .5 D5 .5 C5 1 A4 1 G4 .5 G4 .5 A4 1 D5 1 B4 1 C5 3 - 6",
      bass: "C3 F3 D3 G3 E3 A3 G3 C3" },
  ];

  // Every track as { title, length, events: [{ t, f, d, kind }] }.
  const TRACKS = SONGS.map((song) => {
    const events = [];
    const parts = song.melody.trim().split(/\s+/);
    let beats = 0;
    for (let i = 0; i < parts.length; i += 2) {
      const length = parseFloat(parts[i + 1]);
      if (parts[i] !== "-") events.push({ t: beats * song.beat, f: HZ[parts[i]], d: length * song.beat, kind: "bell" });
      beats += length;
    }
    song.bass.split(" ").forEach((note, bar) => {
      events.push({ t: (song.lead + bar * song.bar) * song.beat, f: HZ[note], d: song.bar * song.beat, kind: "pad" });
    });
    if (song.sleigh) for (let b = 1; b < beats - 4; b += 2) events.push({ t: b * song.beat, kind: "sleigh" });
    events.sort((a, b) => a.t - b.t);
    return { title: song.title, length: beats * song.beat, events: events };
  });

  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // Small seeded random generator: the generated tracks come out the same every time.
  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const finish = (title, length, events) => { events.sort((a, b) => a.t - b.t); return { title: title, length: length, events: events }; };

  // Lo-fi: four chords per loop (bass note + electric-piano voicing), lazy swung drums, a sparse
  // pentatonic melody in the middle part, and a little vinyl crackle all the way through.
  function lofiTrack(title, seed, chords, bpm) {
    const r = seeded(seed), beat = 60 / bpm, bars = 32, ev = [];
    const scale = [69, 72, 74, 76, 79, 81, 84];
    let step = 3;
    for (let bar = 0; bar < bars; bar++) {
      const [bass, keys] = chords[bar % chords.length];
      const t0 = bar * 4 * beat;
      keys.forEach((m, i) => ev.push({ t: t0 + i * 0.012, f: midi(m), d: 3.6 * beat, kind: "ep", v: 0.75 }));
      if (bar % 2 === 1) keys.forEach((m) => ev.push({ t: t0 + 2.58 * beat, f: midi(m), d: 1.3 * beat, kind: "ep", v: 0.4 }));
      ev.push({ t: t0, f: midi(bass), d: 2.2 * beat, kind: "bass" });
      ev.push({ t: t0 + 2.58 * beat, f: midi(bass), d: 1.2 * beat, kind: "bass", v: 0.7 });
      const drums = bar >= 2 && bar !== 15 && bar !== bars - 1;
      if (drums) {
        ev.push({ t: t0, kind: "kick" });
        ev.push({ t: t0 + 2.58 * beat, kind: "kick", v: 0.8 });
        if (r() < 0.35) ev.push({ t: t0 + 1.58 * beat, kind: "kick", v: 0.5 });
        ev.push({ t: t0 + beat, kind: "snare" });
        ev.push({ t: t0 + 3 * beat, kind: "snare" });
        for (let b = 0; b < 4; b++) {
          ev.push({ t: t0 + b * beat, kind: "hat", v: 0.8 + r() * 0.2 });
          ev.push({ t: t0 + (b + 0.58) * beat, kind: "hat", v: 0.45 + r() * 0.2 });
        }
      }
      if (bar >= 8 && bar < bars - 4) {
        for (let e = 0; e < 8; e++) {
          if (r() > 0.28) continue;
          step = Math.max(0, Math.min(scale.length - 1, step + Math.floor(r() * 5) - 2));
          const len = r() < 0.5 ? 1 : 2;
          ev.push({ t: t0 + (e / 2 + (e % 2 ? 0.08 : 0)) * beat, f: midi(scale[step]), d: len * beat, kind: "lead" });
        }
      }
    }
    const length = bars * 4 * beat;
    for (let t = 0.1; t < length; t += 0.18 + r() * 0.55) ev.push({ t: t, kind: "pop", v: 0.3 + r() * 0.7, f: 1500 + r() * 3500 });
    return finish(title, length, ev);
  }

  // Piano: a left hand that walks through the chord, a quiet right-hand melody on chord tones.
  function pianoTrack(title, seed, chords, bpm, meter) {
    const r = seeded(seed), beat = 60 / bpm, ev = [];
    const bars = chords.length * Math.ceil(24 / chords.length);
    const pattern = meter === 3 ? [0, 7, 12] : [0, 7, 12, 7];
    for (let bar = 0; bar < bars; bar++) {
      const [bass, tones] = chords[bar % chords.length];
      const t0 = bar * meter * beat;
      const last = bar === bars - 1;
      pattern.forEach((iv, i) => ev.push({ t: t0 + i * beat, f: midi(bass + iv), d: (last ? 3 : 1.6) * beat, kind: "pn", v: i ? 0.45 : 0.6 }));
      if (last) { tones.forEach((m, i) => ev.push({ t: t0 + i * 0.05, f: midi(m), d: 3 * beat, kind: "pn", v: 0.5 })); continue; }
      if (bar < chords.length) continue; // first time round: left hand only
      const count = 1 + Math.floor(r() * 3);
      for (let n = 0; n < count; n++) {
        const at = Math.floor((n * meter) / count + r() * 0.5);
        const m = tones[Math.floor(r() * tones.length)] + (r() < 0.45 ? 12 : 0);
        ev.push({ t: t0 + at * beat, f: midi(m), d: 2 * beat, kind: "pn", v: 0.7 });
      }
    }
    return finish(title, bars * meter * beat + 2, ev);
  }

  // Rain: a steady bed of filtered noise (overlapping 2-second pieces), drops on the glass, and in the
  // second track distant thunder now and then.
  function rainTrack(title, seed, heavy) {
    const r = seeded(seed), length = 120, ev = [];
    for (let t = 0; t < length; t += 2) ev.push({ t: t, d: 2.8, kind: "rain", v: heavy ? 1.25 : 1 });
    for (let t = 0.05; t < length; t += 0.04 + r() * (heavy ? 0.12 : 0.2)) {
      ev.push({ t: t, kind: "drop", f: 2200 + r() * 5000, v: 0.2 + r() * 0.8 });
    }
    if (heavy) [14, 51, 89].forEach((t) => ev.push({ t: t + r() * 4, d: 7 + r() * 3, kind: "thunder", v: 0.6 + r() * 0.4 }));
    return finish(title, length, ev);
  }


  // Ambient stations are built from three small sounds: a filtered noise layer ("nb", with fades and an
  // optional filter sweep), a short noise click ("tk") and a short tone ("tn").
  const bed = (ev, length, opts) => { for (let t = 0; t < length; t += 2) ev.push(Object.assign({ t: t, d: 2.8, kind: "nb", att: 0.8, rel: 0.8 }, opts)); };

  function fireTrack(title, seed, windy) {
    const r = seeded(seed), length = 120, ev = [];
    bed(ev, length, { type: "lowpass", f: 380, q: 0.7, v: 0.09 });
    bed(ev, length, { type: "bandpass", f: 1300, q: 0.5, v: 0.012 });
    for (let t = 0.05; t < length; t += 0.03 + r() * 0.28) {
      const burst = r() < 0.08 ? 4 + Math.floor(r() * 7) : 1;
      for (let i = 0; i < burst; i++) {
        ev.push({ t: t + i * (0.012 + r() * 0.03), kind: "tk", f: 700 + r() * 3800, q: 1 + r() * 3, len: 0.004 + r() * 0.02, v: 0.02 + Math.pow(r(), 3) * 0.17 });
      }
    }
    if (windy) for (let t = 1; t < length; t += 5 + r() * 4) {
      const d = 7 + r() * 3;
      ev.push({ t: t, d: d, kind: "nb", type: "bandpass", f: 280, fm: 600 + r() * 300, f2: 320, q: 2, att: d * 0.45, rel: d * 0.45, v: 0.05 + r() * 0.03 });
    }
    return finish(title, length, ev);
  }

  function cafeTrack(title, seed, busy) {
    const r = seeded(seed), length = 120, ev = [];
    bed(ev, length, { type: "lowpass", f: 260, q: 0.7, v: 0.025 });
    for (let t = 0; t < length; t += busy ? 0.7 : 1.1) {
      const f = 330 + r() * 600;
      ev.push({ t: t, d: 3.2 + r(), kind: "nb", type: "bandpass", f: f, fm: f * (0.85 + r() * 0.3), f2: f * (0.85 + r() * 0.3), q: 1.4, att: 1.2, rel: 1.5, v: 0.035 + r() * 0.04 });
    }
    for (let t = 2; t < length; t += (busy ? 2 : 3.5) + r() * 6) {
      const f = 2500 + r() * 1800;
      ev.push({ t: t, kind: "tn", w: "sine", f: f, len: 0.3, v: 0.02 + r() * 0.02 });
      if (r() < 0.4) ev.push({ t: t + 0.12 + r() * 0.1, kind: "tn", w: "sine", f: f * 1.06, len: 0.25, v: 0.015 });
    }
    if (busy) for (let t = 20 + r() * 10; t < length; t += 30 + r() * 15) {
      ev.push({ t: t, d: 2.6, kind: "nb", type: "highpass", f: 3200, q: 0.6, att: 0.3, rel: 1.2, v: 0.035 });
    }
    return finish(title, length, ev);
  }

  function nightTrack(title, seed, lake) {
    const r = seeded(seed), length = 120, ev = [];
    bed(ev, length, { type: "lowpass", f: 500, q: 0.7, v: 0.014 });
    const crickets = lake ? 3 : 4;
    for (let c = 0; c < crickets; c++) {
      const f = 4200 + r() * 1100, period = 0.5 + r() * 0.45, pulses = 3 + Math.floor(r() * 2), v = 0.012 + r() * 0.016;
      for (let t = r() * period; t < length; t += period * (0.92 + r() * 0.16)) {
        if (r() < 0.1) continue;
        for (let p = 0; p < pulses; p++) ev.push({ t: t + p * 0.034, kind: "tn", w: "sine", f: f, len: 0.022, v: v });
      }
    }
    if (lake) for (let t = 3; t < length; t += 4 + r() * 7) {
      const n = 2 + Math.floor(r() * 3), f = 120 + r() * 40;
      for (let i = 0; i < n; i++) ev.push({ t: t + i * 0.22, kind: "tn", w: "sawtooth", f: f, f2: f * 0.85, len: 0.09, lp: 650, v: 0.05 });
    }
    for (let t = 25 + r() * 20; t < length; t += 40 + r() * 30) { // a far-off owl
      ev.push({ t: t, kind: "tn", w: "sine", f: 410, f2: 385, len: 0.35, v: 0.035 });
      ev.push({ t: t + 0.55, kind: "tn", w: "sine", f: 405, f2: 370, len: 0.75, v: 0.03 });
    }
    return finish(title, length, ev);
  }

  function seaTrack(title, seed, rough) {
    const r = seeded(seed), length = 120, ev = [];
    bed(ev, length, { type: "lowpass", f: 220, q: 0.7, v: 0.05 });
    for (let t = 0; t < length; ) {
      const period = (rough ? 6 : 8) + r() * 4, d = period * 1.4, v = (rough ? 0.14 : 0.1) + r() * 0.05;
      ev.push({ t: t, d: d, kind: "nb", type: "lowpass", f: 280, fm: 1500 + r() * 1100, f2: 380, q: 0.6, att: d * 0.42, rel: d * 0.5, v: v });
      ev.push({ t: t + d * 0.38, d: 3.4, kind: "nb", type: "bandpass", f: 3800, q: 0.6, att: 0.4, rel: 2.6, v: v * 0.25 });
      t += period;
    }
    if (rough) for (let t = 9 + r() * 10; t < length; t += 25 + r() * 25) { // gulls
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) ev.push({ t: t + i * 0.42, kind: "tn", w: "triangle", f: 1500 + r() * 200, f2: 950, len: 0.32, v: 0.018 });
    }
    return finish(title, length, ev);
  }

  const STATIONS = [
    { id: "noel", title: "Noel", level: 1, cut: 3800, wet: 0.22, delay: 0.29, fb: 0.28, build: () => TRACKS },
    { id: "lofi", title: "Lo-fi", level: 2.3, cut: 2600, wet: 0.1, delay: 0.37, fb: 0.2, build: () => [
      lofiTrack("Kahve molası", 11, [[38, [53, 57, 60, 64]], [43, [53, 59, 64]], [36, [52, 55, 59, 62]], [45, [55, 60, 64]]], 76),
      lofiTrack("Gece yürüyüşü", 23, [[41, [52, 57, 60, 64]], [40, [50, 55, 59, 62]], [38, [53, 57, 60, 65]], [36, [52, 55, 59, 64]]], 72),
      lofiTrack("Pencere kenarı", 37, [[45, [55, 60, 64, 71]], [41, [52, 57, 60, 64]], [36, [52, 55, 59, 62]], [43, [52, 55, 59, 62]]], 80),
    ] },
    { id: "piyano", title: "Piyano", level: 2.2, cut: 4600, wet: 0.26, delay: 0.43, fb: 0.3, build: () => [
      pianoTrack("Sabah", 5, [[48, [60, 64, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]], [43, [59, 62, 67]]], 70, 4),
      pianoTrack("Kış akşamı", 9, [[45, [60, 64, 69]], [40, [59, 64, 67]], [41, [60, 65, 69]], [48, [60, 64, 67]],
                                  [38, [62, 65, 69]], [45, [60, 64, 69]], [40, [59, 64, 68]], [45, [60, 64, 69]]], 84, 3),
      pianoTrack("Uzun yol", 17, [[41, [60, 64, 69]], [43, [62, 67, 71]], [40, [62, 67, 71]], [45, [60, 64, 69]]], 64, 4),
    ] },
    { id: "yagmur", title: "Yağmur", level: 2.6, cut: 9000, wet: 0, delay: 0.3, fb: 0, build: () => [
      rainTrack("Pencerede yağmur", 3, false),
      rainTrack("Gök gürültülü yağmur", 7, true),
    ] },
    { id: "somine", title: "Şömine", level: 7, cut: 9000, wet: 0, delay: 0.3, fb: 0, build: () => [
      fireTrack("Çıtırdayan ateş", 41, false),
      fireTrack("Dışarıda rüzgâr", 43, true),
    ] },
    { id: "kafe", title: "Kafe", level: 9.5, cut: 7000, wet: 0.08, delay: 0.21, fb: 0.15, build: () => [
      cafeTrack("Sabah kahvesi", 51, false),
      cafeTrack("Kalabalık öğle", 53, true),
    ] },
    { id: "gece", title: "Gece", level: 8, cut: 9000, wet: 0.06, delay: 0.33, fb: 0.2, build: () => [
      nightTrack("Yaz gecesi", 61, false),
      nightTrack("Göl kenarı", 67, true),
    ] },
    { id: "deniz", title: "Deniz", level: 10.5, cut: 9000, wet: 0, delay: 0.3, fb: 0, build: () => [
      seaTrack("Sakin koy", 71, false),
      seaTrack("Dalgalı kıyı", 73, true),
    ] },
  ];
  const built = {};
  const stationOf = (id) => STATIONS.find((s) => s.id === id) || STATIONS[0];
  function tracksOf(id) {
    const s = stationOf(id);
    if (!built[s.id]) built[s.id] = s.build();
    return built[s.id];
  }

  const LOOKAHEAD = 3; // seconds scheduled ahead: survives throttled timers in background windows
  const STEP = 250;

  function create(options) {
    const opts = options || {};
    let ctx = null, master = null, out = null, bus = null, noise = null, white = null;
    let warm = null, echo = null, feedback = null, wet = null;
    let station = stationOf(opts.station).id;
    let TRACKS = tracksOf(station);
    let playing = false, track = 0, trackStart = 0, cursor = 0, timer = null;
    let volume = typeof opts.volume === "number" ? opts.volume : 0.35;
    let ducked = false;
    let idleTimer = null;
    let paused = { track: 0, t: 0 };

    function emit() { if (opts.onChange) try { opts.onChange(state()); } catch (e) { /* ignore */ } }

    function gainFor(v) { return Math.max(0, Math.min(1, v)) * 0.5 + 0.0001; }
    // Target loudness: the volume, or almost silent while a trailer plays.
    function target() { return ducked ? 0.0001 : gainFor(volume); }

    function setup() {
      if (ctx) return ctx;
      const Context = global.AudioContext || global.webkitAudioContext;
      if (!Context) return null;
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = 0.0001;
      warm = ctx.createBiquadFilter();
      warm.type = "lowpass";
      master.connect(warm); warm.connect(ctx.destination);
      out = ctx.createGain(); out.gain.value = 1; out.connect(master);
      echo = ctx.createDelay(1);
      feedback = ctx.createGain();
      wet = ctx.createGain();
      out.connect(echo); echo.connect(feedback); feedback.connect(echo); echo.connect(wet); wet.connect(master);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      white = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
      const w = white.getChannelData(0);
      for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
      mix();
      return ctx;
    }

    // Tone colour of the station: brightness and how much echo.
    function mix() {
      if (!ctx) return;
      const s = stationOf(station), now = ctx.currentTime;
      warm.frequency.setTargetAtTime(s.cut, now, 0.05);
      out.gain.setTargetAtTime(s.level, now, 0.05);
      echo.delayTime.setValueAtTime(s.delay, now);
      feedback.gain.setTargetAtTime(s.fb, now, 0.05);
      wet.gain.setTargetAtTime(s.wet, now, 0.05);
    }

    // Each run of notes goes through its own bus, so skipping can silence what is already scheduled.
    function newBus() {
      if (bus) {
        const old = bus;
        old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        setTimeout(() => { try { old.disconnect(); } catch (e) { /* ignore */ } }, 400);
      }
      bus = ctx.createGain();
      bus.gain.value = 1;
      bus.connect(out);
    }

    function envelope(time, peak, attack, length) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(peak, time + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, time + length);
      g.connect(bus);
      return g;
    }

    function note(e, time) {
      if (e.kind === "bell") { // music box: a sine plus two soft, quickly fading overtones
        [[1, 0.42, 0.012], [2, 0.1, 0.006], [3.01, 0.035, 0.004]].forEach(([mult, gain, attack]) => {
          const length = Math.max(0.6, e.d * 2) / mult;
          const o = ctx.createOscillator();
          o.type = "sine"; o.frequency.value = e.f * mult;
          o.connect(envelope(time, gain, attack, length)); o.start(time); o.stop(time + length + 0.05);
        });
      } else if (e.kind === "pad") { // warm chord root, fifth and octave underneath
        [[1, 0.14], [1.5, 0.06], [2, 0.05]].forEach(([mult, gain]) => {
          const o = ctx.createOscillator();
          o.type = "sine"; o.frequency.value = e.f * mult;
          o.connect(envelope(time, gain, Math.min(0.35, e.d / 4), e.d * 0.98)); o.start(time); o.stop(time + e.d + 0.05);
        });
      } else if (e.kind === "sleigh") {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const high = ctx.createBiquadFilter();
        high.type = "highpass"; high.frequency.value = 7500;
        src.connect(high); high.connect(envelope(time, 0.025, 0.004, 0.14)); src.start(time); src.stop(time + 0.2);
      } else if (e.kind === "ep") { // electric piano: two slightly detuned sines and a soft octave
        const v = e.v || 1;
        [[1, 0.07, 0], [1, 0.05, 4], [2, 0.018, 0]].forEach(([mult, gain, cents]) => {
          const o = ctx.createOscillator();
          o.type = "sine"; o.frequency.value = e.f * mult; o.detune.value = cents;
          o.connect(envelope(time, gain * v, 0.02, e.d)); o.start(time); o.stop(time + e.d + 0.05);
        });
      } else if (e.kind === "lead") {
        const o = ctx.createOscillator();
        o.type = "triangle"; o.frequency.value = e.f;
        o.connect(envelope(time, 0.05, 0.015, e.d * 1.4)); o.start(time); o.stop(time + e.d * 1.4 + 0.05);
      } else if (e.kind === "bass") {
        const o = ctx.createOscillator();
        o.type = "sine"; o.frequency.value = e.f;
        o.connect(envelope(time, 0.22 * (e.v || 1), 0.02, e.d)); o.start(time); o.stop(time + e.d + 0.05);
      } else if (e.kind === "kick") {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(110, time); o.frequency.exponentialRampToValueAtTime(42, time + 0.14);
        o.connect(envelope(time, 0.3 * (e.v || 1), 0.004, 0.3)); o.start(time); o.stop(time + 0.35);
      } else if (e.kind === "snare" || e.kind === "hat" || e.kind === "pop" || e.kind === "drop") {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const f = ctx.createBiquadFilter();
        let peak, length;
        if (e.kind === "snare") { f.type = "bandpass"; f.frequency.value = 1700; f.Q.value = 0.7; peak = 0.07; length = 0.18; }
        else if (e.kind === "hat") { f.type = "highpass"; f.frequency.value = 7000; peak = 0.018 * e.v; length = 0.04; }
        else if (e.kind === "pop") { f.type = "bandpass"; f.frequency.value = e.f; f.Q.value = 2; peak = 0.012 * e.v; length = 0.012; }
        else { f.type = "bandpass"; f.frequency.value = e.f; f.Q.value = 9; peak = 0.05 * e.v; length = 0.05; }
        src.connect(f); f.connect(envelope(time, peak, 0.002, length)); src.start(time); src.stop(time + length + 0.03);
      } else if (e.kind === "pn") { // piano: a few harmonics that fade, lower notes ring longer
        const v = e.v || 1, ring = Math.max(1.2, Math.min(3.4, 3.6 - e.f / 400)) * Math.min(1.6, 0.6 + e.d / 1.5);
        [[1, 0.16], [2, 0.06], [3, 0.025], [4.02, 0.01]].forEach(([mult, gain], i) => {
          const o = ctx.createOscillator();
          o.type = "sine"; o.frequency.value = e.f * mult;
          const length = ring / (1 + i * 0.7);
          o.connect(envelope(time, gain * v, 0.005, length)); o.start(time); o.stop(time + length + 0.05);
        });
      } else if (e.kind === "nb") { // filtered noise layer: fade in, hold, fade out; optional filter sweep
        const src = ctx.createBufferSource();
        src.buffer = white; src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = e.type; flt.Q.value = e.q || 0.7;
        flt.frequency.setValueAtTime(e.f, time);
        const att = Math.min(e.att, e.d / 2), rel = Math.min(e.rel, e.d - att);
        if (e.fm) flt.frequency.linearRampToValueAtTime(e.fm, time + att);
        if (e.f2) flt.frequency.linearRampToValueAtTime(e.f2, time + e.d);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(e.v, time + att);
        g.gain.setValueAtTime(e.v, time + e.d - rel);
        g.gain.linearRampToValueAtTime(0.0001, time + e.d);
        src.connect(flt); flt.connect(g); g.connect(bus);
        src.start(time, Math.random() * 2.5); src.stop(time + e.d + 0.05);
      } else if (e.kind === "tk") { // a short click (fire crackle)
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const flt = ctx.createBiquadFilter();
        flt.type = "bandpass"; flt.frequency.value = e.f; flt.Q.value = e.q;
        src.connect(flt); flt.connect(envelope(time, e.v, 0.001, e.len)); src.start(time); src.stop(time + e.len + 0.03);
      } else if (e.kind === "tn") { // a short tone: crickets, cups, frogs, an owl, gulls
        const o = ctx.createOscillator();
        o.type = e.w || "sine";
        o.frequency.setValueAtTime(e.f, time);
        if (e.f2) o.frequency.linearRampToValueAtTime(e.f2, time + e.len);
        let last = o;
        if (e.lp) { const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = e.lp; o.connect(lp); last = lp; }
        last.connect(envelope(time, e.v, Math.min(0.01, e.len / 4), e.len));
        o.start(time); o.stop(time + e.len + 0.05);
      } else if (e.kind === "rain" || e.kind === "thunder") {
        const src = ctx.createBufferSource();
        src.buffer = white; src.loop = true;
        const low = ctx.createBiquadFilter();
        low.type = "lowpass";
        const g = ctx.createGain();
        let peak;
        if (e.kind === "rain") {
          const high = ctx.createBiquadFilter();
          high.type = "highpass"; high.frequency.value = 350;
          low.frequency.value = e.v > 1 ? 4200 : 2800;
          src.connect(high); high.connect(low);
          peak = 0.09 * e.v;
          // flat with 0.8 s fades: the overlapping pieces add up to a steady sound
          g.gain.setValueAtTime(0.0001, time);
          g.gain.linearRampToValueAtTime(peak, time + 0.8);
          g.gain.setValueAtTime(peak, time + e.d - 0.8);
          g.gain.linearRampToValueAtTime(0.0001, time + e.d);
        } else {
          low.frequency.value = 170;
          src.connect(low);
          peak = 0.5 * e.v;
          g.gain.setValueAtTime(0.0001, time);
          g.gain.linearRampToValueAtTime(peak, time + 1.2);
          g.gain.exponentialRampToValueAtTime(peak * 0.35, time + 2.4);
          g.gain.linearRampToValueAtTime(peak * 0.6, time + 3.2);
          g.gain.exponentialRampToValueAtTime(0.0001, time + e.d);
        }
        low.connect(g); g.connect(bus);
        src.start(time, Math.random() * 2.5); src.stop(time + e.d + 0.05);
      }
    }

    // Schedule everything up to LOOKAHEAD ahead; move to the next track when one ends.
    function tick() {
      if (!playing || !ctx) return;
      const horizon = ctx.currentTime + LOOKAHEAD;
      let guard = 0;
      while (guard++ < 8) {
        const t = TRACKS[track];
        const from = Math.max(cursor, ctx.currentTime - trackStart), to = Math.min(horizon - trackStart, t.length);
        t.events.forEach((e) => { if (e.t >= from && e.t < to) note(e, trackStart + e.t); });
        cursor = to;
        if (to < t.length) break;
        const ended = trackStart + t.length;
        track = (track + 1) % TRACKS.length; trackStart = ended; cursor = 0;
        setTimeout(emit, Math.max(0, (ended - ctx.currentTime) * 1000));
      }
    }

    function currentPosition() {
      if (!playing || !ctx) return { track: paused.track, t: paused.t };
      // The track that is sounding now may be the one before the scheduled one.
      let i = track, start = trackStart;
      while (ctx.currentTime + 0.1 < start) { i = (i - 1 + TRACKS.length) % TRACKS.length; start -= TRACKS[i].length; }
      return { track: i, t: Math.max(0, ctx.currentTime - start) };
    }

    function begin(at) {
      newBus();
      track = at.track; trackStart = ctx.currentTime + 0.08 - at.t; cursor = at.t;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), ctx.currentTime);
      master.gain.setTargetAtTime(target(), ctx.currentTime, 0.5); // fade in
      tick();
      clearInterval(timer);
      timer = setInterval(tick, STEP);
    }

    function play() {
      clearTimeout(idleTimer);
      if (playing) return Promise.resolve(true);
      if (!setup()) return Promise.resolve(false);
      const go = () => {
        if (playing || ctx.state !== "running") return playing;
        playing = true;
        begin(paused);
        emit();
        return true;
      };
      if (ctx.state === "running") return Promise.resolve(go());
      return ctx.resume().then(go, () => false);
    }

    function pause() {
      if (!playing) return;
      paused = currentPosition();
      playing = false;
      clearInterval(timer);
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      const old = bus; bus = null;
      setTimeout(() => { try { if (old) old.disconnect(); } catch (e) { /* ignore */ } }, 600);
      // After the fade, let go of the sound hardware entirely: a paused player plays no silence
      // (no CPU, the speakers can sleep). play() takes it back.
      clearTimeout(idleTimer);
      const mine = ctx;
      idleTimer = setTimeout(() => { if (!playing && mine.state === "running") mine.suspend().catch(() => {}); }, 700);
      emit();
    }

    function jump(index) {
      const target = { track: (index + TRACKS.length) % TRACKS.length, t: 0 };
      if (!playing) { paused = target; emit(); return; }
      begin(target);
      emit();
    }

    function state() {
      const at = currentPosition();
      return { playing: playing, station: station, stationTitle: stationOf(station).title,
               track: at.track, title: TRACKS[at.track].title, count: TRACKS.length,
               volume: volume, position: Math.round(at.t * 100) / 100 };
    }

    return {
      play: play,
      pause: pause,
      toggle() { return playing ? (pause(), Promise.resolve(false)) : play(); },
      next() { jump(currentPosition().track + 1); },
      prev() {
        const at = currentPosition();
        jump(at.t > 3 ? at.track : at.track - 1); // like a music player: first to the start of the song
      },
      seek(index, seconds) {
        const t = TRACKS[(index + TRACKS.length) % TRACKS.length];
        paused = { track: (index + TRACKS.length) % TRACKS.length, t: Math.max(0, Math.min(t.length - 0.5, seconds || 0)) };
        if (playing) begin(paused);
      },
      setVolume(v) {
        volume = Math.max(0, Math.min(1, Number(v) || 0));
        if (ctx && playing) master.gain.setTargetAtTime(target(), ctx.currentTime, 0.08);
        emit();
      },
      // Quiet while a trailer plays, without pausing.
      duck(on) {
        ducked = !!on;
        if (ctx && playing) master.gain.setTargetAtTime(target(), ctx.currentTime, on ? 0.15 : 0.6);
      },
      // Change station; keeps playing (from the first track of the new one) if it was playing.
      setStation(id) {
        const next = stationOf(id).id;
        if (next === station) return;
        station = next; TRACKS = tracksOf(next);
        paused = { track: 0, t: 0 };
        mix();
        if (playing) begin(paused);
        emit();
      },
      state: state,
      unlocked() { return !!ctx && ctx.state === "running"; },
      titles: TRACKS.map((t) => t.title),
    };
  }

  const api = { create: create, titles: TRACKS.map((t) => t.title), stations: STATIONS.map((s) => ({ id: s.id, title: s.title })) };
  global.EfeNoelMuzik = api;
  global.EfeMuzik = api;
})(window);
