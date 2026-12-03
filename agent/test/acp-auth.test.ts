import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import * as acp from "@agentclientprotocol/sdk/unstable";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";
import { createAcpApp } from "../src/acp.ts";
import { FileCredentialStore } from "../src/credentials.ts";
import { tempDir } from "./helpers.ts";

test("ACP login requires credential form consent and persists only accepted secret input", async () => {
  const home = tempDir();
  const store = new FileCredentialStore(home);
  const models = builtinModels({ credentials: store });
  const app = createAcpApp({ home, models, choose: async () => { throw new Error("unused"); } });
  let action: "accept" | "decline" | "cancel" = "accept";
  let key = "sk-acp-private";
  let requests = 0;
  const client = acp.client().onRequest(acp.methods.client.elicitation.create, async ({ params }) => {
    requests++;
    assert.equal(params.mode, "form");
    const form = params as acp.ElicitationFormMode & acp.ElicitationRequestScope;
    assert.deepEqual(form.requestedSchema.properties?.key?._meta, { lody: { elicitation: { version: 1, secret: true } } });
    assert.deepEqual(form.requestedSchema.required, ["key"]);
    assert.ok(form.requestId !== undefined);
    assert.ok(!JSON.stringify(form).includes(key));
    return action === "accept" ? { action, content: { key } } : { action };
  });
  await client.connectWith(app, async (ctx) => {
    const init = await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1 });
    assert.deepEqual(init.authMethods?.map((method) => method.id), ["deepseek:api_key"]);
    await assert.rejects(ctx.request(acp.methods.agent.authenticate, { methodId: "deepseek:api_key" }));
    assert.equal(requests, 0);
    for (const clientCapabilities of [
      { elicitation: { form: {} } },
      { auth: { _meta: { lody: { credentialForm: { version: 2 } } } }, elicitation: { form: {} } },
      { auth: { _meta: { lody: { credentialForm: { version: 1 } } } } },
    ]) {
      await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities });
      await assert.rejects(ctx.request(acp.methods.agent.authenticate, { methodId: "deepseek:api_key" }));
      assert.equal(requests, 0);
      assert.equal(existsSync(store.path), false);
    }
    await ctx.request(acp.methods.agent.initialize, {
      protocolVersion: 1,
      clientCapabilities: { auth: { _meta: { lody: { credentialForm: { version: 1 } } } }, elicitation: { form: {} } },
    });
    await assert.rejects(ctx.request(acp.methods.agent.authenticate, { methodId: "openai-codex:oauth" }));
    assert.equal(requests, 0);
    for (const methodId of init.authMethods!.map((method) => method.id)) {
      const response = await ctx.request(acp.methods.agent.authenticate, { methodId });
      assert.deepEqual(response, {});
      assert.deepEqual(await new FileCredentialStore(home).read(methodId.split(":")[0]!), { type: "api_key", key });
    }
    assert.equal(statSync(store.path).mode & 0o777, 0o600);
    const before = readFileSync(store.path);
    for (const next of ["decline", "cancel"] as const) {
      action = next;
      await assert.rejects(ctx.request(acp.methods.agent.authenticate, { methodId: "deepseek:api_key" }));
      assert.deepEqual(readFileSync(store.path), before);
    }
    action = "accept";
    key = " ";
    await assert.rejects(ctx.request(acp.methods.agent.authenticate, { methodId: "deepseek:api_key" }));
    assert.deepEqual(readFileSync(store.path), before);
  });
  assert.equal(existsSync(`${home}/sessions`), false);
});
