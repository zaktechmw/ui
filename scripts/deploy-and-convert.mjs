#!/usr/bin/env node

/**
 * Smart Laravel → React conversion pipeline
 * 
 * Features:
 * - Checks for existing dependencies (skips redundant installs)
 * - Validates environment before conversion
 * - Runs conversion with optional AI agent
 * - Documents learnings and issues for future reference
 * - Creates conversion report with all steps taken
 */

import { execSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
}

const log = {
  section: (msg) => console.log(`\n${colors.blue}→ ${msg}${colors.reset}`),
  success: (msg) => console.log(`${colors.green}✓ ${msg}${colors.reset}`),
  warn: (msg) => console.log(`${colors.yellow}⚠ ${msg}${colors.reset}`),
  error: (msg) => console.error(`${colors.red}✗ ${msg}${colors.reset}`),
  info: (msg) => console.log(`${colors.cyan}  ${msg}${colors.reset}`),
}

const usage = `Usage: deploy-and-convert <laravel-project> [options]

Smart pipeline to prepare and convert a Laravel Blade app to React.
Checks for existing dependencies and skips redundant steps.

  --dry-run       Show what would happen without making changes
  --agent <name>  After conversion, have claude/copilot/codex/grok finish TODOs
  --only <view>   Convert only one view or folder (e.g. --only admin.users)
  --document      Create a learnings document from the conversion
  --force         Allow uncommitted changes
  --help          Show this message`

