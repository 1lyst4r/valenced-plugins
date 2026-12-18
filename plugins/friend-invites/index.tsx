// Imports
import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { useEffect, useState } from 'react'
import { ScrollView, Share } from 'react-native'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Types
interface Invite {
	code: string
	expires_at: string
	max_uses: number
	uses: number
}

interface FriendInvites {
	createFriendInvite(): Promise<Invite>
	getAllFriendInvites(): Promise<Invite[]>
	revokeFriendInvites(): Promise<unknown>
}

// Functions
const module = () => lib.modules.findByProps<FriendInvites>('createFriendInvite', 'getAllFriendInvites')

const invites: FriendInvites = {
	async createFriendInvite() {
		const found = module()
		if (found) return found.createFriendInvite()
		return (await lib.modules.rest<Invite>('post', { url: '/users/@me/invites', body: {} })).body
	},
	async getAllFriendInvites() {
		const found = module()
		const list = found ? await found.getAllFriendInvites() : (await lib.modules.rest<Invite[]>('get', { url: '/users/@me/invites' })).body
		return Array.isArray(list) ? list.filter(invite => invite?.code) : []
	},
	async revokeFriendInvites() {
		const found = module()
		if (found) return found.revokeFriendInvites()
		return lib.modules.rest('del', { url: '/users/@me/invites' })
	},
}

const link = (invite: Invite) => `https://discord.gg/${invite.code}`

function details(invite: Invite) {
	const hours = Math.round((Date.parse(String(invite.expires_at)) - Date.now()) / 3600000)
	const expires = !(hours > 0) ? 'Expired' : hours < 48 ? `Expires in ${hours}h` : `Expires in ${Math.round(hours / 24)}d`
	const used = invite.uses ?? 0
	const uses = invite.max_uses ? `used ${used}/${invite.max_uses}` : `used ${used}`
	return `${expires} · ${uses}`
}

function open(invite: Invite) {
	lib.ui.alert('friend-invite', link(invite), 'Anyone with this link can send you a friend request.', [
		{ text: 'Share', variant: 'primary', onPress: () => Share.share({ message: link(invite) }) },
		{ text: 'Copy', onPress: () => lib.ui.copy(link(invite), 'Invite link copied') },
		{ text: 'Close' },
	])
}

function FriendInvitesPage({ api }: { api: { shared: SharedApi } }) {
	lib = api.shared
	const { Button, Stack, TableRow, TableRowGroup, Text } = Design
	const [list, setList] = useState<Invite[] | null>(null)
	const [busy, setBusy] = useState(false)

	const load = () =>
		invites
			.getAllFriendInvites()
			.then(setList)
			.catch(() => {
				setList([])
				lib.ui.toast('Could not load your invite links')
			})

	useEffect(() => {
		load()
	}, [])

	const run = async (task: () => Promise<unknown>, failed: string) => {
		if (busy) return
		setBusy(true)
		try {
			await task()
		} catch {
			lib.ui.toast(failed)
		} finally {
			setBusy(false)
			load()
		}
	}

	const create = () =>
		run(async () => {
			const invite = await invites.createFriendInvite()
			lib.ui.copy(link(invite), 'New invite link copied')
		}, 'Could not create an invite link')

	const revoke = () =>
		lib.ui.alert('friend-revoke', 'Revoke all links?', 'Nobody can use your current links after this.', [
			{
				text: 'Revoke',
				variant: 'destructive',
				onPress: () => run(() => invites.revokeFriendInvites(), 'Could not revoke your links'),
			},
			{ text: 'Cancel' },
		])

	return (
		<Page>
			<ScrollView>
				<Stack spacing={16}>
					<Button text="Create invite link" variant="primary" loading={busy} onPress={create} />
					{list === null ? (
						<Text variant="body-md/medium">Loading your links...</Text>
					) : list.length ? (
						<TableRowGroup title="Your invite links">
							{list.map(invite => (
								<TableRow
									key={invite.code}
									label={link(invite).replace('https://', '')}
									subLabel={details(invite)}
									onPress={() => open(invite)}
								/>
							))}
						</TableRowGroup>
					) : (
						<Text variant="body-md/medium">You have no invite links.</Text>
					)}
					{!!list?.length && <Button text="Revoke all links" variant="destructive" onPress={revoke} />}
				</Stack>
			</ScrollView>
		</Page>
	)
}

// Plugin
export default plugin({
	SettingsComponent: FriendInvitesPage,
})
