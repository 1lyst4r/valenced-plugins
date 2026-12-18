// Imports
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.sheet.addMessageActions(
				({ message }) =>
					message.attachments?.length
						? [
								{
									label: 'Attachment Names',
									icon: 'AttachmentIcon',
									onPress() {
										const names = message.attachments
											.map(attachment => attachment.filename)
											.join('\n')
										lib.ui.alert('attachment-names', 'Attachment Names', names, [
											{
												text: 'Copy',
												variant: 'primary',
												onPress: () => lib.ui.copy(names, 'Copied file names'),
											},
											{ text: 'Close' },
										])
									},
								},
							]
						: [],
				error => plugin.reportError(error),
			),
		)
	},
})
