// Single source of truth for advertising creative paths in the `lumar-advertising` bucket.
// The upload endpoint stores files as `<user id>/<random uuid>.<jpg|png|webp>`. Every endpoint
// that accepts such a path (checkout, creative) must validate it with this helper so the
// accepted format cannot drift apart between endpoints again.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export const ADVERTISING_IMAGE_PATH_MAX_LENGTH = 128;
export const ADVERTISING_IMAGE_PATH_RE = new RegExp(`^${UUID}/${UUID}\\.(?:png|jpg|webp)$`, 'i');

export function isAdvertisingImagePathForUser(imagePath, userId) {
  return typeof imagePath === 'string' &&
    typeof userId === 'string' && userId.length > 0 &&
    imagePath.length <= ADVERTISING_IMAGE_PATH_MAX_LENGTH &&
    ADVERTISING_IMAGE_PATH_RE.test(imagePath) &&
    !imagePath.includes('..') &&
    imagePath.startsWith(`${userId}/`);
}