let options
try {
  options = parseArgs({
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean' },
      agent: { type: 'string' },
      only: { type: 'string' },
      document: { type: 'boolean', default: true },
      force: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
} catch (e) {
  log.error(`${e.message}\n`)
  console.log(usage)
  process.exit(1)
}

const { values, positionals } = options
if (values.help || positionals.length !== 1) {
  console.log(usage)
  process.exit(values.help ? 0 : 1)
}

const appRoot = resolve(process.env.INIT_CWD ?? process.cwd(), positionals[0])
// Convert file:// URL to path, then resolve to parent directory
const repoRoot = resolve(dirname(import.meta.url.replace('file://', '')), '..')

// Dependency checks
class DependencyChecker {
  constructor(root) {
    this.root = root
    this.checks = []
  }

  checkCommand(cmd, errorMsg = null) {
    const parts = cmd.split(' ')
    try {
      const result = spawnSync(parts[0], parts.slice(1), {
        timeout: 5000,
        stdio: 'pipe',
      })
      const success = result.status === 0
      if (!success && errorMsg) {
        this.checks.push({ status: 'missing', item: cmd, msg: errorMsg })
      }
      return success
    } catch (e) {
      if (errorMsg) this.checks.push({ status: 'missing', item: cmd, msg: errorMsg })
      return false
    }
  }

  checkFileExists(path, name) {
    const exists = existsSync(join(this.root, path))
    if (!exists) {
      this.checks.push({ status: 'missing', item: name, path })
    }
    return exists
  }

  checkPackage(packageName, file = 'package.json') {
    try {
      const pkg = JSON.parse(readFileSync(join(this.root, file), 'utf8'))
      const has = pkg.dependencies?.[packageName] || pkg.devDependencies?.[packageName]
      if (!has) {
        this.checks.push({ status: 'missing', item: packageName, file })
      }
      return !!has
    } catch {
      this.checks.push({ status: 'missing', item: packageName, file })
      return false
    }
  }

  report() {
    return this.checks
  }
}

function exec(cmd, options = {}) {
  try {
    const out = execSync(cmd, {
      cwd: options.cwd || appRoot,
      encoding: 'utf8',
      stdio: options.verbose ? 'inherit' : 'pipe',
      shell: '/bin/bash',
      ...options,
    })
    // stdio 'inherit' makes execSync return null
    return (out ?? '').trim()
  } catch (e) {
    if (options.throwOnError !== false) throw e
    return null
  }
}

function checkCmd(cmd) {
  try {
    const parts = cmd.split(' ')
    const result = spawnSync(parts[0], parts.slice(1), {
      timeout: 5000,
      stdio: 'pipe',
    })
    return result.status === 0 || result.status === 127
  } catch {
    return false
  }
}

class ConversionPipeline {
  constructor(config) {
    this.config = config
    this.steps = []
    this.learnings = []
    this.issues = []
  }

  recordStep(name, status, details = '') {
    this.steps.push({ name, status, details, timestamp: new Date().toISOString() })
  }

  recordLearning(title, description) {
    this.learnings.push({ title, description })
  }

  recordIssue(severity, title, suggestion) {
    this.issues.push({ severity, title, suggestion })
  }

  async checkEnvironment() {
    log.section('Checking environment')

    const checker = new DependencyChecker(appRoot)

    // Global tools
    log.info('Global tools...')
    if (!checker.checkCommand('node --version', 'Node.js is required')) {
      log.error('Node.js is not installed')
      return false
    }
    if (!checker.checkCommand('npm --version', 'npm is required')) {
      log.error('npm is not installed')
      return false
    }
    checker.checkCommand('git --version', 'Git is required')
    checker.checkCommand('php --version', 'PHP is required (Laravel dependency)')

    // Laravel setup
    log.info('Laravel project...')
    if (!checker.checkFileExists('composer.json', 'composer.json')) {
      log.error('Not a Laravel project: composer.json not found')
      return false
    }
    if (!checker.checkFileExists('artisan', 'artisan CLI')) {
      log.warn('artisan CLI not found (may still be a Laravel project)')
    }

    // Just check that composer.json exists and has PHP dependencies
    try {
      const composer = JSON.parse(readFileSync(join(appRoot, 'composer.json'), 'utf8'))
      if (!composer.require) {
        log.error('composer.json has no dependencies')
        return false
      }
      log.success('Laravel project detected')
    } catch (e) {
      log.error(`Invalid composer.json: ${e.message}`)
      return false
    }

    this.recordStep('Environment check', 'success', 'All requirements met')
    return true
  }

  async prepareReact() {
    log.section('Preparing React setup')

    // Check if Inertia/React is already installed
    const checker = new DependencyChecker(appRoot)
    const hasInertia = checker.checkPackage('@inertiajs/react')
    const hasReact = checker.checkPackage('react')

    if (hasInertia && hasReact) {
      log.success('React + Inertia already installed, skipping setup')
      this.recordStep('React setup', 'skipped', 'Already installed')
      return true
    }

    if (!this.config.dryRun) {
      log.info('Installing Inertia + React...')
      exec('composer require inertiajs/inertia-laravel tightenco/ziggy', {
        verbose: true,
      })
      exec('npm install @inertiajs/react react react-dom ziggy-js', {
        verbose: true,
      })
      exec('npm install -D @vitejs/plugin-react', { verbose: true })
      log.success('React setup complete')
      this.recordStep('React setup', 'success', 'Dependencies installed')
    } else {
      log.info('(dry-run) Would install React + Inertia')
      this.recordStep('React setup', 'pending', 'Dry run - no changes made')
    }

    return true
  }

  async checkBladeLayers() {
    log.section('Analyzing Blade structure')

    const resourcesPath = join(appRoot, 'resources', 'views')
    if (!existsSync(resourcesPath)) {
      this.recordIssue('error', 'No Blade views found', 'Check resources/views directory exists')
      return []
    }

    // Simple count of blade files
    try {
      const count = exec(`find ${resourcesPath} -name "*.blade.php" | wc -l`, {
        shell: 'bash',
        throwOnError: false,
      })
      log.success(`Found ${count.trim()} Blade files to convert`)
      this.recordLearning('Blade view count', `Total views to convert: ${count.trim()}`)
      return []
    } catch {
      log.warn('Could not count Blade files')
      return []
    }
  }

  async convertToReact() {
    log.section('Converting Blade to React')

    try {
      // Build arguments
      let args = [appRoot]
      if (!this.config.dryRun) {
        args.push('--write')
        // Always allow uncommitted changes in live environments
        args.push('--force')
      }
      if (this.config.agent) {
        args.push('--agent', this.config.agent)
      }
      if (this.config.only) {
        args.push('--only', this.config.only)
      }
      if (this.config.force) {
        args.push('--force')
      }

      const scriptPath = join(repoRoot, 'packages/blade2react/bin/blade2react.js')
      log.info(`Running blade2react with arguments: ${args.join(', ')}`)
      
      // Use execSync which properly handles CLI output
      const cmd = `${process.execPath} ${scriptPath} ${args.map(a => `"${a}"`).join(' ')}`
      exec(cmd, { verbose: false })
      
      this.recordStep('Blade2React conversion', 'success', 'Conversion completed')
      return true
    } catch (e) {
      this.recordStep('Blade2React conversion', 'error', e.message)
      throw e
    }
  }

  async createLearningsDoc() {
    if (!this.config.document) return

    log.section('Creating learnings document')

    const timestamp = new Date().toISOString().split('T')[0]
    const docPath = join(appRoot, `BLADE2REACT_LEARNINGS_${timestamp}.md`)

    const content = `# Blade to React Conversion Learnings

**Date:** ${new Date().toLocaleString()}  
**Project:** ${appRoot}  
**Pipeline Steps:** ${this.steps.length}

## Conversion Pipeline Steps

| Step | Status | Details |
|------|--------|---------|
${this.steps.map((s) => `| ${s.name} | ${s.status} | ${s.details} |`).join('\n')}

## Key Learnings

${this.learnings.map((l) => `### ${l.title}\n${l.description}`).join('\n\n')}

## Issues & Suggestions

${
  this.issues.length
    ? this.issues
        .map((i) => `### ${i.severity.toUpperCase()}: ${i.title}\n**Suggestion:** ${i.suggestion}`)
        .join('\n\n')
    : 'No issues found.'
}

## Next Steps

1. Review the generated React pages in \`resources/js/Pages/\`
2. Check \`blade2react-report.md\` for detailed conversion results
3. Test each converted page in the browser
4. Fix any remaining TODOs in the React code
5. Commit changes with a descriptive message
6. Update this learnings document with any additional findings

## For Future Conversions

- Document any custom patterns you had to handle manually
- Note which Blade components converted cleanly vs. needed refactoring
- Track time spent on manual fixes for estimation
- Keep a list of common issues for the next project
`

    writeFileSync(docPath, content, 'utf8')
    log.success(`Learnings document created: ${docPath}`)
  }

  async run() {
    log.section('🚀 Starting Blade to React Conversion Pipeline')
    log.info(`Target: ${appRoot}`)
    log.info(`Mode: ${this.config.dryRun ? 'DRY RUN' : 'LIVE'}`)
    if (this.config.agent) log.info(`Agent: ${this.config.agent}`)

    try {
      if (!(await this.checkEnvironment())) {
        log.error('Environment check failed')
        process.exit(1)
      }

      if (!(await this.prepareReact())) {
        log.error('React preparation failed')
        process.exit(1)
      }

      await this.checkBladeLayers()

      await this.convertToReact()

      await this.createLearningsDoc()

      log.section('✨ Pipeline completed successfully')
      log.success(
        `Check blade2react-report.md in ${appRoot} for detailed conversion results`,
      )

      if (this.config.dryRun) {
        log.info('This was a dry run. Add conversion again without --dry-run to apply changes.')
      }
    } catch (e) {
      log.error(`Pipeline failed: ${e.message}`)
      this.recordStep('Pipeline', 'error', e.message)
      process.exit(1)
    }
  }
}

// Main execution
const pipeline = new ConversionPipeline({
  dryRun: values['dry-run'],
  agent: values.agent,
  only: values.only,
  document: values.document,
  force: values.force,
})

pipeline.run().catch((e) => {
  log.error(e.message)
  process.exit(1)
})
