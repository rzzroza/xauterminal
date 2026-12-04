import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio } from "./_core/voiceTranscription";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("voice transcription integration", () => {
  it("fails closed when the managed transcription service is not configured", async () => {
    vi.stubEnv("MANUS_API_URL", "");
    vi.stubEnv("MANUS_API_KEY", "");

    await expect(
      transcribeAudio({ audioUrl: "https://audio.example/sample.wav" })
    ).resolves.toMatchObject({
      code: "SERVICE_ERROR",
      error: "Voice transcription service is not configured",
    });
  });

  it("rejects local or non-HTTPS audio URLs", async () => {
    vi.stubEnv("MANUS_API_URL", "https://api.example");
    vi.stubEnv("MANUS_API_KEY", "test-only");
    const request = vi.fn();
    vi.stubGlobal("fetch", request);

    await expect(
      transcribeAudio({ audioUrl: "http://127.0.0.1:8080/audio.wav" })
    ).resolves.toMatchObject({
      code: "INVALID_FORMAT",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("downloads audio and forwards it to the managed transcription service", async () => {
    vi.stubEnv("MANUS_API_URL", "https://api.example");
    vi.stubEnv("MANUS_API_KEY", "test-only");
    vi.stubEnv("AUDIO_ALLOWED_HOSTS", "example.com");
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "audio/wav" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            task: "transcribe",
            language: "en",
            duration: 1,
            text: "hello",
            segments: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", request);

    await expect(
      transcribeAudio({
        audioUrl: "https://example.com/sample.wav",
        language: "en",
        prompt: "Say hello",
      })
    ).resolves.toMatchObject({ text: "hello", language: "en" });

    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0]).toBe(
      "https://api.example/v1/audio/transcriptions"
    );
    expect(request.mock.calls[1][1]).toMatchObject({
      method: "POST",
      headers: {
        authorization: "Bearer test-only",
        "Accept-Encoding": "identity",
      },
    });
  });
});
