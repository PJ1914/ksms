import {
  Controller,
  Get,
  HttpCode,
  Post,
  SetMetadata,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../common/auth/decorators';
import { LabelReaderService, MAX_PHOTO_BYTES, type UploadedPhoto } from './label-reader.service';

export const LABEL_READ_THROTTLED = 'labelReadThrottled';
/** Each read is a paid call: limited to LABEL_READ_THROTTLE_LIMIT a minute. */
export const LabelReadThrottled = () => SetMetadata(LABEL_READ_THROTTLED, true);

@ApiTags('Label reader')
@ApiBearerAuth()
@Controller('label-read')
export class LabelReaderController {
  constructor(private readonly reader: LabelReaderService) {}

  @Get('status')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Whether the server can read label photos' })
  status() {
    return this.reader.status();
  }

  @Post()
  @HttpCode(200)
  @LabelReadThrottled()
  @RequirePermission('product.read')
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { photo: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({
    summary:
      'Read batch, expiry, made date, MRP and pack size from a photo of the printed label. Stores nothing.',
  })
  read(@UploadedFile() photo?: UploadedPhoto) {
    return this.reader.read(photo);
  }
}
