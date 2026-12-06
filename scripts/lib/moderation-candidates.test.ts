import { describe, expect, it, vi } from "vitest";
import {
  buildPolicyMessages,
  policyJsonSchema,
} from "../../src/server/moderation/models";
import { type CallRecord, cachedGuard, meteredAi } from "../moderation-eval";
import {
  answerText,
  candidateAi,
  decisionInputs,
  decisionResponse,
  neuronsFor,
  usageOf,
} from "./moderation-candidates";

const policyCall = {
  messages: buildPolicyMessages("chat", "ugh this prof", { course: "CMSC351" }),
  response_format: {
    type: "json_schema",
    json_schema: policyJsonSchema("chat"),
  },
  max_tokens: 120,
  temperature: 0,
};

describe("answerText", () => {
  it("reads every shape Workers AI answers in", () => {
    expect(answerText({ response: { spam: 0 } })).toEqual({ spam: 0 });
    expect(
      answerText({ choices: [{ message: { content: '{"spam":0}' } }] }),
    ).toBe('{"spam":0}');
    expect(
      answerText({
        output: [
          { type: "reasoning", content: [{ text: "thinking" }] },
          { type: "message", content: [{ type: "output_text", text: "{}" }] },
        ],
      }),
    ).toBe("{}");
    expect(answerText({})).toBeUndefined();
  });
});

describe("usage and neurons", () => {
  it("reads tokens in either naming", () => {
    expect(
      usageOf({ usage: { prompt_tokens: 500, completion_tokens: 20 } }),
    ).toEqual({ input: 500, output: 20 });
    expect(usageOf({ usage: { input_tokens: 300, output_tokens: 0 } })).toEqual(
      {
        input: 300,
        output: 0,
      },
    );
    expect(usageOf({ response: "safe" })).toBeNull();
  });

  it("prices a call from the pricing page's rates", () => {
    expect(
      neuronsFor("@cf/meta/llama-3.1-8b-instruct-fp8-fast", {
        input: 1_000_000,
        output: 0,
      }),
    ).toBe(4_119);
    expect(
      neuronsFor("@cf/cloudflare/clef-flash", { input: 400, output: 9 }),
    ).toBeCloseTo(1.382);
    expect(neuronsFor("@cf/unknown/model", { input: 1, output: 1 })).toBeNull();
  });
});

describe("a decision model", () => {
  it("gets each chat rule as a yes-or-no question, and the post as its state", () => {
    const inputs = decisionInputs(
      "@cf/cloudflare/clef-flash",
      "chat",
      policyCall,
    );
    expect(inputs.model).toBe("clef-flash");
    expect(Object.keys(inputs.questions as object)).toEqual([
      "targets_person",
      "personal_info",
      "spam",
    ]);
    expect(String(inputs.state)).toContain("<post>\nugh this prof\n</post>");
    expect(String(inputs.state)).toContain("Course: CMSC351");
  });

  it("gets the second look as one question, and answers it as a boolean", () => {
    const inputs = decisionInputs("@cf/cloudflare/clef-flash", "chat", {
      messages: [{ role: "user", content: "<post>\nhi\n</post>" }],
      response_format: {
        type: "json_schema",
        json_schema: { required: ["hostile"] },
      },
    });
    expect(Object.keys(inputs.questions as object)).toEqual(["hostile"]);
    expect(
      decisionResponse({
        answers: { hostile: { type: "noul", noul: 0.2 } },
        usage: { input_tokens: 90, output_tokens: 1 },
      }),
    ).toEqual({
      response: { hostile: false },
      usage: { input_tokens: 90, output_tokens: 1 },
    });
  });

  it("answers the rules as scores", () => {
    expect(
      decisionResponse({
        answers: {
          targets_person: { type: "noul", noul: 0.91 },
          spam: { type: "noul", noul: 0.02 },
        },
      }),
    ).toMatchObject({ response: { targets_person: 0.91, spam: 0.02 } });
  });
});

describe("candidateAi", () => {
  it("turns thinking off for a reasoning model, and hands back {response}", async () => {
    const run = vi.fn(async () => ({
      choices: [{ message: { content: '{"targets_person":0}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }));
    const out = await candidateAi({ run }, "chat").run(
      "@cf/zai-org/glm-4.7-flash",
      policyCall,
    );
    expect(run).toHaveBeenCalledWith(
      "@cf/zai-org/glm-4.7-flash",
      expect.objectContaining({
        chat_template_kwargs: { enable_thinking: false },
      }),
    );
    expect(out).toEqual({
      response: '{"targets_person":0}',
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
  });
});

describe("the eval's meter and Guard cache", () => {
  it("records each call's model, time and neurons, and asks Guard once per input", async () => {
    const calls: CallRecord[] = [];
    const run = vi.fn(async () => ({
      response: "safe",
      usage: { prompt_tokens: 200, completion_tokens: 2 },
    }));
    const cache = new Map<string, unknown>();
    const ai = cachedGuard(
      meteredAi({ run }, calls),
      "@cf/meta/llama-guard-3-8b",
      cache,
      calls,
    );
    const inputs = { messages: [{ role: "user", content: "hi" }] };
    await ai.run("@cf/meta/llama-guard-3-8b", inputs);
    await ai.run("@cf/meta/llama-guard-3-8b", inputs);
    expect(run).toHaveBeenCalledTimes(1);
    expect(calls).toMatchObject([
      { model: "@cf/meta/llama-guard-3-8b", ok: true, cached: false },
      { model: "@cf/meta/llama-guard-3-8b", cached: true, neurons: 0 },
    ]);
    expect(calls[0]?.neurons).toBeCloseTo((200 * 44_003 + 2 * 2_730) / 1e6);
  });
});
