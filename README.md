# PDF Resize

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Version](https://img.shields.io/badge/version-0.4.0-blue)](./manifest.json)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.8%2B-7c3aed?logo=obsidian&logoColor=white)](https://obsidian.md/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/tests-vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

Resize embedded PDFs in Obsidian with the same wiki-link width syntax used for images.

See [CHANGELOG.md](./CHANGELOG.md) for release history.

## Features

- Uses familiar syntax: `![[file.pdf|500]]`
- Supports relative widths such as `![[file.pdf|75%]]`
- Works in Reading view and Live Preview
- Accepts whole-number widths from `1` to `4096` pixels and enforces a minimum rendered width of `100px`
- Keeps embeds responsive without exceeding the available note width
- Leaves PDFs without a valid width at Obsidian's default size
- Choose a PDF embed's width with a command in Source mode or Live Preview
- Preview and normalize PDF widths throughout the current note in one undoable operation
- Offers 320/500/720px widths and Custom width next to the cursor after `|` inside a PDF wiki embed
- Makes no network requests; passive rendering leaves notes untouched, and explicit width commands edit only the chosen Markdown embeds

## Installation

1. Download `main.js`, `manifest.json`, and `styles.css`.
2. Create `.obsidian/plugins/pdf-resize/` inside your vault.
3. Copy all three files into that folder.
4. Reload Obsidian.
5. Open **Settings → Community plugins** and enable **PDF Resize**.

## Usage

Add a pixel width after the PDF filename:

```markdown
![[documents/example.pdf|500]]
```

The rendered PDF is `500px` wide in Reading view and Live Preview. In a narrower pane, it shrinks to fit the available space. Source mode shows the Markdown text, so no resize is applied there.

Widths must be whole numbers from `1` through `4096`. Values from `1` through `99` are clamped to the minimum rendered width of `100px`; values from `100` through `4096` are used as written. `0`, values above `4096`, and malformed values are ignored:

```markdown
![[example.pdf|0]]
![[example.pdf|4097]]
![[example.pdf|wide]]
```

For example, `![[example.pdf|10]]` renders at `100px`, while `![[example.pdf|500]]` renders at `500px`.

`![[example.pdf]]` keeps Obsidian's default PDF size.

### Relative width

Use `![[file.pdf|75%]]` to occupy 75% of the containing block's available content width in Reading view and Live Preview. The width follows both shrinking and expanding panes; inside lists and callouts it follows that local block. Height changes proportionally.

Percentages must be whole numbers from `1%` through `100%`, without spaces. The rendered minimum is `100px`, capped by the available space: `1%` in an 800px block renders at 100px, and in an 80px block at 80px. Leading zeros are accepted within a maximum of three digits (`075%` means `75%`). `0%`, `101%`, decimals, signs, and additional units are ignored.

Percentage syntax is an extension provided by **PDF Resize** and requires the plugin to be enabled. It is not a native Obsidian PDF sizing guarantee. Existing pixel widths continue to work as before.

### Choose a width while typing

In Source mode or Live Preview, type `|` inside a PDF wiki embed, for example `![[Paper.pdf|]]`. A menu next to the cursor offers **320 px**, **500 px**, **720 px**, and **Custom width…**. Choose with the arrow keys and Enter, or click a value.

Typing digits filters the presets; **Custom width…** remains available even when none match. It opens the custom-width dialog directly, prefilled with the existing numeric suffix. Enter pixels (`100`–`4096`) or a percentage (`1%`–`100%`), then confirm to replace only that suffix. Cancelling leaves the note unchanged. Press Escape to dismiss the menu and continue typing any supported width manually, such as `640`. Suggestions do not restrict manual input or change the note until you choose a value. They also work while typing an unfinished `![[Paper.pdf|`; choosing a preset inserts only the number, so you can finish the brackets yourself. Existing closing brackets, page/height parameters, and surrounding text are preserved.

Suggestions appear only for an empty or numeric width suffix of a PDF embed. They leave text aliases, other link types, code, comments, and frontmatter alone. Closing the menu or disabling the plugin cancels pending choices. The command below remains available for changing or resetting an existing width.

### Normalize PDF widths in the current note

1. Open a Markdown note in Source mode or Live Preview and run **PDF Resize: Normalize PDF widths in current note** from the command palette. You can assign a hotkey in Obsidian settings. The command processes the whole active note, regardless of cursor position or selection.
2. Choose a width. The initial value is **500px**; presets offer **320 px**, **500 px**, and **720 px**. Enter a custom whole-number pixel width (`100`–`4096`) or percentage (`1%`–`100%`) in the same input, without spaces. Percentage rendering requires PDF Resize to remain enabled, as described above.
3. Choose **All eligible PDF embeds** or **Only PDF embeds without a size**. The second mode means embeds with no `|` separator; existing pixel or percentage aliases are left as written. Empty aliases (`![[Paper.pdf|]]`), text aliases, and unsupported sizes such as `500px` are protected and skipped in both modes.
4. Review the counts and list of source lines, occurrences, old/new widths, and skip reasons. Longer lists have **Previous** and **Next** pages; the counts cover the complete note. Changing width or mode updates the preview without editing anything. **Apply changes** is disabled for invalid input or when nothing would change.
5. Select **Apply changes** to apply the complete previewed batch. One **Undo** restores the whole batch; **Redo** reapplies it. **Cancel** or Escape leaves the note unchanged.

For example, applying 500px to all eligible embeds changes:

```markdown
![[Paper.pdf#page=3&selection=1,2,3,4]]
![[Paper.pdf|720]]
```

to:

```markdown
![[Paper.pdf#page=3&selection=1,2,3,4|500]]
![[Paper.pdf|500]]
```

Paths, page/selection parameters, and surrounding text are preserved. Code examples, frontmatter, HTML/Obsidian comments, escaped embeds, incomplete or ambiguous links, and other file types are excluded. Already identical canonical widths create no edit; legacy widths below 100px and supported percentage widths can be replaced in the all-eligible mode.

If the note changes while the preview is open, or its originating file/view/editor is no longer active and editable, the entire batch is rejected with retry guidance. Run the command again for a fresh preview. Closing the dialog, starting another batch, or disabling the plugin cancels pending application. The command never processes other notes or modifies PDF files.

### Change width with a command

1. In Source mode or Live Preview, place a single cursor anywhere inside a PDF wiki embed, including its `![[` marker or closing brackets.
2. Open the command palette and select **PDF Resize: Change PDF width** (search for `PDF` or `Change PDF width`).
3. Choose **320 px**, **500 px**, **720 px**, **Custom width…**, or **Reset width**.

Custom width accepts whole numbers from `100` through `4096` for pixels, or `1%` through `100%` for relative widths, without spaces. For example, enter `500` or `75%`. Invalid values show feedback without changing the note. Existing manually written widths of `1`–`99` remain supported and render at `100px`. To assign a shortcut, find **PDF Resize: Change PDF width** under **Settings → Hotkeys**.

Choosing `500` changes `![[Paper.pdf#page=3&height=400]]` to `![[Paper.pdf#page=3&height=400|500]]`. Choosing `75%` instead writes `![[Paper.pdf#page=3&height=400|75%]]`. The command can switch between pixels and percentages. Reset removes only a recognized pixel or percentage width, preserving the path and PDF parameters. One Undo reverses a change; Redo reapplies it. Cancelling or choosing the existing width makes no edit.

The command stays visible in the palette in every view. When invoked in Reading view or without an active Markdown note, it explains how to switch to editing without changing anything. It targets only the embed containing the cursor, even when the same PDF appears twice. It does nothing in Reading view, outside a PDF wiki embed, with selected text or multiple cursors, or inside code, comments, and frontmatter. The position immediately after the final `]]` is outside the embed.

Text aliases such as `![[Paper.pdf|Article title]]` and unsupported suffixes such as `|500px` are protected: the command explains the refusal and leaves them unchanged. Edit those aliases manually if you want to replace them with a supported width. If the note or active editor changes while the picker is open, the command asks you to retry instead of applying an old selection.

## Support development

If you find this plugin useful, consider supporting its development.

[![Support my work](docs/assets/support-my-work.svg)](https://github.com/Puhhh#support-my-work)

All plugin features remain free.

## Development

Use Node.js 24 for parity with the reference plugin toolchain.

```bash
npm ci
npm run dev
npm run lint
npm test
npm run build
```

- `npm ci` installs the locked dependency set used by CI and release builds.
- `npm install` is appropriate when intentionally updating dependencies.
- `npm run dev` builds in watch mode.
- `npm run lint` checks source and tests.
- `npm test` runs the Vitest suite.
- `npm run build` creates production `main.js`.

Do not edit `main.js` by hand.

Inline completion uses the public `EditorSuggest` API and a guarded compatibility adapter for Obsidian's internal suggestion ordering, because the built-in wiki-link provider also claims PDF aliases. The adapter moves only PDF Resize's registered provider, preserves other providers' order, and uses normal plugin cleanup. Its registry layout was checked statically in the Obsidian 1.15.1 application bundle; this is not live UI verification or a public API guarantee. If the expected layout is unavailable, inline completion is disabled with one notice and the width command remains usable.

Development dependency overrides pin patched Moment and Minimatch versions where upstream tooling still requests vulnerable releases. The JSON schema validator is updated within 5.x to support Minimatch's named exports. Recheck these overrides when updating the parent packages; they do not change Obsidian runtime dependencies.

## Release

GitHub Releases are published by GitHub Actions when a version tag is pushed.

1. Update `package.json`, `package-lock.json`, `manifest.json`, `versions.json`, and `CHANGELOG.md`.
2. Run `npm run lint`, `npm test`, `npm run build`, and `npm audit --omit=dev --audit-level=high`.
3. Commit the release changes, open a pull request into `main`, and merge it.
4. Create and push a signed version tag from `main`:

```bash
git tag -s -m "X.Y.Z" X.Y.Z HEAD
git push origin main
git push origin X.Y.Z
```

The release workflow verifies that the tag version matches `package.json`, `manifest.json`, and `versions.json`, audits production dependencies, runs lint and tests, rebuilds `main.js`, creates GitHub artifact attestations, and uploads `manifest.json`, `main.js`, and `styles.css`. Obsidian requires the GitHub release tag to match `manifest.json` exactly, so use `1.0.0`, not `v1.0.0`.

## Manual verification

- Check `![[file.pdf|500]]` in Reading view and Live Preview.
- Switch between both views and edit the width in Live Preview.
- Check two PDF embeds with different widths in the same note.
- Check PDF paths with spaces and subfolders.
- Scroll a long note until an off-screen PDF becomes visible.
- Check `1`, `10`, and `99`; confirm each renders at `100px` with the toolbar and first PDF page visible.
- Check `100`, `399`, `500`, and `4096`; confirm each uses the requested width.
- Confirm `0`, `4097`, decimals, negative numbers, text, and mixed values are ignored.
- Confirm `![[file.pdf]]` and non-PDF embeds stay unchanged.
- Resize the pane below and above requested width.
- Check `1%`, `75%`, and `100%` in Reading view and Live Preview alongside pixel widths; confirm percentage widths grow and shrink with their containing blocks, without progressive shrinking after repeated updates.
- For `75%`, check blocks of 800/1200/400px produce 600/900/300px PDFs. Check lists/callouts use their local content width, excluding padding.
- Check `1%` uses the 100px minimum where space permits and fits a block narrower than 100px. Check hidden/off-screen embeds recover when shown; switching to Source mode or disabling the plugin removes sizing.
- Confirm `0%`, `101%`, fractional percentages, signs, and spaces receive no plugin sizing.
- Reload Obsidian and confirm sizing still works without console errors.
- In Source mode and Live Preview, test the width command from the palette and an assigned hotkey: presets, custom `100`/`4096`, reset, cancellation, and one-step Undo/Redo separate from preceding typing.
- Paste `40960` into custom input; confirm it stays intact and is rejected, along with `99`, `500px`, and decimal values.
- Use Custom width to set `1%`, `75%`, and `100%`; replace a percentage with a pixel preset and reset a percentage, checking parameters and Undo/Redo. Confirm current percentages are labelled with `%`, and `0%`/`101%`/fractional values show validation feedback.
- Confirm the command changes only the chosen occurrence when two embeds use the same PDF, preserving page and height parameters.
- Confirm text aliases, code examples (including nested lists/callouts), comments, frontmatter, and malformed links are never edited.
- Change the note or active editor while the picker is open, then confirm a choice; verify it asks for a retry without modifying either note.
- Open a picker and disable the plugin; confirm no pending choice can edit the note.
- In Source mode and Live Preview, type `|` in a PDF embed; choose each preset with Enter and a click. Check filtering by `5`, Escape followed by manual `640`, and unfinished links without duplicate or auto-inserted brackets.
- Choose **Custom width…** after `|` in both complete and unfinished PDF embeds; confirm pixel/percentage input, initial numeric suffix, cancellation, one-step Undo/Redo, preserved parameters/brackets, and rejection after switching notes or moving the cursor.
- Confirm inline suggestions never appear in text aliases, non-PDF links, code, comments, or frontmatter; switching notes or moving the cursor before selection must not apply a stale choice.

## Privacy and safety

PDF Resize works locally. It does not make network requests, collect data, log note contents, or change PDF files. Passive rendering and displaying suggestions do not write notes. Choosing an inline preset or confirming a width/reset in **Change PDF width** edits only the chosen embed in the current note; these edits use Obsidian's editor history and can be undone.
