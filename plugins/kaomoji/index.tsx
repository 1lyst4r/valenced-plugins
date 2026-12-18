// Imports
import { AlertActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Pressable, View } from 'react-native'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi
const KEY = 'kaomoji'

const faces: Record<string, string> = {
	dissatisfaction: '＞﹏＜',
	smug: 'ಠ_ಠ',
	happy: 'ヽ(´▽`)/',
	crying: 'ಥ_ಥ',
	angry: 'ヽ(｀Д´)ﾉ',
	anger: 'ヽ(ｏ`皿′ｏ)ﾉ',
	joy: '<(￣︶￣)>',
	blush: '૮ ˶ᵔ ᵕ ᵔ˶ ა',
	confused: '(•ิ_•ิ)?',
	sleeping: '(ᴗ_ᴗ)',
	laughing: 'o(≧▽≦)o',
}

// Functions
function pick(face: string, sendNow: boolean) {
	const channelId = lib.stores.SelectedChannelStore().getChannelId()
	AlertActionCreators.dismissAlert(KEY)
	if (!channelId) return lib.ui.toast('Open a channel or DM first')
	if (sendNow || !lib.modules.insertIntoInput(channelId, `${face} `)) lib.modules.sendText(channelId, face)
}

function Face({ face }: { face: string }) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={face}
			onPress={() => pick(face, false)}
			onLongPress={() => pick(face, true)}
			style={{ padding: 8 }}
		>
			<Design.Text variant="body-md/medium">{face}</Design.Text>
		</Pressable>
	)
}

function openPicker() {
	const { AlertModal, AlertActionButton } = Design
	AlertActionCreators.openAlert(
		KEY,
		<AlertModal
			title="Kaomoji"
			content="Tap to add to your message. Hold to send."
			extraContent={
				<View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
					{Object.values(faces).map(face => (
						<Face key={face} face={face} />
					))}
				</View>
			}
			actions={<AlertActionButton text="Close" variant="secondary" />}
		/>,
	)
}

function KaomojiIcon({ color }: { color?: string }) {
	return (
		<Design.Text variant="body-md/semibold" style={typeof color === 'string' ? { color } : undefined}>
			ツ
		</Design.Text>
	)
}

// Plugin
export default plugin({
	start({ shared, cleanup }) {
		lib = shared
		cleanup(lib.chatbar.addChatButton({ key: KEY, label: 'Kaomoji', Icon: KaomojiIcon, onPress: openPicker }))
	},
})
