import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { zstdDecompressSync } from "node:zlib";

const repo = resolve(import.meta.dirname, "..");
const root = mkdtempSync(join(existsSync("/Volumes/git/scratch") ? "/Volumes/git/scratch" : tmpdir(), "rx-magpie-"));
const model = "tokener/qwen3-coder-next";
const qualified = `magpie/${model}`;
const children = new Set();
const requests = [];
const failures = [];
let surface;
const server = createServer(async (req, res) => {
  try {
    assert.equal(req.headers.authorization, "Bearer magpie");
    if (req.method === "GET" && req.url === "/v1/models") {
      requests.push({ path: req.url });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: [...(surface === "Pi" ? [] : [{ id: "first-model" }]), { id: model, context_length: 65536 }] }));
      return;
    }
    assert.equal(req.method, "POST");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const body = JSON.parse((req.headers["content-encoding"] === "zstd" ? zstdDecompressSync(raw) : raw).toString());
    requests.push({ path: req.url, body });
    assert.equal(body.model, model);
    assert.equal(body.stream, true);
    res.setHeader("content-type", "text/event-stream");
    if (req.url === "/v1/responses") {
      assert.equal(body.reasoning?.effort, surface === "Codex exec -c" ? "none" : undefined);
      const item = { id: "msg_fixture", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "PONG", annotations: [] }] };
      const response = { id: "resp_fixture", object: "response", status: "completed", output: [item], usage: { input_tokens: 8, output_tokens: 2, total_tokens: 10 } };
      const events = [
        { type: "response.created", response: { ...response, status: "in_progress", output: [] } },
        { type: "response.output_item.added", output_index: 0, item: { ...item, status: "in_progress", content: [] } },
        { type: "response.content_part.added", item_id: item.id, output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] } },
        ...["PO", "NG"].map(delta => ({ type: "response.output_text.delta", item_id: item.id, output_index: 0, content_index: 0, delta })),
        { type: "response.output_text.done", item_id: item.id, output_index: 0, content_index: 0, text: "PONG" },
        { type: "response.output_item.done", output_index: 0, item },
        { type: "response.completed", response },
      ];
      for (const event of events) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } else {
      assert.equal(req.url, "/v1/chat/completions");
      assert.equal(body.reasoning_effort, undefined);
      const chunk = (delta, finish_reason = null) => ({ id: "chat_fixture", object: "chat.completion.chunk", created: 1, model, choices: [{ index: 0, delta, finish_reason }] });
      for (const event of [chunk({ role: "assistant", content: "PO" }), chunk({ content: "NG" }), chunk({}, "stop")]) res.write(`data: ${JSON.stringify(event)}\n\n`);
      res.write("data: [DONE]\n\n");
    }
    res.end();
  } catch (error) {
    failures.push(error);
    res.writeHead(400);
    res.end("fixture rejected request");
  }
});

