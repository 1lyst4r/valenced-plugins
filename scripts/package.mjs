import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { zipSync } from 'fflate'

const out = join('build', 'dist')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const sdk = process.env.ANDROID_HOME
const newest = folder =>
	join(sdk, folder, readdirSync(join(sdk, folder)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1))

let count = 0
for (const name of readdirSync('plugins')) {
	const dir = join('plugins', name)
	const manifestPath = join(dir, 'manifest.json')
	if (!existsSync(manifestPath)) continue

	const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
	const native = manifest.dist.android
	const entry = native ? native.path : manifest.dist.script
	const file = native ? join(dir, 'build', native.path) : join(dir, 'build', 'js', 'index.js')

	if (native) {
		if (!sdk) throw new Error(`${name} needs ANDROID_HOME set to an Android SDK`)
		const android = join(newest('platforms'), 'android.jar')
		const stubs = join(dir, 'build', 'stubs')
		const classes = join(dir, 'build', 'classes')
		const sources = folder =>
			readdirSync(folder, { recursive: true })
				.filter(path => path.endsWith('.java'))
				.map(path => join(folder, path))
		const javac = ['-Xlint:-options', '-source', '11', '-target', '11']

		rmSync(join(dir, 'build'), { recursive: true, force: true })
		mkdirSync(classes, { recursive: true })
		execFileSync('javac', [...javac, '-cp', android, '-d', stubs, ...sources('stubs')], { stdio: 'inherit' })
		execFileSync('javac', [...javac, '-cp', [android, stubs].join(delimiter), '-d', classes, ...sources(dir)], {
			stdio: 'inherit',
		})
		execFileSync(
			'java',
			[
				'-cp',
				join(newest('build-tools'), 'lib', 'd8.jar'),
				'com.android.tools.r8.D8',
				'--release',
				'--min-api',
				'24',
				'--lib',
				android,
				'--classpath',
				stubs,
				'--output',
				file,
				...readdirSync(classes, { recursive: true })
					.filter(path => path.endsWith('.class'))
					.map(path => join(classes, path)),
			],
			{ stdio: 'inherit' },
		)
	}
	if (!existsSync(file)) throw new Error(`${name} has not been built`)

	writeFileSync(
		join(out, `${manifest.id}@${manifest.version}.zip`),
		zipSync({
			'manifest.json': readFileSync(manifestPath),
			[entry]: readFileSync(file),
		}),
	)
	count++
}

console.log(`Packaged ${count} plugins into ${out}`)
