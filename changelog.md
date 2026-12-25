#0.9.5
- Added inner-thoughts - using `
- Added ability to append to details in opening message (in-case character has different back stories etc depending on the greeting)
- Added ST card importing
- API changes
- Split state/outfit for user, and made outfit into an icon.
- Changed identity states for user to be in a card (instance) like it is for NPC.
- Changed name generation (to not use LLM)
- Added proper gallery exploration for avatar
- Fixed ascension cutscenes for TTRPG.
- Fixed user's state of dress (didn't send state of dress so LLm would hallucinate based on historical context).
- Added user-tag wrapping as an option (<character_card id="user">..usermessage..</character_card>) to attempt to combat LLM confusion
- Changed <npc> tag to <character_card> tag instead to combat LLM confusion (confusing <npc> and <npcs> tags)
- Added temporary NPC creation instead of permanent ones.
- Added ability to make temporary NPC into permanent ones

# 0.9.4
- Fixing dead paths, UTs etc.
- API change allowing NPCBook to send user/LLM messages to other extensions
- Added support for support vs main cast. Main cast is tracked/sent to LLM (specifically; their name, role and ID) while support is not.
- Added temporary characters. Temporary characters work like main/support cast above however will not be written to the NPC Book. It is to allow flexibility in creating characters in your greeting messages.

# 0.9.3
- API Changes (including hooking for a "cutscene" system)
- Bugfix with sister extensions (combat-mode, enemies did not get added correctly or render correctly when multiple)

# 0.9.2
- Added changelog file
- Fixed a bug with how some user data is stored (goes back to template incorrectly).
