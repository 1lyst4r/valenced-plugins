// Imports
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { read, write } from './settings'
import { ChannelStore, channelName, GuildStore } from './stores'

// Types
interface Recent {
	recent: string[]
}

type Storage = Parameters<typeof read>[0]

// Functions
function privateChannels(): string[] {
	try {
		const store = (Stores as unknown as Record<string, any>).PrivateChannelSortStore
		return store?.getPrivateChannelIds?.() ?? []
	} catch {
		return []
	}
}

export function labelFor(channelId: string) {
	const guildId = ChannelStore().getChannel(channelId)?.guild_id
	const guild = guildId ? GuildStore().getGuild(guildId)?.name : undefined
	return guild ? `${channelName(channelId)} · ${guild}` : channelName(channelId)
}

export const trackRecent = <S extends Recent>(storage: Storage, defaults: S) =>
	onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
		const id = payload.channelId
		if (storage.loaded && id && ChannelStore().getChannel(id)) {
			const { recent } = read(storage, defaults)
			write(storage, defaults, {
				recent: [id, ...recent.filter(other => other !== id)].slice(0, 12),
			} as Partial<S>)
		}
		return payload
	})

export const destinations = (channelId: string, recent: string[]) =>
	[...new Set([channelId, ...recent, ...privateChannels()])]
		.filter(id => ChannelStore().getChannel(id))
		.slice(0, 30)
