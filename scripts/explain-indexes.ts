import fs from "fs";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import {
  ClaimModel,
  CustodyEventModel,
  ItemModel,
  UserModel,
} from "@/server/models";
import { runSeed } from "@/server/jobs/seed";

function findLocalMongod(): string | undefined {
  const candidates = [
    "C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function main() {
  const systemBinary = findLocalMongod();
  const mongod = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  await mongoose.connect(mongod.getUri());

  await Promise.all([
    UserModel.syncIndexes(),
    ItemModel.syncIndexes(),
    ClaimModel.syncIndexes(),
    CustodyEventModel.syncIndexes(),
  ]);

  await runSeed(true);

  const sampleItem = await ItemModel.findOne({ type: "FOUND" }).lean();
  const sampleUser = await UserModel.findOne({ email: "student@lpu.in" }).lean();

  const boardExplain = await ItemModel.find({
    type: "FOUND",
    status: "REPORTED",
    categoryId: sampleItem!.categoryId,
  })
    .sort({ occurredAt: -1 })
    .limit(12)
    .explain("executionStats");

  const textExplain = await ItemModel.find({ $text: { $search: "MacBook" } }).explain(
    "executionStats",
  );

  const custodyExplain = await CustodyEventModel.find({ itemId: sampleItem!._id })
    .sort({ sequence: 1 })
    .explain("executionStats");

  const claimExplain = await ClaimModel.find({
    itemId: sampleItem!._id,
    claimantId: sampleUser!._id,
  }).explain("executionStats");

  const userExplain = await UserModel.find({ email: "student@lpu.in" }).explain(
    "executionStats",
  );

  const summarize = (name: string, exp: unknown) => {
    const rec = (exp ?? {}) as Record<string, unknown>;
    const stats = (rec.executionStats ?? {}) as Record<string, unknown>;
    const qp = (rec.queryPlanner ?? {}) as Record<string, unknown>;
    return {
      query: name,
      executionTimeMillis: stats.executionTimeMillis,
      nReturned: stats.nReturned,
      totalKeysExamined: stats.totalKeysExamined,
      totalDocsExamined: stats.totalDocsExamined,
      winningPlan: qp.winningPlan,
    };
  };

  console.log(
    JSON.stringify(
      [
        summarize("Public Board Filter (type+status+categoryId+occurredAt)", boardExplain),
        summarize("Item Text Search ($text)", textExplain),
        summarize("Custody Timeline (itemId+sequence)", custodyExplain),
        summarize("Claim Lookup (itemId+claimantId)", claimExplain),
        summarize("User Email Lookup (email)", userExplain),
      ],
      null,
      2,
    ),
  );

  await mongoose.disconnect();
  await mongod.stop({ doCleanup: true, force: true });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
