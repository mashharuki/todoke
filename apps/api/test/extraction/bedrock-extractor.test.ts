import type { ConverseCommand, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it } from "vitest";
import { createBedrockExtractor } from "../../src/extraction/bedrock-extractor";
import { resolveOutage, type SourcePage } from "../../src/extraction/verify";

const pages: SourcePage[] = [{ page: 1, text: "珠洲市 約4,800 戸" }];

/** Fake client returning a canned response and recording the command it received. */
function fakeClient(content: unknown[]) {
  const sent: ConverseCommand[] = [];
  return {
    sent,
    client: {
      async send(command: ConverseCommand) {
        sent.push(command);
        return { output: { message: { role: "assistant", content } } } as ConverseCommandOutput;
      },
    },
  };
}

describe("createBedrockExtractor", () => {
  it("forces the tool call and returns validated rows", async () => {
    const row = { city: "珠洲市", outageHouseholds: 4800, page: 1, quote: "珠洲市 約4,800 戸" };
    const { client, sent } = fakeClient([
      { toolUse: { toolUseId: "t1", name: "report_outage_rows", input: { rows: [row] } } },
    ]);
    const rows = await createBedrockExtractor({ client, modelId: "test-model" })(pages);

    expect(rows).toEqual([row]);
    const input = sent[0]?.input;
    expect(input?.modelId).toBe("test-model");
    expect(input?.toolConfig?.toolChoice).toEqual({ tool: { name: "report_outage_rows" } });
    expect(input?.messages?.[0]?.content?.[0]?.text).toContain('<page number="1">');
    // The extractor's output still has to pass original-text verification.
    expect(resolveOutage("NOTO-SUZU", rows, pages).status).toBe("verified");
  });

  it("throws when the model returns no tool call", async () => {
    const { client } = fakeClient([{ text: "sorry" }]);
    await expect(createBedrockExtractor({ client, modelId: "m" })(pages)).rejects.toThrow(
      "no tool call",
    );
  });

  it("throws when the tool input has the wrong shape", async () => {
    const { client } = fakeClient([
      { toolUse: { toolUseId: "t1", name: "report_outage_rows", input: { rows: [{ city: 1 }] } } },
    ]);
    await expect(createBedrockExtractor({ client, modelId: "m" })(pages)).rejects.toThrow();
  });
});
