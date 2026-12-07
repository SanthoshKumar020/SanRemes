//! Rust port of SanRemes `server/image/edit-run.py` (Pillow sidecar).
//!
//! Same argv (`--input`, `--output`, `--ops`), same ops, same one-JSON-object
//! stdout contract. Pixel math mirrors Pillow 10.2.0, measured, not guessed:
//! RGB->L uses the libjpeg fixed-point weights, `Image.blend` is f32
//! `a + (b - a) * alpha` truncated, SMOOTH copies the 1px border and rounds
//! the interior `(sum + 6) / 13`. See `docs` in the check directory.

use std::env;
use std::fs::File;
use std::io::Write;
use std::process;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::codecs::webp::WebPEncoder;
use image::imageops::{self};
use image::{ExtendedColorType, ImageBuffer, ImageEncoder, Luma, Rgb, Rgba};
use serde_json::Value;

const MAX_DIMENSION: i64 = 4096;
const MAX_OPS: usize = 20;

fn fail(reason: &str) -> ! {
    println!("{{\"ok\": false, \"reason\": {}}}", py_json_str(reason));
    process::exit(0);
}

/// Python `json.dumps` string escaping (ensure_ascii=True, the default).
fn py_json_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{0008}' => out.push_str("\\b"),
            '\u{000C}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c if (c as u32) > 0x7E => {
                let n = c as u32;
                if n > 0xFFFF {
                    let v = n - 0x10000;
                    out.push_str(&format!("\\u{:04x}\\u{:04x}", 0xD800 + (v >> 10), 0xDC00 + (v & 0x3FF)));
                } else {
                    out.push_str(&format!("\\u{:04x}", n));
                }
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// Python `int(value)`: truncates floats, accepts bools and digit strings.
fn py_int(value: &Value) -> Result<i64, String> {
    match value {
        Value::Number(n) => Ok(n.as_f64().unwrap_or(0.0) as i64),
        Value::Bool(b) => Ok(if *b { 1 } else { 0 }),
        Value::String(s) => {
            let t = s.trim().replace('_', "");
            t.parse::<i64>()
                .map_err(|_| format!("invalid literal for int() with base 10: '{}'", s))
        }
        Value::Null => Err("int() argument must be a string, a bytes-like object or a real number, not 'NoneType'".into()),
        _ => Err("int() argument must be a string, a bytes-like object or a real number".into()),
    }
}

fn py_int_key(op: &Value, key: &str) -> Result<i64, String> {
    match op.get(key) {
        Some(v) => py_int(v),
        None => Err(format!("'{}'", key)),
    }
}

/// Python `float(value)`.
fn py_float(value: &Value) -> Result<f64, String> {
    match value {
        Value::Number(n) => Ok(n.as_f64().unwrap_or(0.0)),
        Value::Bool(b) => Ok(if *b { 1.0 } else { 0.0 }),
        Value::String(s) => s
            .trim()
            .parse::<f64>()
            .map_err(|_| format!("could not convert string to float: '{}'", s)),
        Value::Null => Err("float() argument must be a string or a real number, not 'NoneType'".into()),
        _ => Err("float() argument must be a string or a real number".into()),
    }
}

fn py_float_key(op: &Value, key: &str) -> Result<f64, String> {
    match op.get(key) {
        Some(v) => py_float(v),
        None => Err(format!("'{}'", key)),
    }
}

/// Python `round()`: round half to even.
fn py_round(x: f64) -> i64 {
    let f = x.floor();
    let diff = x - f;
    if diff < 0.5 {
        f as i64
    } else if diff > 0.5 {
        (f + 1.0) as i64
    } else {
        let fi = f as i64;
        if fi % 2 == 0 { fi } else { fi + 1 }
    }
}

fn clamp_i64(v: i64, low: i64, high: i64) -> i64 {
    v.max(low).min(high)
}

enum Img {
    Rgb(ImageBuffer<Rgb<u8>, Vec<u8>>),
    Rgba(ImageBuffer<Rgba<u8>, Vec<u8>>),
    Luma(ImageBuffer<Luma<u8>, Vec<u8>>),
}

impl Img {
    fn width(&self) -> u32 {
        match self {
            Img::Rgb(b) => b.width(),
            Img::Rgba(b) => b.width(),
            Img::Luma(b) => b.width(),
        }
    }

    fn height(&self) -> u32 {
        match self {
            Img::Rgb(b) => b.height(),
            Img::Rgba(b) => b.height(),
            Img::Luma(b) => b.height(),
        }
    }

    fn channels(&self) -> usize {
        match self {
            Img::Rgb(_) => 3,
            Img::Rgba(_) => 4,
            Img::Luma(_) => 1,
        }
    }

    fn as_raw(&self) -> &[u8] {
        match self {
            Img::Rgb(b) => b.as_raw(),
            Img::Rgba(b) => b.as_raw(),
            Img::Luma(b) => b.as_raw(),
        }
    }

    fn as_raw_mut(&mut self) -> &mut [u8] {
        match self {
            Img::Rgb(b) => b.as_mut(),
            Img::Rgba(b) => b.as_mut(),
            Img::Luma(b) => b.as_mut(),
        }
    }
}

/// Pillow's RGB->L, verified 0 mismatches over 20,768 probed pixels:
/// `(R*19595 + G*38470 + B*7471 + 32768) >> 16`.
fn rgb_to_l(r: u8, g: u8, b: u8) -> u8 {
    ((r as u32 * 19595 + g as u32 * 38470 + b as u32 * 7471 + 32768) >> 16) as u8
}

