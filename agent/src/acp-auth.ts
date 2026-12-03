import * as acp from "@agentclientprotocol/sdk/unstable";
import type { AuthInteraction, Models } from "@earendil-works/pi-ai";
import { lodyMeta } from "./acp-lody.ts";

const providers = ["deepseek"] as const;

export function authMethods(models: Models): acp.AuthMethod[] {
  return providers.flatMap((id) => {
    const provider = models.getProvider(id);
    return provider?.auth.apiKey?.login && models.getModels(id).length
      ? [{ type: "agent" as const, id: `${id}:api_key`, name: provider.auth.apiKey.name, description: "Save an API key in Rx." }]
      : [];
  });
}

export async function authenticate(models: Models, methodId: string, requestId: acp.RequestId, client: acp.AgentContext, signal: AbortSignal): Promise<void> {
  if (!authMethods(models).some((method) => method.id === methodId)) throw acp.RequestError.invalidParams(undefined, "unknown authentication method");
  const provider = methodId.split(":")[0]!;
  const interaction: AuthInteraction = {
    signal,
    notify() {},
    async prompt(prompt) {
      signal.throwIfAborted();
      if (prompt.type !== "secret") throw acp.RequestError.internalError(undefined, "unsupported authentication prompt; use rx-agent login");
      const request: acp.CreateElicitationRequest = {
        mode: "form",
        requestId,
        message: prompt.message,
        requestedSchema: {
          type: "object",
          properties: { key: { type: "string", title: prompt.message, minLength: 1, _meta: lodyMeta({ elicitation: { version: 1, secret: true } }) } },
          required: ["key"],
        },
      };
      const response = await client.request(acp.methods.client.elicitation.create, request, { cancellationSignal: signal });
      signal.throwIfAborted();
      if (response.action !== "accept") throw acp.RequestError.invalidRequest(undefined, "login cancelled");
      const key = (response as acp.ElicitationAcceptAction).content?.key;
      if (typeof key !== "string" || !key.trim()) throw acp.RequestError.invalidParams(undefined, "an API key is required");
      return key.trim();
    },
  };
  await models.login(provider, "api_key", interaction);
}
