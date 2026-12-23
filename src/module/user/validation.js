import { z } from "zod";

const optionalImageUrl = z
  .union([z.string().trim().url("Image must be a valid URL").max(2000), z.literal(""), z.null()])
  .optional();

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name is too long")
      .optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+\-\s()]{7,20}$/, "Enter a valid phone number")
      .optional(),
    image: optionalImageUrl,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Provide at least one field to update",
  });