/// Pillow `Image.blend`, verified 0 mismatches over 6,400 probed blends:
/// f32 `a + (b - a) * alpha`, truncated toward zero, clamped to [0, 255].
fn blend_pixel(a: u8, b: u8, alpha: f64) -> u8 {
    let af = alpha as f32;
    let v = a as f32 + ((b as i32 - a as i32) as f32) * af;
    (v as i32).clamp(0, 255) as u8
}

/// Converts a decoded image to the working representation, following
/// Pillow's load conversions exactly (measured against Pillow 10.2.0):
/// 8-bit images keep their channels; 16-bit gray loads as mode "I" and
/// `convert("RGB")` clamps each value to [0, 255]; 16-bit RGB/RGBA/LA load
/// with the high byte (`v >> 8`) per channel.
fn load_as_work_image(loaded: image::DynamicImage) -> Img {
    use image::DynamicImage;
    match loaded {
        DynamicImage::ImageLuma16(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                let v = (p[0] as i32).clamp(0, 255) as u8;
                out.put_pixel(x, y, Rgb([v, v, v]));
            }
            Img::Rgb(out)
        }
        DynamicImage::ImageRgb16(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(x, y, Rgb([(p[0] >> 8) as u8, (p[1] >> 8) as u8, (p[2] >> 8) as u8]));
            }
            Img::Rgb(out)
        }
        DynamicImage::ImageRgba16(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgba<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(
                    x,
                    y,
                    Rgba([(p[0] >> 8) as u8, (p[1] >> 8) as u8, (p[2] >> 8) as u8, (p[3] >> 8) as u8]),
                );
            }
            Img::Rgba(out)
        }
        DynamicImage::ImageLumaA16(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgba<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                let l = (p[0] >> 8) as u8;
                out.put_pixel(x, y, Rgba([l, l, l, (p[1] >> 8) as u8]));
            }
            Img::Rgba(out)
        }
        other => {
            if other.color().has_alpha() {
                Img::Rgba(other.to_rgba8())
            } else {
                Img::Rgb(other.to_rgb8())
            }
        }
    }
}

fn parse_args(args: &[String]) -> Result<(String, String, String), i32> {
    let mut input: Option<String> = None;
    let mut output: Option<String> = None;
    let mut ops: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        let arg = &args[i];
        let (name, inline_val): (&str, Option<String>) = match arg.split_once('=') {
            Some((n, v)) if n.starts_with("--") => (n, Some(v.to_string())),
            _ => (arg.as_str(), None),
        };
        let take_value = |i: &mut usize| -> Result<String, i32> {
            if let Some(v) = &inline_val {
                return Ok(v.clone());
            }
            *i += 1;
            args.get(*i).cloned().ok_or_else(|| {
                eprintln!("edit-rs: error: argument {}: expected one argument", name);
                2
            })
        };
        match name {
            "--input" => input = Some(take_value(&mut i)?),
            "--output" => output = Some(take_value(&mut i)?),
            "--ops" => ops = Some(take_value(&mut i)?),
            "-h" | "--help" => {
                println!("usage: edit-rs --input INPUT --output OUTPUT --ops OPS");
                process::exit(0);
            }
            _ => {
                eprintln!("edit-rs: error: unrecognized arguments: {}", arg);
                return Err(2);
            }
        }
        i += 1;
    }
    match (input, output, ops) {
        (Some(input), Some(output), Some(ops)) => Ok((input, output, ops)),
        (None, _, _) => {
            eprintln!("edit-rs: error: the following arguments are required: --input");
            Err(2)
        }
        (_, None, _) => {
            eprintln!("edit-rs: error: the following arguments are required: --output");
            Err(2)
        }
        (_, _, None) => {
            eprintln!("edit-rs: error: the following arguments are required: --ops");
            Err(2)
        }
    }
}

fn main() {
    let argv: Vec<String> = env::args().skip(1).collect();
    let (input, output, ops_json) = match parse_args(&argv) {
        Ok(t) => t,
        Err(code) => process::exit(code),
    };

    let ops_value: Value = match serde_json::from_str(&ops_json) {
        Ok(v) => v,
        Err(_) => fail("The edit steps are not valid JSON."),
    };
    let ops = match ops_value.as_array() {
        Some(a) if !a.is_empty() && a.len() <= MAX_OPS => a,
        _ => fail("Send between 1 and 20 edit steps."),
    };

    if !std::path::Path::new(&input).exists() {
        fail(&format!("Could not open {}: no such file.", input));
    }
    let loaded = match image::open(&input) {
        Ok(img) => img,
        Err(e) => fail(&format!("Editing failed: {}", e)),
    };
    // Pillow: RGBA/LA/PA -> RGBA, everything else -> RGB; 16-bit inputs
    // follow Pillow's own conversions (see load_as_work_image).
    let mut img = load_as_work_image(loaded);

    for op in ops {
        if !op.is_object() {
            fail("Editing failed: each edit step must be an object");
        }
        match apply_op(img, op) {
            Ok(next) => img = next,
            Err(reason) => fail(&format!("Editing failed: {}", reason)),
        }
    }

    if let Err(reason) = save_image(&img, &output) {
        fail(&format!("Editing failed: {}", reason));
    }
    println!(
        "{{\"ok\": true, \"file\": {}, \"width\": {}, \"height\": {}}}",
        py_json_str(&output),
        img.width(),
        img.height()
    );
    let _ = std::io::stdout().flush();
}

