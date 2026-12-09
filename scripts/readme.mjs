import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const START = '<!-- plugins -->'
const END = '<!-- /plugins -->'

const rows = readdirSync('plugins')
	.filter(folder => existsSync(`plugins/${folder}/manifest.json`))
	.map(folder => ({ folder, ...JSON.parse(readFileSync(`plugins/${folder}/manifest.json`, 'utf8')) }))
	.sort((a, b) => a.name.localeCompare(b.name))
	.map(({ folder, name, description }) => {
		const shot = ['png', 'jpg', 'gif'].map(type => `screenshots/${folder}.${type}`).find(path => existsSync(path))
		const image = shot ? `<img src="${shot}" width="240">` : ''
		return `| ${name} | ${description.replace(/\*/g, String.raw`\*`)} | ${image} |`
	})

const table = [START, '| Plugin | What it does | Screenshot |', '|---|---|---|', ...rows, END].join('\n')
const readme = readFileSync('README.md', 'utf8')
const start = readme.indexOf(START)
const end = readme.indexOf(END)
const next =
	start !== -1 && end !== -1
		? readme.slice(0, start) + table + readme.slice(end + END.length)
		: readme.replace(/\| Plugin \| What it does \|\n\|---\|---\|\n(?:\|.*\|\n)*/, `${table}\n`)

writeFileSync('README.md', next)
console.log(`${rows.length} plugins in README`)
