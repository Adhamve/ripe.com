import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/**
 * The app's AI layer. One function, `generateStructured`, backed by a switchable provider:
 *
 *   AI_PROVIDER=ollama     free, runs on this machine (default model qwen2.5:7b)
 *   AI_PROVIDER=anthropic  Claude API, paid per token (needs ANTHROPIC_API_KEY)
 *   AI_PROVIDER=off        AI features are hidden
 *
 * If AI_PROVIDER is not set, Claude is used when ANTHROPIC_API_KEY is set, otherwise AI is off.
 */
export type AiProvider = "anthropic" | "ollama" | "off";

export const CLAUDE_MODEL = "claude-opus-5-5";
const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
// Context window for local models. Larger needs more GPU memory.
const OLLAMA_NUM_CTX = Number(process.env.OLLAMA_NUM_CTX ?? 16384);

export function aiProvider(): AiProvider {
  const setting = process.env.AI_PROVIDER?.toLowerCase();
  if (setting === "anthropic" || setting === "ollama" || setting === "off") return setting;
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : "off";
}

export function aiEnabled() {
  return aiProvider() !== "off";
}

export function aiModelName() {
  const p = aiProvider();
  return p === "anthropic" ? CLAUDE_MODEL : p === "ollama" ? OLLAMA_MODEL : null;
}

/** How much source text one request may carry. Small local models have small context windows. */
export function maxSourceChars() {
  return aiProvider() === "ollama" ? Math.floor(OLLAMA_NUM_CTX * 2.5) : 600_000;
}

let claude: Anthropic | null = null;
function getClaude() {
  claude ??= new Anthropic();
  return claude;
}

export type StructuredResult<T> = { data: T; model: string; inputTokens: number | null; outputTokens: number | null };

export class AiError extends Error {}

export async function generateStructured<S extends z.ZodType>(opts: {
  system: string;
  user: string;
  schema: S;
  /** Cap on the answer's length. Stops a local model that starts looping. */
  maxTokens?: number;
}): Promise<StructuredResult<z.infer<S>>> {
  const provider = aiProvider();
  if (provider === "anthropic") return claudeStructured(opts);
  if (provider === "ollama") return ollamaStructured(opts);
  throw new AiError("AI is off. Set AI_PROVIDER in web/.env.local.");
}

async function claudeStructured<S extends z.ZodType>({ system, user, schema }: { system: string; user: string; schema: S }) {
  const stream = getClaude().beta.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 64000,
    // Refusal fallback: if the model declines, the API retries on a fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: user }],
  });
  const message = await stream.finalMessage();
  if (message.stop_reason === "refusal") throw new AiError("Claude declined to process these sources.");
  if (message.stop_reason === "max_tokens") throw new AiError("The answer ran too long. Remove some sources and try again.");
  if (!message.parsed_output) throw new AiError("Claude's answer couldn't be read. Try again.");
  return {
    data: message.parsed_output as z.infer<S>,
    model: CLAUDE_MODEL,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}

async function ollamaStructured<S extends z.ZodType>({ system, user, schema, maxTokens = 8192 }: { system: string; user: string; schema: S; maxTokens?: number }) {
  let res: Response;
  try {
    res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: false,
        think: false, // thinking models (gemma4, qwen3) otherwise spend the whole budget reasoning
        format: z.toJSONSchema(schema),
        options: { temperature: 0, num_ctx: OLLAMA_NUM_CTX, num_predict: maxTokens },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(10 * 60_000),
    });
  } catch (error) {
    // Node's fetch waits at most 5 minutes for a reply; that is a slow model, not a missing one.
    const cause = (error as { cause?: { code?: string } })?.cause?.code ?? "";
    if ((error as Error)?.name === "TimeoutError" || cause.includes("TIMEOUT")) {
      throw new AiError("The local model took too long to answer. Try again, or use a smaller model.");
    }
    throw new AiError(`Ollama isn't reachable at ${OLLAMA_URL}. Start the Ollama app and try again.`);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new AiError(
      body.includes("not found")
        ? `The local model "${OLLAMA_MODEL}" isn't installed. Run: ollama pull ${OLLAMA_MODEL}`
        : `Ollama returned an error (${res.status}).`,
    );
  }
  const json = (await res.json()) as { message?: { content?: string }; done_reason?: string; prompt_eval_count?: number; eval_count?: number };
  if (json.done_reason === "length") throw new AiError("The local model's answer ran too long and was cut off. Try again.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(json.message?.content ?? "");
  } catch {
    throw new AiError("The local model's answer wasn't valid JSON. Try again.");
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new AiError("The local model's answer didn't match the expected shape. Try again.");
  return {
    data: result.data as z.infer<S>,
    model: OLLAMA_MODEL,
    inputTokens: json.prompt_eval_count ?? null,
    outputTokens: json.eval_count ?? null,
  };
}

/** A message a person can act on, from any error raised while calling a model. */
export function describeAiError(error: unknown): string {
  if (error instanceof AiError) return error.message;
  if (error instanceof Anthropic.AuthenticationError) {
    return "Claude rejected the API key. Check ANTHROPIC_API_KEY in web/.env.local and restart the app.";
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return "This API key can't use the model. Check the key's permissions in the Claude Console.";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Claude is rate-limiting requests right now. Wait a minute and try again.";
  }
  if (error instanceof Anthropic.BadRequestError) {
    return `Claude couldn't process this request: ${error.message}`;
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Couldn't reach Claude. Check your internet connection and try again.";
  }
  if (error instanceof Anthropic.APIError) {
    return `Claude had a problem (${error.status ?? "unknown"}). Try again in a moment.`;
  }
  return error instanceof Error ? error.message : "Something went wrong while drafting.";
}
