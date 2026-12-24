import "dotenv/config";
import mongoose from "mongoose";
import env, { validateEnv } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import { Category } from "../module/category/model.js";
import { Area } from "../module/area/model.js";
import { RecyclingCenter } from "../module/recyclingCenter/model.js";
import { User } from "../module/user/model.js";
import { ROLES } from "../utils/constants.js";
import { slugify } from "../module/category/service.js";

/**
 * Idempotent demo seed:
 *  - reference data (waste categories, service areas, recycling centers)
 *  - demo accounts created through Better Auth's own sign-up endpoint so the
 *    passwords are hashed by Better Auth (never stored directly here)
 *
 * Usage: npm run seed   (both the Next.js app and MongoDB must be reachable)
 */

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "GreenLoop@2026";

const DEMO_USERS = [
  {
    name: "Ayesha Rahman",
    email: process.env.DEMO_ADMIN_EMAIL || "admin@greenloop.test",
    phone: "+8801700000001",
    role: ROLES.ADMIN,
  },
  {
    name: "Karim Hossain",
    email: process.env.DEMO_OPERATOR_EMAIL || "operator@greenloop.test",
    phone: "+8801700000002",
    role: ROLES.OPERATOR,
  },
  {
    name: "Nusrat Jahan",
    email: process.env.DEMO_CUSTOMER_EMAIL || "customer@greenloop.test",
    phone: "+8801700000003",
    role: ROLES.CUSTOMER,
  },
];

const CATEGORIES = [
  {
    name: "Plastic",
    description:
      "Clean bottles, containers, packaging films and rigid plastics. Rinse food residue before pickup so the material can be recycled efficiently.",
    image: "/images/categories/plastic.svg",
    acceptedWasteExamples: [
      "PET water and soft drink bottles",
      "HDPE milk and detergent jugs",
      "Plastic containers and lids",
      "Clean plastic bags and wraps",
    ],
    pricePerKg: 0.9,
  },
  {
    name: "Paper & Cardboard",
    description:
      "Newspapers, office paper, magazines, cardboard boxes and paper packaging. Keep paper dry and flatten boxes to save space.",
    image: "/images/categories/paper.svg",
    acceptedWasteExamples: [
      "Newspapers and magazines",
      "Office and printer paper",
      "Corrugated cardboard boxes",
      "Paper bags and envelopes",
    ],
    pricePerKg: 0.6,
  },
  {
    name: "Glass",
    description:
      "Glass bottles and jars of any colour. Rinse containers and remove caps. Broken glass must be wrapped safely before handover.",
    image: "/images/categories/glass.svg",
    acceptedWasteExamples: [
      "Glass beverage bottles",
      "Food jars and sauce bottles",
      "Cosmetic glass containers",
      "Wrapped broken glassware",
    ],
    pricePerKg: 0.5,
  },
  {
    name: "Metal",
    description:
      "Aluminium cans, steel tins, scrap metal and clean foil. Metals are infinitely recyclable and highly valuable when kept separate.",
    image: "/images/categories/metal.svg",
    acceptedWasteExamples: [
      "Aluminium drink cans",
      "Steel food tins",
      "Clean aluminium foil",
      "Small metal scrap and lids",
    ],
    pricePerKg: 1.4,
  },
  {
    name: "Organic Waste",
    description:
      "Food scraps, fruit and vegetable peels, garden trimmings and other compostable material. Keep organic waste separate from plastics and glass.",
    image: "/images/categories/organic.svg",
    acceptedWasteExamples: [
      "Fruit and vegetable peels",
      "Cooked food leftovers",
      "Tea leaves and coffee grounds",
      "Garden leaves and grass clippings",
    ],
    pricePerKg: 0.35,
  },
  {
    name: "E-Waste",
    description:
      "Small electronics, cables, chargers, circuit boards and broken appliances. E-waste contains valuable metals and must never go to landfill.",
    image: "/images/categories/ewaste.svg",
    acceptedWasteExamples: [
      "Chargers and cables",
      "Old mobile phones and tablets",
      "Keyboards, mice and small appliances",
      "Circuit boards and power adapters",
    ],
    pricePerKg: 2.2,
  },
];

