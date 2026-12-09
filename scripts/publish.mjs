// Imports
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Variables
const URL_BASE = 'https://1lyst4r.github.io/valenced-plugins'
const POOL = process.argv[2] ?? 'pool'
const DIST = join('build', 'dist')

// Functions
function addNewVersions() {
	const added = []
	for (const file of readdirSync(DIST)) {
		if (existsSync(join(POOL, file))) continue
		copyFileSync(join(DIST, file), join(POOL, file))
		added.push(file)
	}
	return added
}

// Plugin
const added = addNewVersions()
console.log(added.length ? `New: ${added.join(', ')}` : 'Nothing new to publish')

execFileSync(
	process.execPath,
	[
		join('node_modules', '@valenced', 'plugin-cli', 'dist', 'main.js'),
		'generate-index',
		'--dist',
		POOL,
		'--base-url',
		URL_BASE,
		'--out',
		join(POOL, 'index.json'),
	],
	{ stdio: 'inherit' },
)

writeFileSync(join(POOL, '.nojekyll'), '')
