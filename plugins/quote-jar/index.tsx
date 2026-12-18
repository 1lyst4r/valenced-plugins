// Imports
import { Design } from '@valenced/discord/design'
import type { SharedApi } from '../shared'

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
let lib: SharedApi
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
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const onError = (error: string) => plugin.reportError(error)
		let last: string | undefined

		cleanup(
			lib.sheet.addMessageActions(({ message }) => {
				if (!message.content) return []
				const saved = lib.settings.read(jsonStorage, defaults).quotes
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
											author: lib.stores.displayName(message.author),
											text: lib.stores.noPing(message.content),
										},
									]
							lib.settings.write(jsonStorage, defaults, { quotes })
							lib.ui.toast(exists ? 'Removed from the jar' : 'Added to the jar')
						},
					},
				]
			}, onError),
			lib.commands.registerCommands(
				[
					{
						name: 'jar',
						description: 'Post a random quote from your jar',
						run() {
							const { quotes } = lib.settings.read(jsonStorage, defaults)
							if (!quotes.length) {
								lib.ui.toast('Your quote jar is empty')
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
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Hold a message to add it. Send /jar to post a random one.' }],
		({ storage, values }) => {
			const { TableRow, TableRowGroup, Text } = Design
			if (!values.quotes.length)
				return <Text variant="body-md/medium">The jar is empty.</Text>

			return (
				<TableRowGroup>
					{values.quotes.map(quote => (
						<TableRow
							key={quote.id}
							label={quote.author}
							subLabel={quote.text.slice(0, 120)}
							onPress={() =>
								lib.ui.alert('quote', quote.author, quote.text, [
									{
										text: 'Remove',
										variant: 'destructive',
										onPress: () =>
											lib.settings.write(storage, defaults, {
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
	)(props),
})
