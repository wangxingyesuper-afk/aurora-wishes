#!/usr/bin/env node
/**
 * Publish the checked-in source and the prebuilt docs/ folder to GitHub, then
 * configure GitHub Pages (main branch, /docs). Requires a GITHUB_TOKEN with
 * repository write access. No token is ever written to disk by this script.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const token = (process.env.GITHUB_TOKEN || '').trim();
const apiBase = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
const branch = process.env.GITHUB_BRANCH || 'main';
const pagesPath = '/docs';
const repoName = process.env.GITHUB_REPO || 'aurora-wishes';
const skipDirs = new Set(['node_modules', '.git', '.vite', '_shots', '_tmp', 'out', '.npm-cache', 'node_modules_cache']);
const skipFiles = new Set(['.DS_Store', 'Thumbs.db', '.deploy-token.json', '.deploy-device.json']);

if (!token) {
  console.error('GITHUB_TOKEN is missing. Set it in the environment and run again.');
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'aurora-wishes-publisher',
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(urlPath, { method = 'GET', body, allow = [] } = {}) {
  const response = await fetch(`${apiBase}${urlPath}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (allow.includes(response.status)) return null;
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    const message = typeof data === 'object' && data ? `${data.message || ''} ${data.errors ? JSON.stringify(data.errors) : ''}` : String(data || '');
    throw new Error(`${method} ${urlPath} -> HTTP ${response.status}: ${message.trim()}`);
  }
  return data;
}

async function collectFiles(dir, relative = '') {
  const files = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      files.push(...await collectFiles(full, rel));
    } else if (entry.isFile()) {
      if (skipFiles.has(entry.name) || entry.name.endsWith('.log')) continue;
      files.push({ rel, full });
    }
  }
  return files;
}

async function uploadFile(owner, repoName, rel, full) {
  const data = await fs.readFile(full);
  const blob = await api(`/repos/${owner}/${repoName}/git/blobs`, {
    method: 'POST',
    body: { content: data.toString('base64'), encoding: 'base64' },
  });
  return { path: rel, mode: '100644', type: 'blob', sha: blob.sha };
}

async function main() {
  const user = await api('/user');
  const owner = user.login;
  console.log(`Signed in as @${owner}`);

  let repo = await api(`/repos/${owner}/${repoName}`, { allow: [404] });
  if (!repo) {
    console.log(`Creating public repository ${owner}/${repoName}…`);
    repo = await api('/user/repos', {
      method: 'POST',
      body: {
        name: repoName,
        description: 'Aurora Wishes · 极光星愿 — an original interactive 3D particle Christmas tree with a photo nebula, wish fireworks, music and shareable posters.',
        homepage: `https://${owner.toLowerCase()}.github.io/${repoName}/`,
        private: false,
        has_issues: true,
        has_wiki: false,
        auto_init: false,
      },
    });
  } else {
    console.log(`Using existing repository ${repo.full_name}`);
    if (repo.permissions && repo.permissions.push === false) {
      throw new Error(`The token cannot push to ${repo.full_name}.`);
    }
  }

  const refPath = `/repos/${owner}/${repoName}/git/ref/heads/${encodeURIComponent(branch)}`;
  let headSha = null;
  let baseTree = null;
  const existingRef = await api(refPath, { allow: [404, 409] });
  if (existingRef?.object?.sha) {
    headSha = existingRef.object.sha;
    const commit = await api(`/repos/${owner}/${repoName}/git/commits/${headSha}`);
    baseTree = commit.tree.sha;
  }
  if (!headSha) {
    console.log('Bootstrapping the empty repository with its first commit…');
    const seeded = await api(`/repos/${owner}/${repoName}/contents/README.md`, {
      method: 'PUT',
      body: {
        message: 'Initialize Aurora Wishes',
        content: Buffer.from('# Aurora Wishes\n').toString('base64'),
      },
    });
    headSha = seeded.commit.sha;
    const seededCommit = await api(`/repos/${owner}/${repoName}/git/commits/${headSha}`);
    baseTree = seededCommit.tree.sha;
  }

  const files = await collectFiles(root);
  console.log(`Uploading ${files.length} files…`);
  const treeEntries = [];
  let index = 0;
  for (const file of files) {
    index += 1;
    treeEntries.push(await uploadFile(owner, repoName, file.rel, file.full));
    if (index % 12 === 0 || index === files.length) console.log(`  blobs ${index}/${files.length}`);
  }

  const treeBody = { tree: treeEntries };
  if (baseTree) treeBody.base_tree = baseTree;
  const tree = await api(`/repos/${owner}/${repoName}/git/trees`, { method: 'POST', body: treeBody });
  const commit = await api(`/repos/${owner}/${repoName}/git/commits`, {
    method: 'POST',
    body: {
      message: 'Deploy Aurora Wishes ✦',
      tree: tree.sha,
      ...(headSha ? { parents: [headSha] } : {}),
    },
  });
  if (headSha) {
    await api(`/repos/${owner}/${repoName}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    });
  } else {
    await api(`/repos/${owner}/${repoName}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha: commit.sha },
    });
  }
  console.log(`Committed ${commit.sha.slice(0, 10)} on ${branch}`);

  const latestRepo = await api(`/repos/${owner}/${repoName}`);
  if (latestRepo.default_branch !== branch) {
    await api(`/repos/${owner}/${repoName}`, { method: 'PATCH', body: { default_branch: branch } });
  }

  let pages = await api(`/repos/${owner}/${repoName}/pages`, { allow: [404] });
  if (!pages) {
    pages = await api(`/repos/${owner}/${repoName}/pages`, {
      method: 'POST',
      body: { source: { branch, path: pagesPath }, build_type: 'legacy' },
    });
    console.log('GitHub Pages enabled.');
  } else {
    pages = await api(`/repos/${owner}/${repoName}/pages`, {
      method: 'PUT',
      body: { source: { branch, path: pagesPath }, build_type: 'legacy' },
    });
    console.log('GitHub Pages source set to main /docs.');
  }

  const publicUrl = `https://${owner.toLowerCase()}.github.io/${repoName}/`;
  console.log(`Expected URL: ${publicUrl}`);
  console.log('Waiting for the Pages build (up to 4 minutes)…');
  const deadline = Date.now() + 240000;
  let built = false;
  while (Date.now() < deadline) {
    await wait(5000);
    const latest = await api(`/repos/${owner}/${repoName}/pages`, { allow: [404] });
    if (latest?.status === 'errored') throw new Error('GitHub Pages reported a build error.');
    if (latest?.status === 'built' || latest?.status === 'built_with_warnings') built = true;
    try {
      const response = await fetch(`${publicUrl}?deploy=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
      if (response.ok) {
        const html = await response.text();
        if (html.includes('Aurora Wishes')) built = true;
      }
    } catch {
      // DNS and TLS for a new Pages site can take a minute; keep polling.
    }
    if (built) break;
    console.log('  still building…');
  }
  console.log(JSON.stringify({ url: publicUrl, repository: `https://github.com/${owner}/${repoName}`, built }));
  if (!built) console.log('Pages is still building. Open the URL above in a minute.');
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