fn apply_op(img: Img, op: &Value) -> Result<Img, String> {
    let name_value = op.get("op").ok_or_else(|| "'op'".to_string())?;
    let name = match name_value {
        Value::String(s) => s.clone(),
        Value::Number(n) => return Err(format!("unknown op: {}", n)),
        Value::Bool(b) => return Err(format!("unknown op: {}", if *b { "True" } else { "False" })),
        Value::Null => return Err("unknown op: None".to_string()),
        _ => return Err("unknown op: value".to_string()),
    };
    match name.as_str() {
        "crop" => apply_crop(img, op),
        "resize" => apply_resize(img, op),
        "rotate" => apply_rotate(img, op),
        "flip" => apply_flip(img, op),
        "adjust" => {
            let mut img = img;
            apply_adjust(&mut img, op)?;
            Ok(img)
        }
        "grayscale" => Ok(grayscale(img)),
        "autocontrast" => {
            let mut img = img;
            let cutoff = match op.get("cutoff") {
                Some(v) => py_float(v)?,
                None => 0.0,
            };
            apply_autocontrast(&mut img, cutoff)?;
            Ok(img)
        }
        "filter" => {
            let mut img = img;
            apply_filter(&mut img, op)?;
            Ok(img)
        }
        other => Err(format!("unknown op: {}", other)),
    }
}

fn apply_crop(img: Img, op: &Value) -> Result<Img, String> {
    let w = img.width() as i64;
    let h = img.height() as i64;
    let x = clamp_i64(py_int_key(op, "x")?, 0, w - 1);
    let y = clamp_i64(py_int_key(op, "y")?, 0, h - 1);
    let width = clamp_i64(py_int_key(op, "width")?, 1, w - x);
    let height = clamp_i64(py_int_key(op, "height")?, 1, h - y);
    Ok(match img {
        Img::Rgb(b) => Img::Rgb(imageops::crop_imm(&b, x as u32, y as u32, width as u32, height as u32).to_image()),
        Img::Rgba(b) => Img::Rgba(imageops::crop_imm(&b, x as u32, y as u32, width as u32, height as u32).to_image()),
        Img::Luma(b) => Img::Luma(imageops::crop_imm(&b, x as u32, y as u32, width as u32, height as u32).to_image()),
    })
}

/// Pillow's `MULDIV255` macro (Convert.c): multiply by alpha/255 with the
/// standard round-to-nearest divide-by-255. Used for the RGBA -> RGBa
/// (premultiplied) conversion Pillow applies before resize/transform.
fn muldiv255(v: u8, a: u8) -> u8 {
    let tmp = v as u32 * a as u32 + 128;
    (((tmp >> 8) + tmp) >> 8) as u8
}

/// Pillow `Image.resize` / `Image.transform` convert RGBA -> RGBa before
/// resampling (Image.py) so the filter works on premultiplied values.
fn premultiply_rgba(buf: &mut [u8]) {
    for px in buf.chunks_exact_mut(4) {
        let a = px[3];
        px[0] = muldiv255(px[0], a);
        px[1] = muldiv255(px[1], a);
        px[2] = muldiv255(px[2], a);
    }
}

/// Pillow `RGBa -> RGBA` conversion (Convert.c `rgba2rgbA`): undo the
/// premultiplication after resampling. Alpha 0 or 255 passes through
/// unchanged; otherwise `(255 * v) / alpha` with integer division
/// (truncation) and a clamp to [0, 255].
fn unpremultiply_rgba(buf: &mut [u8]) {
    for px in buf.chunks_exact_mut(4) {
        let a = px[3] as u32;
        if a != 0 && a != 255 {
            for c in 0..3 {
                px[c] = ((255 * px[c] as u32) / a).min(255) as u8;
            }
        }
    }
}

/// Pillow's Lanczos-3 kernel (Resample.c `lanczos_filter`): truncated sinc,
/// defined on [-3, 3) (the -3 bound is inclusive, +3 exclusive; both ends
/// evaluate to 0 anyway since sinc(±3) = 0).
fn lanczos_filter(x: f64) -> f64 {
    if (-3.0..3.0).contains(&x) {
        sinc_filter(x) * sinc_filter(x / 3.0)
    } else {
        0.0
    }
}

fn sinc_filter(x: f64) -> f64 {
    if x == 0.0 {
        1.0
    } else {
        let x = x * std::f64::consts::PI;
        x.sin() / x
    }
}

/// Pillow `precompute_coeffs` (Resample.c): per-output-position tap bounds
/// and Lanczos weights, normalised to sum 1, then quantised to fixed point
/// with PRECISION_BITS = 22 (round-half-away-from-zero). Taps outside the
/// image are clipped away and the surviving weights renormalised (NOT
/// edge-replicated). Returns (bounds, coeffs, ksize) where bounds[i] =
/// (xmin, tap_count) and coeffs is flat, out_size * ksize, row-major.
fn precompute_coeffs(in_size: i64, out_size: i64) -> (Vec<(i64, i64)>, Vec<i32>, usize) {
    const PRECISION_BITS: i32 = 22;
    let scale = in_size as f64 / out_size as f64;
    let filterscale = if scale < 1.0 { 1.0 } else { scale };
    let support = 3.0 * filterscale;
    let ksize = (support.ceil() as usize) * 2 + 1;
    let ss = 1.0 / filterscale;
    let mut bounds = Vec::with_capacity(out_size as usize);
    let mut coeffs = vec![0i32; out_size as usize * ksize];
    for xx in 0..out_size {
        let center = (xx as f64 + 0.5) * scale;
        // C cast truncates toward zero; the clamp to [0, in_size] makes
        // this identical to floor for every value that survives it.
        let xmin = ((center - support + 0.5) as i64).max(0);
        let xmax = ((center + support + 0.5) as i64).min(in_size);
        let count = (xmax - xmin).max(0);
        let mut ww = 0.0f64;
        let mut w = vec![0.0f64; ksize];
        for x in 0..count {
            // Tap position is xmin + x + 0.5 (pixel centre); distance from
            // the output centre, scaled by 1/filterscale for downsampling.
            let d = (x + xmin) as f64 + 0.5 - center;
            let weight = lanczos_filter(d * ss);
            w[x as usize] = weight;
            ww += weight;
        }
        for x in 0..count {
            let mut v = w[x as usize];
            if ww != 0.0 {
                v /= ww;
            }
            // normalize_coeffs_8bpc: round-half-away-from-zero to 2^22.
            let q = if v < 0.0 {
                (v * (1i64 << PRECISION_BITS) as f64 - 0.5).trunc()
            } else {
                (v * (1i64 << PRECISION_BITS) as f64 + 0.5).trunc()
            };
            coeffs[xx as usize * ksize + x as usize] = q as i32;
        }
        bounds.push((xmin, count));
    }
    (bounds, coeffs, ksize)
}

