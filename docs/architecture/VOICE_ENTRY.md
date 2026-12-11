# Voice entry (issue #37)

The user taps **Speak the stock** and the boxes fill while they talk. Nothing is saved until they check the form
and press Save.

## Where

New stock arrived, New purchase, New medicine, New product, Add / remove stock.

## How

- **Listening:** the phone's own speech service through `expo-speech-recognition` (Google on Android, Apple on
  iOS, the browser on web), language `en-IN`. No API key, no server call, no cost to us. The phone may send audio
  to Google or Apple.
- **Understanding:** text rules on the phone (`apps/mobile/src/voice/parse.ts`). No language model.
- **Filling:** `receive-voice.ts` for forms with a list of items, `single-item.ts` for one-item forms.
- Product names are looked up with the shop's own search.

## What can be said

| Say                                  | Fills                                       |
| ------------------------------------ | ------------------------------------------- |
| "Dolo 650" / "next, Azithral 500"    | a new line (or the name on a new-item form) |
| "ten strips", "quantity 4"           | quantity                                    |
| "two strips free"                    | free quantity                               |
| "cost 22.50", "buying price 8"       | buying price                                |
| "selling price 10"                   | selling price                               |
| "MRP thirty", "GST 5", "discount 10" | that box                                    |
| "batch A B 1 2 3"                    | batch number                                |
| "expiry March 2027", "made Jan 26"   | the dates                                   |
| "no, thirty five"                    | replaces the number filled last             |

## Never guess

- Two products fit the name: the app asks which one, and holds what is said until the user picks.
- A unit the item is not counted in ("fifty tablets" on a strip-only item) is refused.
- On the list forms, a sentence whose name matches no product fills nothing.

## Limits

- English (with Indian brand names) only. Telugu and Hindi speech is not understood yet; adding it means sending
  the text to a language model (the label reader already uses Gemini, see `LABEL_READER.md`).
- Not available in Expo Go: it needs a real build (the APK).
- Tested with simulated speech in the web app. Recognition accuracy on a real phone in a noisy shop is untested.
