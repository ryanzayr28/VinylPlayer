//! Beat detection for the disco room's lights and dancers. Sound is looked at a few milliseconds at a time
//! and thrown away: only a loudness level and "a beat happened" leave this crate.

#[cfg(windows)]
mod capture;
#[cfg(windows)]
pub use capture::Listener;

use std::collections::VecDeque;

/// Samples per analysis step (about 11 ms at 48 kHz).
const HOP: usize = 512;
/// Beats closer together than this are ignored. It also keeps the lights under three flashes a second.
const MIN_GAP: f32 = 0.34;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Frame {
    /// Loudness, 0 to 1, relative to the recent loudest.
    pub level: f32,
    /// 0 when there is no beat in this step, otherwise how hard it hit (0.35 to 1).
    pub beat: f32,
}

pub struct Detector {
    rate: f32,
    coeff: f32,
    low: [f32; 2],
    bass: f32,
    total: f32,
    count: usize,
    history: VecDeque<f32>,
    last: f32,
    peak: f32,
    since_beat: f32,
}

impl Detector {
    pub fn new(sample_rate: u32) -> Self {
        let rate = sample_rate.max(8000) as f32;
        // Low-pass at 150 Hz: the kick drum and bass carry the beat.
        let coeff = 1.0 - (-std::f32::consts::TAU * 150.0 / rate).exp();
        Self { rate, coeff, low: [0.0; 2], bass: 0.0, total: 0.0, count: 0, history: VecDeque::new(), last: 0.0, peak: 0.0, since_beat: 1.0 }
    }

    /// Feed one mono sample; returns a result once per step.
    pub fn push(&mut self, sample: f32) -> Option<Frame> {
        let x = if sample.is_finite() { sample.clamp(-4.0, 4.0) } else { 0.0 };
        self.low[0] += self.coeff * (x - self.low[0]);
        self.low[1] += self.coeff * (self.low[0] - self.low[1]);
        self.bass += self.low[1] * self.low[1];
        self.total += x * x;
        self.count += 1;
        if self.count < HOP {
            return None;
        }
        let bass = (self.bass / HOP as f32).sqrt();
        let rms = (self.total / HOP as f32).sqrt();
        (self.bass, self.total, self.count) = (0.0, 0.0, 0);

        let step = HOP as f32 / self.rate;
        self.since_beat += step;
        self.peak = (self.peak * (1.0 - step / 8.0)).max(rms);
        let level = if self.peak > 1e-4 { (rms / self.peak).min(1.0) } else { 0.0 };

        // A beat is bass jumping well above what it has been for the last second or so.
        let average = self.history.iter().sum::<f32>() / self.history.len().max(1) as f32;
        let ready = self.history.len() > 20;
        let hit = ready && bass > 0.01 && bass > average * 1.35 && bass > self.last * 1.08 && self.since_beat >= MIN_GAP;
        let beat = if hit {
            self.since_beat = 0.0;
            ((bass / average.max(1e-4) - 1.0) / 1.5).clamp(0.35, 1.0)
        } else {
            0.0
        };
        self.last = bass;
        self.history.push_back(bass);
        if self.history.len() as f32 * step > 1.2 {
            self.history.pop_front();
        }
        Some(Frame { level, beat })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(seconds: f32, mut signal: impl FnMut(f32) -> f32) -> Vec<(f32, Frame)> {
        let mut d = Detector::new(48_000);
        (0..(48_000.0 * seconds) as usize).filter_map(|i| { let t = i as f32 / 48_000.0; d.push(signal(t)).map(|f| (t, f)) }).collect()
    }

    #[test]
    fn finds_a_128_bpm_kick() {
        let period = 60.0 / 128.0;
        let mut seed = 1u32;
        let frames = run(12.0, |t| {
            seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
            let hiss = (seed >> 16) as f32 / 65_536.0 - 0.5;
            let since = t % period;
            0.8 * (-since * 18.0).exp() * (std::f32::consts::TAU * 60.0 * since).sin() + 0.05 * hiss
        });
        let beats: Vec<f32> = frames.iter().filter(|(t, f)| *t > 2.0 && f.beat > 0.0).map(|(t, _)| *t).collect();
        assert!((20..=22).contains(&beats.len()), "{} beats", beats.len());
        for pair in beats.windows(2) {
            assert!((pair[1] - pair[0] - period).abs() < 0.04, "gap {}", pair[1] - pair[0]);
        }
    }

    #[test]
    fn silence_and_a_steady_tone_have_no_beat() {
        assert!(run(5.0, |_| 0.0).iter().all(|(_, f)| f.beat == 0.0 && f.level == 0.0));
        let tone = run(6.0, |t| 0.5 * (std::f32::consts::TAU * 80.0 * t).sin());
        assert!(tone.iter().filter(|(t, f)| *t > 2.0 && f.beat > 0.0).count() == 0);
    }

    #[test]
    fn never_faster_than_three_a_second() {
        let frames = run(8.0, |t| { let since = t % 0.1; 0.9 * (-since * 60.0).exp() * (std::f32::consts::TAU * 70.0 * since).sin() });
        let beats: Vec<f32> = frames.iter().filter(|(_, f)| f.beat > 0.0).map(|(t, _)| *t).collect();
        assert!(beats.windows(2).all(|p| p[1] - p[0] >= MIN_GAP - 0.001));
    }
}