/// One Pillow resample pass (Resample.c `ImagingResampleHorizontal_8bpc` /
/// `ImagingResampleVertical_8bpc`): fixed-point accumulation with the
/// 2^(PRECISION_BITS-1) rounding bias, then `clip8` = arithmetic shift by
/// PRECISION_BITS and a clamp to [0, 255]. `horizontal` selects the axis.
/// `src` is row-major, `src_w` x `src_h`, `channels` per pixel.
fn resample_pass(
    src: &[u8],
    src_w: usize,
    src_h: usize,
    channels: usize,
    out_w: usize,
    out_h: usize,
    horizontal: bool,
) -> Vec<u8> {
    const PRECISION_BITS: i32 = 22;
    let (in_size, out_size) = if horizontal {
        (src_w as i64, out_w as i64)
    } else {
        (src_h as i64, out_h as i64)
    };
    let (bounds, coeffs, ksize) = precompute_coeffs(in_size, out_size);
    let mut out = vec![0u8; out_w * out_h * channels];
    if horizontal {
        for y in 0..out_h {
            for x in 0..out_w {
                let (xmin, count) = bounds[x];
                let k = &coeffs[x * ksize..x * ksize + count as usize];
                for ch in 0..channels {
                    let mut ss: i64 = 1 << (PRECISION_BITS - 1);
                    for (i, &kv) in k.iter().enumerate() {
                        let px = src[(y * src_w + (xmin as usize + i)) * channels + ch] as i64;
                        ss += px * kv as i64;
                    }
                    out[(y * out_w + x) * channels + ch] =
                        ((ss >> PRECISION_BITS).clamp(0, 255)) as u8;
                }
            }
        }
    } else {
        for y in 0..out_h {
            let (ymin, count) = bounds[y];
            let k = &coeffs[y * ksize..y * ksize + count as usize];
            for x in 0..out_w {
                for ch in 0..channels {
                    let mut ss: i64 = 1 << (PRECISION_BITS - 1);
                    for (i, &kv) in k.iter().enumerate() {
                        let px = src[((ymin as usize + i) * src_w + x) * channels + ch] as i64;
                        ss += px * kv as i64;
                    }
                    out[(y * out_w + x) * channels + ch] =
                        ((ss >> PRECISION_BITS).clamp(0, 255)) as u8;
                }
            }
        }
    }
    out
}

/// Pillow `ImagingResample` (Resample.c): two-pass LANCZOS resize with a
/// u8 intermediate between the horizontal and vertical passes. That
/// intermediate rounding+clamping is load-bearing: negative Lanczos lobes
/// are clipped to 0 there, so the vertical pass can never turn them back
/// positive. Each pass is skipped when that axis is unchanged
/// (`need_horizontal` / `need_vertical`).
fn resize_pillow(img: &Img, width: usize, height: usize) -> Img {
    let (iw, ih) = (img.width() as usize, img.height() as usize);
    let channels = img.channels();
    let src = img.as_raw();
    let mut cur: Vec<u8> = src.to_vec();
    let mut cur_w = iw;
    let mut cur_h = ih;
    if width != iw {
        cur = resample_pass(&cur, cur_w, cur_h, channels, width, cur_h, true);
        cur_w = width;
    }
    if height != ih {
        cur = resample_pass(&cur, cur_w, cur_h, channels, cur_w, height, false);
        cur_h = height;
    }
    let _ = cur_h;
    match channels {
        3 => Img::Rgb(ImageBuffer::from_raw(width as u32, height as u32, cur).expect("resize output buffer")),
        4 => Img::Rgba(ImageBuffer::from_raw(width as u32, height as u32, cur).expect("resize output buffer")),
        _ => Img::Luma(ImageBuffer::from_raw(width as u32, height as u32, cur).expect("resize output buffer")),
    }
}

fn apply_resize(img: Img, op: &Value) -> Result<Img, String> {
    let (width, height) = if let Some(scale_value) = op.get("scale") {
        let scale = py_float(scale_value)?;
        if scale <= 0.0 {
            return Err("resize scale must be above 0".into());
        }
        // Pillow rounds the scaled size half-to-even.
        (
            py_round(img.width() as f64 * scale).max(1),
            py_round(img.height() as f64 * scale).max(1),
        )
    } else {
        (py_int_key(op, "width")?, py_int_key(op, "height")?)
    };
    if width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION {
        return Err(format!("resize dimensions must be between 1 and {}", MAX_DIMENSION));
    }
    // Pillow's Image.resize returns a plain copy when the size is unchanged
    // (no premultiply round-trip either).
    if width as u32 == img.width() && height as u32 == img.height() {
        return Ok(img);
    }
    Ok(match img {
        Img::Rgb(_) => resize_pillow(&img, width as usize, height as usize),
        Img::Luma(_) => resize_pillow(&img, width as usize, height as usize),
        Img::Rgba(_) => {
            let mut premult = img;
            if let Img::Rgba(ref mut b) = premult {
                premultiply_rgba(b.as_mut());
            }
            let mut out = resize_pillow(&premult, width as usize, height as usize);
            if let Img::Rgba(ref mut b) = out {
                unpremultiply_rgba(b.as_mut());
            }
            out
        }
    })
}