const AREAS = [
  { areaName: "Dhanmondi", city: "Dhaka", district: "Dhaka", description: "Residential and university area with morning and afternoon pickup windows." },
  { areaName: "Gulshan", city: "Dhaka", district: "Dhaka", description: "Commercial and residential zone with daily collection coverage." },
  { areaName: "Banani", city: "Dhaka", district: "Dhaka", description: "Mixed residential and office area covered by all time slots." },
  { areaName: "Uttara", city: "Dhaka", district: "Dhaka", description: "Northern residential sector with scheduled household pickups." },
  { areaName: "Agrabad", city: "Chattogram", district: "Chattogram", description: "Commercial port area with business and household collection." },
  { areaName: "Khulshi", city: "Chattogram", district: "Chattogram", description: "Hilly residential neighbourhood with dedicated collection routes." },
];

const CENTERS = [
  {
    name: "GreenLoop Materials Recovery Facility",
    location: "Tejgaon Industrial Area, Dhaka",
    description: "Sorts plastic, paper, glass and metal into clean recycling streams.",
  },
  {
    name: "Riverbend Compost & Organics Hub",
    location: "Keraniganj, Dhaka",
    description: "Turns organic waste into compost for urban farming projects.",
  },
  {
    name: "SafeCircuit E-Waste Recyclers",
    location: "Jatrabari, Dhaka",
    description: "Certified dismantling and recovery of electronic waste components.",
  },
];

async function ensureReferenceData() {
  for (const category of CATEGORIES) {
    // Built-in demo images are stored as root-relative paths so the same
    // document renders correctly on localhost and on any deployed origin.
    const demoImagePath = category.image;
    const existing = await Category.findOne({ name: category.name });
    if (existing) {
      // Repair old seeds that stored an absolute localhost / preview URL.
      const storedPath = existing.image?.match(/^https?:\/\/[^/]+(\/.*)$/)?.[1];
      if (!existing.image || storedPath === demoImagePath) {
        if (existing.image !== demoImagePath) {
          existing.image = demoImagePath;
          await existing.save();
        }
      }
      continue;
    }
    await Category.create({
      ...category,
      slug: slugify(category.name),
      image: demoImagePath,
      isActive: true,
    });
  }

  for (const area of AREAS) {
    const existing = await Area.findOne({ areaName: area.areaName, city: area.city });
    if (!existing) await Area.create({ ...area, isActive: true });
  }

  for (const center of CENTERS) {
    const existing = await RecyclingCenter.findOne({ name: center.name });
    if (!existing) await RecyclingCenter.create({ ...center, isActive: true });
  }

  console.log(
    `[seed] reference data ready: ${await Category.countDocuments()} categories, ${await Area.countDocuments()} areas, ${await RecyclingCenter.countDocuments()} recycling centers`
  );
}

async function ensureDemoUser(user) {
  const email = user.email.toLowerCase();
  const existing = await User.findOne({ email });

  if (existing) {
    await User.updateOne(
      { _id: existing._id },
      { $set: { role: user.role, isActive: true, phone: user.phone, name: user.name } }
    );
    console.log(`[seed] ${user.role} account already exists: ${email}`);
    return;
  }

  let response;
  try {
    response = await fetch(`${env.frontendUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: env.frontendUrl },
      body: JSON.stringify({
        name: user.name,
        email,
        password: DEMO_PASSWORD,
        phone: user.phone,
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    throw new Error(
      `Could not reach Better Auth at ${env.frontendUrl}/api/auth/sign-up/email. Start the Next.js app first. (${error.message})`
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.user?.id) {
    throw new Error(`Better Auth sign-up failed for ${email}: ${body?.message ?? response.status}`);
  }

  await User.updateOne(
    { _id: body.user.id },
    { $set: { role: user.role, isActive: true, phone: user.phone, name: user.name } }
  );
  console.log(`[seed] created ${user.role} account: ${email}`);
}

async function main() {
  validateEnv();
  await connectDB();
  await ensureReferenceData();

  for (const user of DEMO_USERS) {
    await ensureDemoUser(user);
  }

  console.log("\n[seed] Demo accounts (password for all: " + DEMO_PASSWORD + ")");
  for (const user of DEMO_USERS) {
    console.log(`  ${user.role.padEnd(8)} ${user.email}`);
  }
  console.log("\n[seed] done.");
}

main()
  .catch((error) => {
    console.error("[seed] failed:", error?.message ?? error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB().catch(() => {});
    await mongoose.connection.close().catch(() => {});
  });
