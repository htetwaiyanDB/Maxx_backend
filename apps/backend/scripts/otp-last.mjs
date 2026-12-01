#!/usr/bin/env node
/**
 * Shows the newest one-time code the backend delivered while running locally.
 *
 * The backend mirrors every code it hands to the SMS provider into
 * `.otp/last-code.txt` (dev only, see `src/modules/maxx/otp/providers/console-echo.ts`),
 * so this command works no matter how far the `npm run backend:dev` terminal has
 * scrolled and without reading the SMS on a phone.
 *
 * Usage:
 *   npm run otp:last                   print the last code
 *   npm run otp:watch                  follow the file and print every new code
 *   node scripts/otp-last.mjs --raw    print the stored line unchanged
 *   node scripts/otp-last.mjs --help   show this help
 *
 * It only reads a file: no Medusa boot, no database, safe to run while the
 * backend is running.
 */
import { readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const BACKEND_ROOT = resolve(SCRIPT_DIR, "..")
const REPO_ROOT = resolve(BACKEND_ROOT, "..", "..")
const DEFAULT_FILE = join(".otp", "last-code.txt")
const POLL_INTERVAL_MS = 1000

/**
 * `<iso timestamp> [MOCK OTP] Phone: ... | OTP: ... | Purpose: ... | Expires at: ...`
 * `[MOCK OTP]` is written by the mock provider and `[OTP]` by the echo added on
 * top of a real provider, so the label is matched generically.
 */
const CODE_LINE =
  /^(?<at>\S+)\s+\[(?<label>[^\]]+)\]\s+Phone:\s*(?<phone>[^|]+?)\s*\|\s*OTP:\s*(?<code>[^|\s]+)\s*\|\s*Purpose:\s*(?<purpose>[^|]+?)\s*\|\s*Expires at:\s*(?<expires>\S+)\s*$/

const HELP = `MaxX OTP viewer (local development)

  npm run otp:last             print the newest one-time code
  npm run otp:watch            keep watching and print each new code
  node scripts/otp-last.mjs [options]

Options
  --watch        follow the file instead of printing once
  --raw          print the stored line unchanged (no parsing)
  --file <path>  read a specific file instead of the default location
  --help         show this help

The file is written by the backend only outside production and while
OTP_CONSOLE_ECHO is not false. Override its location with OTP_ECHO_FILE.`

function parseArgs(argv) {
  const options = { watch: false, raw: false, help: false, file: null }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (arg === "--watch" || arg === "-w") {
      options.watch = true
    } else if (arg === "--raw") {
      options.raw = true
    } else if (arg === "--help" || arg === "-h") {
      options.help = true
    } else if (arg === "--file") {
      const value = argv[index + 1]
      if (!value) {
        throw new Error("--file needs a path")
      }
      options.file = resolve(value)
      index += 1
    } else if (arg.startsWith("--file=")) {
      options.file = resolve(arg.slice("--file=".length))
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }

  return options
}

/**
 * The backend writes to its working directory, normally `apps/backend`, but
 * running it from the repo root would put the file elsewhere. Check every
 * plausible location and keep the newest file so this command always matches
 * whatever the backend actually wrote.
 */
function echoFileCandidates(options, env) {
  // An explicit `--file` is authoritative: never fall back to the defaults, or
  // a typo would silently print a different file's code.
  if (options.file) {
    return [options.file]
  }

  const candidates = []

  const configured = (env.OTP_ECHO_FILE ?? "").trim()
  if (configured) {
    candidates.push(resolve(configured))
  }

  candidates.push(join(BACKEND_ROOT, DEFAULT_FILE))
  candidates.push(join(process.cwd(), DEFAULT_FILE))
  candidates.push(join(REPO_ROOT, DEFAULT_FILE))

  return [...new Set(candidates)]
}