fn apply_rotate(img: Img, op: &Value) -> Result<Img, String> {
    let degrees = py_float_key(op, "degrees")?;
    // Python float modulo: result in [0, 360).
    let degrees = ((degrees % 360.0) + 360.0) % 360.0;
    if degrees == 90.0 {
        // Pillow ROTATE_270 == image crate rotate90 (both 90 degrees clockwise).
        return Ok(match img {
            Img::Rgb(b) => Img::Rgb(imageops::rotate90(&b)),
            Img::Rgba(b) => Img::Rgba(imageops::rotate90(&b)),
            Img::Luma(b) => Img::Luma(imageops::rotate90(&b)),
        });
    }
    if degrees == 180.0 {
        return Ok(match img {
            Img::Rgb(b) => Img::Rgb(imageops::rotate180(&b)),
            Img::Rgba(b) => Img::Rgba(imageops::rotate180(&b)),
            Img::Luma(b) => Img::Luma(imageops::rotate180(&b)),
        });
    }
    if degrees == 270.0 {
        // Pillow ROTATE_90 == image crate rotate270 (both 90 degrees counter-clockwise).
        return Ok(match img {
            Img::Rgb(b) => Img::Rgb(imageops::rotate270(&b)),
            Img::Rgba(b) => Img::Rgba(imageops::rotate270(&b)),
            Img::Luma(b) => Img::Luma(imageops::rotate270(&b)),
        });
    }
    if degrees == 0.0 {
        return Ok(img);
    }
    // Pillow's rotate -> transform converts RGBA -> RGBa (premultiplied)
    // before the bicubic resample and back afterwards (Image.py). The
    // exact 90/180/270 transpose paths above skip resampling, so they
    // skip this too.
    if let Img::Rgba(_) = img {
        let mut premult = img;
        if let Img::Rgba(ref mut b) = premult {
            premultiply_rgba(b.as_mut());
        }
        let mut out = rotate_arbitrary(premult, degrees);
        if let Img::Rgba(ref mut b) = out {
            unpremultiply_rgba(b.as_mut());
        }
        return Ok(out);
    }
    Ok(rotate_arbitrary(img, degrees))
}

/// Pillow's bicubic interpolation macro (Geometry.c `BICUBIC`): evaluated
/// in exactly this form (row values first, then the column), because the
/// summation order decides the last-bit rounding that the final truncation
/// is sensitive to.
fn bicubic_interp(v1: f64, v2: f64, v3: f64, v4: f64, d: f64) -> f64 {
    let p1 = v2;
    let p2 = -v1 + v3;
    let p3 = 2.0 * (v1 - v2) + v3 - v4;
    let p4 = -v1 + v2 - v3 + v4;
    p1 + d * (p2 + d * (p3 + d * p4))
}

