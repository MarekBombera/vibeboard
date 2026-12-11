# Fix: Assets folder symlink escape - Overview for review

Source of truth: `blueprint/history/fixes/assets-symlink-escape.md`. This file is the steering summary, not the build spec.

## TL;DR

Before this fix the panel's webview served `.vibeboard/assets/` directly, and it followed symlinks. A symlink committed in a cloned repo (`assets/x.png -> ~/.ssh/id_rsa`) would have put that file's bytes into a frame. Now the webview serves no workspace folder at all. The extension host reads each asset itself through the disk lib. It refuses a symlink at any level, a file type outside a fixed list, an odd name and a file over 64 MB. It reads one file at a time (giving up on one after 30 s) and sends the chrome a `data:` copy. A frame loads at most 256 different asset files. Every request gets exactly one answer, `null` on any failure. For the user nothing changes: `src="assets/hero.jpg"` still works. The agent's guide gains one sentence naming the allowed types and saying symlinks do not load.

## Key loop

```mermaid
sequenceDiagram
    participant Frame as Frame (sandboxed)
    participant Chrome
    participant Host as Extension host
    participant Disk as .vibeboard/assets/
    Chrome->>Chrome: stamp finds src="assets/hero.jpg"
    Chrome->>Host: asset:read { requestId, name: "hero.jpg" }
    Note over Host: one read at a time
    Host->>Disk: lstat each level, open O_NOFOLLOW, realpath inside assets/, read at most 64 MB
    Disk-->>Host: bytes
    Host-->>Chrome: asset:loaded { requestId, dataUrl | null }
    Chrome->>Frame: document with the data: copy
```

## Rule logic

```mermaid
flowchart TD
    A[asset:read] --> B{trusted, folder, valid message?}
    B -- no --> N[asset:loaded null + log]
    B -- yes --> C{safe name, known type?}
    C -- no --> N
    C -- yes --> D{every level a real dir, file a regular file, at most 64 MB?}
    D -- no --> N
    D -- yes --> E{realpath still inside assets/?}
    E -- no --> N
    E -- yes --> Y[asset:loaded data: URL]
    A -. any fs error .-> N
```

## What you will see

- **Normal assets:** they render exactly as before.
- **A symlinked, oversized or slow asset, or one past a frame's 256th file:** it shows as a broken image, and the Vibeboard Output channel logs `panel.asset`. No banner.

## Decisions locked

- **Host reads, chrome shows:** the read moves to the host because only Node can refuse symlinks reliably (`lstat`, `O_NOFOLLOW`).
- **Webview roots:** they go back to extension files only, and the chrome CSP drops `connect-src`.
- **Answers:** every asset request gets exactly one answer, and any failure (even an unexpected fs error) is `null`, not an error banner.
- **One read at a time:** each read holds about 250 MB at the 64 MB cap, plus the copy to the webview. A read that takes over 30 s is answered `null` and the queue moves on.
- **Per-frame cap:** at most 256 different asset files per frame, counted by file, so remote, `data:` and repeated references take no slot.
- **File types:** png, apng, jpg/jpeg/jfif, gif, webp, avif, svg, ico, bmp, webm, mp4/m4v and ogv. The skill lists them, and a test keeps the list and the skill in step.
- **Query strings:** `assets/hero.png?v=2` loads `hero.png`.
- **Kept as they were:** the chrome cache (one read per file, cleared on Reload from disk), `FRAME_CSP`, and disk and export keeping `assets/…`.

## Out of scope

- **Swap race:** a swap after the final `realpath` check is still followed on any platform. A `ponytail:` comment marks it.
- **Other folders:** assets still come only from the first workspace folder.

## Glossary

| Term | Why it exists |
|------|---------------|
| `localResourceRoots` | The folders the webview may load files from directly; this fix removes the assets folder from it |
| Symlink | A file that points at another path; the reason the folder check could be escaped |
| `O_NOFOLLOW` | An open flag that fails on a symlink instead of following it |

## Your actions

- **F5 check:** a symlink in `assets/` renders broken, a normal asset still renders, and a 60 MB `.webm` plays (F-515). This joins the deferred F5 checks.
- **Open follow-ups:** P3s F-533 to F-538 stay in the findings ledger (abandoned reads, refusal-path posts, a test assertion, format characters in the log, the map's cap note, a bytes note).

## Done means

- **Gates:** every Verify step and `pnpm test:browser` are green (`pnpm verify` as one command stops on the unrelated `docs/issues/` format check). An independent Sonnet 5.5 high review of the final commit passed.
- **Leftovers:** no `assetsBase` and no `connect-src` remain in `src` or `tests/browser`.
- **Disk tests:** they prove a symlink at every level is refused.
