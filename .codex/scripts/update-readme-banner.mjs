#!/usr/bin/env node

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import https from "https";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..", "..");
const README_PATH = path.join(ROOT, "README.md");
const BANNER_TEMPLATE_PATH = path.join(ROOT, ".codex", "banner.md");

function runGit(args, fallback = "") {
  try {
    return execFileSync("git", args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return fallback;
  }
}

function runGitLines(args) {
  const output = runGit(args, "");
  return output ? output.split(/\r?\n/).filter(Boolean) : [];
}

function normalizeRemoteUrl(remoteUrl) {
  if (!remoteUrl) {
    return "https://github.com/github/awesome-copilot";
  }

  if (remoteUrl.startsWith("git@github.com:")) {
    return `https://github.com/${remoteUrl.slice("git@github.com:".length).replace(/\.git$/, "")}`;
  }

  return remoteUrl.replace(/\.git$/, "");
}

function parseGitHubRepo(upstreamUrl) {
  const normalized = normalizeRemoteUrl(upstreamUrl);
  const match = normalized.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)$/i);
  if (!match) {
    return null;
  }

  return {
    owner: match[1],
    repo: match[2],
    repoUrl: normalized,
  };
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: {
          "User-Agent": "awesome-copilot-for-codex-banner-updater",
          Accept: "application/vnd.github+json",
        },
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          if (response.statusCode && response.statusCode >= 400) {
            reject(new Error(`HTTP ${response.statusCode} for ${url}`));
            return;
          }
          resolve(JSON.parse(body));
        });
      },
    );

    request.on("error", reject);
  });
}

function detectEol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function stripExistingBanner(readmeText) {
  const lines = readmeText.split(/\r?\n/);

  if (lines[0]?.trim() !== "> [!WARNING]") {
    return readmeText;
  }

  if (!lines[1]?.includes("**Adapted for Codex**")) {
    return readmeText;
  }

  let index = 0;
  while (index < lines.length && (lines[index].startsWith(">") || lines[index].trim() === "")) {
    index += 1;
  }

  while (index < lines.length && lines[index].trim() === "") {
    index += 1;
  }

  return lines.slice(index).join(detectEol(readmeText));
}

async function resolveUpstreamMetadata() {
  const upstreamUrl = normalizeRemoteUrl(runGit(["remote", "get-url", "upstream"]));
  const candidateRefs = [
    runGit(["symbolic-ref", "--short", "refs/remotes/upstream/HEAD"], ""),
    "upstream/main",
    "upstream/master",
  ].filter(Boolean);

  for (const ref of candidateRefs) {
    const sha = runGit(["rev-parse", "--verify", ref], "");
    if (!sha) {
      continue;
    }

    return {
      upstreamUrl,
      upstreamRef: ref,
      upstreamSha: sha,
      upstreamCommitDate: runGit(["show", "-s", "--format=%cs", sha], "unknown"),
      upstreamCommitUrl: `${upstreamUrl}/commit/${sha}`,
    };
  }

  const remoteHeadLines = runGitLines(["ls-remote", "--symref", "upstream", "HEAD"]);
  if (remoteHeadLines.length > 0) {
    let branch = "main";
    let sha = "unknown";

    for (const line of remoteHeadLines) {
      if (line.startsWith("ref: ")) {
        const match = line.match(/^ref:\s+refs\/heads\/([^\s]+)\s+HEAD$/);
        if (match) {
          branch = match[1];
        }
      } else if (line.endsWith("\tHEAD")) {
        sha = line.split("\t")[0];
      }
    }

    if (sha !== "unknown") {
      return {
        upstreamUrl,
        upstreamRef: `upstream/${branch}`,
        upstreamSha: sha,
        upstreamCommitDate: "unknown",
        upstreamCommitUrl: `${upstreamUrl}/commit/${sha}`,
      };
    }
  }

  const gitHubRepo = parseGitHubRepo(upstreamUrl);
  if (gitHubRepo) {
    try {
      const repoInfo = await fetchJson(`https://api.github.com/repos/${gitHubRepo.owner}/${gitHubRepo.repo}`);
      const branch = repoInfo.default_branch || "main";
      const commitInfo = await fetchJson(`https://api.github.com/repos/${gitHubRepo.owner}/${gitHubRepo.repo}/commits/${branch}`);

      return {
        upstreamUrl,
        upstreamRef: `upstream/${branch}`,
        upstreamSha: commitInfo.sha || "unknown",
        upstreamCommitDate: commitInfo.commit?.committer?.date?.slice(0, 10) || "unknown",
        upstreamCommitUrl: commitInfo.html_url || `${upstreamUrl}/commits/${branch}`,
      };
    } catch {
      // Fall through to unknown values.
    }
  }

  return {
    upstreamUrl,
    upstreamRef: "upstream/main",
    upstreamSha: "unknown",
    upstreamCommitDate: "unknown",
    upstreamCommitUrl: upstreamUrl,
  };
}

async function renderBanner(template) {
  const metadata = await resolveUpstreamMetadata();
  const upstreamShaShort = metadata.upstreamSha === "unknown" ? metadata.upstreamSha : metadata.upstreamSha.slice(0, 8);
  const bannerRefreshDate = new Date().toISOString().slice(0, 10);

  return template
    .replaceAll("{{UPSTREAM_URL}}", metadata.upstreamUrl)
    .replaceAll("{{UPSTREAM_REF}}", metadata.upstreamRef)
    .replaceAll("{{UPSTREAM_SHA_SHORT}}", upstreamShaShort)
    .replaceAll("{{UPSTREAM_COMMIT_URL}}", metadata.upstreamCommitUrl)
    .replaceAll("{{UPSTREAM_COMMIT_DATE}}", metadata.upstreamCommitDate)
    .replaceAll("{{BANNER_REFRESH_DATE}}", bannerRefreshDate);
}

async function main() {
  const bannerTemplate = fs.readFileSync(BANNER_TEMPLATE_PATH, "utf8").trim();
  const readme = fs.readFileSync(README_PATH, "utf8");
  const eol = detectEol(readme);
  const renderedBanner = (await renderBanner(bannerTemplate)).replace(/\r?\n/g, eol);
  const body = stripExistingBanner(readme).replace(/^\uFEFF/, "").trimStart();
  const nextReadme = `${renderedBanner}${eol}${eol}${body}${eol}`;

  fs.writeFileSync(README_PATH, nextReadme);

  console.log(`Updated README banner in ${README_PATH}`);
}

await main();
