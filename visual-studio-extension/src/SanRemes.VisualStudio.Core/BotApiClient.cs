using System;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

namespace SanRemes.VisualStudio.Core
{
    public sealed class BotApiConfig
    {
        public string BaseUrl { get; set; } = "http://127.0.0.1:8800";
        public string BotId { get; set; } = "";
        public string Key { get; set; } = "";
    }

    public enum BotApiResultKind
    {
        Reply,
        Working,
        NeedsApproval,
        StillWorking,
    }

    public sealed class BotApiResult
    {
        public BotApiResultKind Kind { get; }
        public string Reply { get; }
        public string Thread { get; }

        public BotApiResult(BotApiResultKind kind, string reply, string thread)
        {
            Kind = kind;
            Reply = reply ?? "";
            Thread = thread ?? "";
        }
    }

    public enum BotApiErrorCode
    {
        Unreachable,
        InvalidKey,
        ApiOff,
        NoSuchBot,
        NoSuchThread,
        Busy,
        RateLimited,
        CouldNotAnswer,
        BadRequest,
        HttpError,
    }

    public sealed class BotApiError : Exception
    {
        public BotApiErrorCode Code { get; }
        public int? HttpStatus { get; }

        public BotApiError(BotApiErrorCode code, string message, int? httpStatus = null)
            : base(message)
        {
            Code = code;
            HttpStatus = httpStatus;
        }
    }

    public sealed class BotApiClient
    {
        public const int MaxMessageChars = 20000;
        public const int DefaultWaitSeconds = 45;
        public const int PollIntervalMs = 2000;
        public const int PollTimeoutMs = 5 * 60 * 1000;

        private readonly BotApiConfig _config;
        private readonly HttpClient _http;

        public BotApiClient(BotApiConfig config, HttpClient http = null)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _http = http ?? new HttpClient();
        }

        public string MessagesEndpoint()
        {
            var baseUrl = _config.BaseUrl.TrimEnd('/');
            return baseUrl + "/hooks/api/bots/" + Uri.EscapeDataString(_config.BotId) + "/messages";
        }

        private static BotApiResult ParseReply(JObject body)
        {
            var thread = body.Value<string>("thread") ?? "";
            var reply = body.Value<string>("reply");
            if (reply != null) return new BotApiResult(BotApiResultKind.Reply, reply, thread);
            if (string.Equals(body.Value<string>("status"), "needs_approval", StringComparison.Ordinal))
                return new BotApiResult(BotApiResultKind.NeedsApproval, "", thread);
            return new BotApiResult(BotApiResultKind.Working, "", thread);
        }

        private static BotApiError HttpError(int status, JObject body)
        {
            var detail = body.Value<string>("error");
            if (string.IsNullOrEmpty(detail)) detail = "The Bot API answered " + status + ".";
            switch (status)
            {
                case 401:
                    return new BotApiError(BotApiErrorCode.InvalidKey,
                        "The Bot API key was rejected. Set the key from the bot's Bot API card again.", 401);
                case 403:
                    return new BotApiError(BotApiErrorCode.ApiOff, detail, 403);
                case 404:
                    return new BotApiError(BotApiErrorCode.NoSuchBot,
                        "No bot with that ID, or the Bot API is off for it.", 404);
                case 409:
                    return new BotApiError(BotApiErrorCode.Busy, "The bot is busy. Wait a moment and send again.", 409);
                case 429:
                    return new BotApiError(BotApiErrorCode.RateLimited,
                        "Too many calls: this key takes 10 a minute. Wait a minute and send again.", 429);
                case 502:
                    return new BotApiError(BotApiErrorCode.CouldNotAnswer, detail, 502);
                default:
                    return new BotApiError(status >= 400 && status < 500
                        ? BotApiErrorCode.BadRequest : BotApiErrorCode.HttpError, detail, status);
            }
        }

        private static async Task<JObject> ReadJsonAsync(HttpResponseMessage response)
        {
            var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
            if (string.IsNullOrWhiteSpace(text)) return new JObject();
            try
            {
                return JObject.Parse(text);
            }
            catch (Newtonsoft.Json.JsonException)
            {
                return new JObject();
            }
        }

