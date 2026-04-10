/**
 * @file   doc-agent.mjs
 * @brief  Post-commit documentation agent — reads changed source files and uses
 *         Claude to add/update file headers and inline comments, then commits
 *         the result as a follow-up "docs:" commit.
 *
 * Usage:
 *   node scripts/doc-agent.mjs              # normal run (post-commit hook)
 *   node scripts/doc-agent.mjs --dry-run    # print proposed changes, don't write
 *   node scripts/doc-agent.mjs --all        # document every tracked source file
 *   node scripts/doc-agent.mjs --file path  # process a single file on demand
 *
 * Requires:
 *   ANTHROPIC_API_KEY environment variable (add to .env or shell profile)
 *
 * The script exits 0 in all non-fatal cases so it never blocks a git commit.
 */

// ---------------------------------------------------------------------------
// Node built-in modules — these ship with Node.js, no npm install needed.
// In C++ terms: this is the standard library. "node:" prefix is the modern
// way to import built-ins; avoids name collisions with npm packages.
// ---------------------------------------------------------------------------
import { execSync }                    from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, extname, dirname }   from 'node:path';
import { fileURLToPath }               from 'node:url';

// ---------------------------------------------------------------------------
// Third-party SDK — installed via npm into node_modules/.
// Anthropic's official Node client wraps the REST API.
// ---------------------------------------------------------------------------
import Anthropic from '@anthropic-ai/sdk';

// ---------------------------------------------------------------------------
// __dirname equivalent for ES Modules.
//
// In CommonJS (the older Node module system), __dirname was a built-in giving
// the directory of the current file — like argv[0] dirname in C.
// ES Modules removed it. This two-liner reconstructs it from import.meta.url,
// which is the file:// URL of the current module.
// ---------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = resolve(__dirname, '..');   // project root (one level up from scripts/)

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** File extensions the agent will process. */
const WATCHED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.sql']);

/**
 * Path patterns to skip even if the extension matches.
 * RegExp.test() is used — this is like std::regex_search.
 */
const SKIP_PATTERNS = [
  /node_modules/,
  /\.db$/,
  /package-lock\.json$/,
  /\/dist\//,
  /scripts\/doc-agent/,   // don't recurse on ourselves
];

// ---------------------------------------------------------------------------
// Git helpers
// ---------------------------------------------------------------------------

/**
 * Returns the list of files changed in the most recent commit.
 *
 * `execSync` runs a shell command synchronously and returns its stdout as a
 * string — like popen() in C but blocking.  The { encoding: 'utf8' } option
 * returns a JS string instead of a Buffer (raw byte array).
 *
 * On the very first commit there is no HEAD~1, so we fall back to listing
 * all files tracked by HEAD using `git show`.
 */
function getChangedFiles() {
  try {
    // Verify a parent commit exists before diffing against it.
    execSync('git rev-parse HEAD~1', { cwd: ROOT, stdio: 'pipe' });
    const out = execSync('git diff HEAD~1 HEAD --name-only', {
      cwd: ROOT, encoding: 'utf8',
    });
    return out.trim().split('\n').filter(Boolean);
  } catch {
    // First commit — list everything HEAD knows about.
    try {
      const out = execSync('git show --name-only --format="" HEAD', {
        cwd: ROOT, encoding: 'utf8',
      });
      return out.trim().split('\n').filter(Boolean);
    } catch {
      return [];
    }
  }
}

/**
 * Returns true if this file path should be documented.
 * Array.some() short-circuits like std::any_of.
 */
function shouldProcess(filePath) {
  const ext = extname(filePath);                              // e.g. ".jsx"
  if (!WATCHED_EXTENSIONS.has(ext)) return false;
  return !SKIP_PATTERNS.some((pattern) => pattern.test(filePath));
}

// ---------------------------------------------------------------------------
// Claude API call
// ---------------------------------------------------------------------------

/**
 * Sends a file's content to Claude and returns the documented version.
 *
 * @param {Anthropic} client   - Initialized Anthropic API client
 * @param {string}    filePath - Relative path (used as context in the prompt)
 * @param {string}    content  - Current file content
 * @returns {Promise<string>}    Updated file content with added documentation
 *
 * The function is `async` — it returns a Promise that resolves to the string.
 * Callers use `await` to get the resolved value, just like Rust's .await.
 */
