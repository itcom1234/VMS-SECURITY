-- AlterTable
ALTER TABLE "Camera" ADD COLUMN "recordEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
CREATE TYPE "ClipStatus" AS ENUM ('RECORDING', 'READY', 'INDEXING', 'INDEXED', 'FAILED');

-- CreateTable
CREATE TABLE "RecordingClip" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "filePath" TEXT NOT NULL,
    "status" "ClipStatus" NOT NULL DEFAULT 'READY',
    "indexedAt" TIMESTAMP(3),
    "failReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordingClip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisualHit" (
    "id" TEXT NOT NULL,
    "clipId" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "offsetMs" INTEGER NOT NULL,
    "upperColor" TEXT NOT NULL,
    "lowerColor" TEXT,
    "hasHat" BOOLEAN NOT NULL DEFAULT false,
    "markings" TEXT[],
    "thumbnailPath" TEXT,
    "bbox" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisualHit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecordingClip_cameraId_startedAt_idx" ON "RecordingClip"("cameraId", "startedAt");

-- CreateIndex
CREATE INDEX "RecordingClip_status_idx" ON "RecordingClip"("status");

-- CreateIndex
CREATE INDEX "VisualHit_observedAt_idx" ON "VisualHit"("observedAt");

-- CreateIndex
CREATE INDEX "VisualHit_cameraId_observedAt_idx" ON "VisualHit"("cameraId", "observedAt");

-- CreateIndex
CREATE INDEX "VisualHit_upperColor_idx" ON "VisualHit"("upperColor");

-- AddForeignKey
ALTER TABLE "RecordingClip" ADD CONSTRAINT "RecordingClip_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisualHit" ADD CONSTRAINT "VisualHit_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "RecordingClip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisualHit" ADD CONSTRAINT "VisualHit_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