        public async Task<BotApiResult> SendMessageAsync(string message, string thread, int waitSeconds,
            CancellationToken cancellationToken)
        {
            var payload = new JObject { ["message"] = message, ["wait"] = waitSeconds };
            if (!string.IsNullOrEmpty(thread)) payload["thread"] = thread;
            using (var request = new HttpRequestMessage(HttpMethod.Post, MessagesEndpoint()))
            {
                request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + _config.Key);
                request.Content = new StringContent(payload.ToString(Newtonsoft.Json.Formatting.None),
                    Encoding.UTF8, "application/json");
                HttpResponseMessage response;
                try
                {
                    using (var timeout = new CancellationTokenSource(TimeSpan.FromMilliseconds(waitSeconds * 1000 + 15000)))
                    using (var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token))
                    {
                        response = await _http.SendAsync(request, linked.Token).ConfigureAwait(false);
                    }
                }
                catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
                {
                    throw new BotApiError(BotApiErrorCode.Unreachable,
                        "The Bot API did not answer in time. Check that SanRemes is running.");
                }
                catch (HttpRequestException)
                {
                    throw new BotApiError(BotApiErrorCode.Unreachable,
                        "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
                }
                using (response)
                {
                    var body = await ReadJsonAsync(response).ConfigureAwait(false);
                    var status = (int)response.StatusCode;
                    if (status == 200 || status == 202) return ParseReply(body);
                    throw HttpError(status, body);
                }
            }
        }

        public Task<BotApiResult> SendMessageAsync(string message, string thread, CancellationToken cancellationToken) =>
            SendMessageAsync(message, thread, DefaultWaitSeconds, cancellationToken);

        public async Task<BotApiResult> PollThreadAsync(string thread, CancellationToken cancellationToken)
        {
            var url = MessagesEndpoint() + "?thread=" + Uri.EscapeDataString(thread);
            using (var request = new HttpRequestMessage(HttpMethod.Get, url))
            {
                request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + _config.Key);
                HttpResponseMessage response;
                try
                {
                    using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10)))
                    using (var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token))
                    {
                        response = await _http.SendAsync(request, linked.Token).ConfigureAwait(false);
                    }
                }
                catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
                {
                    throw new BotApiError(BotApiErrorCode.Unreachable,
                        "The Bot API did not answer in time. Check that SanRemes is running.");
                }
                catch (HttpRequestException)
                {
                    throw new BotApiError(BotApiErrorCode.Unreachable,
                        "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
                }
                using (response)
                {
                    var body = await ReadJsonAsync(response).ConfigureAwait(false);
                    var status = (int)response.StatusCode;
                    if (status == 200 || status == 202) return ParseReply(body);
                    if (status == 404)
                        throw new BotApiError(BotApiErrorCode.NoSuchThread,
                            "That conversation is gone. Start a new chat.", 404);
                    throw HttpError(status, body);
                }
            }
        }

        public async Task<BotApiResult> WaitForReplyAsync(string thread, int pollIntervalMs, int timeoutMs,
            CancellationToken cancellationToken)
        {
            var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            for (;;)
            {
                if (cancellationToken.IsCancellationRequested)
                    return new BotApiResult(BotApiResultKind.StillWorking, "", thread);
                var result = await PollThreadAsync(thread, cancellationToken).ConfigureAwait(false);
                if (result.Kind != BotApiResultKind.Working) return result;
                if (DateTime.UtcNow >= deadline)
                    return new BotApiResult(BotApiResultKind.StillWorking, "", thread);
                await Task.Delay(pollIntervalMs, cancellationToken).ConfigureAwait(false);
            }
        }

        public Task<BotApiResult> WaitForReplyAsync(string thread, CancellationToken cancellationToken) =>
            WaitForReplyAsync(thread, PollIntervalMs, PollTimeoutMs, cancellationToken);

        public async Task<ProbeOutcome> ProbeAsync()
        {
            HttpResponseMessage response;
            try
            {
                using (var request = new HttpRequestMessage(HttpMethod.Get, MessagesEndpoint()))
                {
                    request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + _config.Key);
                    using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5)))
                    {
                        response = await _http.SendAsync(request, timeout.Token).ConfigureAwait(false);
                    }
                }
            }
            catch
            {
                return new ProbeOutcome(false, ProbeAuth.Unknown, 0);
            }
            using (response)
            {
                var status = (int)response.StatusCode;
                if (status == 401) return new ProbeOutcome(true, ProbeAuth.InvalidKey, status);
                if (status == 403) return new ProbeOutcome(true, ProbeAuth.ApiOff, status);
                return new ProbeOutcome(true, ProbeAuth.Ok, status);
            }
        }
    }

    public enum ProbeAuth
    {
        Unknown,
        Ok,
        InvalidKey,
        ApiOff,
    }

    public sealed class ProbeOutcome
    {
        public bool Reachable { get; }
        public ProbeAuth Auth { get; }
        public int HttpStatus { get; }

        public ProbeOutcome(bool reachable, ProbeAuth auth, int httpStatus)
        {
            Reachable = reachable;
            Auth = auth;
            HttpStatus = httpStatus;
        }
    }
}
