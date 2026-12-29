use crate::error::{AppError, AppResult};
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

pub fn play_file(sample_id: i64, path: &Path) -> AppResult<()> {
    stop();
    let handle = ensure_output()?;
    let file = File::open(path)?;
    let source = Decoder::new(BufReader::new(file)).map_err(|e| AppError(e.to_string()))?;
    let sink = Sink::try_new(&handle).map_err(|e| AppError(e.to_string()))?;
    sink.append(source);
    sink.play();

    if let Ok(mut g) = SHARED.lock() {
        g.sink = Some(sink);
        g.playing_id = Some(sample_id);
    }
    Ok(())
}