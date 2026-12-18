import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const START = '<!-- plugins -->'
const END = '<!-- /plugins -->'

const rows = readdirSync('plugins')
	.filter(folder => existsSync(`plugins/${folder}/manifest.json`))
	.map(folder => ({ folder, ...JSON.parse(readFileSync(`plugins/${folder}/manifest.json`, 'utf8')) }))
	.sort((a, b) => a.name.localeCompare(b.name))
	.map(({ name, description }) => `| ${name} | ${description.replace(/\*/g, String.raw`\*`)} |`)

const table = [START, '| Plugin | What it does |', '|---|---|', ...rows, END].join('\n')
const readme = readFileSync('README.md', 'utf8')
const start = readme.indexOf(START)
const end = readme.indexOf(END)

writeFileSync('README.md', readme.slice(0, start) + table + readme.slice(end + END.length))
console.log(`${rows.length} plugins in README`)