/// Replicates Pillow `Image.rotate(-degrees, expand=True, resample=BICUBIC)`,
/// including its exact affine matrix, expand-size rule and center (w/2, h/2).
fn rotate_arbitrary(img: Img, degrees: f64) -> Img {
    // Inside Pillow rotate(): angle = (-degrees) % 360, then theta = -radians(angle).
    // Pillow's rotate() builds the matrix from round(cos, 15) /
    // round(sin, 15) (Image.py). The rounding matters: the bicubic filter
    // reproduces linear ramps exactly, so rotated ramp pixels land exactly
    // on integers, and a 1e-16 matrix difference flips the truncation.
    let angle = ((-degrees % 360.0) + 360.0) % 360.0;
    let theta = -angle.to_radians();
    let round15 = |v: f64| (v * 1e15).round() / 1e15;
    let (a, b) = (round15(theta.cos()), round15(theta.sin()));
    let (d, e) = (round15(-theta.sin()), round15(theta.cos()));
    let (w, h) = (img.width() as f64, img.height() as f64);
    let (cx, cy) = (w / 2.0, h / 2.0);
    let mut c = a * -cx + b * -cy + cx;
    let mut f = d * -cx + e * -cy + cy;
    // Expand: transform the four corners, ceil(max) - floor(min).
    let mut xs = Vec::with_capacity(4);
    let mut ys = Vec::with_capacity(4);
    for (x, y) in [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)] {
        xs.push(a * x + b * y + c);
        ys.push(d * x + e * y + f);
    }
    let nw = (xs.iter().cloned().fold(f64::NEG_INFINITY, f64::max).ceil()
        - xs.iter().cloned().fold(f64::INFINITY, f64::min).floor()) as u32;
    let nh = (ys.iter().cloned().fold(f64::NEG_INFINITY, f64::max).ceil()
        - ys.iter().cloned().fold(f64::INFINITY, f64::min).floor()) as u32;
    let tx = -((nw as f64 - w) / 2.0);
    let ty = -((nh as f64 - h) / 2.0);
    c = a * tx + b * ty + c;
    f = d * tx + e * ty + f;

    let channels = img.channels();
    let (iw, ih) = (img.width() as usize, img.height() as usize);
    let src = img.as_raw().to_vec();
    let mut out = vec![0u8; nw as usize * nh as usize * channels];
    for y in 0..nh as usize {
        for x in 0..nw as usize {
            // Pillow's transform samples the matrix at the destination pixel
            // centre (x + 0.5, y + 0.5) and subtracts 0.5 back: the matrix
            // itself is built in pixel-index coordinates, so the effective
            // source coordinate is a*(x+0.5) + b*(y+0.5) + c - 0.5. Without
            // this the rotated image is shifted by up to half a pixel (the
            // centre pixel of a 3x3 impulse lands split across two pixels).
            let sx = a * (x as f64 + 0.5) + b * (y as f64 + 0.5) + c - 0.5;
            let sy = d * (x as f64 + 0.5) + e * (y as f64 + 0.5) + f - 0.5;
            let x0 = sx.floor() as i64;
            let y0 = sy.floor() as i64;
            let dx = sx - x0 as f64;
            let dy = sy - y0 as f64;
            // Pillow's transform emits the fill colour when the nearest
            // source pixel is outside the image; otherwise out-of-bounds
            // taps take the edge pixel (verified against Pillow's own
            // transform: the flip happens at sx = -0.5, and a bright edge
            // pixel contributes 127 through a half-pixel shift).
            let nearest_x = (sx + 0.5).floor() as i64;
            let nearest_y = (sy + 0.5).floor() as i64;
            if nearest_x < 0
                || nearest_x >= iw as i64
                || nearest_y < 0
                || nearest_y >= ih as i64
            {
                continue;
            }
            for ch in 0..channels {
                // Pillow's BICUBIC_BODY: interpolate horizontally within
                // each of the four rows (taps clamped to the edge), then
                // interpolate those four row values vertically. Rows
                // outside the image reuse the nearest edge row (Pillow's
                // YCLIP for the first row and v2=v1/v3=v2/v4=v3 fallbacks
                // for the rest are the same thing).
                let mut row_vals = [0.0f64; 4];
                for j in 0..4usize {
                    let py = (y0 - 1 + j as i64).clamp(0, ih as i64 - 1) as usize;
                    let mut taps = [0.0f64; 4];
                    for i in 0..4usize {
                        let px = x0 - 1 + i as i64;
                        let cx = px.clamp(0, iw as i64 - 1) as usize;
                        taps[i] = src[(py * iw + cx) * channels + ch] as f64;
                    }
                    row_vals[j] = bicubic_interp(taps[0], taps[1], taps[2], taps[3], dx);
                }
                let sum = bicubic_interp(row_vals[0], row_vals[1], row_vals[2], row_vals[3], dy);
                // Pillow's transform truncates the resampled value (verified:
                // a true value of 75.7 comes out as 75, not 76).
                out[(y * nw as usize + x) * channels + ch] = (sum as i32).clamp(0, 255) as u8;
            }
        }
    }
    match channels {
        3 => Img::Rgb(ImageBuffer::from_raw(nw, nh, out).expect("rotate output buffer")),
        4 => Img::Rgba(ImageBuffer::from_raw(nw, nh, out).expect("rotate output buffer")),
        _ => Img::Luma(ImageBuffer::from_raw(nw, nh, out).expect("rotate output buffer")),
    }
}

fn apply_flip(img: Img, op: &Value) -> Result<Img, String> {
    let direction = match op.get("direction").and_then(|v| v.as_str()) {
        Some(d) => d,
        None => return Err("flip direction must be horizontal or vertical".into()),
    };
    match direction {
        "horizontal" => Ok(match img {
            Img::Rgb(b) => Img::Rgb(imageops::flip_horizontal(&b)),
            Img::Rgba(b) => Img::Rgba(imageops::flip_horizontal(&b)),
            Img::Luma(b) => Img::Luma(imageops::flip_horizontal(&b)),
        }),
        "vertical" => Ok(match img {
            Img::Rgb(b) => Img::Rgb(imageops::flip_vertical(&b)),
            Img::Rgba(b) => Img::Rgba(imageops::flip_vertical(&b)),
            Img::Luma(b) => Img::Luma(imageops::flip_vertical(&b)),
        }),
        _ => Err("flip direction must be horizontal or vertical".into()),
    }
}

fn apply_adjust(img: &mut Img, op: &Value) -> Result<(), String> {
    if let Some(v) = op.get("brightness") {
        adjust_brightness(img, py_float(v)?);
    }
    if let Some(v) = op.get("contrast") {
        adjust_contrast(img, py_float(v)?);
    }
    if let Some(v) = op.get("saturation") {
        adjust_saturation(img, py_float(v)?);
    }
    if let Some(v) = op.get("sharpness") {
        adjust_sharpness(img, py_float(v)?);
    }
    Ok(())
}

/// Pillow Brightness: blend against black, alpha untouched.
fn adjust_brightness(img: &mut Img, factor: f64) {
    let channels = img.channels();
    let data = img.as_raw_mut();
    let rgb_channels = if channels == 1 { 1 } else { 3 };
    for px in data.chunks_exact_mut(channels) {
        for ch in 0..rgb_channels {
            px[ch] = blend_pixel(0, px[ch], factor);
        }
    }
}

