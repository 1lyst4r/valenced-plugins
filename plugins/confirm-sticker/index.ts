// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Types
interface Stickers {
	sendStickers(channelId: string, stickerIds: string[], ...rest: unknown[]): unknown
}

// Plugin
export default plugin({
	start({ shared, cleanup }) {
		lib = shared
		cleanup(
			getModules(withProps<Stickers>('sendStickers'), module => {
				cleanup(
					lib.patch.safeInstead(module, 'sendStickers', function (args, original) {
						return new Promise(resolve => {
							lib.ui.alert(
								'confirm-sticker',
								'Send sticker?',
								`This will send a sticker to ${lib.stores.channelName(args[0])}.`,
								[
									{
										text: 'Send',
										variant: 'primary',
										onPress: () => resolve(Reflect.apply(original, this, args)),
									},
									{ text: 'Cancel', onPress: () => resolve(undefined) },
								],
								() => setTimeout(() => resolve(undefined), 300),
							)
						})
					}),
				)
			}),
		)
	},
})
