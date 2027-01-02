use crate::db::Database;
use crate::error::{AppError, AppResult};
use ebur128::{EbuR128, Mode};
use rodio::buffer::SamplesBuffer;
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink, Source};
use std::cell::RefCell;
use std::collections::HashMap;
use std::fs::File;
use std::io::BufReader;
use std::path::Path;
use std::sync::Mutex;

const DEFAULT_TARGET_LUFS: f64 = -14.0;
pub const WAVEFORM_BINS: usize = 200;
const GAIN_MIN: f64 = 0.1;
const GAIN_MAX: f64 = 4.0;
const CALIBRATION_SAMPLE_COUNT: usize = 100;

/// Shared playback state visible from any thread.
struct SharedPlayback {
    sink: Option<Sink>,
    playing_id: Option<i64>,
    duration_secs: f64,
    paused: bool,
}

static SHARED: Mutex<SharedPlayback> = Mutex::new(SharedPlayback {
    sink: None,
    playing_id: None,
    duration_secs: 0.0,
    paused: false,
});

/// Per-thread audio output (OutputStream is !Send).
struct ThreadOutput {
    _stream: OutputStream,
    handle: OutputStreamHandle,
}

thread_local! {
    static OUTPUT: RefCell<Option<ThreadOutput>> = const { RefCell::new(None) };
}

#[derive(Clone, Debug)]
pub struct DecodedPcm {
    pub interleaved: Vec<i16>,
    pub channels: u16,
    pub sample_rate: u32,
}

impl DecodedPcm {
    pub fn duration_secs(&self) -> f64 {
        let frames = if self.channels == 0 {
            0
        } else {
            self.interleaved.len() / self.channels as usize
        };
        if self.sample_rate == 0 {
            0.0
        } else {
            frames as f64 / self.sample_rate as f64
        }
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackPosition {
    pub position_secs: f64,
    pub duration_secs: f64,
}

fn ensure_output() -> AppResult<OutputStreamHandle> {
    OUTPUT.with(|cell| {
        let mut borrow = cell.borrow_mut();
        if borrow.is_none() {
            let (stream, handle) =
                OutputStream::try_default().map_err(|e| AppError(e.to_string()))?;
            *borrow = Some(ThreadOutput {
                _stream: stream,
                handle,
            });
        }
        Ok(borrow.as_ref().unwrap().handle.clone())
    })
}

pub fn playing_id() -> Option<i64> {
    SHARED.lock().ok().and_then(|g| g.playing_id)
}

pub fn is_paused() -> bool {
    SHARED.lock().ok().map(|g| g.paused).unwrap_or(false)
}

/// Pause the current sink without clearing the loaded sample or selection.
pub fn pause() {
    if let Ok(mut g) = SHARED.lock() {
        if g.playing_id.is_some() {
            if let Some(sink) = g.sink.as_ref() {
                sink.pause();
            }
            g.paused = true;
        }
    }
}

/// Resume a paused sink. No-op if nothing is loaded.
pub fn resume() {
    if let Ok(mut g) = SHARED.lock() {
        if g.paused {
            if let Some(sink) = g.sink.as_ref() {
                sink.play();
            }
            g.paused = false;
        }
    }
}

pub fn playback_position() -> PlaybackPosition {
    let guard = SHARED.lock().ok();
    match guard {
        Some(g) => {
            let position_secs = g
                .sink
                .as_ref()
                .map(|s| s.get_pos().as_secs_f64())
                .unwrap_or(0.0);
            PlaybackPosition {
                position_secs,
                duration_secs: g.duration_secs,
            }
        }
        None => PlaybackPosition {
            position_secs: 0.0,
            duration_secs: 0.0,
        },
    }
}

pub fn stop() {
    if let Ok(mut g) = SHARED.lock() {
        if let Some(sink) = g.sink.take() {
            sink.stop();
        }
        g.playing_id = None;
        g.duration_secs = 0.0;
        g.paused = false;
    }
}

fn is_aiff_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase()),
        Some(ext) if ext == "aif" || ext == "aiff"
    )
}

