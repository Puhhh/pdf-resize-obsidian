# Changelog

All notable changes to this project will be documented in this file.

The format uses Keep a Changelog-style categories, and the project follows Semantic Versioning.

## [Unreleased]

## [0.4.0] - 2026-12-09

### Added

- Add **Normalize PDF widths in current note** with 320/500/720px presets, custom pixel or percentage widths, all-eligible or missing-size modes, and a paginated preview before explicit application.
- Apply batch width changes in one editor transaction while preserving PDF parameters and protecting aliases and literal examples. Reject stale previews and cancel pending sessions when dismissed or unloaded.

## [0.3.0] - 2026-12-09

### Fixed

- Place the custom-width label above its input and space action buttons to avoid overlap in narrow dialogs.

### Added

- Support whole percentage PDF widths from `1%` through `100%`, such as `![[file.pdf|75%]]`, relative to the containing block in Reading view and Live Preview. Width follows pane changes, with a 100px minimum capped by available space.
- Add **Custom width…** to the inline menu after `|`, opening pixel/percentage input directly with the existing numeric suffix prefilled. Confirming edits only that suffix; cancellation and stale choices leave the note unchanged.
- Accept percentage widths in **Custom width…** and allow the width command to replace or reset pixel and percentage sizes while preserving PDF parameters.

## [0.2.0] - 2026-12-07

### Added

- Offer inline 320/500/720px suggestions after `|` inside PDF wiki embeds, with keyboard/click selection, numeric filtering, and Escape to continue manual sizing.
- Add **Change PDF width** for the PDF wiki embed under a single cursor in Source mode or Live Preview, with 320/500/720px presets, custom widths of 100–4096px, and numeric-width reset.
- Preserve PDF link parameters and editor Undo/Redo; protect text aliases and literal code/comment examples, cancel stale choices, and document explicit command edits to Markdown notes.

### Fixed

- Keep **Change PDF width** visible in the command palette outside editing mode and show guidance instead of hiding the command.

## [0.1.2] - 2026-12-06

### Added

- Added optional support links for users who wish to support ongoing development. All plugin features remain free.

### Security

- Update vulnerable development dependencies and pin patched transitive tooling dependencies; plugin behavior and Obsidian compatibility remain unchanged.

## [0.1.1] - 2026-07-30

### Fixed

- Remove excess vertical space after resized PDFs in Live Preview while keeping the native PDF viewer functional.
- Remove the `!important` style override flagged by the Obsidian community plugin review.
- Remove the deprecated TypeScript `baseUrl` option for compatibility with TypeScript 6 and later.

## [0.1.0] - 2026-07-29

### Added

- Initial public release of PDF Resize for Obsidian.
- Resize embedded PDFs in Reading view and Live Preview with wiki-link widths such as `![[file.pdf|500]]`.
- Accept whole-number widths from `1` through `4096` pixels, with requests below `100` pixels rendered at the `100px` compatibility minimum.
- Keep resized PDFs responsive without exceeding the available note width.
- Leave PDFs without a valid width at Obsidian's default size.

### Fixed

- Preserve Obsidian's native PDF viewer layout and remove unused vertical space after visual scaling.
- Apply and reapply PDF sizing when Obsidian omits rendered alias attributes, replaces render lifecycles, switches views, or restores a previously hidden layout.
