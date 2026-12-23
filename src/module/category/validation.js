import { z } from "zod";

const nameSchema = z
  .string()
  .trim()
  .min(2, "Category name must be at least 2 characters")
  .max(80, "Category name is too long");

const descriptionSchema = z
  .string()
  .trim()
  .min(10, "Description must be at least 10 characters")
  .max(1000, "Description is too long");

const imageSchema = z
  .string()
  .trim()
  .min(1, "Category image is required")
  .url("Category image must be a valid URL")
  .max(2000, "Image URL is too long");

const priceSchema = z.coerce
  .number({ message: "Price per kg must be a number" })
  .min(0, "Price per kg cannot be negative")
  .max(100000, "Price per kg is too high");

const examplesSchema = z
  .array(z.string().trim().min(1, "Example cannot be empty").max(80, "Example is too long"))
  .max(20, "A category can list at most 20 examples");

export const createCategorySchema = z.object({
  name: nameSchema,
  description: descriptionSchema,
  image: imageSchema,
  acceptedWasteExamples: examplesSchema.default([]),
  pricePerKg: priceSchema,
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    image: imageSchema.optional(),
    acceptedWasteExamples: examplesSchema.optional(),
    pricePerKg: priceSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Provide at least one field to update",
  });

export const listCategoriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  includeInactive: z.enum(["true", "false"]).optional(),
});
