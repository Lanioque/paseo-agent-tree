import { PluginTranslationRuntime } from "@getpaseo/plugin/client/host";
import { describe, expect, it } from "vitest";
import {
  basename,
  elapsedMs,
  formatAgo,
  formatDuration,
  formatElapsed,
  formatTokens,
  parseTime,
  shortModel,
  stepLine,
  stepSubject,
  stepName,
  stepTitle,
  sumTokens,
  tokenBreakdown,
  tokenCount,
  toolCalls,
  toolDisplayName,
  transcriptFooter,
} from "../client/format";
import { messages, type Translate } from "../client/messages";

const english = new PluginTranslationRuntime({ getLocale: () => "en", subscribe: () => () => {} });
const t: Translate = (key, ...args) => english.t(messages, key, ...args);
const translation = { t, locale: english.locale };

// Client formatters only (client/format.ts). Expected strings follow Claude Code's desktop app.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatTokens", () => {
  it("keeps small counts whole", () => {
    expect(formatTokens(0, translation)).toBe("0");
    expect(formatTokens(7, translation)).toBe("7");
    expect(formatTokens(950, translation)).toBe("950");
    expect(formatTokens(999.4, translation)).toBe("999");
  });

  it("uses one decimal and drops a trailing .0", () => {
    expect(formatTokens(1000, translation)).toBe("1k");
    expect(formatTokens(1234, translation)).toBe("1.2k");
    expect(formatTokens(45_200, translation)).toBe("45.2k");
    expect(formatTokens(12_000, translation)).toBe("12k");
    expect(formatTokens(123_456, translation)).toBe("123.5k");
    expect(formatTokens(1_240_000, translation)).toBe("1.2M");
    expect(formatTokens(12_400_000, translation)).toBe("12.4M");
    expect(formatTokens(3_400_000_000, translation)).toBe("3.4B");
  });

  it("moves to the next unit instead of printing 1000k", () => {
    expect(formatTokens(999.6, translation)).toBe("1k");
    expect(formatTokens(999_960, translation)).toBe("1M");
    expect(formatTokens(999_960_000, translation)).toBe("1B");
  });

  it("reads bad input as zero", () => {
    expect(formatTokens(-5, translation)).toBe("0");
    expect(formatTokens(Number.NaN, translation)).toBe("0");
  });
});

describe("formatDuration (finished work)", () => {
  it("shows up to three units, the later ones padded", () => {
    expect(formatDuration(0, t)).toBe("0s");
    expect(formatDuration(400, t)).toBe("0s");
    expect(formatDuration(7 * SECOND, t)).toBe("7s");
    expect(formatDuration(83 * SECOND, t)).toBe("1m 23s");
    expect(formatDuration(65 * SECOND, t)).toBe("1m 05s");
    expect(formatDuration(12 * MINUTE, t)).toBe("12m 00s");
    expect(formatDuration(HOUR + 2 * MINUTE + 5 * SECOND, t)).toBe("1h 02m 05s");
    expect(formatDuration(2 * DAY + 3 * HOUR + 10 * MINUTE + 30 * SECOND, t)).toBe("2d 03h 10m");
  });

  it("rounds to the second and clamps bad input to 0s", () => {
    expect(formatDuration(59_600, t)).toBe("1m 00s");
    expect(formatDuration(-3_000, t)).toBe("0s");
    expect(formatDuration(Number.NaN, t)).toBe("0s");
  });
});

describe("formatElapsed (live work)", () => {
  it("is as short as it can be", () => {
    expect(formatElapsed(0, t)).toBe("now");
    expect(formatElapsed(-50, t)).toBe("now");
    expect(formatElapsed(45 * SECOND, t)).toBe("45s");
    expect(formatElapsed(83 * SECOND, t)).toBe("1m 23s");
    expect(formatElapsed(3 * MINUTE, t)).toBe("3m");
    expect(formatElapsed(12 * MINUTE + 40 * SECOND, t)).toBe("12m");
    expect(formatElapsed(HOUR + 5 * MINUTE, t)).toBe("1h 5m");
    expect(formatElapsed(2 * HOUR, t)).toBe("2h");
    expect(formatElapsed(2 * DAY + 3 * HOUR, t)).toBe("2d 3h");
    expect(formatElapsed(3 * DAY, t)).toBe("3d");
  });
});

describe("relative times", () => {
  const now = Date.parse("2026-11-03T10:00:00Z");

  it("says how long ago", () => {
    expect(formatAgo("2026-11-03T09:59:58Z", now, t)).toBe("now");
    expect(formatAgo("2026-11-03T09:59:30Z", now, t)).toBe("30s ago");
    expect(formatAgo("2026-11-03T09:57:00Z", now, t)).toBe("3m ago");
    expect(formatAgo("2026-11-03T08:00:00Z", now, t)).toBe("2h ago");
    expect(formatAgo("2026-10-30T10:00:00Z", now, t)).toBe("4d ago");
  });

  it("treats future times as now and unknown times as empty", () => {
    expect(formatAgo("2026-11-03T10:05:00Z", now, t)).toBe("now");
    expect(formatAgo(null, now, t)).toBe("");
    expect(formatAgo("not a date", now, t)).toBe("");
    expect(parseTime("")).toBeNull();
  });

  it("measures elapsed time to the end, or to now while running", () => {
    expect(elapsedMs("2026-11-03T09:58:00Z", "2026-11-03T09:59:05Z", now)).toBe(65_000);
    expect(elapsedMs("2026-11-03T09:58:00Z", null, now)).toBe(120_000);
    expect(elapsedMs(null, null, now)).toBeNull();
  });
});

