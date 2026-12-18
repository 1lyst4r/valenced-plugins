import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync } from 'fflate'

const out = join('build', 'dist')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

let count = 0
for (const name of readdirSync('plugins')) {
	const dir = join('plugins', name)
	const manifestPath = join(dir, 'manifest.json')
	const script = join(dir, 'build', 'js', 'index.js')
	if (!existsSync(manifestPath)) continue
	if (!existsSync(script)) throw new Error(`${name} has not been built`)

	const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
	writeFileSync(
		join(out, `${manifest.id}@${manifest.version}.zip`),
		zipSync({
			'manifest.json': readFileSync(manifestPath),
			[manifest.dist.script]: readFileSync(script),
		}),
	)
	count++
}

console.log(`Packaged ${count} plugins into ${out}`)
