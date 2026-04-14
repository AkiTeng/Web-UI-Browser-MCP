import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { ensureDir, writeText } from "./utils.js";

export async function copyToClipboard(text) {
  await new Promise((resolve, reject) => {
    const child = spawn("pbcopy", [], { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `pbcopy exited with code ${code}`));
    });
    child.stdin.end(text);
  });
}

export async function zipDirectory(sourceDir, zipFilePath) {
  await ensureDir(path.dirname(zipFilePath));
  try {
    await fs.unlink(zipFilePath);
  } catch {}

  await new Promise((resolve, reject) => {
    const child = spawn("zip", ["-qr", zipFilePath, "."], {
      cwd: sourceDir,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `zip exited with code ${code}`));
    });
  });

  return zipFilePath;
}

export async function writeSummary(reportDir, summaryText) {
  const summaryPath = path.join(reportDir, "summary.md");
  await writeText(summaryPath, summaryText);
  return summaryPath;
}

export function buildSummary(session) {
  const lines = [];
  lines.push("# Web UI Audit Summary");
  lines.push("");
  lines.push(`- URL: ${session.pageInfo?.url || "unknown"}`);
  lines.push(`- Title: ${session.pageInfo?.title || "unknown"}`);
  lines.push(`- Allowed Domains: ${session.allowedDomains.join(", ")}`);
  lines.push(`- Read Only: ${String(session.readOnly)}`);
  lines.push(`- Report Dir: ${session.reportDir}`);

  if (session.selectedComponent) {
    lines.push(`- Selected Selector: ${session.selectedComponent.selector}`);
    lines.push(`- Selected Tag: ${session.selectedComponent.tagName}`);
  }

  if (session.latestArtifacts.component) {
    lines.push(`- Component Capture: ${session.latestArtifacts.component.dir}`);
  }
  if (session.latestArtifacts.assets) {
    lines.push(`- Asset Capture: ${session.latestArtifacts.assets.dir}`);
  }
  if (session.latestArtifacts.runtime) {
    lines.push(`- Runtime Capture: ${session.latestArtifacts.runtime.dir}`);
  }
  if (session.latestArtifacts.trace) {
    lines.push(`- Trace Capture: ${session.latestArtifacts.trace.dir}`);
  }

  lines.push("");
  lines.push("## Notes");
  lines.push("");
  lines.push("- 结果只代表浏览器端可见和可执行的部分。");
  lines.push("- 如果 bundle 被混淆或站点未暴露 source map，无法还原服务器端原始工程。");
  lines.push("- 请求头里的 cookie、authorization、token 已做脱敏。");

  return lines.join("\n");
}

