import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const projects = readdirSync('plugins')
	.map(name => join('plugins', name, 'tsconfig.json'))
	.filter(existsSync)

let failed = 0
for (const project of projects) {
	try {
		execFileSync(process.execPath, [join('node_modules', 'typescript', 'bin', 'tsc'), '-p', project, '--pretty', 'false'], {
			encoding: 'utf8',
		})
	} catch (error) {
		failed++
		console.log(`--- ${project}`)
		console.log(String(error.stdout).trim().split('\n').slice(0, 15).join('\n'))
	}
}

console.log(`${projects.length - failed}/${projects.length} plugins type-check`)
process.exitCode = failed ? 1 : 0
