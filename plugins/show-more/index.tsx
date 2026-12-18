// Imports
import type { ContentNode } from '../shared/rows'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	lines: '8' | '15' | '25'
	own: boolean
}

interface Room {
	line: number
	column: number
	limit: number
	code: boolean
}

// Variables
let lib: SharedApi
const defaults: Settings = { lines: '15', own: false }
const WIDTH = 40
const SPARE = 4
const BLOCKS = ['codeBlock', 'heading', 'list', 'blockQuote']

// Functions
function newLine(room: Room) {
	if (!room.column) return
	room.line++
	room.column = 0
}

function take(text: string, room: Room) {
	let end = 0
	for (; end < text.length; end++) {
		const breaks = text[end] === '\n'
		if (breaks || room.column === WIDTH) {
			room.line++
			room.column = 0
		}
		if (room.line >= room.limit) break
		if (!breaks) room.column++
	}
	return text.slice(0, end).replace(/[\uD800-\uDBFF]$/, '')
}

function cut(nodes: ContentNode[], room: Room): ContentNode[] {
	const kept: ContentNode[] = []

	for (const node of nodes) {
		if (room.line >= room.limit) break
		const block = BLOCKS.includes(node.type ?? '')
		if (block) newLine(room)
		if (room.line >= room.limit) break

		if (typeof node.content === 'string') {
			const content = take(node.content, room)
			if (content.length < node.content.length && node.type === 'codeBlock') room.code = true
			if (content) kept.push({ ...node, content })
		} else if (Array.isArray(node.content)) {
			const content = cut(node.content as ContentNode[], room)
			if (content.length) kept.push({ ...node, content })
		} else if (node.items) {
			const items: ContentNode[][] = []
			for (const item of node.items) {
				if (room.line >= room.limit) break
				items.push(cut(item, room))
				newLine(room)
			}
			kept.push({ ...node, items })
		} else kept.push(node)

		if (block) newLine(room)
	}

	return kept
}

function measure(nodes: ContentNode[], limit: number) {
	const room: Room = { line: 0, column: 0, limit, code: false }
	const kept = cut(nodes, room)
	return { kept, code: room.code, lines: room.line + (room.column ? 1 : 0) }
}

const label = (nodes: ContentNode[], text: string): ContentNode[] => [
	...nodes,
	lib.rows.textNode('\n'),
	{ type: 'strong', content: [lib.rows.textNode(text)] },
]

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const long = new Map<string, string>()
		const open = new Set<string>()

		cleanup(
			lib.rows.onMessageRow(
				(row, record) => {
					const { lines, own } = lib.settings.read(jsonStorage, defaults)
					const mine = record.author?.id === lib.stores.UserStore().getCurrentUser()?.id
					if (!row.content || (mine && !own)) return row

					const limit = Number(lines)
					const total = measure(row.content, Number.POSITIVE_INFINITY).lines
					if (total <= limit + SPARE) {
						long.delete(row.id)
						return row
					}

					long.set(row.id, record.channel_id)
					if (open.has(row.id)) return { ...row, content: label(row.content, 'Show less') }

					const { kept, code } = measure(row.content, limit)
					const rest = `${total - limit} more lines`
					return { ...row, content: label(kept, `${code ? 'Show code' : 'Show more'} (${rest})`) }
				},
				error => plugin.reportError(error),
			),
			lib.taps.onMessageTap(messageId => {
				const channelId = long.get(messageId)
				if (!channelId) return
				if (!open.delete(messageId)) open.add(messageId)
				lib.rows.rerender(channelId, messageId)
			}),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
		{ type: 'note', text: 'Tap a folded message to read the rest, and tap it again to fold it. Switch chats to apply a change.' },
		{
			type: 'choice',
			key: 'lines',
			label: 'Show this much before folding',
			options: [
				{ label: 'About 8 lines', value: '8' },
				{ label: 'About 15 lines', value: '15' },
				{ label: 'About 25 lines', value: '25' },
			],
		},
		{ type: 'switch', key: 'own', label: 'Fold your own messages too' },
	])(props),
})