function terminate(child) {
  if (child.pid) {
    try { process.kill(-child.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
  }
}

function start(name, args) {
  const home = join(root, name);
  mkdirSync(join(home, ".recall"), { recursive: true });
  mkdirSync(join(home, ".codex"));
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  writeFileSync(join(home, ".recall/rx.toml"), `[provider.magpie]\nbase_url = "${endpoint}/v1"\n`);
  writeFileSync(join(home, ".codex/config.toml"), `model_provider = "unselected"\n[model_providers.unselected]\nname = "unselected"\nbase_url = "${endpoint}/unselected"\nwire_api = "responses"\nenv_key = "OPENAI_API_KEY"\nsupports_websockets = false\nrequest_max_retries = 0\nstream_max_retries = 0\n`);
  const env = { HOME: home, RX_HOME: join(home, "agent"), CODEX_HOME: join(home, ".codex"), OPENAI_API_KEY: "magpie", PATH: `${join(root, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`, RX_NO_UPDATE: "1", RX_NO_INSTALL: "1", RX_NO_YOLO: "1", NO_COLOR: "1" };
  const child = spawn(process.env.RX_BIN ?? join(repo, "target/debug/rx"), ["--provider", "magpie", ...args], { cwd: home, env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  children.add(child);
  let stdout = "", stderr = "";
  child.stdout.on("data", chunk => stdout += chunk);
  child.stderr.on("data", chunk => stderr += chunk);
  const timer = setTimeout(() => terminate(child), 15000);
  const done = once(child, "close").then(([code, signal]) => {
    assert.equal(code, 0, `${name}: exit=${code}, signal=${signal}\n${stderr}\n${stdout}\n${failures.join("\n")}`);
    return { stdout, stderr };
  }).finally(() => { clearTimeout(timer); terminate(child); children.delete(child); });
  done.catch(() => {});
  return { child, done, home };
}

async function native(name, args, path) {
  const before = requests.length;
  surface = name;
  const run = start(name, args);
  run.child.stdin.end();
  const { stdout, stderr } = await run.done;
  assert.match(stdout, /PONG/);
  assert.doesNotMatch(stderr, /No models match pattern|No models found matching|does not match any available/);
  assert.equal(requests.slice(before).filter(request => request.body).length, 1);
  assert.equal(requests.at(-1).path, path);
  assert.equal(failures.length, 0, failures.join("\n"));
  console.log(`${name}: PONG, full nested model ID, authenticated ${path}`);
}

async function acp() {
  const before = requests.length;
  surface = "ACP";
  const run = start("acp", ["agent", "acp"]);
  const pending = new Map();
  const updates = [];
  let nextId = 0;
  const lines = createInterface({ input: run.child.stdout });
  lines.on("line", line => {
    try {
      const message = JSON.parse(line);
      if (message.method === "session/update") updates.push(message.params.update);
      if (message.id !== undefined) {
        const waiter = pending.get(message.id);
        assert.ok(waiter, `unexpected ACP message: ${line}`);
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
        else waiter.resolve(message.result);
      }
    } catch (error) { for (const waiter of pending.values()) waiter.reject(error); terminate(run.child); }
  });
  const request = (method, params) => {
    const id = ++nextId;
    const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    run.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return Promise.race([result, run.done.then(() => { throw new Error(`ACP exited during ${method}`); })]);
  };
  const init = await request("initialize", { protocolVersion: 1, clientCapabilities: { session: { configOptions: { boolean: {} } } } });
  assert.equal(init.protocolVersion, 1);
  const created = await request("session/new", { cwd: run.home, mcpServers: [] });
  const models = created.configOptions.find(option => option.id === "model").options.flatMap(option => option.options ?? [option]);
  assert.ok(models.some(option => option.value === qualified));
  const changed = await request("session/set_config_option", { sessionId: created.sessionId, configId: "model", value: qualified });
  assert.equal(changed.configOptions.find(option => option.id === "model").currentValue, qualified);
  const thinking = changed.configOptions.find(option => option.id === "thinking");
  assert.equal(thinking.currentValue, "off");
  assert.deepEqual(thinking.options.map(option => option.value), ["off"]);
  assert.equal(changed.configOptions.some(option => option.id === "fast"), false);
  assert.deepEqual(changed._meta.lody.modelCapabilities.models[qualified], { effortValues: ["off"], fastMode: false });
  const result = await request("session/prompt", { sessionId: created.sessionId, prompt: [{ type: "text", text: "Reply PONG." }] });
  assert.equal(result.stopReason, "end_turn");
  assert.equal(updates.filter(update => update.sessionUpdate === "agent_message_chunk").map(update => update.content.text ?? "").join(""), "PONG");
  run.child.stdin.end();
  await run.done;
  assert.equal(requests.slice(before).filter(request => request.body).length, 1);
  assert.equal(requests.at(-1).path, "/v1/chat/completions");
  assert.equal(failures.length, 0, failures.join("\n"));
  console.log("ACP: qualified model selected, Thinking off, Fast unavailable, streamed PONG, end_turn");
}

try {
  mkdirSync(join(root, "bin"));
  const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
  for (const [name, source] of [["rx-agent", "agent/src/cli.ts"], ["pi", "agent/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"]]) writeFileSync(join(root, "bin", name), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(join(repo, source))} "$@"\n`, { mode: 0o700 });
  const codex = process.env.CODEX_BIN ?? spawnSync("which", ["codex"], { encoding: "utf8" }).stdout.trim();
  assert.ok(codex, "Install native Codex 0.163.0 or set CODEX_BIN");
  const version = spawnSync(codex, ["--version"], { encoding: "utf8", timeout: 5000, env: { HOME: root, PATH: process.env.PATH } });
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), "codex-cli 0.163.0", "Use Codex 0.163.0 to retain the regression witness; set CODEX_BIN to its executable");
  symlinkSync(resolve(codex), join(root, "bin/codex"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  await native("Codex exec -c", ["codex", "exec", "--skip-git-repo-check", "-m", model, "-c", 'model_reasoning_effort="none"', "Reply PONG."], "/v1/responses");
  await native("Pi", ["pi", "--model", qualified, "--no-session", "-p", "Reply PONG."], "/v1/responses");
  await acp();
  console.log("Coverage boundary: real Magpie availability and Lody UI rendering require host acceptance.");
} finally {
  for (const child of children) terminate(child);
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
}
