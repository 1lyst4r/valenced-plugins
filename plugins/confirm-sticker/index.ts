// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { safeInstead } from '../../shared/patch'
import { channelName } from '../../shared/stores'
import { alert } from '../../shared/ui'

// Types
interface Stickers {
	sendStickers(channelId: string, stickerIds: string[], ...rest: unknown[]): unknown
}

// Plugin
export default plugin({
	start({ cleanup }) {
		cleanup(
			getModules(withProps<Stickers>('sendStickers'), module => {
				cleanup(
					safeInstead(module, 'sendStickers', function (args, original) {
						return new Promise(resolve => {
							alert(
								'ported-confirm-sticker',
								'Send sticker?',
								`This will send a sticker to ${channelName(args[0])}.`,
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
