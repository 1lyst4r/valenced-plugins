// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { rest } from '../../shared/modules'
import { addProfileMenuItem } from '../../shared/profilemenu'
import { list, read, settingsPage, write } from '../../shared/settings'
import { ChannelStore, displayName, UserStore } from '../../shared/stores'
import { toast } from '../../shared/ui'

// Types
interface Settings {
	allowed: string
	notify: boolean
}

// Variables
const defaults: Settings = { allowed: '', notify: true }

// Functions
const allowedIn = (storage: any) => list(read(storage, defaults).allowed)

function setAllowed(storage: any, userId: string, ring: boolean) {
	const allowed = allowedIn(storage).filter(id => id !== userId)
	write(storage, defaults, { allowed: (ring ? [...allowed, userId] : allowed).join(',') })
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		const declined = new Set<string>()

		const handle = <T extends { channelId?: string; ringing?: string[] }>(payload: T) => {
			const { channelId, ringing } = payload
			const me = UserStore().getCurrentUser()?.id
			if (!channelId || !me) return payload
			if (!ringing?.includes(me)) {
				declined.delete(channelId)
				return payload
			}

			const settings = read(jsonStorage, defaults)
			const allowed = list(settings.allowed)
			const people = [channelId, ...(ChannelStore().getChannel(channelId)?.recipients ?? [])]
			if (people.some(id => allowed.includes(id))) return payload

			payload.ringing = ringing.filter(id => id !== me)
			if (!declined.has(channelId)) {
				declined.add(channelId)
				rest('post', {
					url: `/channels/${channelId}/call/stop-ringing`,
					body: { recipients: [me] },
				}).catch(() => declined.delete(channelId))
				if (settings.notify) toast('Ignored an incoming call')
			}
			return payload
		}

		cleanup(
			addProfileMenuItem('ported-always-ring', userId => {
				if (userId === UserStore().getCurrentUser()?.id) return null
				const ringing = allowedIn(jsonStorage).includes(userId)
				return {
					label: ringing ? 'Stop Always Ringing' : 'Always Ring',
					action: () => {
						setAllowed(jsonStorage, userId, !ringing)
						toast(ringing ? 'Calls from them are ignored again' : 'Calls from them will always ring')
					},
				}
			}),
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_CREATE', handle),
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_UPDATE', handle),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[
			{ type: 'note', text: 'Incoming calls stop ringing. To let someone through, open their profile, tap ... and choose Always Ring. A push notification can still ring while Discord is closed.' },
			{ type: 'switch', key: 'notify', label: 'Show a notice when a call is ignored' },
		],
		({ storage, values }) => {
			const { TableRow, TableRowGroup } = Design
			const allowed = list(values.allowed)
			if (!allowed.length) return null

			return (
				<TableRowGroup title="Always ring">
					{allowed.map(id => {
						const user = UserStore().getUser(id)
						return (
							<TableRow
								key={id}
								label={user ? displayName(user) : id}
								subLabel="Tap to remove"
								onPress={() => setAllowed(storage, id, false)}
							/>
						)
					})}
				</TableRowGroup>
			)
		},
	),
})