/// Pillow Contrast: blend against the solid mean-gray image. The mean is the
/// rounded average of the image's L values (`int(mean + 0.5)`).
fn adjust_contrast(img: &mut Img, factor: f64) {
    let channels = img.channels();
    let (w, h) = (img.width() as usize, img.height() as usize);
    let data = img.as_raw();
    let mut sum: u64 = 0;
    let n = (w * h) as u64;
    match channels {
        1 => {
            for &v in data.iter() {
                sum += v as u64;
            }
        }
        _ => {
            for px in data.chunks_exact(channels) {
                sum += rgb_to_l(px[0], px[1], px[2]) as u64;
            }
        }
    }
    let mean = ((sum as f64 / n as f64) + 0.5) as i64;
    let mean = mean.clamp(0, 255) as u8;
    let data = img.as_raw_mut();
    let rgb_channels = if channels == 1 { 1 } else { 3 };
    for px in data.chunks_exact_mut(channels) {
        for ch in 0..rgb_channels {
            px[ch] = blend_pixel(mean, px[ch], factor);
        }
    }
}

/// Pillow Color: blend against the per-pixel gray (L replicated), alpha untouched.
fn adjust_saturation(img: &mut Img, factor: f64) {
    let channels = img.channels();
    if channels == 1 {
        return; // degenerate == image for L, so the blend is the identity.
    }
    let data = img.as_raw_mut();
    for px in data.chunks_exact_mut(channels) {
        let l = rgb_to_l(px[0], px[1], px[2]);
        for ch in 0..3 {
            px[ch] = blend_pixel(l, px[ch], factor);
        }
    }
}

/// Pillow Sharpness: blend against the SMOOTH-filtered image, alpha restored.
fn adjust_sharpness(img: &mut Img, factor: f64) {
    let channels = img.channels();
    let (w, h) = (img.width() as usize, img.height() as usize);
    let smooth = smooth_image(img.as_raw(), w, h, channels);
    let data = img.as_raw_mut();
    let rgb_channels = if channels == 1 { 1 } else { 3 };
    for (i, px) in data.chunks_exact_mut(channels).enumerate() {
        for ch in 0..rgb_channels {
            px[ch] = blend_pixel(smooth[i * channels + ch], px[ch], factor);
        }
    }
}

/// Pillow `ImageFilter.SMOOTH` (3x3, divisor 13): the 1px border is copied
/// unchanged; interior pixels are `(sum + 6) / 13`. Verified 0 mismatches
/// over 862 probed pixels.
fn smooth_image(data: &[u8], w: usize, h: usize, channels: usize) -> Vec<u8> {
    let mut out = data.to_vec();
    if w < 3 || h < 3 {
        return out;
    }
    for y in 1..h - 1 {
        for x in 1..w - 1 {
            for ch in 0..channels {
                let mut sum: u32 = 0;
                for dy in -1i32..=1 {
                    for dx in -1i32..=1 {
                        let k = if dx == 0 && dy == 0 { 5 } else { 1 };
                        let row = (y as i32 + dy) as usize;
                        let col = (x as i32 + dx) as usize;
                        sum += k * data[(row * w + col) * channels + ch] as u32;
                    }
                }
                out[(y * w + x) * channels + ch] = ((sum + 6) / 13) as u8;
            }
        }
    }
    out
}

fn grayscale(img: Img) -> Img {
    match img {
        Img::Luma(_) => img,
        Img::Rgb(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Luma<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(x, y, Luma([rgb_to_l(p[0], p[1], p[2])]));
            }
            Img::Luma(out)
        }
        Img::Rgba(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Luma<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(x, y, Luma([rgb_to_l(p[0], p[1], p[2])]));
            }
            Img::Luma(out)
        }
    }
}

/// Pillow `ImageOps.autocontrast`, per channel, with the same cutoff loop and
/// the same `int(ix * scale + offset)` truncation in the LUT. Pillow's
/// `_lut` only supports modes P/L/RGB and raises
/// `OSError("not supported for mode RGBA")` for RGBA (the loader turns LA
/// into RGBA, so RGBA is the only unsupported mode that can reach here).
fn apply_autocontrast(img: &mut Img, cutoff: f64) -> Result<(), String> {
    if let Img::Rgba(_) = img {
        return Err("not supported for mode RGBA".into());
    }
    let channels = img.channels();
    let (w, h) = (img.width() as usize, img.height() as usize);
    let n = (w * h) as f64;
    let data = img.as_raw_mut();
    for ch in 0..channels {
        let mut hist = [0f64; 256];
        for px in data.chunks_exact(channels) {
            hist[px[ch] as usize] += 1.0;
        }
        if cutoff != 0.0 {
            let mut cut = (n * cutoff / 100.0).floor();
            for lo in 0..256 {
                if cut > hist[lo] {
                    cut -= hist[lo];
                    hist[lo] = 0.0;
                } else {
                    hist[lo] -= cut;
                    cut = 0.0;
                }
                if cut <= 0.0 {
                    break;
                }
            }
            let mut cut = (n * cutoff / 100.0).floor();
            for hi in (0..256).rev() {
                if cut > hist[hi] {
                    cut -= hist[hi];
                    hist[hi] = 0.0;
                } else {
                    hist[hi] -= cut;
                    cut = 0.0;
                }
                if cut <= 0.0 {
                    break;
                }
            }
        }
        let mut lo = 255usize;
        for i in 0..256 {
            if hist[i] > 0.0 {
                lo = i;
                break;
            }
        }
        let mut hi = 0usize;
        for i in (0..256).rev() {
            if hist[i] > 0.0 {
                hi = i;
                break;
            }
        }
        let lut: [u8; 256] = if hi <= lo {
            let mut lut = [0u8; 256];
            for (i, v) in lut.iter_mut().enumerate() {
                *v = i as u8;
            }
            lut
        } else {
            let scale = 255.0 / (hi - lo) as f64;
            let offset = -(lo as f64) * scale;
            let mut lut = [0u8; 256];
            for (ix, v) in lut.iter_mut().enumerate() {
                let mapped = (ix as f64 * scale + offset) as i32;
                *v = mapped.clamp(0, 255) as u8;
            }
            lut
        };
        for px in data.chunks_exact_mut(channels) {
            px[ch] = lut[px[ch] as usize];
        }
    }
    Ok(())
}

