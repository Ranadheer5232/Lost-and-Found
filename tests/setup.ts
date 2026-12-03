import { beforeAll, afterAll, afterEach } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import fs from "fs";

let mongoServer: MongoMemoryServer | null = null;

function findLocalMongodBinary(): string | undefined {
  const candidates = [
    "C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

beforeAll(async () => {
  process.env.AUTH_SECRET = "test-secret-key-for-vitest-32chars-minimum";
  process.env.FIELD_ENCRYPTION_KEYS =
    "v1=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef,v2=fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
  process.env.FIELD_ENCRYPTION_ACTIVE_VERSION = "v1";
  process.env.LOCAL_STORAGE_DIR = ".data/test-uploads";

  const systemBinary = findLocalMongodBinary();
  mongoServer = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  await mongoose.connect(uri);
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.createIndexes()),
  );
});

afterEach(async () => {
  if (mongoose.connection.readyState === 1) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key]?.deleteMany({});
    }
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});
