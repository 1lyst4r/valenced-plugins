// Imports
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync } from 'fflate'

// Variables
const URL_BASE = 'https://1lyst4r.github.io/valenced-plugins'
const OUT = 'publish'
const SOURCE = [
	'plugins',
	'shared',
	'scripts',
	'types',
	'package.json',
	'package-lock.json',
	'tsconfig.base.json',
	'biome.json',
	'repo.config.json',
	'.npmrc',
	'.gitignore',
	'LICENSE',
	'README.md',
]

// Functions
function collect(path, files) {
	try {
		for (const entry of readdirSync(path, { withFileTypes: true })) {
			if (entry.name === 'build' || entry.name === 'node_modules' || entry.name.endsWith('.tsbuildinfo')) continue
			collect(`${path}/${entry.name}`, files)
		}
	} catch (error) {
		if (error.code !== 'ENOTDIR') throw error
		files[path] = readFileSync(path)
	}
	return files
}

const manifests = () =>
	readdirSync('plugins')
		.map(name => JSON.parse(readFileSync(join('plugins', name, 'manifest.json'), 'utf8')))
		.sort((a, b) => a.name.localeCompare(b.name))

function readme() {
	return [
		"# 1lyst4r's Valenced plugins",
		'',
		'Add this repository in Valenced:',
		'',
		'```',
		`${URL_BASE}/`,
		'```',
		'',
		'**Beta:** most of these have not been tested on a phone yet. Enable a few at a time.',
		'',
		'| Plugin | What it does |',
		'|---|---|',
		...manifests().map(({ name, description }) => `| ${name} | ${description.replaceAll('*', '\\*')} |`),
		'',
		'DeArrow sends the IDs of YouTube videos you view to the DeArrow servers.',
		'',
		'Source code is in `source.zip`. Ports credit their original authors. GPL-3.0-or-later.',
		'',
	].join('\n')
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT)

for (const file of readdirSync(join('build', 'dist'))) copyFileSync(join('build', 'dist', file), join(OUT, file))

execFileSync(
	process.execPath,
	[
		join('node_modules', '@valenced', 'plugin-cli', 'dist', 'main.js'),
		'generate-index',
		'--dist',
		OUT,
		'--base-url',
		URL_BASE,
		'--out',
		`${OUT}/index.json`,
	],
	{ stdio: 'inherit' },
)

writeFileSync(join(OUT, 'source.zip'), zipSync(SOURCE.reduce((files, path) => collect(path, files), {})))
writeFileSync(join(OUT, 'README.md'), readme())
copyFileSync('LICENSE', join(OUT, 'LICENSE'))

console.log(`${readdirSync(OUT).length} files ready in ${OUT}`)
