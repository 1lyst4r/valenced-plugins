// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { rest } from '../../shared/modules'
import { list, read, settingsPage } from '../../shared/settings'
import { ChannelStore, UserStore } from '../../shared/stores'
import { toast } from '../../shared/ui'

// Types
interface Settings {
	allowed: string
	notify: boolean
}

// Variables
const defaults: Settings = { allowed: '', notify: true }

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
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_CREATE', handle),
			onFluxEventDispatched<{ channelId?: string; ringing?: string[] }>('CALL_UPDATE', handle),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'text', key: 'allowed', label: 'Still ring for these user or group IDs', multiline: true },
		{ type: 'switch', key: 'notify', label: 'Show a toast when a call is ignored' },
		{ type: 'note', text: 'A push notification can still ring while Discord is closed.' },
	]),
})
