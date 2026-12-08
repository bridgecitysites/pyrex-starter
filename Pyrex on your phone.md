# Pyrex on your phone

Your Pyrex runs on your PC. This guide puts **your own** Pyrex on **your own** phone, so you can talk to it, hear what's waiting and confirm what it proposes when you're away from the desk. It takes about ten minutes, it's free, and nothing is opened to the internet.

Every Pyrex is separate. Your phone reaches only your PC, through your own Tailscale account. Someone else's Pyrex (even the person who shared Pyrex with you) can't see yours, and yours can't see theirs.

## What you need

- Your PC, with Pyrex running.
- A phone (iPhone or Android).
- A free Tailscale account. Tailscale is a private network between your own devices. Sign in with Google, Microsoft, Apple or GitHub; no card needed.

## The steps

The PC side is one button in Pyrex: **Settings → Phone**. It shows each step with a tick when it's done.

1. **Tailscale on the PC.** Download it from tailscale.com/download, install it, and sign in. Then press **Check again** in Settings → Phone. It should say "Signed in as …" and show this PC's Tailscale name (something like `your-pc.tail1234.ts.net`).
2. **Let your phone reach Pyrex.** Press **Connect my phone**. The first time, Tailscale opens a page in your browser asking you to switch on **Serve** (HTTPS for your devices). Click **Enable**. Pyrex finishes by itself; press **Check again** after a moment. Step 2 then shows the address your phone will use, ending in `/m`.
3. **Tailscale on the phone.** Install the Tailscale app from the App Store or Google Play and sign in with the **same account** you used on the PC. Turn it on (the switch at the top of the app).
4. **Open Pyrex on the phone.** Point the phone's camera at the code in step 4 of Settings → Phone (or type the address). Then add it to the home screen:
   - iPhone (Safari): Share → Add to Home Screen.
   - Android (Chrome): ⋮ → Add to Home screen (or Install app).
   Open it from the home screen and allow the microphone when it asks.

That's it. Pyrex opens first and fills the screen. Tap it (or the mic) to talk; it listens until you pause and answers out loud. Swipe left for what's waiting, today, your projects and the latest runs. Anything it wants to record or build shows as a card with Confirm or Build, the same as on the PC.

## What the phone can and can't do

By default the phone can read, talk to Pyrex, and confirm the cards Pyrex shows. It **can't** open terminals, change settings or keys, install updates or skills, restart Pyrex, or publish anything: those stay at the PC, so a lost phone can't take over your computer. If you really need everything from the phone, Settings → Phone → "What the phone may do" turns it on (not recommended).

Only devices signed in to Tailscale as **you** can open your Pyrex. Pyrex checks the Tailscale account on every request. Tailscale's public mode, **Funnel**, is refused even if someone switches it on; Settings → Phone and the Doctor warn you if it is.

## When it doesn't work

| What you see | What to do |
|---|---|
| The phone can't open the address | Check the Tailscale app on the phone is on and signed in to the same account as the PC. The PC must be on and awake, with Pyrex running |
| "Only this Pyrex's own person's Tailscale devices can open it" | The phone is signed in to a different Tailscale account. Sign in with the PC's account |
| Step 2 never ticks | Open the Tailscale page again (press Connect my phone) and make sure Serve is enabled; then Check again |
| "Tailscale isn't installed" while it is | Restart Pyrex after installing Tailscale |
| The mic doesn't work on the phone | Allow the microphone for the browser (iPhone: Settings → Safari → Microphone; Android: site settings in Chrome) |

## Turning it off

Settings → Phone → **Turn phone access off**. Pyrex stops accepting the phone at once and Tailscale stops forwarding. You can also remove the phone from your Tailscale account at login.tailscale.com.
