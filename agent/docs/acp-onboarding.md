# ACP onboarding

This document owns RX-MODEL-001 and RX-ACP-001 under the [agent design contract](../DESIGN.md).

## Model resolution

The model is `--model`, then `RX_MODEL`, then `model` in `$RX_HOME/config.json`. In an rx launch, a missing `model` selects `RX_AGENT_PROVIDER`'s `defaultModel` with a stderr note, and a `model` of another provider, or one that cannot be resolved in that launch, falls back to `defaultModel` with a stderr note naming the reason. Without a launch, the CLI requires a resolvable model. Standalone ACP accepts a startup model before these defaults. If no model is configured, ACP selects an available model from stored credentials before environment-only credentials. Each group uses the pi 1.5.0 default order, then its first available model. Explicit invalid models fail without fallback. Missing credentials return ACP authentication-required, including on load. An unknown `thinking` name is always an error. Model resolution and ACP recovery of recognized levels use the nearest supported level (pi-ai `clampThinkingLevel`), including `off` when the model cannot disable thinking. Explicit ACP setters remain strict under RX-ACP-002.

## ACP session contract

ACP v1 uses SDK 2.5.0 session configuration options for model, thinking, and supported Fast controls. New and loaded sessions report a complete snapshot. Setters return and notify the complete updated snapshot. Changes apply only between prompts and stay in memory. New and load accept startup choices over current launch defaults. ACP advertises DeepSeek API key login independently of client capabilities and requires explicit Lody credential form support to authenticate. The credential form persists credentials before success. Other providers keep their CLI login path. New sessions with no user operation and only header records are removed on connection closure. Existing, loaded, configured, prompted, and forked sessions remain. No legacy model setter, permission modes, permission requests, or Plan control is advertised.

## Login and first model

Standalone `rx-agent acp` uses the existing `$RX_HOME/auth.json` store.
It does not read the launcher's provider configuration. Existing launcher users keep their Custom ACP command.
ACP advertises `deepseek:api_key` as an agent authentication method, including when the client declares no elicitation capability.
Authentication requires both `elicitation.form` and `auth._meta.lody.credentialForm.version === 1`.
Only that explicit Lody capability permits one request-scoped credential form.
The key field uses `_meta.lody.elicitation: {version:1, secret:true}`.
This negotiated Lody extension departs from the ACP elicitation RFD prohibition on forms that collect credentials.
Generic form support alone never permits credential input.
Other clients must run `rx-agent login deepseek` in an interactive terminal on the agent machine, under the same user and `RX_HOME`.
Rx does not advertise automatic terminal authentication because ACP appends login arguments to the configured `acp` invocation.
Decline, cancellation, empty input, or failed persistence rejects authentication. A successful response means that Rx saved the key.
A model request must still establish whether the provider accepts that key.
Other providers and subscription OAuth use `rx-agent login`. Existing stored credentials remain available to ACP.

Without credentials, new and load return `-32000 Authentication required` before validating a stale model selection.
Credentials with no available models produce a separate configuration error.
An explicit unavailable model fails on both new and load. Rx never silently selects another provider for that error.
The CLI still requires a model. Standalone ACP without a configured model uses stored credentials before environment-only credentials.
Within each group, `src/acp-model.ts` follows the [pi 1.5.0 defaults](https://github.com/earendil-works/pi/blob/f9a26365568127461c47a07a37dcb42c140a3ac5/packages/coding-agent/src/core/model-resolver.ts#L10-L53), then its first available model.
The map belongs to Rx because pi does not export it. Review the map whenever the pinned pi version changes.
The configuration snapshot reports the selected model before the user sends a prompt.

Lody starts a separate capability probe after login. That process needs neither `RX_MODEL` nor a prior session selection.
On connection closure, Rx removes only new sessions with no user operation and no records beyond headers or session metadata.
Loading, configuring, prompting, or forking preserves a session. Rx never scans or removes old empty sessions.
Registry and Custom binaries share the default home, so deployment must preserve compatibility with existing credentials and session records.

For Lody acceptance, use a Custom entry that starts this checkout's binary with `acp`.
Start with an isolated `RX_HOME` and no model configuration. Log in with the DeepSeek secret form.
Make sure that capability refresh supplies models. Make sure that the selected provider and model appear before the first prompt.
Read a known file through a real model request. Cancel a running shell tool and make sure that the turn stops.
Restart the process and load the same native session ID without repeating its tools.
Remove its credentials, make sure that load returns authentication-required, log in again, and send the prompt again.
Lody does not automatically resend the failed prompt after login.
For an unavailable saved model, explicitly select an available model and retry load with the same native session ID.
Lody requires a populated capability cache to show its model menu after startup failure.
These Custom checks do not establish Registry installation, icon rendering, other platforms, or browser OAuth.

## Startup configuration

`session/new` and `session/load` accept `_meta.lody.sessionConfig`:
`{version:1, modelId?, configOptionValues}`.
Rx applies model, thinking, then Fast before the first snapshot or agent.
A nonempty string `modelId` overrides `configOptionValues.model`.
`changeSessionConfig` checks credentials, validates thinking, clamps thinking on model changes, and resets Fast.
Fast requires boolean client support. Unsupported models ignore saved `fast:false` and reject `fast:true`.

Startup thinking uses the nearest supported level (pi-ai `clampThinkingLevel`) for recognized unsupported levels.
The response and `config_option_update` report the actual configuration.
Explicit setters reject unsupported thinking.
Unknown names, invalid types, and other invalid option values fail with `invalidParams`.

Unknown keys are ignored. A malformed `modelId` or option map does not discard the other's valid values.
Without version 1, Rx uses launch defaults. Model choices stay out of the session log.
