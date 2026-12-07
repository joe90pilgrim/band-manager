# Phone audio check

A small page that tests what round 1 couldn't: how sound behaves on a real phone, including as an installed app (PWA). The steps are written on the page itself.

## Getting it onto your phone

The page has to be served from a web address (https), because phones won't run it as a file and won't install it as an app from a file. Upload these four files together to any static host, for example GitHub Pages or Netlify Drop:

- `index.html` (built; the generator is bundled in)
- `manifest.webmanifest`
- `sw.js`
- `icon.svg`

(`src/` is the source; you don't need to upload it.)

Then open the address in Safari on the iPhone (and Chrome on an Android phone if you have one), and work through the steps. Tap **Copy results** at the end and paste the text back into our chat.

## What it tests

1. First tap starts sound (the iOS "unlock" gesture).
2. Switching apps and coming back.
3. Locking the screen and unlocking.
4. An interruption (timer alarm or phone call).
5. The ring/silent switch, and Safari's "ignore silent switch" setting if your iOS has it.
6. A backup player (HTML audio) if Web Audio goes silent.
7. Song stability: rebuilds 90 test songs (round 2 and round 3 generators) with the phone's own JavaScript engine and checks they are identical to the ones built on the test computer (guards against Safari doing maths slightly differently).
8. Sample formats (round 3): decodes a guitar sample as Opus, MP3 and AAC, so we know which format to ship the instrument samples in.
9. All of the above again from the Home Screen icon.

The page logs every relevant browser event (hidden, shown, audio state changes, stalls) with timestamps, so the copied results tell me exactly what happened, not just pass or fail.

## Background

There is an open WebKit report that Web Audio goes silent after an installed web app returns from the background, even after resuming (bug 291892, status NEW, last updated November 2025). One commenter reported it fixed on an iOS 26.2 beta; that is unconfirmed. This page is how we find out on your phone.
