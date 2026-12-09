# 1lyst4r's Valenced plugins

```
https://1lyst4r.github.io/valenced-plugins/
```

**Beta:** most of these have not been tested on a phone yet.

| Plugin | What it does |
|---|---|
| Attachment Names | Copy attachment file names |
| Bot GIF Freeze | Freezes bot GIFs. |
| Channel Guard | Confirm before sending. |
| Chat Shortcuts | Quick chat icons. |
| Chat Stats | Count your daily messages. |
| Clean Forward | Forward without the label. |
| Confirm Sticker | Confirm before sending stickers. |
| Copy User Info | Copy user links and IDs. |
| DeArrow | Less clickbait on YouTube. |
| DM Streaks | Tracks DM streaks. |
| Emoji Server Pins | Pin servers in the emoji picker. |
| Friend Invites | Manage friend invites. |
| GIF Alt Text | Adds alt text to GIFs. |
| Ignore Activities | Hide chosen activities. |
| Ignore Calls | Silence incoming calls. |
| Kaomoji | Kaomoji slash commands. |
| Left on Read | Find unanswered DMs. |
| Link Drawer | See a chat's recent links. |
| Message Count | Count someone's messages. |
| Nitro Themes | Use Nitro color themes. |
| No Pending Count | Hides request badges. |
| Pick Someone | Pick a random chatter. |
| Precise Timestamps | Rounds timestamps down. |
| Quest Duration | Shows video quest length. |
| Quick Mention | Mention from the message menu. |
| Quiet Hours | Mutes servers on a schedule. |
| Quote Jar | Save and post funny quotes. |
| Repeat Message | Send a message again. |
| Reply Chain | View a whole reply chain. |
| Reply Ping Control | Control reply pings. |
| Role Members | See who has a role. |
| Scheduled Status | Schedule your status. |
| Stop Auto Unread | Keeps your notification settings. |
| Theme Generator | Make a theme from one color. |
| Typo Fix | Fix typos with \*word. |
| Unindent | Trims code block indents. |
| Unit Converter | Converts units in messages. |
| Unsuppress Embeds | Hide or restore embeds. |

GPL-3.0-or-later.

## Build

```
npm install
npm test
```

Pushing to `main` builds the plugins and publishes new versions to the `gh-pages` branch. Bump `version` in a plugin's `manifest.json` to release an update.
