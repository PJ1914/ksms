# Label reader (scan a pack's batch, expiry and MRP)

The camera screen fills batch, expiry, made date, MRP and pack size from a pack. Nothing is saved
until the user checks the fields and saves the form.

## Order of reading

1. **Barcode / QR / DataMatrix** (`parseLabelCode`). GS1 codes can carry batch and expiry; most
   Indian packs carry only the product number.
2. **Read the label** button: the phone reads the photo itself (Google ML Kit on Android, Apple
   Vision on iOS, via `expo-text-extractor`) and `parseLabelPhoto` sorts the text into fields. Free
   and offline.
3. **Server fallback**: only when batch, expiry or MRP is still missing, the app shrinks the photo
   (max 1600 px JPEG, `expo-image-manipulator`) and sends it to `POST /api/v1/label-read`. The API
   asks Google Gemini (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) for the fields with a fixed
   JSON schema, checks every value (`label-fields.ts`) and returns them. The server's value wins
   where both read a field; the phone's fills the rest (`mergeLabelReads`).

If the server is off, unreachable or fails, the app keeps what the phone read.

On screens that need batch and expiry, a barcode that lacks either does not close the camera. The
app keeps the product number, asks the user to show the printed side, and fills both together
(`afterCodeScan`, `combineCodeAndLabel`). "Use the barcode only" skips this.

## Server

- Module `label-reader`: depends on no other module and touches no table. Stores nothing; the photo
  is never logged.
- Needs `product.read`. Refused for EXPIRED and LOCKED shops (it is a POST that is not read-only-safe).
- Rate limited to `LABEL_READ_THROTTLE_LIMIT` per minute per IP (default 20); photos up to 4 MB;
  JPEG, PNG or WebP.
- Without `GEMINI_API_KEY` the route answers `503 LABEL_READER_OFF`.
- Gemini failure or timeout (20 s) answers `502 LABEL_READER_FAILED`.

## Setup

Create a key in Google AI Studio **with billing on** (on the free tier Google may use what is sent
to improve its products) and set `GEMINI_API_KEY` in the Render dashboard. Never commit it.

## Privacy

The label photo (shrunk, not cropped) leaves the phone only when the phone could not read it fully. It
goes to Google for reading and is not stored by us.
