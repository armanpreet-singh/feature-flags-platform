# Code review workflow

This repository uses GitHub Actions for automated verification and Robin for optional AI-assisted pull-request review.

## Automated reviews

Robin runs when a pull request is opened, reopened, or marked ready for review. To request another review after pushing changes, add a PR comment whose first line is:

```text
/robin
```

`/review` is also supported. Only repository users with write access or higher can trigger a manual review. New commits do not trigger another AI review automatically; use `/robin` when another pass is needed.

The review is advisory. It does not approve or merge pull requests and does not block merges by requesting changes.

## Required GitHub Actions secrets

Robin uses an OpenAI-compatible API endpoint. For a zero-cost starting configuration, create an OpenRouter account, create an API key in its dashboard, and add these **repository Actions secrets**:

| Secret | Value |
| --- | --- |
| `LLM_API_KEY` | Your OpenRouter API key |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` |
| `LLM_MODEL` | `openrouter/free` |

In GitHub, go to **Settings → Secrets and variables → Actions → New repository secret** and create all three secrets. Never commit the API key, add it to a workflow file, or paste it into a pull-request comment.

The workflow checks for all three secrets before starting Robin. Until they are present, the AI review job is skipped and a setup notice appears in the Actions run.

OpenRouter's free models currently have a shared daily request limit (documented as 50 requests/day for free usage). The free router chooses among available models, so availability and review quality can vary. GitHub Actions minutes are also subject to the repository owner's GitHub plan limits.

## Privacy and review scope

Robin is configured with `agent-mode: off` and a 50,000-character diff limit. This keeps the review to a single-pass diff review and avoids sending a repository snapshot or unrelated files. **The pull-request diff is still sent to OpenRouter and the model provider it selects.** Review the provider's current privacy/data-retention terms before enabling this for sensitive code. Do not include secrets or production data in source diffs.

## Existing checks

The existing `.github/workflows/ci.yml` remains the authoritative automated verification pipeline. It runs the pinned workspace toolchain, disposable PostgreSQL migrations/schema checks, TypeScript checks, application tests, SDK tests, builds, smoke tests, and Compose validation. Robin supplements these deterministic checks; it does not replace them.

## Re-running a review manually

1. Open the pull request.
2. Add a comment starting with `/robin`.
3. Open the **Actions** tab to inspect the Robin run and its review output.
