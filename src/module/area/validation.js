import { z } from "zod";

const areaNameSchema = z
  .string()
  .trim()
  .min(2, "Area name must be at least 2 characters")
  .max(100, "Area name is too long");

const citySchema = z
  .string()
  .trim()
  .min(2, "City must be at least 2 characters")
  .max(100, "City name is too long");

const districtSchema = z.string().trim().max(100, "District name is too long");
const descriptionSchema = z.string().trim().max(500, "Description is too long");

export const createAreaSchema = z.object({
  areaName: areaNameSchema,
  city: citySchema,
  district: districtSchema.default(""),
  description: descriptionSchema.default(""),
  isActive: z.boolean().default(true),
});

export const updateAreaSchema = z
  .object({
    areaName: areaNameSchema.optional(),
    city: citySchema.optional(),
    district: districtSchema.optional(),
    description: descriptionSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Provide at least one field to update",
  });

export const listAreasQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
});
