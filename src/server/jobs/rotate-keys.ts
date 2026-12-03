import { connectDB, disconnectDB } from "@/server/db/connect";
import { ItemPrivateDetailsModel } from "@/server/models";
import {
  decryptString,
  encryptString,
  getActiveKeyVersion,
} from "@/server/security/crypto";
import { logger } from "@/lib/logger";

export async function rotatePrivateDetailKeys(): Promise<{ rotated: number; skipped: number }> {
  const activeVersion = getActiveKeyVersion();
  const docs = await ItemPrivateDetailsModel.find({});
  let rotated = 0;
  let skipped = 0;

  for (const doc of docs) {
    let changed = false;

    if (doc.keyVersion !== activeVersion) {
      const plain = decryptString({
        keyVersion: doc.keyVersion,
        iv: doc.iv,
        authTag: doc.authTag,
        ciphertext: doc.ciphertext,
      });
      const reEncrypted = encryptString(plain, activeVersion);
      doc.keyVersion = reEncrypted.keyVersion;
      doc.iv = reEncrypted.iv;
      doc.authTag = reEncrypted.authTag;
      doc.ciphertext = reEncrypted.ciphertext;
      changed = true;
    }

    for (const q of doc.verificationQuestions) {
      if (q.answerKeyVersion !== activeVersion) {
        const plainAns = decryptString({
          keyVersion: q.answerKeyVersion,
          iv: q.answerIv,
          authTag: q.answerAuthTag,
          ciphertext: q.answerCiphertext,
        });
        const reEncAns = encryptString(plainAns, activeVersion);
        q.answerKeyVersion = reEncAns.keyVersion;
        q.answerIv = reEncAns.iv;
        q.answerAuthTag = reEncAns.authTag;
        q.answerCiphertext = reEncAns.ciphertext;
        changed = true;
      }
    }

    if (changed) {
      await doc.save();
      rotated++;
    } else {
      skipped++;
    }
  }

  return { rotated, skipped };
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const res = await rotatePrivateDetailKeys();
    logger.info(res, "Key rotation complete");
    await disconnectDB();
    process.exit(0);
  })().catch((err) => {
    logger.error({ err }, "Key rotation failed");
    process.exit(1);
  });
}
