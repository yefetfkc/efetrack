/*
 * efeTrack Christmas music engine: a small music box synthesised with Web Audio (no audio files).
 * Four public-domain carols, played one after another in a loop. Used two ways:
 *   - in the page (browsers): efe-ui.js creates a player and resumes it on every page;
 *   - in the macOS app: a hidden web view that never navigates runs the player, so the music
 *     never stops when pages change.
 *
 *   const player = EfeNoelMuzik.create({ onChange(state) {} });
 *   player.play(); player.pause(); player.next(); player.prev(); player.setVolume(0..1);
 *   player.state()  -> { playing, track, title, count, volume, position }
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

  const LOOKAHEAD = 3; // seconds scheduled ahead: survives throttled timers in background windows
  const STEP = 250;

  function create(options) {
    const opts = options || {};
    let ctx = null, master = null, out = null, bus = null, noise = null;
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
      const warm = ctx.createBiquadFilter();
      warm.type = "lowpass"; warm.frequency.value = 3800;
      master.connect(warm); warm.connect(ctx.destination);
      out = ctx.createGain(); out.gain.value = 1; out.connect(master);
      const echo = ctx.createDelay(1); echo.delayTime.value = 0.29;
      const feedback = ctx.createGain(); feedback.gain.value = 0.28;
      const wet = ctx.createGain(); wet.gain.value = 0.22;
      out.connect(echo); echo.connect(feedback); feedback.connect(echo); echo.connect(wet); wet.connect(master);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      return ctx;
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
      return { playing: playing, track: at.track, title: TRACKS[at.track].title, count: TRACKS.length,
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
      state: state,
      unlocked() { return !!ctx && ctx.state === "running"; },
      titles: TRACKS.map((t) => t.title),
    };
  }

  global.EfeNoelMuzik = { create: create, titles: TRACKS.map((t) => t.title) };
})(window);
