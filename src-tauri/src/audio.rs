use crate::error::{AppError, AppResult};
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
use std::cell::RefCell;
use std::fs::File;
use std::io::BufReader;
use std::path::Path;

#[derive(Default)]
struct AudioInner {
    _stream: Option<OutputStream>,
    handle: Option<OutputStreamHandle>,
    sink: Option<Sink>,
    playing_id: Option<i64>,
}

thread_local! {
    static AUDIO: RefCell<AudioInner> = RefCell::new(AudioInner::default());
}

fn with_audio<F, T>(f: F) -> AppResult<T>
where
    F: FnOnce(&mut AudioInner) -> AppResult<T>,
{
    AUDIO.with(|cell| f(&mut cell.borrow_mut()))
}

pub fn playing_id() -> Option<i64> {
    AUDIO.with(|cell| cell.borrow().playing_id)
}

pub fn stop() {
    let _ = with_audio(|inner| {
        if let Some(sink) = inner.sink.take() {
            sink.stop();
        }
        inner.playing_id = None;
        Ok(())
    });
}

pub fn play_file(sample_id: i64, path: &Path) -> AppResult<()> {
    with_audio(|inner| {
        if let Some(sink) = inner.sink.take() {
            sink.stop();
        }
        if inner.handle.is_none() {
            let (stream, handle) =
                OutputStream::try_default().map_err(|e| AppError(e.to_string()))?;
            inner._stream = Some(stream);
            inner.handle = Some(handle);
        }
        let handle = inner
            .handle
            .as_ref()
            .ok_or_else(|| AppError("no audio output".into()))?;
        let file = File::open(path)?;
        let source = Decoder::new(BufReader::new(file)).map_err(|e| AppError(e.to_string()))?;
        let sink = Sink::try_new(handle).map_err(|e| AppError(e.to_string()))?;
        sink.append(source);
        sink.play();
        inner.sink = Some(sink);
        inner.playing_id = Some(sample_id);
        Ok(())
    })
}
