import { describe, expect, it } from "vitest";

import {
  YT_DLP_PERMISSION_NOTE,
  buildDownloadArgs,
  downloadVideoUrl,
  explainYtDlpFailure,
  parseYtDlpVersion,
  validateVideoUrl,
  ytDlpStatus,
} from "./yt-dlp.ts";

describe("validateVideoUrl", () => {
  it("accepts an https video link", () => {
    const result = validateVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url).toContain("youtube.com");
  });

  it("refuses a blank link, a non-URL and a non-http scheme", () => {
    expect(validateVideoUrl("  ").ok).toBe(false);
    expect(validateVideoUrl("not a link").ok).toBe(false);
    expect(validateVideoUrl("ftp://example.com/video.mp4").ok).toBe(false);
  });
});

describe("parseYtDlpVersion", () => {
  it("reads the version from the first line", () => {
    expect(parseYtDlpVersion("2025.01.01\n")).toBe("2025.01.01");
    expect(parseYtDlpVersion("no version here")).toBeNull();
  });
});

describe("ytDlpStatus", () => {
  it("reports available when the probe returns a version", () => {
    const status = ytDlpStatus(() => ({ status: 0, stdout: "2025.01.01\n" }));
    expect(status).toEqual({ available: true, version: "2025.01.01", reason: "" });
  });

  it("reports missing in plain words when the probe fails", () => {
    const status = ytDlpStatus(() => ({ status: null, stdout: "" }));
    expect(status.available).toBe(false);
    expect(status.reason).toContain("yt-dlp is not installed");
  });
});

describe("buildDownloadArgs", () => {
  it("builds a best-quality mp4 download for one video in the given directory", () => {
    const args = buildDownloadArgs("https://example.com/watch?v=1", "/tmp/out");
    expect(args).toContain("--no-playlist");
    expect(args).toContain("mp4");
    expect(args.join(" ")).toContain("/tmp/out");
    expect(args.at(-1)).toBe("https://example.com/watch?v=1");
  });
});

describe("explainYtDlpFailure", () => {
  it("turns common failures into plain words", () => {
    expect(explainYtDlpFailure("ERROR: Unsupported URL: https://example.com")).toContain("not a video");
    expect(explainYtDlpFailure("ERROR: Private video. Sign in if you've been granted access")).toContain("unavailable or private");
    expect(explainYtDlpFailure("ERROR: Sign in to confirm your age")).toContain("sign-in");
    expect(explainYtDlpFailure("ERROR: unable to download: Connection timed out")).toContain("network");
    expect(explainYtDlpFailure("")).toContain("without saying why");
  });
});

describe("downloadVideoUrl", () => {
  it("refuses a bad link without running anything", async () => {
    const result = await downloadVideoUrl("not a link", "/tmp/out", {
      run: () => { throw new Error("must not run"); },
    });
    expect(result.ok).toBe(false);
  });

  it("refuses in plain words when yt-dlp is missing", async () => {
    const result = await downloadVideoUrl("https://example.com/watch?v=1", "/tmp/out", {
      probe: () => ({ status: null, stdout: "" }),
      run: () => { throw new Error("must not run"); },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("yt-dlp is not installed");
  });

  it("returns the file yt-dlp reports, and maps a failed run to plain words", async () => {
    const ok = await downloadVideoUrl("https://example.com/watch?v=1", "/tmp/out", {
      probe: () => ({ status: 0, stdout: "2025.01.01\n" }),
      run: async () => ({ stdout: "/tmp/out/My Video [abc123].mp4\n", stderr: "" }),
    });
    expect(ok).toEqual({ ok: true, file: "/tmp/out/My Video [abc123].mp4" });

    const failed = await downloadVideoUrl("https://example.com/watch?v=1", "/tmp/out", {
      probe: () => ({ status: 0, stdout: "2025.01.01\n" }),
      run: async () => { throw Object.assign(new Error("failed"), { stderr: "ERROR: Unsupported URL" }); },
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.reason).toContain("not a video");
  });

  it("states the permission rule", () => {
    expect(YT_DLP_PERMISSION_NOTE).toContain("your own content or content you have permission to use");
  });
});
