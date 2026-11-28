import { expect, test } from "@playwright/test";

test("decodes a preview and writes a loop-tagged 24-bit WAV in the browser", async ({ page }) => {
  await page.goto("/");

  const result = await page.evaluate(async () => {
    const { decodeToWav } = await import("/src/splice/export.ts");
    const response = await fetch("/tests/fixtures/loop-44100-stereo-nohdr.mp3");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const { wav, stats } = await decodeToWav(bytes, 2000, {
      trimMode: "safe",
      loop: true,
      metadata: { name: "Browser loop", pack: "Fixtures" },
    });
    const text = new TextDecoder("latin1").decode(wav);
    return {
      stats,
      hasLoop: text.includes("smpl"),
      hasInfo: text.includes("INAM"),
      riff: text.slice(0, 4),
    };
  });

  expect(result.riff).toBe("RIFF");
  expect(result.stats).toMatchObject({
    sampleRate: 44100,
    channels: 2,
    startTrim: 1105,
    outputSamples: 88200,
    hasGaplessHeader: false,
    clippedSamples: 0,
  });
  expect(result.hasLoop).toBe(true);
  expect(result.hasInfo).toBe(true);
});
