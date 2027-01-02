use crate::audio::{mono_samples, DecodedPcm};
use crate::error::{AppError, AppResult};
use ndarray::Array4;
use rustfft::num_complex::Complex;
use rustfft::FftPlanner;
use serde::Deserialize;
use std::f64::consts::PI;
use std::path::Path;

#[derive(Debug, Clone, Deserialize)]
pub struct PreprocessConfig {
    pub feature_size: u32,
    pub sampling_rate: u32,
    pub hop_length: u32,
    pub max_length_s: f32,
    pub fft_window_size: u32,
    pub nb_max_samples: u32,
    pub nb_max_frames: u32,
    pub frequency_min: f64,
    pub frequency_max: f64,
    pub padding_value: f32,
    pub truncation: String,
    pub padding: String,
    pub mel_filters_slaney: Vec<Vec<f64>>,
}

#[derive(Debug, Clone)]
pub struct ClapFeatures {
    pub data: Array4<f32>,
    pub is_longer: bool,
}

impl PreprocessConfig {
    pub fn load_from_dir(dir: &Path) -> AppResult<Self> {
        let path = dir.join("clap_preprocess.json");
        let text = std::fs::read_to_string(&path)
            .map_err(|e| AppError(format!("read {}: {e}", path.display())))?;
        serde_json::from_str(&text).map_err(|e| AppError(e.to_string()))
    }

    pub fn features_from_pcm(&self, pcm: &DecodedPcm) -> AppResult<ClapFeatures> {
        let wave = pcm_to_fixed_waveform(pcm, self.sampling_rate, self.nb_max_samples)?;
        let features = self.waveform_to_features(&wave)?;
        Ok(features)
    }

    pub fn waveform_to_features(&self, wave: &[f32]) -> AppResult<ClapFeatures> {
        let mel = self.log_mel_spectrogram(wave);
        let frames = mel.len();
        let mels = if frames == 0 { 0 } else { mel[0].len() };
        let mut data = vec![0.0f32; frames * mels];
        for (t, row) in mel.iter().enumerate() {
            for (f, v) in row.iter().enumerate() {
                data[t * mels + f] = *v;
            }
        }
        let array = Array4::from_shape_vec((1, 1, frames, mels), data)
            .map_err(|e| AppError(e.to_string()))?;
        Ok(ClapFeatures {
            data: array,
            is_longer: false,
        })
    }

    fn log_mel_spectrogram(&self, wave: &[f32]) -> Vec<Vec<f32>> {
        let n_fft = self.fft_window_size as usize;
        let hop = self.hop_length as usize;
        let n_mels = self.feature_size as usize;
        let n_freq = n_fft / 2 + 1;
        let window = hann_window(n_fft);
        let padded = reflect_pad_waveform(wave, n_fft / 2);
        let frames = if padded.len() >= n_fft {
            1 + (padded.len() - n_fft) / hop
        } else {
            0
        };

        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(n_fft);

        let bands = self.mel_bands();
        let mut mel_spec = vec![vec![0.0f32; n_mels]; frames];

        for frame_idx in 0..frames {
            let start = frame_idx * hop;
            let mut buffer: Vec<Complex<f32>> = vec![Complex::new(0.0, 0.0); n_fft];
            for i in 0..n_fft {
                let sample = padded.get(start + i).copied().unwrap_or(0.0);
                buffer[i] = Complex::new(sample * window[i], 0.0);
            }
            fft.process(&mut buffer);
            let mut power = vec![0.0f32; n_freq];
            for (i, c) in buffer.iter().take(n_freq).enumerate() {
                power[i] = c.norm_sqr();
            }
            for (mel_idx, (first, weights)) in bands.iter().enumerate() {
                let mut sum = 0.0f32;
                for (w, p) in weights.iter().zip(&power[*first..]) {
                    sum += w * p;
                }
                mel_spec[frame_idx][mel_idx] = sum;
            }
        }

        for row in &mut mel_spec {
            for v in row.iter_mut() {
                *v = 10.0 * (v.max(1e-10)).log10();
            }
        }
        mel_spec
    }