fn apply_filter(img: &mut Img, op: &Value) -> Result<(), String> {
    let name_value = op.get("name").ok_or_else(|| "'name'".to_string())?;
    let name = match name_value.as_str() {
        Some(s) => s.to_string(),
        None => {
            return Err(format!(
                "unknown filter: {}",
                match name_value {
                    Value::Number(n) => n.to_string(),
                    Value::Bool(b) => b.to_string(),
                    Value::Null => "None".to_string(),
                    _ => "value".to_string(),
                }
            ))
        }
    };
    match name.as_str() {
        "warm" | "cool" => {
            // Pillow converts an L image to RGB before the point step, so
            // warm/cool never fails on grayscale input.
            if matches!(img, Img::Luma(_)) {
                *img = Img::Rgb(to_rgb(img));
            }
            let (r_factor, b_factor) = if name == "warm" { (1.08, 0.92) } else { (0.92, 1.08) };
            let channels = img.channels();
            let data = img.as_raw_mut();
            for px in data.chunks_exact_mut(channels) {
                px[0] = ((px[0] as f64 * r_factor) as i32).clamp(0, 255) as u8;
                px[2] = ((px[2] as f64 * b_factor) as i32).clamp(0, 255) as u8;
            }
            adjust_saturation(img, if name == "warm" { 1.1 } else { 1.05 });
            Ok(())
        }
        "vivid" => {
            adjust_saturation(img, 1.4);
            adjust_contrast(img, 1.15);
            Ok(())
        }
        "noir" => {
            let next = grayscale(std::mem::replace(img, Img::Luma(ImageBuffer::new(1, 1))));
            *img = next;
            adjust_contrast(img, 1.25);
            Ok(())
        }
        "sepia" => {
            let next = grayscale(std::mem::replace(img, Img::Luma(ImageBuffer::new(1, 1))));
            *img = colorize(next);
            Ok(())
        }
        other => Err(format!("unknown filter: {}", other)),
    }
}

/// Pillow `ImageOps.colorize` for the sepia preset: black #1a120b, white
/// #f5e6c8, two-color mapping with integer floor division.
fn colorize(img: Img) -> Img {
    let luma = match img {
        Img::Luma(b) => b,
        _ => unreachable!("colorize is only called on a grayscale image"),
    };
    let (w, h) = luma.dimensions();
    let black = (26i32, 18i32, 11i32);
    let white = (245i32, 230i32, 200i32);
    let mut lut = [[0u8; 256]; 3];
    for c in 0..3 {
        let (bk, wh) = match c {
            0 => (black.0, white.0),
            1 => (black.1, white.1),
            _ => (black.2, white.2),
        };
        for i in 0..256 {
            lut[c][i] = (bk + (i as i32 * (wh - bk)).div_euclid(255)) as u8;
        }
    }
    let mut out: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::new(w, h);
    for (x, y, p) in luma.enumerate_pixels() {
        let l = p[0] as usize;
        out.put_pixel(x, y, Rgb([lut[0][l], lut[1][l], lut[2][l]]));
    }
    Img::Rgb(out)
}

fn to_rgb(img: &Img) -> ImageBuffer<Rgb<u8>, Vec<u8>> {
    match img {
        Img::Rgb(b) => b.clone(),
        Img::Rgba(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(x, y, Rgb([p[0], p[1], p[2]]));
            }
            out
        }
        Img::Luma(b) => {
            let (w, h) = b.dimensions();
            let mut out: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, p) in b.enumerate_pixels() {
                out.put_pixel(x, y, Rgb([p[0], p[0], p[0]]));
            }
            out
        }
    }
}

fn save_image(img: &Img, output: &str) -> Result<(), String> {
    let ext = if output.contains('.') {
        output.rsplit('.').next().unwrap_or("").to_lowercase()
    } else {
        "png".to_string()
    };
    let file = File::create(output).map_err(|e| e.to_string())?;
    let (w, h) = (img.width(), img.height());
    match ext.as_str() {
        "jpg" | "jpeg" => {
            let rgb = to_rgb(img);
            let enc = JpegEncoder::new_with_quality(file, 92);
            enc.write_image(rgb.as_raw(), w, h, ExtendedColorType::Rgb8)
                .map_err(|e| e.to_string())
        }
        "webp" => {
            // Pillow saves lossy WebP at quality 90, but the `image` crate
            // (0.25) only encodes lossless WebP, so this writes lossless
            // instead: a valid WebP that decodes to the exact edited pixels.
            let rgb = to_rgb(img);
            let enc = WebPEncoder::new_lossless(file);
            enc.write_image(rgb.as_raw(), w, h, ExtendedColorType::Rgb8)
                .map_err(|e| e.to_string())
        }
        _ => {
            let (data, color) = match img {
                Img::Rgb(b) => (b.as_raw().as_slice(), ExtendedColorType::Rgb8),
                Img::Rgba(b) => (b.as_raw().as_slice(), ExtendedColorType::Rgba8),
                Img::Luma(b) => (b.as_raw().as_slice(), ExtendedColorType::L8),
            };
            let enc = PngEncoder::new(file);
            enc.write_image(data, w, h, color).map_err(|e| e.to_string())
        }
    }
}