/// Rodio's symphonia backend does not expose AIFF; decode via symphonia directly.
fn decode_aiff_to_pcm(path: &Path) -> AppResult<DecodedPcm> {
    use symphonia::core::audio::SampleBuffer;
    use symphonia::core::codecs::DecoderOptions;
    use symphonia::core::formats::FormatOptions;
    use symphonia::core::io::MediaSourceStream;
    use symphonia::core::meta::MetadataOptions;
    use symphonia::core::probe::Hint;

    let src = File::open(path).map_err(|e| AppError(e.to_string()))?;
    let mss = MediaSourceStream::new(Box::new(src), Default::default());
    let mut hint = Hint::new();
    hint.with_extension("aiff");
    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| AppError(e.to_string()))?;

    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| AppError("no default audio track".into()))?
        .clone();
    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| AppError(e.to_string()))?;

    let track_id = track.id;
    let mut pcm: Vec<i16> = Vec::new();
    let mut channels = 1u16;
    let mut sample_rate = 44_100u32;

    while let Ok(packet) = format.next_packet() {
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = decoder
            .decode(&packet)
            .map_err(|e| AppError(e.to_string()))?;
        if pcm.is_empty() {
            channels = decoded.spec().channels.count() as u16;
            sample_rate = track.codec_params.sample_rate.unwrap_or(sample_rate);
        }
        let mut sample_buf = SampleBuffer::<i16>::new(decoded.capacity() as u64, *decoded.spec());
        sample_buf.copy_interleaved_ref(decoded);
        pcm.extend_from_slice(sample_buf.samples());
    }

    if pcm.is_empty() {
        return Err(AppError("empty AIFF decode".into()));
    }

    Ok(DecodedPcm {
        interleaved: pcm,
        channels,
        sample_rate,
    })
}

fn decode_via_rodio(path: &Path) -> AppResult<DecodedPcm> {
    let file = File::open(path).map_err(|e| AppError(e.to_string()))?;
    let decoder = Decoder::new(BufReader::new(file)).map_err(|e| AppError(e.to_string()))?;
    let channels = decoder.channels();
    let sample_rate = decoder.sample_rate();
    let interleaved: Vec<i16> = decoder.collect();
    if interleaved.is_empty() {
        return Err(AppError("empty audio decode".into()));
    }
    Ok(DecodedPcm {
        interleaved,
        channels,
        sample_rate,
    })
}

pub fn decode_file(path: &Path) -> AppResult<DecodedPcm> {
    if is_aiff_path(path) {
        decode_aiff_to_pcm(path)
    } else {
        decode_via_rodio(path)
    }
}

pub(crate) fn mono_samples(pcm: &DecodedPcm) -> Vec<f32> {
    let ch = pcm.channels.max(1) as usize;
    let frames = pcm.interleaved.len() / ch;
    let mut mono = Vec::with_capacity(frames);
    for f in 0..frames {
        let mut sum = 0.0f32;
        for c in 0..ch {
            sum += pcm.interleaved[f * ch + c] as f32 / i16::MAX as f32;
        }
        mono.push(sum / ch as f32);
    }
    mono
}

pub fn compute_waveform_peaks(path: &Path, num_bins: usize) -> AppResult<Vec<f32>> {
    let pcm = decode_file(path)?;
    let mono = mono_samples(&pcm);
    if mono.is_empty() {
        return Ok(vec![]);
    }
    let bins = num_bins.max(1);
    let chunk = (mono.len() + bins - 1) / bins;
    let mut peaks = Vec::with_capacity(bins);
    for i in 0..bins {
        let start = i * chunk;
        let end = ((i + 1) * chunk).min(mono.len());
        if start >= mono.len() {
            peaks.push(0.0);
            continue;
        }
        let mut peak = 0.0f32;
        for s in &mono[start..end] {
            peak = peak.max(s.abs());
        }
        peaks.push(peak);
    }
    let max_peak = peaks.iter().copied().fold(0.0f32, f32::max);
    if max_peak > 1e-9 {
        for p in &mut peaks {
            *p /= max_peak;
        }
    }
    Ok(peaks)
}

pub fn measure_lufs(pcm: &DecodedPcm) -> AppResult<f64> {
    let ch = pcm.channels.max(1) as u32;
    let rate = pcm.sample_rate.max(1);
    let mut ebur = EbuR128::new(ch, rate, Mode::I).map_err(|e| AppError(e.to_string()))?;
    ebur.add_frames_i16(&pcm.interleaved)
        .map_err(|e| AppError(e.to_string()))?;
    let lufs = ebur
        .loudness_global()
        .map_err(|e| AppError(e.to_string()))?;
    Ok(lufs)
}

pub fn normalization_gain(target_lufs: f64, sample_lufs: f64) -> f64 {
    let gain = 10_f64.powf((target_lufs - sample_lufs) / 20.0);
    gain.clamp(GAIN_MIN, GAIN_MAX)
}

fn sample_lufs_cached(sample_id: i64, pcm: &DecodedPcm, cache: &mut HashMap<i64, f64>) -> f64 {
    if let Some(&v) = cache.get(&sample_id) {
        return v;
    }
    let lufs = measure_lufs(pcm).unwrap_or_else(|_| sample_lufs_from_peak(pcm));
    cache.insert(sample_id, lufs);
    lufs
}

/// Rough LUFS substitute when measurement fails (very short clips).
fn sample_lufs_from_peak(pcm: &DecodedPcm) -> f64 {
    let peak = pcm
        .interleaved
        .iter()
        .map(|s| s.abs() as f32)
        .fold(0.0f32, f32::max)
        .max(1.0);
    let rms_approx = (peak as f64 / i16::MAX as f64) * -3.0;
    -20.0 + 20.0 * rms_approx.log10()
}

