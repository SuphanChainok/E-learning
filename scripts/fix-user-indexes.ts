import { MongoClient } from "mongodb";

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB || "aag_learning";
  if (!uri) {
    throw new Error("MONGODB_URI is required in .env.local");
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const col = db.collection("users");

    console.log("[1/4] Checking existing indexes on `users`...");
    const indexes = await col.indexes();
    for (const idx of indexes) {
      const keys = Object.keys(idx.key || {});
      if (
        keys.length === 1 &&
        (keys[0] === "email" || keys[0] === "username") &&
        (!idx.unique || !idx.sparse) &&
        idx.name
      ) {
        console.log(`  Dropping non-sparse index: ${idx.name}`);
        await col.dropIndex(idx.name);
      }
    }

    console.log("[2/4] Cleaning empty/null email & username fields...");
    const cleanedEmail = await col.updateMany(
      { email: { $in: ["", null] } },
      { $unset: { email: "" } },
    );
    const cleanedUsername = await col.updateMany(
      { username: { $in: ["", null] } },
      { $unset: { username: "" } },
    );
    console.log(
      `  Unset email on ${cleanedEmail.modifiedCount} docs, username on ${cleanedUsername.modifiedCount} docs`,
    );

    console.log("[3/4] Creating unique + sparse indexes on `email` and `username`...");
    await col.createIndex({ email: 1 }, { unique: true, sparse: true });
    await col.createIndex({ username: 1 }, { unique: true, sparse: true });

    console.log("[4/4] Final indexes on `users`:");
    console.log(await col.indexes());
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("Failed to fix user indexes:", err);
  process.exit(1);
});
