//! Dev HTTP sidecar: same AppState as the desktop app, for Puppeteer + sg.mjs.

use samplegraph_lib::dev_api;
use samplegraph_lib::state::AppState;
use serde_json::json;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};

fn main() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let state = Arc::new(Mutex::new(AppState::new().unwrap_or_else(|e| {
        eprintln!("sg-cli failed to open AppState: {}", e.0);
        std::process::exit(1);
    })));
    let port = samplegraph_lib::config::cli_dev_port();
    let addr = format!("127.0.0.1:{port}");
    let listener = TcpListener::bind(&addr).unwrap_or_else(|e| {
        eprintln!("sg-cli cannot bind {addr}: {e}");
        std::process::exit(1);
    });
    log::info!("sg-cli listening on http://{addr}");
    for stream in listener.incoming().flatten() {
        let state = Arc::clone(&state);
        std::thread::spawn(move || {
            if let Err(e) = handle_connection(state, stream) {
                log::warn!("request error: {e}");
            }
        });
    }
}

fn handle_connection(state: Arc<Mutex<AppState>>, mut stream: TcpStream) -> Result<(), String> {
    let (method, path, body) = read_request(&mut stream)?;
    if method == "OPTIONS" {
        write_response(&mut stream, 204, "text/plain", b"")?;
        return Ok(());
    }
    if path == "/health" && method == "GET" {
        write_response(&mut stream, 200, "application/json", br#"{"ok":true}"#)?;
        return Ok(());
    }
    if path == "/api/invoke" && method == "POST" {
        let payload: serde_json::Value =
            serde_json::from_str(&body).map_err(|e| format!("bad json: {e}"))?;
        let cmd = payload
            .get("cmd")
            .and_then(|v| v.as_str())
            .ok_or("cmd required")?;
        let args = payload.get("args").cloned().unwrap_or(json!({}));
        let mut guard = state.lock().map_err(|_| "lock poisoned".to_string())?;
        match dev_api::invoke(&mut guard, cmd, args) {
            Ok(result) => {
                let out = json!({ "ok": true, "result": result });
                let bytes = serde_json::to_vec(&out).map_err(|e| e.to_string())?;
                write_response(&mut stream, 200, "application/json", &bytes)?;
            }
            Err(err) => {
                let out = json!({ "ok": false, "error": err });
                let bytes = serde_json::to_vec(&out).map_err(|e| e.to_string())?;
                write_response(&mut stream, 400, "application/json", &bytes)?;
            }
        }
        return Ok(());
    }
    write_response(
        &mut stream,
        404,
        "application/json",
        br#"{"error":"not found"}"#,
    )?;
    Ok(())
}

fn read_request(stream: &mut TcpStream) -> Result<(String, String, String), String> {
    let mut buf = [0u8; 8192];
    let n = stream.read(&mut buf).map_err(|e| e.to_string())?;
    let raw = std::str::from_utf8(&buf[..n]).map_err(|e| e.to_string())?;
    let mut lines = raw.split("\r\n");
    let request_line = lines.next().ok_or("empty request")?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().ok_or("no method")?.to_string();
    let path = parts.next().ok_or("no path")?.to_string();
    let mut content_length = 0usize;
    for line in lines.by_ref() {
        if line.is_empty() {
            break;
        }
        if let Some(rest) = line.strip_prefix("Content-Length:") {
            content_length = rest.trim().parse().unwrap_or(0);
        }
    }
    let body_start = raw.find("\r\n\r\n").map(|i| i + 4).unwrap_or(n);
    let mut body = raw[body_start..].to_string();
    if body.len() < content_length && n == buf.len() {
        let mut extra = vec![0u8; content_length - body.len()];
        stream.read_exact(&mut extra).ok();
        body.push_str(&String::from_utf8_lossy(&extra));
    }
    Ok((method, path, body))
}

fn write_response(
    stream: &mut TcpStream,
    status: u16,
    content_type: &str,
    body: &[u8],
) -> Result<(), String> {
    let status_text = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        _ => "Unknown",
    };
    let header = format!(
        "HTTP/1.1 {status} {status_text}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream
        .write_all(header.as_bytes())
        .map_err(|e| e.to_string())?;
    stream.write_all(body).map_err(|e| e.to_string())?;
    Ok(())
}
