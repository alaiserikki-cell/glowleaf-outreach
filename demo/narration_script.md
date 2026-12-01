# Glowleaf demo — narration script (read in your own voice)

Total ≈ 1 min 52 s. Each block matches one scene of `Glowleaf_demo.mp4`. Speak at a normal pace; pause briefly at each scene change.

| Time | Scene | Say |
|---|---|---|
| 0:00 | Title | "This is Glowleaf Creator Outreach. Glowleaf runs about four influencer campaigns a month, and today the brand manager emails every creator herself." |
| 0:06 | The problem | "It takes about nine days to lock a campaign, and one deal in four closes above the approved rate. The goal is to close in a day, without the manager on every fee." |
| 0:13 | Trigger | "The trigger is one upload: an Excel roster with a Creators sheet, with each creator's standard fee and approved maximum, and an Invitations sheet with the brief, deadline and manager email." |
| 0:19 | Exceptions | "First, a broken file. One creator has no email and one invitation points to a creator who isn't on the list. The system rejects it, sends nothing to creators, and tells the manager exactly what's wrong." |
| 0:27 | Input | "Now a valid roster with five creators. Each one gets an email with the brief and their standard fee, and every subject starts with the invite ID so threads are easy to find." |
| 0:33 | Tracking | "On the dashboard every creator is visible, so nobody is left being chased." |
| 0:39 | AI + rules | "Creators reply in their own words. AI reads each reply and pulls out the intent and any fee. Then fixed rules decide: a yes is confirmed at the standard fee, and a request within the approved maximum is agreed." |
| 0:48 | Negotiation | "This creator asked for twenty-five thousand against a maximum of fifteen. The system comes back once with the maximum, and never goes higher, no matter what they say about followers or other offers." |
| 0:57 | Human review gate | "This creator asked for exclusivity, which the brief doesn't cover. The system neither agrees nor refuses. It escalates to the manager with an ESCALATION email, because that's her call." |
| 1:05 | Output | "Here's the best-offer email the creator received. Every follow-up stays in the same email thread." |
| 1:13 | Deal | "The creator accepted the maximum, so it's confirmed at fifteen thousand. A deal only exists once a creator clearly says yes to a specific fee." |
| 1:20 | Reminder | "This creator never replied, so they get exactly one reminder. For the demo I've fast-forwarded the timers; normally it waits thirty minutes." |
| 1:27 | Accounted for | "Still no reply, so they're marked no response and never contacted again. All five creators are now accounted for." |
| 1:34 | Final output | "And the manager hears back once: the Creator outreach summary, one line per invitation with status and fee." |
| 1:43 | How it fits | "To recap: trigger, input validation, context from the roster, AI reading replies, fixed rules for processing, and the manager as the review gate. It's live on Vercel, and the code is on GitHub." |

## How to record your voice over it
1. Open `Glowleaf_demo.mp4` full-screen.
2. Windows: press **Win + Alt + R** (Xbox Game Bar) to record the screen with your microphone, play the video, read the script, and stop with **Win + Alt + R**. The recording lands in `Videos\Captures`.
   - Or use **Clipchamp** (built into Windows): import the MP4, click **Record & create → Audio** to add your voice, then **Export**.
3. Upload to YouTube (**Unlisted**) or Google Drive (**Anyone with the link can view**). Check the link in a private window before you submit.

## Note on this recording
This version was recorded against the same app code running locally with email delivery simulated, because the free email plan's 100-sends-a-day limit was used up by testing on 1 Dec 2026. Everything else is real, including the AI reading each reply. You can re-record against the live site once the limit resets.
