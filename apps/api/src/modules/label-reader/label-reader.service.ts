import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ENV, type Env } from '../../config/config.module';
import { cleanFields, type LabelFields } from './label-fields';

/** A photo uploaded as multipart form data (the fields multer fills in). */
export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

/** Largest photo accepted. The app shrinks photos to well under this before sending. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TIMEOUT_MS = 20_000;
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

const PROMPT = `The photo shows the printed batch details on an Indian medicine or grocery pack (a carton, foil strip, bottle or sticker). The print may be dot-matrix, faint, on shiny foil, rotated, or have labels in one column and values in another.
Read only what is printed. Never guess or invent a value.
- batch: the batch or lot number (after "B.No.", "Batch No.", "Lot"), exactly as printed, without spaces.
- expiry: the expiry month ("EXP", "Expiry Date", "Use before") as MM/YYYY.
- made: the manufacturing month ("MFG", "MFD", "Mfg. Date") as MM/YYYY.
- mrp: the MRP in rupees, digits with a decimal point, e.g. 119.00.
- packSize: how many tablets or capsules that MRP is for ("per strip of 10", "For 30 Tablets"), digits only.
Use null for anything not printed or not readable. A licence number, GST number or barcode number is never the batch.`;

const nullableString = { type: 'STRING', nullable: true };
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    batch: nullableString,
    expiry: nullableString,
    made: nullableString,
    mrp: nullableString,
    packSize: nullableString,
  },
  required: ['batch', 'expiry', 'made', 'mrp', 'packSize'],
};

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

/**
 * Reads batch, dates and MRP from a label photo with Google Gemini (docs/architecture/LABEL_READER.md).
 * Only the fallback: the phone reads first, and asks here when it missed something.
 * Stores nothing and touches no shop data; the photo is never logged.
 */
@Injectable()
export class LabelReaderService {
  private readonly log = new Logger(LabelReaderService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  status(): { enabled: boolean } {
    return { enabled: !!this.env.GEMINI_API_KEY };
  }

  async read(photo: UploadedPhoto | undefined): Promise<LabelFields> {
    const key = this.env.GEMINI_API_KEY;
    if (!key) {
      throw new AppException(
        'LABEL_READER_OFF',
        'Reading labels on the server is not set up.',
        503,
      );
    }
    if (!photo || photo.size === 0) {
      throw new AppException('VALIDATION_ERROR', 'Send the label photo in the "photo" field.', 400);
    }
    if (!PHOTO_TYPES.has(photo.mimetype)) {
      throw new AppException('VALIDATION_ERROR', 'The photo must be a JPEG, PNG or WebP.', 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${GEMINI_URL}/${this.env.GEMINI_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: { mime_type: photo.mimetype, data: photo.buffer.toString('base64') },
                },
                { text: PROMPT },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            maxOutputTokens: 512,
          },
        }),
        signal: controller.signal,
      });
    } catch (e) {
      this.log.warn(`Label reader request failed: ${e instanceof Error ? e.name : 'error'}`);
      throw this.unavailable();
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      this.log.warn(`Label reader answered HTTP ${res.status}`);
      throw this.unavailable();
    }

    const body = (await res.json().catch(() => null)) as GeminiResponse | null;
    const answer = body?.candidates?.[0]?.content?.parts?.find((p) => !p.thought && p.text)?.text;
    let parsed: unknown = null;
    try {
      parsed = answer ? JSON.parse(answer) : null;
    } catch {
      this.log.warn('Label reader answer was not JSON');
    }
    return cleanFields(parsed);
  }

  private unavailable(): AppException {
    return new AppException(
      'LABEL_READER_FAILED',
      'Could not read the label right now. Type the details from the pack.',
      502,
    );
  }
}
