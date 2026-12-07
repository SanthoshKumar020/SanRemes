# edit-rs

Rust port of the image edit sidecar (`server/image/edit-run.py`): the same
crop, resize, rotate, flip, adjust, grayscale, autocontrast and named-filter
ops, the same `--input` / `--output` / `--ops` argv, the same one-JSON-object
stdout contract. Resize and rotate reimplement Pillow 10.2.0's C sampling so
decoded PNG pixels match the Python runner exactly; see the comments in
`src/main.rs` for where the two still differ (JPEG/WebP encoders).

Build it:

```sh
cargo build --release --manifest-path rust/edit-rs/Cargo.toml
```

The Windows packaging workflow builds it and `scripts/bundle-server.mjs`
copies the binary beside the bundled server when it exists. A missing binary
is not an error: PNG edits fall back to the Pillow runner.
