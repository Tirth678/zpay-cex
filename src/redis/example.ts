import { getRedis } from "./client.ts";

async function redisExample() {
  const redis = getRedis();

  // Set a value
  await redis.set("mykey", "myvalue");
  console.log("Set mykey = myvalue");

  // Get a value
  const value = await redis.get("mykey");
  console.log("Get mykey:", value);

  // Set with expiration (5 seconds)
  await redis.setex("tempkey", 5, "tempvalue");
  console.log("Set tempkey with 5s expiration");

  // Increment a counter
  await redis.incr("counter");
  console.log("Incremented counter");

  // Get all keys matching a pattern
  const keys = await redis.keys("*");
  console.log("All keys:", keys);

  // Delete a key
  await redis.del("mykey");
  console.log("Deleted mykey");
}

// Run example if executed directly
if (import.meta.main) {
  redisExample()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
