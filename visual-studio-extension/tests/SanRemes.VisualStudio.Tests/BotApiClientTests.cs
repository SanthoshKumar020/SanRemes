using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using SanRemes.VisualStudio.Core;
using Xunit;

namespace SanRemes.VisualStudio.Tests
{
    public sealed class BotApiClientTests
    {
        private static BotApiClient Client(FakeHttpHandler handler)
        {
            var config = new BotApiConfig { BaseUrl = "http://127.0.0.1:8800", BotId = "bot-1", Key = "bak_test" };
            return new BotApiClient(config, new HttpClient(handler, false));
        }

        [Fact]
        public void MessagesEndpointBuildsFromConfig()
        {
            var config = new BotApiConfig { BaseUrl = "http://127.0.0.1:8800/", BotId = "bot 1" };
            var client = new BotApiClient(config);
            Assert.Equal("http://127.0.0.1:8800/hooks/api/bots/bot%201/messages", client.MessagesEndpoint());
        }

        [Fact]
        public async Task SendMessageReturnsReply()
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.OK, "{\"reply\":\"hello\",\"thread\":\"th-1\"}"));
            var result = await Client(handler).SendMessageAsync("hi", "", CancellationToken.None);
            Assert.Equal(BotApiResultKind.Reply, result.Kind);
            Assert.Equal("hello", result.Reply);
            Assert.Equal("th-1", result.Thread);
        }

        [Fact]
        public async Task SendMessageWorkingThenPollReplies()
        {
            var calls = 0;
            var handler = new FakeHttpHandler(request =>
            {
                calls += 1;
                if (request.Method == HttpMethod.Post)
                    return FakeHttpHandler.Json(HttpStatusCode.Accepted, "{\"thread\":\"th-2\",\"status\":\"working\"}");
                return FakeHttpHandler.Json(HttpStatusCode.OK, "{\"reply\":\"done\",\"thread\":\"th-2\"}");
            });
            var client = Client(handler);
            var first = await client.SendMessageAsync("hi", "", CancellationToken.None);
            Assert.Equal(BotApiResultKind.Working, first.Kind);
            var polled = await client.WaitForReplyAsync("th-2", 1, 5000, CancellationToken.None);
            Assert.Equal(BotApiResultKind.Reply, polled.Kind);
            Assert.Equal("done", polled.Reply);
            Assert.Equal(2, calls);
        }

        [Fact]
        public async Task SendMessageNeedsApproval()
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.Accepted, "{\"thread\":\"th-3\",\"status\":\"needs_approval\"}"));
            var result = await Client(handler).SendMessageAsync("hi", "", CancellationToken.None);
            Assert.Equal(BotApiResultKind.NeedsApproval, result.Kind);
        }

        [Theory]
        [InlineData(HttpStatusCode.Unauthorized, BotApiErrorCode.InvalidKey)]
        [InlineData(HttpStatusCode.Forbidden, BotApiErrorCode.ApiOff)]
        [InlineData(HttpStatusCode.NotFound, BotApiErrorCode.NoSuchBot)]
        [InlineData(HttpStatusCode.Conflict, BotApiErrorCode.Busy)]
        [InlineData((HttpStatusCode)429, BotApiErrorCode.RateLimited)]
        [InlineData(HttpStatusCode.BadGateway, BotApiErrorCode.CouldNotAnswer)]
        public async Task SendMessageMapsHttpErrors(HttpStatusCode status, BotApiErrorCode code)
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(status, "{\"error\":\"nope\"}"));
            var error = await Assert.ThrowsAsync<BotApiError>(() =>
                Client(handler).SendMessageAsync("hi", "", CancellationToken.None));
            Assert.Equal(code, error.Code);
            Assert.Equal((int)status, error.HttpStatus);
        }

        [Fact]
        public async Task PollUnknownThreadMapsToNoSuchThread()
        {
            var handler = new FakeHttpHandler(_ =>
                FakeHttpHandler.Json(HttpStatusCode.NotFound, "{\"error\":\"gone\"}"));
            var error = await Assert.ThrowsAsync<BotApiError>(() =>
                Client(handler).PollThreadAsync("th-gone", CancellationToken.None));
            Assert.Equal(BotApiErrorCode.NoSuchThread, error.Code);
        }

        [Fact]
        public async Task ProbeMapsAuthStates()
        {
            var unreachable = new FakeHttpHandler(_ => throw new HttpRequestException("down"));
            var probe = await Client(unreachable).ProbeAsync();
            Assert.False(probe.Reachable);
            Assert.Equal(ProbeAuth.Unknown, probe.Auth);

            var invalid = new FakeHttpHandler(_ => FakeHttpHandler.Json(HttpStatusCode.Unauthorized, "{}"));
            probe = await Client(invalid).ProbeAsync();
            Assert.True(probe.Reachable);
            Assert.Equal(ProbeAuth.InvalidKey, probe.Auth);

            var off = new FakeHttpHandler(_ => FakeHttpHandler.Json(HttpStatusCode.Forbidden, "{}"));
            probe = await Client(off).ProbeAsync();
            Assert.Equal(ProbeAuth.ApiOff, probe.Auth);

            var ok = new FakeHttpHandler(_ => FakeHttpHandler.Json(HttpStatusCode.OK, "{}"));
            probe = await Client(ok).ProbeAsync();
            Assert.Equal(ProbeAuth.Ok, probe.Auth);
        }
    }
}
