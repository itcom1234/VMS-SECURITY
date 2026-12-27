-- No MVP status was based on a measurement. Start every camera unverified.
ALTER TYPE "CameraStatus" RENAME TO "LegacyCameraStatus";
CREATE TYPE "CameraStatus" AS ENUM ('UNKNOWN', 'CHECKING', 'OFFLINE', 'STREAMING', 'ERROR');
ALTER TABLE "Camera"
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "CameraStatus" USING 'UNKNOWN'::"CameraStatus",
  ALTER COLUMN "status" SET DEFAULT 'UNKNOWN',
  ADD COLUMN "sourceRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "checkedAt" TIMESTAMP(3),
  ADD COLUMN "lastStreamAt" TIMESTAMP(3),
  ADD COLUMN "failureSince" TIMESTAMP(3),
  ADD COLUMN "receivedBytes" BIGINT;
DROP TYPE "LegacyCameraStatus";

CREATE TABLE "StreamIncident" (
  "id" TEXT PRIMARY KEY,
  "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "cameraName" TEXT NOT NULL,
  "site" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),
  "removed" BOOLEAN NOT NULL DEFAULT false,
  "stalled" BOOLEAN NOT NULL,
  "acknowledgedAt" TIMESTAMP(3),
  "acknowledgedBy" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StreamIncident_one_open" ON "StreamIncident"("cameraId") WHERE "endedAt" IS NULL;
CREATE INDEX "StreamIncident_cameraId_startedAt_idx" ON "StreamIncident"("cameraId", "startedAt");
CREATE INDEX "StreamIncident_startedAt_idx" ON "StreamIncident"("startedAt");
