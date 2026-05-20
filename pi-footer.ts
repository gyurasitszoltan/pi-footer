import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { execFileSync } from "node:child_process";

type GitCache = {
	cwd: string;
	checkedAt: number;
	status: string;
};

const CONTEXT_BAR_WIDTH = 10;
const GIT_CACHE_MS = 2_000;
let gitCache: GitCache | undefined;
let enabled = true;

function formatTokens(value: number): string {
	if (!Number.isFinite(value) || value <= 0) return "0";
	if (value < 1_000) return `${Math.round(value)}`;
	if (value < 1_000_000) return `${(value / 1_000).toFixed(1)}k`;
	return `${(value / 1_000_000).toFixed(1)}M`;
}

function contextColor(percent: number): "success" | "warning" | "error" {
	if (percent >= 85) return "error";
	if (percent >= 65) return "warning";
	return "success";
}

function contextGraph(percent: number | undefined, theme: any): string {
	if (percent === undefined) {
		return theme.fg("dim", `[${"░".repeat(CONTEXT_BAR_WIDTH)}]`);
	}

	const safePercent = Math.max(0, Math.min(100, percent));
	const filled = safePercent > 0 ? Math.max(1, Math.round(safePercent / 10)) : 0;
	const empty = CONTEXT_BAR_WIDTH - filled;
	const color = contextColor(safePercent);

	return (
		theme.fg("dim", "[") +
		theme.fg(color, "█".repeat(filled)) +
		theme.fg("dim", "░".repeat(empty)) +
		theme.fg("dim", "]")
	);
}

function getTokenTotals(ctx: any): { input: number; output: number } {
	let input = 0;
	let output = 0;

	for (const entry of ctx.sessionManager.getEntries()) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const message = entry.message as AssistantMessage;
		if (!message.usage) continue;
		input += message.usage.input ?? 0;
		output += message.usage.output ?? 0;
	}

	return { input, output };
}

function gitStatus(cwd: string, branch: string | null): string {
	if (!branch) return "";

	const now = Date.now();
	if (gitCache && gitCache.cwd === cwd && now - gitCache.checkedAt < GIT_CACHE_MS) {
		return gitCache.status;
	}

	let suffix = "";
	try {
		const status = execFileSync("git", ["status", "--porcelain=v2", "--branch"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});

		const lines = status.split("\n").filter(Boolean);
		const dirty = lines.some((line) => !line.startsWith("#"));
		const aheadLine = lines.find((line) => line.startsWith("# branch.ab "));
		const aheadMatch = aheadLine?.match(/\+([0-9]+) -([0-9]+)/);
		const ahead = aheadMatch ? Number(aheadMatch[1]) : 0;
		const behind = aheadMatch ? Number(aheadMatch[2]) : 0;

		const parts: string[] = [];
		if (dirty) parts.push("*");
		if (ahead) parts.push(`↑${ahead}`);
		if (behind) parts.push(`↓${behind}`);
		suffix = parts.length ? ` ${parts.join(" ")}` : "";
	} catch {
		suffix = "";
	}

	const result = `(${branch}${suffix})`;
	gitCache = { cwd, checkedAt: now, status: result };
	return result;
}

function fitLine(segments: string[], width: number): string {
	const line = segments.join(" ");
	return truncateToWidth(line, width, "…");
}

function installFooter(ctx: any): void {
	if (!enabled) return;

	ctx.ui.setFooter((tui: any, theme: any, footerData: any) => {
		const unsubscribeBranch = footerData.onBranchChange(() => tui.requestRender());

		return {
			dispose: unsubscribeBranch,
			invalidate() {},
			render(width: number): string[] {
				const usage = ctx.getContextUsage?.();
				const percent = typeof usage?.percent === "number" ? usage.percent : undefined;
				const percentText = percent === undefined ? "?%" : `${Math.round(percent)}%`;
				const percentStyled =
					percent === undefined
						? theme.fg("dim", percentText)
						: theme.fg(contextColor(percent), percentText);

				const { input, output } = getTokenTotals(ctx);
				const branch = footerData.getGitBranch?.() ?? null;
				const git = gitStatus(ctx.cwd, branch);
				const model = ctx.model?.id ?? "no-model";

				const segments = [
					theme.fg("accent", model),
					contextGraph(percent, theme),
					percentStyled,
					theme.fg("muted", ctx.cwd),
					git ? theme.fg(git.includes("*") ? "warning" : "success", git) : "",
					theme.fg("dim", "in:"),
					theme.fg("accent", formatTokens(input)),
					theme.fg("dim", "out:"),
					theme.fg("accent", formatTokens(output)),
				].filter(Boolean);

				const line = fitLine(segments, width);
				const padding = Math.max(0, width - visibleWidth(line));
				return [line + " ".repeat(padding)];
			},
		};
	});
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		installFooter(ctx);
	});

	pi.on("model_select", async (_event, ctx) => {
		installFooter(ctx);
	});

	pi.registerCommand("pi-footer", {
		description: "Toggle the pretty single-line footer",
		handler: async (_args, ctx) => {
			enabled = !enabled;
			if (enabled) {
				installFooter(ctx);
				ctx.ui.notify("Pretty footer enabled", "info");
			} else {
				ctx.ui.setFooter(undefined);
				ctx.ui.notify("Pretty footer disabled", "info");
			}
		},
	});
}
