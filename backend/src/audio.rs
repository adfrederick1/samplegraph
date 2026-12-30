use crate::error::{AppError, AppResult};
use rodio::buffer::SamplesBuffer;
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
use std::cell::RefCell;
use std::fs::File;
use std::io::BufReader;
use std::path::Path;
use std::sync::Mutex;

/// Shared playback state visible from any thread.
struct SharedPlayback {
    sink: Option<Sink>,
    playing_id: Option<i64>,
}

static SHARED: Mutex<SharedPlayback> = Mutex::new(SharedPlayback {
    sink: None,
    playing_id: None,
});

/// Per-thread audio output (OutputStream is !Send).
struct ThreadOutput {
    _stream: OutputStream,
    handle: OutputStreamHandle,
}

thread_local! {
    static OUTPUT: RefCell<Option<ThreadOutput>> = const { RefCell::new(None) };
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

pub fn stop() {
    if let Ok(mut g) = SHARED.lock() {
        if let Some(sink) = g.sink.take() {
            sink.stop();
        }
        g.playing_id = None;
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
fn decode_aiff_to_buffer(path: &Path) -> AppResult<SamplesBuffer<i16>> {
    use symphonia::core::audio::{SampleBuffer, SignalSpec};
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
    let mut spec: Option<SignalSpec> = None;

    while let Ok(packet) = format.next_packet() {
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = decoder
            .decode(&packet)
            .map_err(|e| AppError(e.to_string()))?;
        if spec.is_none() {
            spec = Some(*decoded.spec());
            channels = decoded.spec().channels.count() as u16;
            sample_rate = track
                .codec_params
                .sample_rate
                .unwrap_or(sample_rate);
        }
        let mut sample_buf =
            SampleBuffer::<i16>::new(decoded.capacity() as u64, *decoded.spec());
        sample_buf.copy_interleaved_ref(decoded);
        pcm.extend_from_slice(sample_buf.samples());
    }

    if pcm.is_empty() {
        return Err(AppError("empty AIFF decode".into()));
    }

    Ok(SamplesBuffer::new(channels, sample_rate, pcm))
}

pub fn play_file(sample_id: i64, path: &Path) -> AppResult<()> {
    stop();
    let handle = ensure_output()?;
    let sink = Sink::try_new(&handle).map_err(|e| AppError(e.to_string()))?;

    if is_aiff_path(path) {
        let source = decode_aiff_to_buffer(path)?;
        sink.append(source);
    } else {
        let file = File::open(path)?;
        let source = Decoder::new(BufReader::new(file)).map_err(|e| AppError(e.to_string()))?;
        sink.append(source);
    }
    sink.play();

    if let Ok(mut g) = SHARED.lock() {
        g.sink = Some(sink);
        g.playing_id = Some(sample_id);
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

    #[test]
    fn decoder_opens_minimal_wav() {
        let cursor = Cursor::new(minimal_wav_bytes());
        Decoder::new(cursor).expect("rodio should decode minimal wav");
    }

    #[test]
    fn decode_aiff_fixture_to_buffer() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("testdata/minimal.aiff");
        assert!(path.is_file(), "run: ffmpeg testdata/minimal.aiff fixture");
        let mut buf = super::decode_aiff_to_buffer(&path).expect("decode fixture aiff");
        assert!(buf.next().is_some());
    }
}