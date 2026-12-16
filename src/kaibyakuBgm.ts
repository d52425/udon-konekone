/**
 * 開闢ムービー BGM: an SF synth score generated live with WebAudio —
 * no audio files. A 30s arc across the nine scenes (KaibyakuMovie.tsx):
 *
 *   起 0.0–6.6   heartbeat + deep drone in the dark, then kneading
 *                thumps and a first add9 pad as the hands work
 *   承 6.6–16.5  the awakening swell and chime, flour-stardust
 *                arpeggios, a flowing noodle-river figure
 *   転 16.5–25.5 continent drums, spacious planet arpeggio, riser
 *                into the tear boom (22.9s) and galaxy shimmer
 *   結 25.5–30   title boom resolving to A major, shimmer tail
 *
 * Everything is scheduled up front against the movie timeline. The
 * returned stop() fades the master bus out fast, so skipping the
 * movie silences the score. The caller checks the mute setting.
 */
export interface KaibyakuBgm {
  stop: () => void;
}

export function startKaibyakuBgm(ctx: AudioContext): KaibyakuBgm {
  const t0 = ctx.currentTime + 0.05;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.9, t0);
  master.connect(ctx.destination);

  // Echo bus for the arpeggio: dotted-feeling space delay.
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.27;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.38;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = "lowpass";
  delayFilter.frequency.value = 2400;
  const wet = ctx.createGain();
  wet.gain.value = 0.34;
  delay.connect(delayFilter).connect(feedback).connect(delay);
  delay.connect(wet).connect(master);

  const oscillators: OscillatorNode[] = [];
  const track = (osc: OscillatorNode) => {
    oscillators.push(osc);
    return osc;
  };

  /** One enveloped oscillator note. `slideTo` is a frequency ratio. */
  function note(
    freq: number,
    at: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    opts: { slideTo?: number; attack?: number; echo?: boolean; detune?: number } = {},
  ) {
    const osc = track(ctx.createOscillator());
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0 + at);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(freq * opts.slideTo, 1),
        t0 + at + dur,
      );
    }
    if (opts.detune) osc.detune.value = opts.detune;
    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.01;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    osc.connect(gain);
    gain.connect(master);
    if (opts.echo) gain.connect(delay);
    osc.start(t0 + at);
    osc.stop(t0 + at + dur + 0.05);
  }

  /** Filtered noise burst (knead puff, tear rip, riser sweep, boom air). */
  function noise(
    at: number,
    dur: number,
    peak: number,
    filterType: BiquadFilterType,
    freqFrom: number,
    freqTo: number,
    q = 0.8,
  ) {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqFrom, t0 + at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freqTo, 10), t0 + at + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + at + Math.min(0.08, dur / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    source.connect(filter).connect(gain).connect(master);
    source.start(t0 + at);
    source.stop(t0 + at + dur + 0.05);
  }

  /** Slow-attack chorus pad chord. */
  function pad(freqs: number[], at: number, dur: number, peak = 0.03, attack = 1.0) {
    for (const freq of freqs) {
      note(freq, at, dur, "triangle", peak, { attack, detune: -5 });
      note(freq, at, dur, "sine", peak * 0.8, { attack, detune: 5 });
    }
  }

  /** Echoing arpeggio run. */
  function arp(freqs: number[], at: number, step: number, peak = 0.05, dur = 0.42) {
    freqs.forEach((freq, i) => {
      note(freq, at + i * step, dur, "sine", peak, { echo: true });
      note(freq * 2, at + i * step, dur * 0.55, "square", peak * 0.22, { echo: true });
    });
  }

  // --- The drone under everything: detuned saws, filter opening as the
  // world grows, settling under the title, gone by the end. -------------
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.Q.value = 4;
  droneFilter.frequency.setValueAtTime(150, t0);
  droneFilter.frequency.exponentialRampToValueAtTime(420, t0 + 6.6);
  droneFilter.frequency.exponentialRampToValueAtTime(850, t0 + 13.2);
  droneFilter.frequency.exponentialRampToValueAtTime(1400, t0 + 22.5);
  droneFilter.frequency.exponentialRampToValueAtTime(620, t0 + 26.0);
  const droneGain = ctx.createGain();
  droneGain.gain.setValueAtTime(0.0001, t0);
  droneGain.gain.exponentialRampToValueAtTime(0.115, t0 + 1.6);
  droneGain.gain.setValueAtTime(0.115, t0 + 28.6);
  droneGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 30.3);
  droneFilter.connect(droneGain).connect(master);
  for (const [freq, detune] of [
    [55, -7],
    [55, 7],
    [82.41, 4],
    [110, -4],
  ] as const) {
    const osc = track(ctx.createOscillator());
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    osc.detune.value = detune;
    osc.connect(droneFilter);
    osc.start(t0);
    osc.stop(t0 + 30.45);
  }

  // --- 起 Scene 1 (0–3.3): heartbeat in the dark -------------------------
  for (const [at, peak] of [
    [0.4, 0.5],
    [0.72, 0.34],
    [1.5, 0.5],
    [1.82, 0.34],
    [2.6, 0.46],
    [2.92, 0.3],
  ] as const) {
    note(55, at, 0.26, "sine", peak, { slideTo: 0.65 });
  }

  // --- 起 Scene 2 (3.3–6.6): kneading thumps, first pad glow ------------
  for (const at of [3.5, 4.32, 5.14, 5.96]) {
    note(65.41, at, 0.34, "sine", 0.3, { slideTo: 0.68 });
    noise(at, 0.22, 0.035, "lowpass", 900, 240);
  }
  pad([110, 164.81, 246.94, 261.63, 329.63], 3.4, 6.6, 0.03, 1.3); // Am add9
  arp([880, 1046.5, 1318.5], 4.05, 0.8, 0.03, 0.5); // flour sparkles

  // --- 承 Scene 3 (6.6–9.9): the awakening ------------------------------
  note(55, 6.6, 0.9, "sine", 0.38, { slideTo: 0.6 });
  pad([220, 261.63, 329.63, 493.88], 6.7, 3.6, 0.026, 1.6); // brighter voicing
  arp([1318.5, 1567.98, 2093, 2637], 7.55, 0.15, 0.045, 0.55); // eyes-open chime
  // Rising run into the stardust scene, accelerating.
  const riseNotes = [440, 523.25, 659.25, 783.99, 880, 1046.5, 1318.5, 1567.98];
  let riseAt = 8.25;
  riseNotes.forEach((freq, i) => {
    note(freq, riseAt, 0.36, "sine", 0.05, { echo: true });
    riseAt += 0.24 - i * 0.014;
  });

  // --- 承 Scene 4 (9.9–13.2): flour stardust ----------------------------
  pad([174.61, 220, 261.63, 329.63], 9.9, 3.7, 0.028, 1.0); // Fmaj7
  arp([440, 523.25, 659.25, 783.99, 880, 783.99, 659.25, 523.25], 10.15, 0.37, 0.048);
  arp([2093, 2637, 3135.96], 11.1, 0.68, 0.028, 0.6); // high sparkle

  // --- 承 Scene 5 (13.2–16.5): the noodle river flows -------------------
  pad([130.81, 196, 246.94, 329.63], 13.2, 3.7, 0.028, 1.0); // Cmaj7
  arp(
    [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1046.5],
    13.5,
    0.26,
    0.042,
    0.38,
  );

  // --- 転 Scene 6 (16.5–19.5): the continent rises, drums ---------------
  pad([110, 164.81, 220, 261.63], 16.5, 3.5, 0.034, 0.8); // Am, broader
  for (const at of [16.65, 17.45, 18.25, 19.05]) {
    note(98, at, 0.42, "sine", 0.34, { slideTo: 0.58 });
    noise(at, 0.16, 0.03, "lowpass", 1400, 300);
  }
  for (const freq of [220, 261.63, 329.63]) {
    note(freq, 17.0, 2.4, "sawtooth", 0.016, { attack: 0.7, detune: 3 });
  }

  // --- 転 Scene 7 (19.5–22.5): the planet, spacious ---------------------
  note(55, 19.5, 1.1, "sine", 0.34, { slideTo: 0.62 });
  pad([110, 164.81, 246.94, 329.63], 19.5, 3.4, 0.026, 1.4); // Am add9, sparse
  arp([880, 659.25, 1046.5, 783.99], 19.95, 0.68, 0.04, 0.7);

  // --- 転 Scene 8 (22.5–25.5): riser, the tear, galaxy shimmer ----------
  note(392, 21.65, 1.28, "sawtooth", 0.032, { slideTo: 2.6, attack: 0.5 });
  noise(21.65, 1.28, 0.055, "bandpass", 500, 5400, 2.2);
  // Tear boom at 22.9: sub drop + rip + add9 stab.
  note(120, 22.9, 1.2, "sine", 0.44, { slideTo: 0.3 });
  noise(22.9, 0.7, 0.2, "lowpass", 6000, 220);
  noise(22.9, 0.38, 0.1, "highpass", 1800, 5000);
  for (const freq of [220, 261.63, 329.63, 493.88]) {
    note(freq, 22.9, 1.6, "triangle", 0.07, { echo: true });
  }
  pad([110, 164.81, 246.94, 261.63, 329.63], 23.05, 2.9, 0.028, 0.7);
  arp([1318.5, 1567.98, 2093, 2637, 2093, 1567.98], 23.35, 0.34, 0.04, 0.5);

  // --- 結 Scene 9 (25.5–30): title boom, resolving to A major -----------
  note(65.41, 25.9, 2.0, "sine", 0.46, { slideTo: 0.45 });
  noise(25.9, 0.95, 0.15, "lowpass", 5000, 180);
  for (const freq of [110, 164.81, 220, 277.18, 329.63, 440]) {
    note(freq, 25.9, 4.0, "triangle", 0.075, { attack: 0.02, echo: true });
  }
  arp([880, 1108.73, 1318.5, 1760, 2217.46], 26.1, 0.13, 0.038, 0.6); // shimmer
  arp([440, 554.37, 659.25, 880], 27.7, 0.32, 0.04, 0.7); // resolving tail

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      for (const osc of oscillators) {
        try {
          osc.stop(now + 0.2);
        } catch {
          // Already stopped; fine.
        }
      }
      window.setTimeout(() => master.disconnect(), 300);
    },
  };
}