pub fn ensure_target_lufs(db: &Database) -> AppResult<f64> {
    if let Some(v) = db.get_app_metadata("target_lufs")? {
        if let Ok(parsed) = v.parse::<f64>() {
            if parsed.is_finite() {
                return Ok(parsed);
            }
        }
    }
    let target = calibrate_target_lufs(db)?;
    db.set_app_metadata("target_lufs", &format!("{target:.4}"))?;
    Ok(target)
}

pub fn calibrate_target_lufs(db: &Database) -> AppResult<f64> {
    let paths = db.list_wav_paths_for_lufs_calibration(CALIBRATION_SAMPLE_COUNT)?;
    if paths.is_empty() {
        return Ok(DEFAULT_TARGET_LUFS);
    }
    let mut values = Vec::new();
    for path in paths {
        let Ok(pcm) = decode_file(Path::new(&path)) else {
            continue;
        };
        if pcm.duration_secs() < 0.1 {
            continue;
        }
        if let Ok(lufs) = measure_lufs(&pcm) {
            if lufs.is_finite() && lufs > -80.0 {
                values.push(lufs);
            }
        }
    }
    if values.is_empty() {
        return Ok(DEFAULT_TARGET_LUFS);
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = values.len() / 2;
    Ok(if values.len() % 2 == 0 {
        (values[mid - 1] + values[mid]) / 2.0
    } else {
        values[mid]
    })
}

pub fn play_file(
    sample_id: i64,
    path: &Path,
    target_lufs: f64,
    lufs_cache: &mut HashMap<i64, f64>,
) -> AppResult<()> {
    stop();
    let pcm = decode_file(path)?;
    let duration_secs = pcm.duration_secs();
    let sample_lufs = sample_lufs_cached(sample_id, &pcm, lufs_cache);
    let gain = normalization_gain(target_lufs, sample_lufs) as f32;

    let handle = ensure_output()?;
    let sink = Sink::try_new(&handle).map_err(|e| AppError(e.to_string()))?;
    let source = SamplesBuffer::new(pcm.channels, pcm.sample_rate, pcm.interleaved);
    sink.set_volume(gain);
    sink.append(source);
    sink.play();

    if let Ok(mut g) = SHARED.lock() {
        g.sink = Some(sink);
        g.playing_id = Some(sample_id);
        g.duration_secs = duration_secs;
        g.paused = false;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use rodio::Decoder;
    use std::io::Cursor;
    use std::path::PathBuf;

    /// Smallest valid mono 16-bit PCM WAV (44100 Hz, 1 frame).
    fn minimal_wav_bytes() -> Vec<u8> {
        vec![
            0x52, 0x49, 0x46, 0x46, 0x26, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d,
            0x74, 0x20, 0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x44, 0xac, 0x00, 0x00,
            0x88, 0x58, 0x01, 0x00, 0x02, 0x00, 0x10, 0x00, 0x64, 0x61, 0x74, 0x61, 0x02, 0x00,
            0x00, 0x00, 0x00, 0x00,
        ]
    }

    fn minimal_wav_path() -> PathBuf {
        let dir = std::env::temp_dir();
        let path = dir.join("sg_minimal_test.wav");
        std::fs::write(&path, minimal_wav_bytes()).expect("write temp wav");
        path
    }

    #[test]
    fn decoder_opens_minimal_wav() {
        let cursor = Cursor::new(minimal_wav_bytes());
        Decoder::new(cursor).expect("rodio should decode minimal wav");
    }

    #[test]
    fn decode_aiff_fixture_to_buffer() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("testdata/minimal.aiff");
        assert!(path.is_file(), "run: ffmpeg testdata/minimal.aiff fixture");
        let pcm = super::decode_aiff_to_pcm(&path).expect("decode fixture aiff");
        assert!(!pcm.interleaved.is_empty());
    }

    #[test]
    fn compute_waveform_peaks_normalized() {
        let path = minimal_wav_path();
        let peaks = super::compute_waveform_peaks(&path, 200).expect("peaks");
        assert_eq!(peaks.len(), 200);
        assert!(peaks.iter().all(|&p| (0.0..=1.0).contains(&p)));
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn normalization_gain_identity_at_target() {
        let g = super::normalization_gain(-14.0, -14.0);
        assert!((g - 1.0).abs() < 1e-6);
    }

    #[test]
    fn normalization_gain_clamped() {
        let quiet = super::normalization_gain(-14.0, -40.0);
        assert!(quiet <= super::GAIN_MAX);
        assert!(quiet >= super::GAIN_MIN);
        let loud = super::normalization_gain(-14.0, 0.0);
        assert!(loud >= super::GAIN_MIN);
        assert!(loud <= super::GAIN_MAX);
    }

    #[test]
    fn playback_position_idle() {
        super::stop();
        let pos = super::playback_position();
        assert_eq!(pos.position_secs, 0.0);
    }
}