describe("counters", () => {
  it("counts tool calls and tokens in Claude Code's words", () => {
    expect(toolCalls(1, t)).toBe("1 tool call");
    expect(toolCalls(12, t)).toBe("12 tool calls");
    expect(tokenCount(1, translation)).toBe("1 token");
    expect(tokenCount(45_200, translation)).toBe("45.2k tokens");
  });

  it("prints the transcript counter line", () => {
    expect(transcriptFooter(12, 45_200, "1m 23s", translation)).toBe("12 tool calls · 45.2k tokens · 1m 23s");
    expect(transcriptFooter(1, 1, "", translation)).toBe("1 tool call · 1 token");
  });

  it("breaks tokens down, leaving out zero counters", () => {
    expect(tokenBreakdown({ input: 12_300, output: 3_400, cacheRead: 1_200_000, cacheWrite: 45_000 }, 88_000, translation)).toBe(
      "12.3k in · 3.4k out · 1.2M cache read · 45k cache write · 88k context",
    );
    expect(tokenBreakdown({ input: 10, output: 0, cacheRead: 0, cacheWrite: 0 }, null, translation)).toBe("10 in");
  });

  it("sums every token counter", () => {
    expect(sumTokens({ input: 10, output: 20, cacheRead: 300, cacheWrite: 4 })).toBe(334);
  });
});

describe("shortModel", () => {
  it("names the family and its version", () => {
    expect(shortModel("claude-opus-4-5-20251101")).toBe("Opus 4.5");
    expect(shortModel("claude-sonnet-4-20250514")).toBe("Sonnet 4");
    expect(shortModel("claude-3-5-haiku-20241022")).toBe("Haiku 3.5");
    expect(shortModel("claude-opus-5-5")).toBe("Opus 5.5");
    expect(shortModel("claude-sonnet-4-5[1m]")).toBe("Sonnet 4.5");
    expect(shortModel("us.anthropic.claude-haiku-4-5-20251001-v1:0")).toBe("Haiku 4.5");
    expect(shortModel("opus")).toBe("Opus");
  });

  it("leaves other names unchanged", () => {
    expect(shortModel("gpt-5")).toBe("gpt-5");
  });
});

describe("labels", () => {
  it("shortens MCP tool names and names text and thinking steps", () => {
    expect(toolDisplayName("mcp__github__search_issues")).toBe("github · search_issues");
    expect(toolDisplayName("Bash")).toBe("Bash");
    expect(stepName({ kind: "thinking", tool: null }, t)).toBe("Thinking");
    expect(stepName({ kind: "text", tool: null }, t)).toBe("Text");
  });

  it("joins the step name and title on one line", () => {
    expect(stepLine({ kind: "tool", tool: "Bash", title: "Run tsc --noEmit" }, t)).toBe("Bash · Run tsc --noEmit");
    expect(stepLine({ kind: "tool", tool: "Read", title: "  " }, t)).toBe("Read");
    expect(stepLine({ kind: "tool", tool: "StructuredOutput", title: "StructuredOutput {\"a\":1}" }, t)).toBe('StructuredOutput · {"a":1}');
    expect(stepTitle({ kind: "tool", tool: "Bash", title: "Bash: ls" })).toBe("ls");
    expect(stepTitle({ kind: "text", tool: null, title: "Textual analysis" })).toBe("Textual analysis");
  });

  it("names a file tool's file, not its whole path, on one-line rows", () => {
    const read = { kind: "tool", tool: "Read", title: "/var/folders/ab/cdefgh/T/scratch/todo.js" } as const;
    expect(stepSubject(read)).toBe("todo.js");
    expect(stepLine(read, t)).toBe("Read · todo.js");
    expect(stepTitle(read)).toBe(read.title);
    expect(stepLine({ kind: "tool", tool: "Edit", title: "~/Documents/paseo-agent-tree/client/rows.ts" }, t)).toBe("Edit · rows.ts");
    expect(stepSubject({ kind: "tool", tool: "Grep", title: "TODO in /work/src" })).toBe("TODO in /work/src");
  });

  it("takes the last path segment and pluralises", () => {
    expect(basename("/Users/a/Documents/my-repo/")).toBe("my-repo");
    expect(basename("C:\\work\\repo")).toBe("repo");
    expect(t("agents", { count: 1 })).toBe("1 agent");
    expect(t("agents", { count: 3 })).toBe("3 agents");
  });
});

it("uses the active Spanish locale for token counts, times and contributed labels", () => {
  const spanish = new PluginTranslationRuntime({ getLocale: () => "es-CO", subscribe: () => () => {} });
  const translate: Translate = (key, ...args) => spanish.t(messages, key, ...args);
  expect(tokenCount(45_200, { t: translate, locale: spanish.locale })).toBe("45,2 mil tokens");
  expect(formatElapsed(83_000, translate)).toBe("1 min 23 s");
  expect(spanish.resolve(messages.message("openTree"))).toBe("Abrir árbol de agentes");
  expect(spanish.resolve(messages.message("openTree"), "de")).toBe("Open agent tree");
  spanish.dispose();
});
