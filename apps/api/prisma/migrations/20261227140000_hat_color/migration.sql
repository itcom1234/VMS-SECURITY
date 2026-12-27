-- AlterTable
ALTER TABLE "VisualHit" ADD COLUMN "hatColor" TEXT;

-- CreateIndex
CREATE INDEX "VisualHit_hatColor_idx" ON "VisualHit"("hatColor");