async function documentFile(client, filePath, content) {
  // Read the system prompt from the sibling markdown file.
  // This is the "persona" and rules we give Claude before the conversation starts.
  const systemPrompt = readFileSync(
    resolve(__dirname, 'doc-agent-prompt.md'),
    'utf8',
  );

  // Create a single-turn conversation with Claude.
  // max_tokens caps the output length. 16384 handles even large JSX files.
  const message = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 16384,
    system:     systemPrompt,
    messages: [
      {
        role: 'user',
        content: [
          `File path: \`${filePath}\``,
          '',
          'Add or update the file header and inline comments per your instructions.',
          'Return ONLY the complete updated file — no code fences, no preamble.',
          '',
          '```',
          content,
          '```',
        ].join('\n'),
      },
    ],
  });

  // message.content is an array of content blocks. For text responses the
  // first block has type 'text' and a .text string property.
  return message.content[0].text;
}

// ---------------------------------------------------------------------------
// Commit helper
// ---------------------------------------------------------------------------

/**
 * Stages the given files and creates a documentation commit.
 * The "[skip docs]" marker in the commit message is read by the post-commit
 * hook to prevent infinite recursion (hook → commit → hook → …).
 */
function commitDocs(updatedFiles) {
  // Stage each file individually. Quoting handles paths with spaces.
  for (const f of updatedFiles) {
    execSync(`git add "${f}"`, { cwd: ROOT });
  }
  execSync(
    `git commit -m "docs: auto-update file documentation [skip docs]"`,
    { cwd: ROOT },
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Walks the working tree and returns every source file git knows about,
 * filtered through shouldProcess().
 *
 * `git ls-files` lists all files tracked by the index (staged or committed).
 * It doesn't include untracked files, which is intentional — we only want to
 * document files that are part of the repo, not temp files or build artifacts.
 */
function getAllTrackedFiles() {
  const out = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' });
  return out.trim().split('\n').filter(Boolean).filter(shouldProcess);
}

async function main() {
  const dryRun     = process.argv.includes('--dry-run');
  const allFiles   = process.argv.includes('--all');
  const singleFile = process.argv.indexOf('--file');

  // Exit silently (code 0) if no API key — never block a commit.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.log('[doc-agent] ANTHROPIC_API_KEY not set — skipping');
    return;
  }

  // Instantiate the Anthropic client. It reads ANTHROPIC_API_KEY automatically
  // from process.env if you don't pass apiKey explicitly, but being explicit
  // is clearer here.
  const client = new Anthropic({ apiKey });

  // Determine which files to process.
  let toProcess;
  if (allFiles) {
    // --all mode: document every tracked source file in the repo.
    toProcess = getAllTrackedFiles();
  } else if (singleFile !== -1 && process.argv[singleFile + 1]) {
    // --file mode: process exactly one file given on the command line.
    toProcess = [process.argv[singleFile + 1]];
  } else {
    // Normal mode: process files changed in the last commit.
    const changed = getChangedFiles();
    toProcess = changed.filter(shouldProcess);
  }

  if (toProcess.length === 0) {
    console.log('[doc-agent] No relevant files changed — nothing to document');
    return;
  }

  console.log(`[doc-agent] Documenting ${toProcess.length} file(s)…`);

  const updatedFiles = [];

  // Process files sequentially to avoid hammering the API with parallel
  // requests. `for...of` with `await` inside is the idiomatic way to do
  // sequential async work — like a loop over a Rust async iterator.
  for (const relPath of toProcess) {
    const absPath = resolve(ROOT, relPath);

    let content;
    try {
      content = readFileSync(absPath, 'utf8');
    } catch {
      // File was deleted in this commit — nothing to document.
      continue;
    }

    console.log(`[doc-agent]   → ${relPath}`);

    try {
      const documented = await documentFile(client, relPath, content);

      if (dryRun) {
        // Print a unified-diff-style preview instead of writing.
        console.log(`\n${'─'.repeat(60)}\n${relPath}\n${'─'.repeat(60)}`);
        console.log(documented);
      } else {
        writeFileSync(absPath, documented, 'utf8');
        updatedFiles.push(relPath);
      }
    } catch (err) {
      // Log but continue — one API error shouldn't abort the whole run.
      console.error(`[doc-agent] Error on ${relPath}: ${err.message}`);
    }
  }

  if (!dryRun && updatedFiles.length > 0) {
    commitDocs(updatedFiles);
    console.log(`[doc-agent] Committed documentation for ${updatedFiles.length} file(s)`);
  }
}

// ---------------------------------------------------------------------------
// Top-level await isn't available at the script level in all environments,
// so we call main() and catch any unhandled rejections here.
// Exit 0 on any error — the goal is to never interfere with git operations.
// ---------------------------------------------------------------------------
main().catch((err) => {
  console.error('[doc-agent] Fatal:', err.message);
  process.exit(0);
});
