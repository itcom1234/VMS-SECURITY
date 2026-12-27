import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class IndexHitDto {
  @IsInt()
  @Min(0)
  offsetMs: number;

  @IsString()
  upperColor: string;

  @IsOptional()
  @IsString()
  lowerColor?: string;

  @IsBoolean()
  hasHat: boolean;

  @IsOptional()
  @IsString()
  hatColor?: string;

  @IsArray()
  @IsString({ each: true })
  markings: string[];

  @IsOptional()
  @IsString()
  thumbnailPath?: string;

  @IsOptional()
  bbox?: unknown;
}

export class IndexClipDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IndexHitDto)
  hits: IndexHitDto[];

  @IsOptional()
  @IsNumber()
  durationMs?: number;
}
