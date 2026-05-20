# pi-footer

A Pi coding agent extension that adds a beautiful, information-rich single-line footer to the TUI status bar.

## Features

The footer displays:

- **Model name** — currently active AI model
- **Context usage bar** — visual progress bar showing context window utilization (green → yellow → red)
- **Context percentage** — human-readable context usage percentage
- **Working directory** — current project path
- **Git branch status** — current branch with dirty file (`*`) and ahead/behind (`↑`/`↓`) indicators
- **Token usage** — input and output token counts (formatted as `k`/`M`)

All information is packed into a single line that automatically fits the terminal width.

## Installation

1. Place this extension in your Pi extensions directory
2. Restart Pi — the footer will be active by default

## Commands

| Command | Description |
|---------|-------------|
| `pi-footer` | Toggle the pretty footer on/off |

## How It Works

The footer is installed on `session_start` and `model_select` events. It subscribes to branch changes and re-renders whenever the context or git status changes.

A short-lived cache (2s) is used for git status queries to avoid unnecessary subprocess calls.

## Configuration

No configuration is needed — the footer works out of the box. Use the `pi-footer` command to disable it temporarily.
