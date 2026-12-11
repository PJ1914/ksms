import { SetMetadata } from '@nestjs/common';

export const PUBLIC_THROTTLED = 'publicOrderingThrottled';
/** Per-IP limit (PUBLIC_THROTTLE_LIMIT a minute) for the routes strangers can call without logging in. */
export const PublicThrottled = () => SetMetadata(PUBLIC_THROTTLED, true);
