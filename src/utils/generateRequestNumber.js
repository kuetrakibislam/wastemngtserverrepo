import mongoose from "mongoose";

/**
 * Generates a unique, human readable request number such as WR-20261223-00042.
 * An atomic $inc on a counters collection guarantees uniqueness even when many
 * customers submit requests at the same time. The unique index on
 * CollectionRequest.requestNumber is the final safety net.
 */
export async function generateRequestNumber() {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("");

  const counters = mongoose.connection.collection("counters");
  const result = await counters.findOneAndUpdate(
    { _id: "collectionRequestNumber" },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );

  const seq = result?.seq ?? result?.value?.seq ?? 1;
  return `WR-${datePart}-${String(seq).padStart(5, "0")}`;
}

export default generateRequestNumber;
