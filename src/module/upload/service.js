import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import env from "../../config/env.js";
import { cloudinary, isCloudinaryConfigured } from "../../config/cloudinary.js";
import ApiError from "../../utils/ApiError.js";

/**
 * Local disk folder used only as a last-resort fallback when neither
 * Cloudinary nor ImgBB can accept the upload (for example when the provided
 * ImgBB key is rejected or the machine is offline). Served read-only from
 * `/uploads` by app.js.
 */
export const uploadsDir = fileURLToPath(new URL("../../../uploads/", import.meta.url));

const LOCAL_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function uploadToCloudinary(buffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation: [
          { width: 1600, height: 1600, crop: "limit" },
          { quality: "auto", fetch_format: "auto" },
        ],
      },
      (error, result) => {
        if (error) reject(error);
        else resolve(result);
      }
    );
    stream.end(buffer);
  });
}

async function uploadToImgbb(buffer, originalName) {
  const form = new FormData();
  form.append("key", env.imgbbApiKey);
  form.append("image", buffer.toString("base64"));
  form.append("name", (originalName || "greenloop-image").replace(/\.[^.]+$/, "").slice(0, 80));

  let response;
  try {
    response = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    console.error("[upload] ImgBB request failed:", error?.message ?? error);
    throw new ApiError(502, "The image could not be uploaded right now. Please try again.", "UPLOAD_FAILED");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success || !data?.data?.url) {
    console.error("[upload] ImgBB error:", data?.error?.message ?? response.status);
    throw new ApiError(502, "The image could not be uploaded right now. Please try again.", "UPLOAD_FAILED");
  }

  return {
    url: data.data.url,
    provider: "imgbb",
    width: data.data.width ?? null,
    height: data.data.height ?? null,
  };
}

function uploadExtensionFor(mimetype) {
  return LOCAL_EXTENSIONS[mimetype] ?? null;
}

/**
 * Last-resort fallback: stores the validated image on local disk under
 * `uploads/` and returns its public URL (`${PUBLIC_API_URL}/uploads/<file>`).
 * The file name is a random UUID, so user input never touches the path.
 */
async function uploadToLocalDisk(file) {
  const extension = uploadExtensionFor(file.mimetype);
  if (!extension) {
    throw ApiError.badRequest("Unsupported image type", "INVALID_FILE_TYPE");
  }

  await mkdir(uploadsDir, { recursive: true });
  const filename = `${Date.now().toString(36)}-${randomUUID()}.${extension}`;
  await writeFile(path.join(uploadsDir, filename), file.buffer);

  return {
    url: `${env.publicApiUrl}/uploads/${filename}`,
    provider: "local",
    width: null,
    height: null,
  };
}

/**
 * Uploads an image buffer using a provider chain:
 *   1. Cloudinary when all three credentials are present.
 *   2. ImgBB when an API key is present (or Cloudinary failed).
 *   3. Local disk under `uploads/` when `UPLOAD_LOCAL_FALLBACK` is enabled
 *      (default true in development, false in production).
 * Only the resulting URL is returned and stored in MongoDB - never binary data.
 */
export async function uploadImageBuffer(file, folder = "greenloop/waste") {
  if (!file?.buffer?.length) {
    throw ApiError.badRequest("No image file was provided", "FILE_REQUIRED");
  }

  let lastProviderError = null;

  if (isCloudinaryConfigured) {
    try {
      const result = await uploadToCloudinary(file.buffer, folder);
      return {
        url: result.secure_url,
        provider: "cloudinary",
        width: result.width ?? null,
        height: result.height ?? null,
      };
    } catch (error) {
      lastProviderError = error;
      console.error("[upload] Cloudinary upload failed:", error?.message ?? error);
    }
  }

  if (env.imgbbApiKey) {
    try {
      return await uploadToImgbb(file.buffer, file.originalname);
    } catch (error) {
      lastProviderError = error;
      console.error("[upload] ImgBB upload failed, trying next provider:", error?.message ?? error);
    }
  }

  if (env.uploadLocalFallback) {
    return uploadToLocalDisk(file);
  }

  if (lastProviderError) {
    throw new ApiError(502, "The image could not be uploaded right now. Please try again.", "UPLOAD_FAILED");
  }

  throw ApiError.serviceUnavailable(
    "Image hosting is not configured. Add Cloudinary or ImgBB credentials to the backend environment.",
    "UPLOAD_NOT_CONFIGURED"
  );
}
