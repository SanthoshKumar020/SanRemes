using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;

namespace SanRemes.VisualStudio.Core
{
    public interface IProcessRunner
    {
        (int ExitCode, string Output) Run(string fileName, string arguments);
    }

    public sealed class ProcessRunner : IProcessRunner
    {
        public (int ExitCode, string Output) Run(string fileName, string arguments)
        {
            var start = new ProcessStartInfo
            {
                FileName = fileName,
                Arguments = arguments,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            using (var process = Process.Start(start))
            {
                var stdout = process.StandardOutput.ReadToEnd();
                var stderr = process.StandardError.ReadToEnd();
                process.WaitForExit();
                return (process.ExitCode, stdout + stderr);
            }
        }
    }

    public sealed class VideoInfo
    {
        public double DurationSeconds { get; set; }
        public long SizeBytes { get; set; }
        public string Extension { get; set; }
    }

    public static class Video
    {
        public static readonly string[] VideoExtensions = { ".mp4", ".webm", ".mov" };

        public const string VideoLimitNote =
            "Video note: I can read keyframes and the duration of a video you pick, but I cannot watch the video " +
            "itself or hear its audio, and there is no transcript. I will describe what I can see in the frames " +
            "and work from your words for the rest.";

        public static bool IsVideoFile(string path)
        {
            var extension = Path.GetExtension(path ?? "").ToLowerInvariant();
            return VideoExtensions.Contains(extension);
        }

        public static List<double> KeyframeTimes(double durationSeconds)
        {
            if (durationSeconds <= 0) return new List<double>();
            var count = durationSeconds < 15 ? 2 : durationSeconds < 60 ? 3 : 4;
            var times = new List<double>();
            for (var i = 0; i < count; i++)
            {
                times.Add(Math.Round(durationSeconds * (i + 1) / (count + 1), 1));
            }
            return times;
        }

        public static string FfprobeArgs(string videoPath)
        {
            return "-v error -show_format -of json \"" + videoPath + "\"";
        }

        public static double ParseFfprobeDuration(string json)
        {
            try
            {
                var parsed = JObject.Parse(json);
                var duration = parsed["format"]?["duration"]?.Value<double>();
                return duration ?? 0;
            }
            catch
            {
                return 0;
            }
        }

        public static string FfmpegFrameArgs(string videoPath, double atSeconds, string outputPath)
        {
            return "-y -ss " + atSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture) +
                " -i \"" + videoPath + "\" -frames:v 1 \"" + outputPath + "\"";
        }

        public static VideoInfo ProbeVideo(string videoPath, IProcessRunner runner)
        {
            var info = new VideoInfo
            {
                SizeBytes = new FileInfo(videoPath).Length,
                Extension = Path.GetExtension(videoPath).ToLowerInvariant(),
            };
            var (exitCode, output) = runner.Run("ffprobe", FfprobeArgs(videoPath));
            if (exitCode == 0) info.DurationSeconds = ParseFfprobeDuration(output);
            return info;
        }

        public static List<string> ExtractKeyframes(string videoPath, string outputDirectory,
            List<double> times, IProcessRunner runner)
        {
            Directory.CreateDirectory(outputDirectory);
            var frames = new List<string>();
            var index = 0;
            foreach (var at in times)
            {
                index += 1;
                var framePath = Path.Combine(outputDirectory, "frame-" + index + ".png");
                var (exitCode, _) = runner.Run("ffmpeg", FfmpegFrameArgs(videoPath, at, framePath));
                if (exitCode == 0 && File.Exists(framePath)) frames.Add(framePath);
            }
            return frames;
        }

        public static bool FfmpegAvailable(IProcessRunner runner)
        {
            try
            {
                var (exitCode, _) = runner.Run("ffmpeg", "-version");
                return exitCode == 0;
            }
            catch
            {
                return false;
            }
        }

        public static string VideoBrief(VideoInfo info, List<string> frames, string fileName)
        {
            var seconds = Math.Round(info.DurationSeconds, 1);
            var megabytes = Math.Round(info.SizeBytes / 1024.0 / 1024.0, 1);
            var lines = new List<string>
            {
                "I picked a video: " + fileName + " (" + info.Extension + ", " + seconds + "s, " + megabytes + " MB).",
                VideoLimitNote,
                "Keyframes taken at " + string.Join(", ", KeyframeTimes(info.DurationSeconds).Select(t => t + "s")) + ":",
            };
            foreach (var frame in frames) lines.Add("- " + frame);
            lines.Add("Analyse what you can see in these frames, write a document from it, and turn any how-to steps into file edits using the ```edit:path blocks.");
            return string.Join("\n", lines);
        }
    }
}