    /// Each mel band as its first frequency bin and the weights from there to its last
    /// non-zero bin. The filter bank is about 98% zeros, so this skips most of the work.
    fn mel_bands(&self) -> Vec<(usize, Vec<f32>)> {
        let filters = &self.mel_filters_slaney;
        (0..self.feature_size as usize)
            .map(|mel| {
                let first = filters.iter().position(|row| row[mel] != 0.0);
                let last = filters.iter().rposition(|row| row[mel] != 0.0);
                match (first, last) {
                    (Some(first), Some(last)) => (
                        first,
                        filters[first..=last]
                            .iter()
                            .map(|row| row[mel] as f32)
                            .collect(),
                    ),
                    _ => (0, Vec::new()),
                }
            })
            .collect()
    }
}

fn pcm_to_fixed_waveform(
    pcm: &DecodedPcm,
    target_sr: u32,
    max_samples: u32,
) -> AppResult<Vec<f32>> {
    // Average the channels, as load_audio does for the training embeddings.
    let mut mono = mono_samples(pcm);

    if pcm.sample_rate != target_sr {
        mono = resample_linear(&mono, pcm.sample_rate, target_sr);
    }

    let max_len = max_samples as usize;
    if mono.len() > max_len {
        mono.truncate(max_len);
    } else if mono.len() < max_len {
        mono.resize(max_len, 0.0);
    }
    Ok(mono)
}

fn resample_linear(input: &[f32], from_sr: u32, to_sr: u32) -> Vec<f32> {
    if from_sr == to_sr || input.is_empty() {
        return input.to_vec();
    }
    let ratio = to_sr as f64 / from_sr as f64;
    let out_len = ((input.len() as f64) * ratio).round() as usize;
    let mut out = Vec::with_capacity(out_len.max(1));
    for i in 0..out_len {
        let src = (i as f64) / ratio;
        let idx = src.floor() as usize;
        let frac = (src - idx as f64) as f32;
        let a = input.get(idx).copied().unwrap_or(0.0);
        let b = input.get(idx + 1).copied().unwrap_or(a);
        out.push(a + (b - a) * frac);
    }
    out
}

fn hann_window(size: usize) -> Vec<f32> {
    if size <= 1 {
        return vec![1.0; size.max(1)];
    }
    (0..size)
        .map(|i| {
            let x = 2.0 * PI * (i as f64) / (size as f64 - 1.0);
            (0.5 - 0.5 * x.cos()) as f32
        })
        .collect()
}

fn reflect_pad_waveform(wave: &[f32], pad: usize) -> Vec<f32> {
    if pad == 0 {
        return wave.to_vec();
    }
    let mut out = Vec::with_capacity(wave.len() + pad * 2);
    for i in (0..pad).rev() {
        out.push(
            wave.get(i + 1)
                .copied()
                .unwrap_or(wave.first().copied().unwrap_or(0.0)),
        );
    }
    out.extend_from_slice(wave);
    for i in 0..pad {
        let idx = wave.len().saturating_sub(2).saturating_sub(i);
        out.push(
            wave.get(idx)
                .copied()
                .unwrap_or(*wave.last().unwrap_or(&0.0)),
        );
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stereo_is_averaged_not_left_only() {
        let pcm = DecodedPcm {
            interleaved: vec![0, i16::MAX, 0, i16::MAX],
            channels: 2,
            sample_rate: 48_000,
        };
        let wave = pcm_to_fixed_waveform(&pcm, 48_000, 4).unwrap();
        assert_eq!(wave, vec![0.5, 0.5, 0.0, 0.0]);
    }

    #[test]
    fn mel_bands_rebuild_the_full_filter_bank() {
        let dir = crate::config::models_onnx_dir();
        if !dir.join("clap_preprocess.json").is_file() {
            eprintln!("skip: onnx models missing");
            return;
        }
        let cfg = PreprocessConfig::load_from_dir(&dir).unwrap();
        let bands = cfg.mel_bands();
        assert_eq!(bands.len(), cfg.feature_size as usize);
        for (mel, (first, weights)) in bands.iter().enumerate() {
            for (freq, row) in cfg.mel_filters_slaney.iter().enumerate() {
                let banded = freq
                    .checked_sub(*first)
                    .and_then(|i| weights.get(i))
                    .copied()
                    .unwrap_or(0.0);
                assert_eq!(banded, row[mel] as f32, "mel {mel} freq {freq}");
            }
        }
    }
}
