import multer from "multer";
import ApiError from "../utils/ApiError.js";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from "../utils/constants.js";

/**
 * Multer memory storage: files are validated and streamed straight to the
 * image host, never written to disk or stored in MongoDB.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
    fields: 5,
  },
  fileFilter(req, file, cb) {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      cb(
        ApiError.badRequest(
          "Unsupported image type. Upload a JPG, PNG, WEBP or GIF image.",
          "INVALID_FILE_TYPE"
        )
      );
      return;
    }
    cb(null, true);
  },
});

/** Accepts a single image file under the given field name (default "image"). */
export function uploadSingle(fieldName = "image") {
  return upload.single(fieldName);
}

export default upload;
