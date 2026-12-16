/**
 * 開闢ムービー BGM: an SF synth score generated live with WebAudio —
 * no audio files. Deep detuned drone and heartbeat in the dark
 * (scene 1), a glowing add9 pad and echoing arpeggio as the dough
 * lights up (scene 2), a riser into the tear (scene 3), then the
 * title boom resolving to A major (scene 4).
 *
 * Everything is scheduled up front against the movie timeline
 * (KaibyakuMovie.tsx: tear at 5.2s, title at 7.95s, end at 10s).
 * The returned stop() fades the master bus out fast, so skipping the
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

  /** Filtered noise burst (tear rip, riser sweep, boom air). */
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

  // --- Scene 1: heartbeat + deep drone in the dark -------------------------
  for (const [at, peak] of [
    [0.3, 0.5],
    [0.62, 0.34],
    [1.35, 0.5],
    [1.67, 0.34],
    [2.35, 0.44],
    [2.62, 0.3],
  ] as const) {
    note(55, at, 0.24, "sine", peak, { slideTo: 0.65 });
  }
  // Detuned saw drone through a slowly opening lowpass (A1 + fifth).
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.Q.value = 4;
  droneFilter.frequency.setValueAtTime(160, t0);
  droneFilter.frequency.exponentialRampToValueAtTime(950, t0 + 5.2);
  droneFilter.frequency.exponentialRampToValueAtTime(420, t0 + 8.0);
  const droneGain = ctx.createGain();
  droneGain.gain.setValueAtTime(0.0001, t0);
  droneGain.gain.exponentialRampToValueAtTime(0.13, t0 + 1.4);
  droneGain.gain.setValueAtTime(0.13, t0 + 8.6);
  droneGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 10.3);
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
    osc.stop(t0 + 10.4);
  }

  // --- Scene 2: add9 pad glow + echoing arpeggio ---------------------------
  // A minor add9 pad, slow attack, chorus-detuned pairs.
  for (const freq of [110, 164.81, 246.94, 261.63, 329.63]) {
    note(freq, 2.7, 4.8, "triangle", 0.032, { attack: 0.9, detune: -5 });
    note(freq, 2.7, 4.8, "sine", 0.026, { attack: 0.9, detune: 5 });
  }
  for (const freq of [220, 261.63, 329.63, 392]) {
    note(freq, 5.4, 2.6, "sine", 0.02, { attack: 0.7, detune: 6, echo: true });
  }
  // Arpeggio climbing A minor pentatonic, accelerating into the tear.
  const arpNotes = [440, 523.25, 659.25, 783.99, 880, 1046.5, 1318.5, 1567.98, 1760, 2093, 2637, 3135.96];
  let arpAt = 2.95;
  arpNotes.forEach((freq, i) => {
    note(freq, arpAt, 0.34, "sine", 0.055, { echo: true });
    note(freq * 2, arpAt, 0.2, "square", 0.012, { echo: true });
    arpAt += 0.22 - i * 0.009;
  });
  // Second, higher sparkle run as the galaxy opens.
  [1318.5, 1567.98, 2093, 2637].forEach((freq, i) => {
    note(freq, 5.45 + i * 0.16, 0.45, "sine", 0.04, { echo: true });
  });

  // --- Scene 3: riser, then the tear ---------------------------------------
  note(392, 4.45, 0.78, "sawtooth", 0.03, { slideTo: 2.6, attack: 0.35 });
  noise(4.45, 0.78, 0.05, "bandpass", 500, 5200, 2.2);
  // Tear boom: sub drop + rip + add9 stab.
  note(120, 5.2, 1.1, "sine", 0.42, { slideTo: 0.3 });
  noise(5.2, 0.65, 0.2, "lowpass", 6000, 220);
  noise(5.2, 0.35, 0.1, "highpass", 1800, 5000);
  for (const freq of [220, 261.63, 329.63, 493.88]) {
    note(freq, 5.2, 1.4, "triangle", 0.07, { echo: true });
  }

  // --- Scene 4: title boom, resolving to A major ---------------------------
  note(65.41, 7.95, 1.9, "sine", 0.44, { slideTo: 0.45 });
  noise(7.95, 0.9, 0.14, "lowpass", 5000, 180);
  for (const freq of [110, 164.81, 220, 277.18, 329.63, 440]) {
    note(freq, 7.95, 2.1, "triangle", 0.075, { attack: 0.02, echo: true });
  }
  // Shimmer tail over the title hold.
  [880, 1108.7, 1318.5, 1760, 2217.5].forEach((freq, i) => {
    note(freq, 8.12 + i * 0.13, 0.6, "sine", 0.038, { echo: true });
  });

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
