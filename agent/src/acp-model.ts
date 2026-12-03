import type { CredentialStore, Models } from "@earendil-works/pi-ai";
import { CredentialsRequired, formatModel, resolveModel, type ModelChoice } from "./models.ts";

const defaults = {
  "amazon-bedrock": "us.anthropic.claude-opus-4-6-v1",
  "ant-ling": "Ring-2.6-1T",
  anthropic: "claude-opus-4-8",
  openai: "gpt-6.1-sol",
  azure: "gpt-5.4",
  "openai-codex": "gpt-6.1-sol",
  radius: "balanced",
  nvidia: "nvidia/nemotron-3.5-super-vl-120b-a12b",
  deepseek: "deepseek-v4-pro",
  google: "gemini-3.1-pro-preview",
  "google-vertex": "gemini-3.1-pro-preview",
  "github-copilot": "gpt-6.1-sol",
  openrouter: "moonshotai/kimi-k2.6",
  "vercel-ai-gateway": "zai/glm-5.1",
  xai: "grok-4.7",
  groq: "openai/gpt-oss-120b",
  cerebras: "gpt-oss-120b",
  zai: "glm-5.3",
  "zai-coding-cn": "glm-5.3",
  mistral: "devstral-medium-latest",
  minimax: "MiniMax-M2.7",
  "minimax-cn": "MiniMax-M2.7",
  moonshotai: "kimi-k2.6",
  "moonshotai-cn": "kimi-k2.6",
  huggingface: "moonshotai/Kimi-K2.6",
  fireworks: "accounts/fireworks/models/kimi-k3",
  together: "moonshotai/Kimi-K3",
  baseten: "zai-org/GLM-5.2",
  opencode: "kimi-k2.6",
  "opencode-go": "kimi-k3",
  "kimi-coding": "kimi-for-coding",
  meta: "muse-spark-1.3",
  "cloudflare-workers-ai": "@cf/moonshotai/kimi-k2.6",
  "cloudflare-ai-gateway": "workers-ai/@cf/moonshotai/kimi-k2.6",
  "qwen-token-plan": "qwen3.7-max",
  "qwen-token-plan-cn": "qwen3.7-max",
  "qwen-token-plan-individual": "qwen3.8-max",
  xiaomi: "mimo-v2.6-pro",
  "xiaomi-token-plan-cn": "mimo-v2.6-pro",
  "xiaomi-token-plan-ams": "mimo-v2.6-pro",
  "xiaomi-token-plan-sgp": "mimo-v2.6-pro",
};

export async function resolveAcpModel(models: Models, credentials: CredentialStore, spec: string | undefined, thinking: string | undefined): Promise<ModelChoice> {
  const available = await models.getAvailable();
  if (!available.length) {
    const auth = await Promise.all(models.getProviders().map((provider) => models.checkAuth(provider.id)));
    if (!auth.some(Boolean)) throw new CredentialsRequired("run rx-agent login or set a provider API key environment variable");
    throw new Error("no models are available for the configured credentials; run rx-agent models");
  }
  if (spec) return resolveModel(models, spec, thinking);
  const stored = new Set((await credentials.list()).map((entry) => entry.providerId));
  const saved = available.filter((model) => stored.has(model.provider));
  const candidates = saved.length ? saved : available;
  const preferred = Object.entries(defaults).map(([provider, id]) => candidates.find((model) => model.provider === provider && model.id === id)).find((model) => model !== undefined);
  return resolveModel(models, formatModel(preferred ?? candidates[0]!), thinking);
}
