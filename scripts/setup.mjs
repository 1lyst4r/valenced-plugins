import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const cli = join('node_modules', '@valenced', 'plugin-cli')
if (!existsSync(join(cli, 'dist', 'main.js'))) {
	const config = join(cli, 'tsconfig.setup.json')
	writeFileSync(
		config,
		JSON.stringify({
			compilerOptions: {
				target: 'ESNext',
				module: 'NodeNext',
				moduleResolution: 'NodeNext',
				rootDir: 'src',
				outDir: 'dist',
				rewriteRelativeImportExtensions: true,
				resolveJsonModule: true,
				skipLibCheck: true,
				strict: false,
				types: ['node'],
			},
			files: readdirSync(join(cli, 'src')).map(name => `src/${name}`),
		}),
	)
	execFileSync(process.execPath, [join('node_modules', 'typescript', 'bin', 'tsc'), '-p', config], {
		stdio: 'inherit',
	})
	rmSync(config)
}
