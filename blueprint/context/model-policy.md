# Model selection for delegated work

Choose the column from the **active parent model** in the runtime metadata. Claude uses the Claude column and OpenAI models use the OpenAI column, including inside Cursor. The editor name, installed CLIs, previous review packet and reviewer file headers do not identify the parent model.

| Delegated role | Claude | OpenAI | Effort |
| --- | --- | --- | --- |
| Spec writer, implementer, Breaker | `claude-opus-5-5` | `gpt-6.3-astra` | `medium` |
| Literalist, single reviewer, mechanical work | `claude-sonnet-5-5` | `gpt-6.2-sol` | `high` |

These assignments apply when a task already calls for a subagent. They grant no permission to delegate. Direct work stays in the active session. In particular, the active model judges both reports in `/feature-review-fix` without spawning a reviewer or changing models.

## Before delegation

1. Resolve the provider and all required roles before starting any reviewer. Check available models and efforts when the runtime exposes them. If the provider is unknown or unsupported, or the runtime cannot launch the required isolated agents with these settings, stop and name the missing capability or model. Never substitute a different model, provider or self-review.
2. Pass model and effort explicitly where supported. Never use `xhigh`. Use Opus at `high` or Fable only on Bombic's explicit request for that task. Report any conflict with a required review assignment before proceeding.
3. For reviews, give each reviewer a fresh context with the same raw inputs, its own role instructions and no parent transcript or other reviewer's conclusions. Require read-only review and the actual model ID from runtime metadata. Never infer the actual model from the assignment.

### Claude

Keep the native Claude agent frontmatter in `.cursor/agents/feature-review-*.md` aligned with the table. Use the named roles for spec review. When Claude Code takes aliases, pass `opus` or `sonnet` with the assigned effort. Check the returned version even when using an alias.

### OpenAI

Use the exact OpenAI IDs in the table. In Codex, check `list_agent_models` when available. For each reviewer call `spawn_agent` with `fork_turns="none"`, explicit `model` and `reasoning_effort`, and a separate task name. For spec review, direct the agent to read the Markdown body after the matching agent file's YAML header. The Claude model field is adapter metadata only. Include the packet paths and read-only constraint in the task because the child has no chat history. For code audits use the audit instructions and diff instead of the spec-only agent files.

## Validate before accepting a review

Check each role against its selected column. Compare both launch metadata and the returned model ID when available. OpenAI requires exact equality. Claude accepts the assigned ID or the same family and version token (`opus-5-5` or `sonnet-5-5`) with an optional provider prefix or dated suffix. Reject a known mismatch, swapped roles or a reported effort override even if another field is unknown. Stop before writing a packet or receipt and explain which role failed.

For spec review, the exact response `unknown (runtime did not expose exact model)` is allowed only after an explicit assignment with no known mismatch. Preserve it verbatim and mark that review `model unverified`. Independent audits retain the stricter adapter, model and evidence requirements in the [independent review contract](../../.cursor/skills/audit/reference/independent-review.md). An incompatible pending request must be resolved explicitly before delegation.
