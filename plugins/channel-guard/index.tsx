// Imports
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { safeInstead } from '../../shared/patch'
import { insertIntoInput } from '../../shared/modules'
import { read, settingsPage, write } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { channelName } from '../../shared/stores'
import { alert, copy, toast } from '../../shared/ui'
import type { MessageActions } from '../../shared/modules'

// Types
interface Settings {
	guarded: string[]
}

interface Stickers {
	sendStickers(channelId: string, stickerIds: string[], ...rest: unknown[]): unknown
}

// Variables
const defaults: Settings = { guarded: [] }
let asked = 0

// Functions
function confirm(channelId: string, preview: string, send: () => unknown, cancel: () => void) {
	return new Promise(resolve => {
		let done = false
		const finish = (accepted: boolean) => {
			if (done) return
			done = true
			if (accepted) resolve(send())
			else {
				cancel()
				resolve(undefined)
			}
		}

		alert(
			`ported-channel-guard-${asked++}`,
			`Send to ${channelName(channelId)}?`,
			preview,
			[
				{ text: 'Send', variant: 'primary', onPress: () => finish(true) },
				{ text: 'Cancel', onPress: () => finish(false) },
			],
			() => {
				setTimeout(() => finish(false), 300)
			},
		)
	})
}

function giveBack(channelId: string, content: string) {
	if (content && !insertIntoInput(channelId, content)) copy(content, 'Message copied')
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const unpatches: Array<() => void> = []
		const guarded = (channelId: string) => read(jsonStorage, defaults).guarded.includes(channelId)

		cleanup(
			() => {
				for (const unpatch of unpatches.splice(0)) unpatch()
			},
			getModules(withProps<MessageActions>('sendMessage', 'receiveMessage'), actions => {
				unpatches.push(
					safeInstead(actions, 'sendMessage', function (args, original) {
						const send = () => Reflect.apply(original, this, args)
						const [channelId, message] = args as unknown as [string, { content?: string }]
						if (!guarded(channelId)) return send()

						const content = message?.content ?? ''
						return confirm(channelId, content || 'Attachment', send, () => giveBack(channelId, content))
					}),
				)
			}),
			getModules(withProps<Stickers>('sendStickers'), stickers => {
				unpatches.push(
					safeInstead(stickers, 'sendStickers', function (args, original) {
						const send = () => Reflect.apply(original, this, args)
						const [channelId] = args as unknown as [string]
						if (!guarded(channelId)) return send()
						return confirm(channelId, 'Sticker', send, () => {})
					}),
				)
			}),
			addMessageActions(
				({ channel }) => {
					const { guarded: list } = read(jsonStorage, defaults)
					const on = list.includes(channel.id)
					return [
						{
							label: on ? 'Unguard This Channel' : 'Guard This Channel',
							icon: 'LockIcon',
							onPress() {
								write(jsonStorage, defaults, {
									guarded: on ? list.filter(id => id !== channel.id) : [...list, channel.id],
								})
								toast(on ? 'Channel unguarded' : 'You will be asked before sending here')
							},
						},
					]
				},
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[{ type: 'note', text: 'Hold a message to guard its channel or DM. Tap one below to remove it.' }],
		({ storage, values }) => {
			const { TableRow, TableRowGroup } = Design
			if (!values.guarded.length) return null

			return (
				<TableRowGroup title="Guarded channels">
					{values.guarded.map(id => (
						<TableRow
							key={id}
							label={channelName(id)}
							onPress={() => {
								write(storage, defaults, { guarded: values.guarded.filter(other => other !== id) })
							}}
						/>
					))}
				</TableRowGroup>
			)
		},
	),
})
