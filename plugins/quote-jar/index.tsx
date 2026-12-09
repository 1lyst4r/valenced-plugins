// Imports
import { Design } from '@valenced/discord/design'
import { registerCommands } from '../../shared/commands'
import { read, settingsPage, write } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { displayName, noPing } from '../../shared/stores'
import { alert, toast } from '../../shared/ui'

// Types
interface Quote {
	id: string
	author: string
	text: string
}

interface Settings {
	quotes: Quote[]
}

// Variables
const defaults: Settings = { quotes: [] }

// Functions
const format = (quote: Quote) =>
	`${quote.text
		.slice(0, 1800)
		.split('\n')
		.map(line => `> ${line}`)
		.join('\n')}\n— ${quote.author}`

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const onError = (error: string) => plugin.reportError(error)
		let last: string | undefined

		cleanup(
			addMessageActions(({ message }) => {
				if (!message.content) return []
				const saved = read(jsonStorage, defaults).quotes
				const exists = saved.some(quote => quote.id === message.id)

				return [
					{
						label: exists ? 'Remove from Quote Jar' : 'Add to Quote Jar',
						icon: 'BookmarkIcon',
						onPress() {
							const quotes = exists
								? saved.filter(quote => quote.id !== message.id)
								: [
										...saved,
										{
											id: message.id,
											author: displayName(message.author),
											text: noPing(message.content),
										},
									]
							write(jsonStorage, defaults, { quotes })
							toast(exists ? 'Removed from the jar' : 'Added to the jar')
						},
					},
				]
			}, onError),
			registerCommands(
				[
					{
						name: 'jar',
						description: 'Post a random quote from your jar',
						run() {
							const { quotes } = read(jsonStorage, defaults)
							if (!quotes.length) {
								toast('Your quote jar is empty')
								return
							}
							const fresh = quotes.filter(quote => quote.id !== last)
							const pool = fresh.length ? fresh : quotes
							const quote = pool[Math.floor(Math.random() * pool.length)]!
							last = quote.id
							return format(quote)
						},
					},
				],
				onError,
			),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[{ type: 'note', text: 'Hold a message to add it. Send /jar to post a random one.' }],
		({ storage, values }) => {
			const { TableRow, TableRowGroup, Text } = Design
			if (!values.quotes.length)
				return <Text variant="text-md/medium">The jar is empty.</Text>

			return (
				<TableRowGroup>
					{values.quotes.map(quote => (
						<TableRow
							key={quote.id}
							label={quote.author}
							subLabel={quote.text.slice(0, 120)}
							onPress={() =>
								alert('ported-quote', quote.author, quote.text, [
									{
										text: 'Remove',
										variant: 'destructive',
										onPress: () =>
											write(storage, defaults, {
												quotes: values.quotes.filter(other => other.id !== quote.id),
											}),
									},
									{ text: 'Close' },
								])
							}
						/>
					))}
				</TableRowGroup>
			)
		},
	),
})
