// Imports
import { addMessageActions } from '../../shared/sheet'
import { alert, copy } from '../../shared/ui'

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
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
										alert('ported-attachment-names', 'Attachment Names', names, [
											{
												text: 'Copy',
												variant: 'primary',
												onPress: () => copy(names, 'Copied file names'),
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
