import { connectDB, disconnectDB } from "@/server/db/connect";
import { ageingService } from "@/server/services/ageingService";
import { logger } from "@/lib/logger";

if (require.main === module) {
  (async () => {
    await connectDB();
    const summary = await ageingService.runAgeingSweep(new Date());
    logger.info(summary, "Ageing job finished");
    await disconnectDB();
    process.exit(0);
  })().catch((err) => {
    logger.error({ err }, "Ageing job failed");
    process.exit(1);
  });
}