function readLatest(options, env) {
  const candidates = echoFileCandidates(options, env)
  let newest = null

  for (const candidate of candidates) {
    let stats
    try {
      stats = statSync(candidate)
    } catch {
      continue
    }

    if (!stats.isFile()) continue
    if (newest && newest.mtimeMs >= stats.mtimeMs) continue

    try {
      newest = {
        path: candidate,
        mtimeMs: stats.mtimeMs,
        content: readFileSync(candidate, "utf8").trim(),
      }
    } catch {
      // A file being rewritten mid-poll is not worth failing on.
    }
  }

  return newest
}

function humanizeDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  if (minutes === 0) {
    return `${seconds}s`
  }

  return `${minutes}m ${seconds}s`
}

function formatLocalTime(date) {
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function providerLabel(env) {
  const configured = (env.OTP_PROVIDER ?? "mock").trim().toLowerCase()
  return configured === "" ? "mock" : configured
}

function describe(entry, env) {
  const match = CODE_LINE.exec(entry.content)
  const lines = [`MaxX OTP  (provider: ${providerLabel(env)})`]

  if (!match?.groups) {
    // Unknown format: show what is there rather than pretending there is nothing.
    lines.push(`  stored line : ${entry.content}`)
    lines.push(`  file        : ${entry.path}`)
    return lines.join("\n")
  }

  const { at, code, expires, phone, purpose } = match.groups
  const createdAt = new Date(at)
  const expiresAt = new Date(expires)
  const remaining = expiresAt.getTime() - Date.now()

  lines.push(`  code     : ${code}`)
  lines.push(`  phone    : ${phone.trim()}`)
  lines.push(`  purpose  : ${purpose.trim()}`)

  if (Number.isNaN(createdAt.getTime())) {
    lines.push(`  created  : ${at}`)
  } else {
    lines.push(`  created  : ${at} (${formatLocalTime(createdAt)})`)
  }

  if (Number.isNaN(expiresAt.getTime())) {
    lines.push(`  expires  : ${expires}`)
  } else if (remaining > 0) {
    lines.push(`  expires  : ${expires} (in ${humanizeDuration(remaining)})`)
  } else {
    lines.push(`  expires  : EXPIRED ${humanizeDuration(-remaining)} ago - send a new code`)
  }

  lines.push(`  file     : ${entry.path}`)
  return lines.join("\n")
}

function printMissing(options, env) {
  const candidates = echoFileCandidates(options, env)
  const target = options.file ?? candidates[0]

  console.log("No OTP stored yet.")
  console.log(`  looked for : ${target}`)
  console.log("")
  console.log("Send a code first - the storefront login modal, or:")
  console.log("  POST http://localhost:9000/store/maxx/auth/otp/send")
  console.log("")
  console.log('Then run "npm run otp:last" again, or "npm run otp:watch" to wait for it.')
  console.log("Note: nothing is stored when NODE_ENV=production or OTP_CONSOLE_ECHO=false.")
}

function watch(options, env) {
  const candidates = echoFileCandidates(options, env)
  const target = options.file ?? candidates[0]

  console.log(`Watching ${target}`)
  console.log("Waiting for new codes (Ctrl+C to stop)...")

  let previous = null

  const poll = () => {
    const entry = readLatest(options, env)

    if (!entry || entry.content === previous) {
      return
    }

    previous = entry.content
    console.log("")
    console.log(`--- new code at ${formatLocalTime(new Date())} ---`)
    console.log(describe(entry, env))
  }

  poll()
  setInterval(poll, POLL_INTERVAL_MS)
}

function main() {
  let options

  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`${error.message}\n`)
    console.error(HELP)
    process.exitCode = 1
    return
  }

  if (options.help) {
    console.log(HELP)
    return
  }

  const env = process.env

  if (options.watch) {
    watch(options, env)
    return
  }

  const entry = readLatest(options, env)

  if (!entry) {
    printMissing(options, env)
    return
  }

  console.log(options.raw ? entry.content : describe(entry, env))
}

main()
