import assert from "node:assert/strict";
import test from "node:test";
import {
  BOT_API_IMAGE_NOTE,
  IMAGE_CAPABILITIES,
  MAX_IMAGES_PER_TURN,
  attachImagesToTurn,
  imageSupport,
  parsePastedImage,
  type PastedImage,
} from "./imagePaste";

const smallPng = `data:image/png;base64,${"iVBORw0KGgo=".repeat(100)}`;

function image(id: string): PastedImage {
  return { id, mimeType: "image/png", dataUrl: smallPng, sizeBytes: 1000, addedAt: 1 };
}

test("image capability table: Copilot, OpenAI, Claude, Gemini, xAI and Mistral see images; Groq and DeepSeek do not on their configured models", () => {
  for (const provider of ["copilot", "openai", "anthropic", "gemini", "xai", "mistral"] as const) {
    assert.equal(imageSupport(provider).supported, true, provider);
  }
  assert.equal(imageSupport("groq").supported, false);
  assert.equal(imageSupport("deepseek").supported, false);
  assert.equal(IMAGE_CAPABILITIES.groq.visionModels?.length, 3);
  assert.deepEqual(IMAGE_CAPABILITIES.deepseek.visionModels, ["deepseek-flash"]);
});

test("model-gated support: a Groq or DeepSeek vision model sees images", () => {
  assert.equal(imageSupport("groq", "meta-llama/llama-4-scout-17b-16e-instruct").supported, true);
  assert.equal(imageSupport("groq", "openai/gpt-oss-120b").supported, false);
  assert.equal(imageSupport("deepseek", "deepseek-flash").supported, true);
  assert.equal(imageSupport("deepseek", "deepseek-chat").supported, false);
  assert.equal(imageSupport("mistral", "mistral-small-latest").supported, false);
  assert.equal(imageSupport("mistral", "mistral-large-4").supported, true);
});

test("parsePastedImage accepts PNG and rejects non-images and oversize images", () => {
  const parsed = parsePastedImage(smallPng, { now: 5, id: "img-1" });
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.image?.mimeType, "image/png");
  assert.equal(parsed.image?.id, "img-1");
  assert.ok((parsed.image?.sizeBytes ?? 0) > 0);
  assert.match(parsePastedImage("hello", {}).error ?? "", /not an image/);
  assert.match(parsePastedImage("data:text/plain;base64,aGVsbG8=", {}).error ?? "", /not an image/);
  const big = `data:image/png;base64,${"AAAA".repeat(2_000_000)}`;
  assert.match(parsePastedImage(big, {}).error ?? "", /over 5 MB/);
});

test("Bot API mode holds every image and says so plainly", () => {
  const result = attachImagesToTurn([image("a")], { chatMode: "bot" });
  assert.deepEqual(result.attached, []);
  assert.equal(result.held.length, 1);
  assert.equal(result.note, BOT_API_IMAGE_NOTE);
});

test("an unsupported provider holds images with the cannot-see note", () => {
  const result = attachImagesToTurn([image("a")], { chatMode: "direct", provider: "groq", model: "openai/gpt-oss-120b" });
  assert.deepEqual(result.attached, []);
  assert.match(result.note ?? "", /cannot see images/);
  const vision = attachImagesToTurn([image("a")], { chatMode: "direct", provider: "groq", model: "meta-llama/llama-4-scout-17b-16e-instruct" });
  assert.equal(vision.attached.length, 1);
  assert.equal(vision.note, null);
});

test("at most four images ride one turn; the rest are held", () => {
  const images = Array.from({ length: 6 }, (_, i) => image(`img-${i}`));
  const result = attachImagesToTurn(images, { chatMode: "direct", provider: "openai", model: "gpt-6-luna" });
  assert.equal(result.attached.length, MAX_IMAGES_PER_TURN);
  assert.equal(result.held.length, 2);
  assert.match(result.note ?? "", /Only 4 images can go in one turn/);
});
