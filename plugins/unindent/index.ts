// Imports
import { onOutgoingText } from '../../shared/outgoing'
import { onMessageRow } from '../../shared/rows'
import type { ContentNode } from '../../shared/rows'

// Functions
function unindent(code: string) {
	const spaced = code.replace(/\t/g, '    ')
	const indents = spaced.match(/^ *(?=\S)/gm)
	const smallest = indents ? Math.min(...indents.map(indent => indent.length)) : 0
	return smallest ? spaced.replace(new RegExp(`^ {${smallest}}`, 'gm'), '') : code
}

function trimNodes(nodes: ContentNode[]): ContentNode[] {
	let touched = false
	const next = nodes.map(node => {
		if (node.type === 'codeBlock' && typeof node.content === 'string') {
			const content = unindent(node.content)
			if (content === node.content) return node
			touched = true
			return { ...node, content }
		}
		if (Array.isArray(node.content)) {
			const content = trimNodes(node.content as ContentNode[])
			if (content === node.content) return node
			touched = true
			return { ...node, content }
		}
		return node
	})
	return touched ? next : nodes
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			onOutgoingText(content =>
				content.replace(
					/```([^\n`]*\n)([\s\S]*?)```/g,
					(_, opening: string, body: string) => `\`\`\`${opening}${unindent(body)}\`\`\``,
				),
			),
			onMessageRow(
				row => {
					if (!row.content) return row
					const content = trimNodes(row.content)
					return content === row.content ? row : { ...row, content }
				},
				error => plugin.reportError(error),
			),
		)
	},
})
