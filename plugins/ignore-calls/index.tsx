// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	allowed: string
	notify: boolean
}

// Variables
let lib: SharedApi
const defaults: Settings = { allowed: '', notify: true }

// Functions
const allowedIn = (storage: any) => lib.settings.list(lib.settings.read(storage, defaults).allowed)

function setAllowed(storage: any, userId: string, ring: boolean) {
	const allowed = allowedIn(storage).filter(id => id !== userId)
	lib.settings.write(storage, defaults, { allowed: (ring ? [...allowed, userId] : allowed).join(',') })
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		const declined = new Set<string>()

		const handle = <T extends { channelId?: string; ringing?: string[] }>(payload: T) => {
			const { channelId, ringing } = payload
			const me = lib.stores.UserStore().getCurrentUser()?.id
			if (!channelId || !me) return payload
			if (!ringing?.includes(me)) {
				declined.delete(channelId)
				return payload
			}

			const settings = lib.settings.read(jsonStorage, defaults)
			const allowed = lib.settings.list(settings.allowed)
			const people = [channelId, ...(lib.stores.ChannelStore().getChannel(channelId)?.recipients ?? [])]
			if (people.some(id => allowed.includes(id))) return payload

			payload.ringing = ringing.filter(id => id !== me)
			if (!declined.has(channelId)) {
				declined.add(channelId)
				lib.modules.rest('post', {
					url: `/channels/${channelId}/call/stop-ringing`,
					body: { recipients: [me] },
				}).catch(() => declined.delete(channelId))
				if (settings.notify) lib.ui.toast('Ignored an incoming call')
			}
			return payload
		}

		cleanup(
			lib.profilemenu.addProfileMenuItem('always-ring', userId => {
				if (userId === lib.stores.UserStore().getCurrentUser()?.id) return null
				const ringing = allowedIn(jsonStorage).includes(userId)
				return {
					label: ringing ? 'Stop Always Ringing' : 'Always Ring',
					action: () => {
						setAllowed(jsonStorage, userId, !ringing)
						lib.ui.toast(ringing ? 'Calls from them are ignored again' : 'Calls from them will always ring')
					},
				}
			}),
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_CREATE', handle),
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_UPDATE', handle),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[
			{ type: 'note', text: 'Incoming calls stop ringing. To let someone through, open their profile, tap ... and choose Always Ring. A push notification can still ring while Discord is closed.' },
			{ type: 'switch', key: 'notify', label: 'Show a notice when a call is ignored' },
		],
		({ storage, values }) => {
			const { TableRow, TableRowGroup } = Design
			const allowed = lib.settings.list(values.allowed)
			if (!allowed.length) return null

			return (
				<TableRowGroup title="Always ring">
					{allowed.map(id => {
						const user = lib.stores.UserStore().getUser(id)
						return (
							<TableRow
								key={id}
								label={user ? lib.stores.displayName(user) : id}
								subLabel="Tap to remove"
								onPress={() => setAllowed(storage, id, false)}
							/>
						)
					})}
				</TableRowGroup>
			)
		},
	)(props),
})
