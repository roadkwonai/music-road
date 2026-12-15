'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

test('npm package contains runtime files and excludes local session state and caches', () => {
  assert.ok(require('../package.json').build.asarUnpack.includes('.agents/skills/road-music-video-studio/scripts/**'))
  const output = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8', maxBuffer: 4 * 1024 * 1024
  }))
  // npm 11 returns an array; newer npm keys the report by package name.
  const [pack] = Array.isArray(output) ? output : Object.values(output)
  const names = pack.files.map(file => file.path)
  assert.ok(names.includes('cli/road-music.js'))
  assert.ok(names.includes('electron/main.js'))
  assert.ok(names.includes('renderer/index.html'))
  for (const file of ['skills/road-music-production-records/SKILL.md', 'skills/road-music-production-records/references/ledger.md', '.agents/skills/road-music-video-studio/scripts/production_ledger.py', '.agents/skills/road-music-video-studio/assets/dashboard.html', '.agents/skills/road-music-video-studio/assets/dashboard.js']) assert.ok(names.includes(file), file)
  for (const file of ['python/yue_mlx_setup.py', 'python/yue_mlx_worker.py', 'python/yue_ftw_setup.py', 'python/yue_ftw_runtime.py', 'docs/yue-mlx.md']) assert.ok(names.includes(file), file)
  for (const file of ['docs/README.md', 'docs/assets/brand/banner.svg', 'releases/README.md']) assert.ok(names.includes(file), file)
  for (const document of ['cli.md', 'cli-reference.md', 'cli-design.md', 'cli-qa-report.md', 'cli-install.md', 'ai-cli.md', 'quickstart.md', 'project-guide.md', 'updates.md', 'music-options.md', 'genre-prompts.md', 'music-research.md', 'ace-prompt-guide.md', 'vendor/ace-step-1.5/README.md', 'vendor/ace-step-1.5/manifest.json', 'vendor/ace-step-1.5/LICENSE', 'vendor/ace-step-1.5/en/Tutorial.md', 'vendor/ace-step-1.5/en/INFERENCE.md', 'vendor/ace-step-1.5/en/ace_step_musicians_guide.md', 'vendor/ace-step-1.5/ko/Tutorial.md', 'vendor/ace-step-1.5/ko/INFERENCE.md']) assert.ok(names.includes(`docs/${document}`), document)
  for (const file of ['AGENTS.md', 'CLAUDE.md', 'prompts/cli-workflows.md']) assert.ok(names.includes(file))
  for (const file of ['docs/lyrics-tags.md', 'docs/music-review.md', 'docs/model-production-guide.md', 'docs/yue-prompt-guide.md', 'docs/vendor/yue2/manifest.json', 'docs/vendor/yue2/official/docs/generation.md', 'docs/vendor/yue2/mlx/docs/usage.md', 'skills/road-music/SKILL.md', 'skills/road-music-ace/SKILL.md', 'skills/road-music-storage/SKILL.md', 'skills/road-music-storage/agents/openai.yaml', '.agents/skills/road-music-video-studio/scripts/storage_manager.py', '.agents/skills/road-music-video-studio/scripts/storage_legacy.py', '.agents/skills/road-music-video-studio/scripts/storage_artifacts.py', '.agents/skills/road-music-video-studio/scripts/storage_restructure.py', '.agents/skills/road-music-video-studio/scripts/storage_archive_history.py', '.agents/skills/road-music-video-studio/assets/guides/storage.md', '.agents/skills/road-music-video-studio/assets/design/fonts.css', 'prompts/ace-review.md']) assert.ok(names.includes(file), file)
  assert.deepEqual(names.filter(name => /(^|\/)(\.omc|\.omx|\.impeccable|__pycache__)(\/|$)|\.pyc$/.test(name)), [])
})
